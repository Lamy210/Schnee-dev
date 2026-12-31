import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runTsChecker } from '../src/ts-checker-adapter.ts';

const SAMPLE_TEXT = [
  'const value: number = 1;',
  'function double(n: number): number {',
  '  return n * 2 + missing;',
  '}',
  'const result = double(value);',
  'const broken: number = "text";',
  '',
].join('\n');

function lineChar(text: string, pos: number): { line: number; character: number } {
  const before = text.slice(0, pos);
  const lines = before.split('\n');
  return { line: lines.length - 1, character: lines[lines.length - 1].length };
}

function makeProject(): { root: string; sample: string; sampleAbs: string } {
  const rawRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-ts-checker-'));
  const root = fs.realpathSync(rawRoot);
  const src = path.join(root, 'src');
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true }, include: ['src'] }));
  const sampleAbs = path.join(src, 'sample.ts');
  fs.writeFileSync(sampleAbs, SAMPLE_TEXT);
  return { root, sample: 'src/sample.ts', sampleAbs };
}

function makeFakeTypeScript(
  sampleAbs: string,
  options: {
    parseErrors?: Array<Record<string, unknown>>;
    configError?: Record<string, unknown>;
    diagnostics?: Array<Record<string, unknown>>;
  } = {},
) {
  const calls: {
    parseArgs: unknown[];
    program?: { roots: string[]; options: Record<string, unknown>; host: unknown };
    readConfigPath?: string;
    hostOptions?: unknown;
    loaderCalls: number;
  } = { parseArgs: [], loaderCalls: 0 };

  const ident = (name: string, start: number) => ({
    kind: 80,
    text: name,
    start,
    end: start + name.length,
    getStart: () => start,
    getEnd: () => start + name.length,
  });
  const valueDecl = ident('value', SAMPLE_TEXT.indexOf('value'));
  const doubleDecl = ident('double', SAMPLE_TEXT.indexOf('double'));
  const nParam = ident('n', SAMPLE_TEXT.indexOf('n: number'));
  const nRef = ident('n', SAMPLE_TEXT.indexOf('return n') + 'return '.length);
  const missing = ident('missing', SAMPLE_TEXT.indexOf('missing'));
  const resultDecl = ident('result', SAMPLE_TEXT.indexOf('result'));
  const doubleRef = ident('double', SAMPLE_TEXT.indexOf('double(value)'));
  const valueRef = ident('value', SAMPLE_TEXT.indexOf('value)'));
  const brokenDecl = ident('broken', SAMPLE_TEXT.indexOf('broken'));
  const nodes = [valueDecl, doubleDecl, nParam, nRef, missing, resultDecl, doubleRef, valueRef, brokenDecl];

  const sourceFile: Record<string, unknown> = {
    kind: 0,
    fileName: sampleAbs,
    text: SAMPLE_TEXT,
    children: nodes,
    getStart: () => 0,
    getEnd: () => SAMPLE_TEXT.length,
    getLineAndCharacterOfPosition: (pos: number) => lineChar(SAMPLE_TEXT, pos),
  };
  const missingDiagnostic = {
    file: sourceFile,
    start: missing.start,
    length: missing.text.length,
    code: 2304,
    category: 1,
    messageText: "Cannot find name 'missing'.",
  };
  const diagnostics = options.diagnostics ?? [missingDiagnostic];

  const numberType = { text: 'number', flags: 0 };
  const fnType = { text: '(n: number) => number', flags: 0 };
  const errorType = { text: 'any', flags: 1, intrinsicName: 'error' };
  const valueSymbol = { name: 'value', declarations: [{ kind: 100, name: valueDecl }] };
  const doubleSymbol = { name: 'double', declarations: [{ kind: 200, name: doubleDecl }] };
  const nSymbol = { name: 'n', declarations: [{ kind: 300, name: nParam }] };
  const resultSymbol = { name: 'result', declarations: [{ kind: 100, name: resultDecl }] };
  const brokenSymbol = { name: 'broken', declarations: [{ kind: 100, name: brokenDecl }] };
  const symbolByNode = new Map<object, unknown>([
    [valueDecl, valueSymbol],
    [valueRef, valueSymbol],
    [doubleDecl, doubleSymbol],
    [doubleRef, doubleSymbol],
    [nParam, nSymbol],
    [nRef, nSymbol],
    [resultDecl, resultSymbol],
    [brokenDecl, brokenSymbol],
  ]);
  const typeByNode = new Map<object, unknown>([
    [valueDecl, numberType],
    [valueRef, numberType],
    [doubleDecl, fnType],
    [doubleRef, fnType],
    [nParam, numberType],
    [nRef, numberType],
    [resultDecl, numberType],
    [brokenDecl, errorType],
    [missing, errorType],
  ]);
  const checker = {
    getSymbolAtLocation: (node: object) => symbolByNode.get(node),
    typeToString: (type: { text?: string }) => type.text ?? 'any',
    getTypeAtLocation: (node: object) => typeByNode.get(node) ?? errorType,
  };
  const program = {
    getSourceFiles: () => [sourceFile],
    getTypeChecker: () => checker,
  };

  const ts: Record<string, unknown> = {
    version: '5.9.3',
    SyntaxKind: { 80: 'Identifier', 100: 'VariableDeclaration', 200: 'FunctionDeclaration', 300: 'Parameter' },
    TypeFlags: { Any: 1 },
    sys: { readFile: (file: string) => fs.readFileSync(file, 'utf8') },
    readConfigFile: (file: string, _readFile: unknown) => {
      calls.readConfigPath = file;
      if (options.configError) return { config: {}, error: options.configError };
      return { config: { compilerOptions: { strict: true }, include: ['src'] } };
    },
    parseJsonConfigFileContent: (...args: unknown[]) => {
      calls.parseArgs = args;
      return { options: { strict: true, target: 99 }, fileNames: [sampleAbs], errors: options.parseErrors ?? [] };
    },
    createCompilerHost: (opts: unknown) => {
      calls.hostOptions = opts;
      return {};
    },
    createProgram: (roots: string[], opts: Record<string, unknown>, host: unknown) => {
      calls.program = { roots, options: opts, host };
      return program;
    },
    getPreEmitDiagnostics: () => diagnostics,
    forEachChild: (node: { children?: unknown[] }, cb: (child: unknown) => void) => {
      for (const child of node.children ?? []) cb(child);
    },
    isIdentifier: (node: { kind?: number }) => !!node && node.kind === 80,
    flattenDiagnosticMessageText: (text: unknown) => String(text),
  };
  return { ts, calls };
}

test('TypeScript adapter is unavailable without explicit dependency permission and does not load a module', async () => {
  const project = makeProject();
  let loaded = false;
  const result = await runTsChecker(
    {
      root: project.root,
      tsconfig: 'tsconfig.json',
      files: [project.sample],
      allowDependencies: [],
      loadModule: async () => {
        loaded = true;
        return makeFakeTypeScript(project.sampleAbs).ts;
      },
    },
  );
  assert.equal(result.status, 'unavailable');
  assert.equal(result.reason, 'dependency-not-allowed');
  assert.equal(result.dependency.allowed, false);
  assert.equal(result.compiler.classicApi, false);
  assert.equal(result.coverage.complete, false);
  assert.equal(loaded, false);
  fs.rmSync(project.root, { recursive: true, force: true });
});

test('TypeScript adapter records symbols, types, source spans, unresolved names, type errors, and diagnostics', async () => {
  const project = makeProject();
  const fake = makeFakeTypeScript(project.sampleAbs);
  const result = await runTsChecker(
    {
      root: project.root,
      tsconfig: 'tsconfig.json',
      files: [project.sample],
      allowDependencies: ['typescript'],
      loadModule: async () => fake.ts,
    },
  );
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.compiler, { name: 'typescript', version: '5.9.3', classicApi: true });
  assert.equal(result.dependency.allowed, true);
  assert.equal(result.snapshot.tsconfig, 'tsconfig.json');
  assert.equal(result.snapshot.fileCount, 1);
  assert.equal(result.files.length, 1);
  const file = result.files[0];
  assert.equal(file.path, 'src/sample.ts');
  assert.equal(file.status, 'complete');
  assert.equal(file.symbols.length, 9);

  const value = file.symbols.find((s) => s.name === 'value' && s.declaration);
  assert.ok(value);
  assert.equal(value.symbolKind, 'VariableDeclaration');
  assert.equal(value.resolution, 'resolved');
  assert.equal(value.type, 'number');
  assert.equal(value.typeStatus, 'resolved');
  assert.equal(value.sourceSpan.path, 'src/sample.ts');
  assert.equal(value.sourceSpan.startLine, 0);
  assert.equal(value.sourceSpan.startCharacter, SAMPLE_TEXT.indexOf('value'));
  assert.equal(value.sourceSpan.endCharacter, SAMPLE_TEXT.indexOf('value') + 'value'.length);
  assert.equal(value.sourceSpan.endOffset - value.sourceSpan.startOffset, 'value'.length);

  const nOccurrences = file.symbols.filter((s) => s.name === 'n');
  assert.equal(nOccurrences.length, 2);
  assert.equal(nOccurrences.filter((s) => s.declaration).length, 1);

  const doubleRef = file.symbols.find((s) => s.name === 'double' && !s.declaration);
  assert.ok(doubleRef);
  assert.equal(doubleRef.type, '(n: number) => number');
  assert.equal(doubleRef.declaration, false);

  const missing = file.symbols.find((s) => s.name === 'missing');
  assert.ok(missing);
  assert.equal(missing.resolution, 'unresolved');
  assert.equal(missing.type, 'unknown');
  assert.equal(missing.typeStatus, 'unknown');
  assert.equal(missing.reason, 'symbol-unresolved');

  const broken = file.symbols.find((s) => s.name === 'broken');
  assert.ok(broken);
  assert.equal(broken.resolution, 'resolved');
  assert.equal(broken.typeStatus, 'unknown');
  assert.equal(broken.reason, 'type-error');

  assert.equal(file.diagnostics.length, 1);
  assert.equal(file.diagnostics[0].code, 2304);
  assert.equal(file.diagnostics[0].category, 'error');
  assert.equal(file.diagnostics[0].message, "Cannot find name 'missing'.");
  assert.equal(file.diagnostics[0].sourceSpan?.startLine, 2);
  assert.equal(result.coverage.requestedFiles, 1);
  assert.equal(result.coverage.coveredFiles, 1);
  assert.equal(result.coverage.unresolvedSymbols, 1);
  assert.equal(result.coverage.unknownTypes, 2);
  assert.equal(result.coverage.diagnostics, 1);
  assert.equal(result.coverage.complete, true);
  assert.equal(fake.calls.readConfigPath, path.join(fs.realpathSync(project.root), 'tsconfig.json'));
  assert.deepEqual(fake.calls.program?.options, { strict: true, target: 99 });
  assert.deepEqual(fake.calls.program?.roots, [project.sampleAbs]);
  fs.rmSync(project.root, { recursive: true, force: true });
});

test('TypeScript adapter rejects non-classic API modules and reports the detected version', async () => {
  const project = makeProject();
  const result = await runTsChecker(
    {
      root: project.root,
      tsconfig: 'tsconfig.json',
      files: [project.sample],
      allowDependencies: ['typescript'],
      loadModule: async () => ({ version: '7.1.2' }),
    },
  );
  assert.equal(result.status, 'unavailable');
  assert.equal(result.reason, 'compiler-api-incompatible');
  assert.deepEqual(result.compiler, { name: 'typescript', version: '7.1.2', classicApi: false });
  assert.equal(result.dependency.allowed, true);
  fs.rmSync(project.root, { recursive: true, force: true });
});

test('TypeScript adapter classifies dependency loading failures and tsconfig problems', async () => {
  const project = makeProject();
  const base = {
    root: project.root,
    tsconfig: 'tsconfig.json',
    files: [project.sample],
    allowDependencies: ['typescript'],
  };
  const notFound = await runTsChecker({
    ...base,
    loadModule: async () => {
      throw Object.assign(new Error('missing'), { code: 'ERR_MODULE_NOT_FOUND' });
    },
  });
  assert.equal(notFound.reason, 'dependency-not-found');

  const loadFailed = await runTsChecker({
    ...base,
    loadModule: async () => {
      throw new Error('boom');
    },
  });
  assert.equal(loadFailed.reason, 'dependency-load-failed');

  const fake = makeFakeTypeScript(project.sampleAbs, {
    configError: { code: 508, category: 1, messageText: 'Cannot read file.' },
  });
  const configError = await runTsChecker({ ...base, loadModule: async () => fake.ts });
  assert.equal(configError.status, 'unavailable');
  assert.equal(configError.reason, 'tsconfig-read-failed');
  assert.equal(configError.snapshot.configDiagnostics.length, 1);
  assert.equal(configError.coverage.diagnostics, 1);

  const missingRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-ts-no-tsconfig-'));
  const missingTsconfig = await runTsChecker({
    root: missingRoot,
    files: ['x.ts'],
    allowDependencies: ['typescript'],
    loadModule: async () => fake.ts,
  });
  assert.equal(missingTsconfig.reason, 'tsconfig-not-found');

  const outsideTsconfig = await runTsChecker({
    root: project.root,
    tsconfig: '../outside.json',
    files: [project.sample],
    allowDependencies: ['typescript'],
    loadModule: async () => fake.ts,
  });
  assert.equal(outsideTsconfig.reason, 'tsconfig-outside-root');
  fs.rmSync(missingRoot, { recursive: true, force: true });
  fs.rmSync(project.root, { recursive: true, force: true });
});

test('TypeScript adapter reports partial results for config parse errors and missing/outside files', async () => {
  const project = makeProject();
  const fake = makeFakeTypeScript(project.sampleAbs, {
    parseErrors: [{ code: 18003, category: 1, messageText: 'No inputs were found in config file.' }],
  });
  const partialConfig = await runTsChecker({
    root: project.root,
    tsconfig: 'tsconfig.json',
    files: [project.sample],
    allowDependencies: ['typescript'],
    loadModule: async () => fake.ts,
  });
  assert.equal(partialConfig.status, 'partial');
  assert.equal(partialConfig.snapshot.configDiagnostics.length, 1);
  assert.equal(partialConfig.coverage.complete, false);
  assert.ok(partialConfig.limitations.some((line) => line.includes('tsconfig')));

  const missingFile = await runTsChecker({
    root: project.root,
    tsconfig: 'tsconfig.json',
    files: ['src/missing.ts', '../outside.ts'],
    allowDependencies: ['typescript'],
    loadModule: async () => fake.ts,
  });
  assert.equal(missingFile.status, 'partial');
  assert.equal(missingFile.files.length, 2);
  assert.equal(missingFile.files[0].reason, 'file-not-found');
  assert.equal(missingFile.files[1].reason, 'path-outside-root');
  assert.equal(missingFile.coverage.coveredFiles, 0);
  assert.equal(missingFile.coverage.complete, false);
  fs.rmSync(project.root, { recursive: true, force: true });
});

test('ts-checker CLI rejects usage errors and emits JSON unavailable report without permission', () => {
  const project = makeProject();
  const cli = path.resolve(import.meta.dirname, '../bin/ts-checker.ts');
  const help = execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.match(help, /--allow-dependency/);

  assert.throws(
    () => execFileSync(process.execPath, [cli, '--root', project.root], { encoding: 'utf8', stdio: 'pipe' }),
    (error: { status?: number; stderr?: string }) => error.status === 1 && String(error.stderr).includes('--file'),
  );
  assert.throws(
    () => execFileSync(process.execPath, [cli, '--bogus'], { encoding: 'utf8', stdio: 'pipe' }),
    (error: { status?: number }) => error.status === 1,
  );
  assert.throws(
    () =>
      execFileSync(process.execPath, [cli, '--root', project.root, '--file', project.sample, '--allow-dependency', 'other'], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    (error: { status?: number }) => error.status === 1,
  );

  const output = execFileSync(
    process.execPath,
    [cli, '--root', project.root, '--file', project.sample],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(output);
  assert.equal(parsed.status, 'unavailable');
  assert.equal(parsed.reason, 'dependency-not-allowed');
  fs.rmSync(project.root, { recursive: true, force: true });
});

test('ts-checker CLI reports an incompatible compiler module path as JSON', () => {
  const project = makeProject();
  const cli = path.resolve(import.meta.dirname, '../bin/ts-checker.ts');
  const fakeModule = path.join(project.root, 'fake-ts.mjs');
  fs.writeFileSync(fakeModule, "export const version = '7.1.2';\n");
  const output = execFileSync(
    process.execPath,
    [
      cli,
      '--root',
      project.root,
      '--file',
      project.sample,
      '--allow-dependency',
      'typescript',
      '--compiler-module',
      'fake-ts.mjs',
    ],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(output);
  assert.equal(parsed.status, 'unavailable');
  assert.equal(parsed.reason, 'compiler-api-incompatible');
  assert.equal(parsed.compiler.version, '7.1.2');
  fs.rmSync(project.root, { recursive: true, force: true });
});

const realTs = process.env.SCHNEE_TEST_TS_MODULE;
if (realTs) {
  test('TypeScript adapter works with a real classic Compiler API module', async () => {
    const project = makeProject();
    const result = await runTsChecker({
      root: project.root,
      tsconfig: 'tsconfig.json',
      files: [project.sample],
      allowDependencies: ['typescript'],
      compilerModule: realTs,
    });
    assert.equal(result.status, 'complete', JSON.stringify(result));
    assert.equal(result.compiler.classicApi, true);
    assert.match(result.compiler.version, /^5\.|^6\./);
    const file = result.files[0];
    assert.ok(file.symbols.some((s) => s.name === 'missing' && s.resolution === 'unresolved'));
    assert.ok(file.symbols.some((s) => s.name === 'double' && s.declaration && s.typeStatus === 'resolved'));
    assert.ok(file.diagnostics.length >= 2);
    fs.rmSync(project.root, { recursive: true, force: true });
  });
}
