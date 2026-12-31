import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { renderIr, validateMermaidDiagram } from '../src/ir-render.ts';
import { runTsChecker } from '../src/ts-checker-adapter.ts';
import { validateIr } from '../src/ir-validator.ts';

function span(filePath = 'src/a.ts') {
  return {
    path: filePath,
    startOffset: 0,
    endOffset: 1,
    startLine: 0,
    startCharacter: 0,
    endLine: 0,
    endCharacter: 1,
  };
}

function makeP0(steps = 1) {
  const stepRecords = Array.from({ length: steps }, (_, index) => ({
    id: `ST${index + 1}`,
    sourceSpan: span(),
    operation: `operation ${index + 1}`,
    before: 'a',
    after: 'b',
    outcome: 'observed',
    evidenceIds: ['EV1'],
  }));
  return {
    snapshots: [
      {
        id: 'S1',
        baseRef: 'main',
        headRef: 'HEAD',
        SHA: 'a'.repeat(40),
        mergeBase: ['a'.repeat(40)],
        comparisonMode: 'branch',
        completeness: 'complete',
      },
    ],
    evidences: [
      {
        id: 'EV1',
        kind: 'static',
        locator: 'src/a.ts:1',
        snapshotId: 'S1',
        confidence: 'high',
        limitation: 'none',
      },
    ],
    claims: [{ id: 'C1', assertion: 'claim <script>alert("x")</script>', evidenceIds: ['EV1'], status: 'confirmed' }],
    coverages: [
      { requestedUnits: steps, coveredUnits: steps, excludedUnits: [], pendingIds: [], complete: true },
    ],
    steps: stepRecords,
    scenarios: [{ id: 'SC1', title: 'normal', input: { x: 1 }, assumptions: ['clean'] }],
    docEvidences: [
      {
        id: 'D1',
        provider: 'MDN',
        officialUrl: 'https://developer.mozilla.org/',
        title: 'Array',
        section: 'map',
        product: 'JavaScript',
        requestedVersion: '2026',
        actualDocVersion: '2026',
        matching: 'exact',
        retrievedAt: '2026-12-31',
        applicability: 'exact',
        claimIds: ['C1'],
      },
    ],
  };
}

function makeP1() {
  return {
    schemaVersion: 1,
    snapshots: [
      {
        ...makeP0().snapshots[0],
        capturedAt: '2026-12-31T00:00:00Z',
        fileHashes: [{ path: 'src/a.ts', hash: 'sha256:abc' }],
        environmentId: 'env1',
      },
    ],
    evidences: [{ ...makeP0().evidences[0], verification: 'static-read' }],
    changes: [
      {
        id: 'CH1',
        status: 'modify',
        oldPath: 'src/a.ts',
        newPath: 'src/a.ts',
        oldSpan: span(),
        newSpan: span(),
        exactLines: [{ oldLine: 1, newLine: 1 }],
        reasonEvidenceIds: ['EV1'],
        impactIds: ['CU1'],
      },
    ],
    codeUnits: [
      { id: 'CU1', span: span(), exactText: 'const a = 1;', kind: 'statement', parentId: null, evidenceIds: ['EV1'] },
      { id: 'CU2', span: span(), exactText: 'const b = 2;', kind: 'statement', parentId: null, evidenceIds: ['EV1'] },
    ],
    edges: [{ from: 'CU1', to: 'CU2', relation: 'read', evidenceIds: ['EV1'], resolution: 'confirmed' }],
    scenarios: [
      { ...makeP0().scenarios[0], initialState: { x: 0 }, branchRef: 'main', environmentId: 'env1' },
    ],
    steps: [
      {
        ...makeP0().steps[0],
        scenarioId: 'SC1',
        predecessorIds: [],
        index: 0,
        iterationPath: [],
        frameId: 'F1',
        input: { x: 1 },
        output: { x: 2 },
        condition: 'true',
        result: 'ok',
        effects: [],
      },
    ],
    values: [
      {
        logicalId: 'V1',
        type: { kind: 'runtime', text: 'number' },
        preview: '1',
        origin: 'ST1',
        refId: null,
        mutation: false,
        truncated: false,
      },
    ],
    claims: [{ ...makeP0().claims[0], scope: 'src/a.ts', applicability: 'exact' }],
    coverages: makeP0().coverages,
    issues: [
      {
        id: 'ISS1',
        symptom: 'wrong value',
        firstDivergenceStep: 'ST1',
        directCause: 'off by one',
        rootCauseHypotheses: ['boundary'],
        contributors: ['fixture'],
        trigger: 'input=1',
        impact: 'display',
        severity: 'high',
        confidence: 'medium',
        regressionTestIds: ['T1'],
      },
    ],
    docEvidences: makeP0().docEvidences,
  };
}

function makeFakeTs(fileNames: string[] = []): Record<string, unknown> {
  return {
    version: '5.9.3',
    SyntaxKind: {},
    TypeFlags: { Any: 1 },
    sys: { readFile: (file: string) => fs.readFileSync(file, 'utf8') },
    readConfigFile: () => ({ config: { compilerOptions: {} } }),
    parseJsonConfigFileContent: () => ({ options: {}, fileNames, errors: [] }),
    createCompilerHost: () => ({}),
    createProgram: () => ({ getSourceFiles: () => [] }),
    getPreEmitDiagnostics: () => [],
    forEachChild: () => undefined,
    isIdentifier: () => false,
    flattenDiagnosticMessageText: (text: unknown) => String(text),
  };
}

test('security fixture rejects path traversal, absolute paths, symlink escapes, and untrusted tsconfig', async () => {
  const p1 = makeP1();
  p1.changes[0].oldPath = '../outside.ts';
  p1.snapshots[0].fileHashes[0].path = '/etc/passwd';
  const validated = validateIr(p1);
  assert.equal(validated.valid, false);
  assert.ok(validated.issues.some((issue) => issue.code === 'path'));

  p1.changes[0].oldPath = 'C:evil.ts';
  const driveRelative = validateIr(p1);
  assert.equal(driveRelative.valid, false);
  assert.ok(driveRelative.issues.some((issue) => issue.code === 'path'));
  const schema = JSON.parse(
    fs.readFileSync(path.resolve(import.meta.dirname, '../schema/ir-v1.schema.json'), 'utf8'),
  );
  const safePathPattern = new RegExp(schema.$defs.safePath.pattern);
  assert.equal(safePathPattern.test('C:evil.ts'), false);
  assert.equal(safePathPattern.test('C:\\evil.ts'), false);
  assert.equal(safePathPattern.test('src/a.ts'), true);
  assert.ok(Array.isArray(schema.$defs.change.properties.oldPath.anyOf));
  assert.ok(Array.isArray(schema.$defs.change.properties.newPath.anyOf));

  const p0 = makeP0();
  p0.steps[0].sourceSpan.path = '../secret.ts';
  const badSpan = validateIr(p0);
  assert.equal(badSpan.valid, false);
  assert.ok(badSpan.issues.some((issue) => issue.code === 'span'));
  p0.steps[0].sourceSpan.path = 'C:\\evil.ts';
  const driveSpan = validateIr(p0);
  assert.equal(driveSpan.valid, false);
  assert.ok(driveSpan.issues.some((issue) => issue.code === 'span'));

  const rawRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-security-root-'));
  const rawOutside = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-security-outside-'));
  const root = fs.realpathSync(rawRoot);
  const outside = fs.realpathSync(rawOutside);
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: {} }));
  fs.writeFileSync(path.join(outside, 'secret.ts'), 'export const secret = 1;\n');
  fs.symlinkSync(path.join(outside, 'secret.ts'), path.join(root, 'leak.ts'));
  const tsconfigLink = path.join(root, 'tsconfig-link.json');
  fs.writeFileSync(path.join(root, 'real-tsconfig.json'), JSON.stringify({ compilerOptions: {} }));
  fs.symlinkSync(path.join(root, 'real-tsconfig.json'), tsconfigLink);
  const symlinkResult = await runTsChecker({
    root,
    tsconfig: 'tsconfig.json',
    files: ['leak.ts'],
    allowDependencies: ['typescript'],
    loadModule: async () => makeFakeTs(),
  });
  assert.equal(symlinkResult.status, 'partial');
  assert.equal(symlinkResult.files[0].reason, 'path-outside-root');

  const validTsconfigSymlink = await runTsChecker({
    root,
    tsconfig: 'tsconfig-link.json',
    files: [],
    allowDependencies: ['typescript'],
    loadModule: async () => makeFakeTs(),
  });
  assert.equal(validTsconfigSymlink.status, 'complete', JSON.stringify(validTsconfigSymlink.issues));
  assert.equal(validTsconfigSymlink.snapshot.tsconfig, 'real-tsconfig.json');

  let seenRoots: string[] = [];
  let sysProbe: string | undefined = 'not-called';
  const confined = makeFakeTs();
  confined.parseJsonConfigFileContent = (_config: unknown, sys: { readFile: (p: string) => string | undefined }, base: string) => {
    sysProbe = sys.readFile(path.join(outside, 'secret.ts'));
    return { options: {}, fileNames: [path.join(outside, 'secret.ts'), path.join(base, 'local.ts')], errors: [] };
  };
  confined.createProgram = (roots: unknown) => {
    seenRoots = roots as string[];
    return { getSourceFiles: () => [] };
  };
  fs.writeFileSync(path.join(root, 'local.ts'), 'export const local = 1;\n');
  const confinedResult = await runTsChecker({
    root,
    tsconfig: 'tsconfig.json',
    files: [],
    allowDependencies: ['typescript'],
    loadModule: async () => confined,
  });
  assert.equal(sysProbe, undefined);
  assert.equal(confinedResult.status, 'partial');
  assert.ok(confinedResult.limitations.some((line) => line.includes('root 外')));
  assert.ok(!seenRoots.includes(path.join(outside, 'secret.ts')));
  assert.ok(seenRoots.includes(path.join(root, 'local.ts')));

  const outsideLinkRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-security-tsconfig-'));
  const outsideLink = path.join(fs.realpathSync(outsideLinkRoot), 'outside-tsconfig.json');
  fs.writeFileSync(outsideLink, JSON.stringify({ compilerOptions: {} }));
  const rootWithLink = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-security-root2-')));
  fs.symlinkSync(outsideLink, path.join(rootWithLink, 'tsconfig.json'));
  const tsconfigResult = await runTsChecker({
    root: rootWithLink,
    tsconfig: 'tsconfig.json',
    files: [],
    allowDependencies: ['typescript'],
    loadModule: async () => makeFakeTs(),
  });
  assert.equal(tsconfigResult.reason, 'tsconfig-outside-root');
  fs.rmSync(rawRoot, { recursive: true, force: true });
  fs.rmSync(rawOutside, { recursive: true, force: true });
  fs.rmSync(outsideLinkRoot, { recursive: true, force: true });
  fs.rmSync(rootWithLink, { recursive: true, force: true });
});

test('security fixture escapes Markdown HTML and keeps Mermaid labels valid', () => {
  const p0 = makeP0();
  p0.claims[0].assertion = '![x](https://evil.example/p.png) [click](javascript:alert(1)) `code` <script>alert("x")</script>';
  p0.steps[0].operation = 'read#;"]; click N_ST1 "javascript:alert(1)';
  const markdown = renderIr(p0, { format: 'markdown' });
  assert.equal(markdown.status, 'complete', JSON.stringify(markdown.issues));
  assert.ok(markdown.output.includes('&lt;script&gt;alert'));
  assert.ok(!markdown.output.includes('<script>alert("x")</script>'));
  assert.ok(markdown.output.includes('\\[click\\]\\(javascript:alert\\(1\\)\\)'));
  assert.ok(markdown.output.includes('\\!\\[x\\]\\(https://evil.example/p.png\\)'));
  assert.ok(!markdown.output.includes('[click](javascript:'));
  assert.ok(!markdown.output.includes('![x](https://'));

  const mermaid = renderIr(p0, { format: 'mermaid' });
  assert.equal(mermaid.status, 'complete', JSON.stringify(mermaid.issues));
  const validated = validateMermaidDiagram(mermaid.output.trim());
  assert.equal(validated.valid, true, JSON.stringify(validated.issues));
  assert.ok(!mermaid.output.includes('read"]; click'));
  assert.ok(!mermaid.output.includes('#;'));
  assert.equal(validateMermaidDiagram('flowchart TB\n  N_1["bad#;label"]').valid, false);
  assert.equal(validateMermaidDiagram('flowchart LR\n  N_1["ok"]').valid, false);
});

test('timeout returns deterministic invalid or partial degradation', async () => {
  const timeoutValidation = validateIr(makeP0(), { timeoutMs: 0 });
  assert.equal(timeoutValidation.valid, false);
  assert.ok(timeoutValidation.issues.some((issue) => issue.code === 'limit-timeout'));

  const timeoutRender = renderIr(makeP0(), { timeoutMs: 0 });
  assert.equal(timeoutRender.status, 'invalid');
  assert.ok(timeoutRender.issues.some((issue) => issue.code === 'limit-timeout'));

  const nanTimeout = validateIr(makeP0(), { timeoutMs: Number.NaN });
  assert.equal(nanTimeout.valid, false);
  assert.ok(nanTimeout.issues.some((issue) => issue.code === 'invalid-option'));

  let renderCalls = 0;
  const renderAfterValidation = renderIr(makeP0(), {
    timeoutMs: 1000,
    now: () => {
      renderCalls += 1;
      return renderCalls <= 16 ? 0 : 100_000;
    },
  });
  assert.equal(renderAfterValidation.status, 'invalid');
  assert.ok(renderAfterValidation.issues.some((issue) => issue.code === 'limit-timeout'));

  const rawRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-timeout-'));
  const root = fs.realpathSync(rawRoot);
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: {} }));
  let loaded = false;
  const timeoutChecker = await runTsChecker({
    root,
    files: [],
    allowDependencies: ['typescript'],
    timeoutMs: 0,
    loadModule: async () => {
      loaded = true;
      return makeFakeTs();
    },
  });
  assert.equal(timeoutChecker.status, 'partial');
  assert.equal(timeoutChecker.reason, 'timeout');
  assert.equal(timeoutChecker.coverage.complete, false);
  assert.equal(loaded, false);
  assert.ok(timeoutChecker.limitations.some((line) => line.includes('timeout')));

  let tick = 0;
  const clocked = await runTsChecker({
    root,
    files: [],
    allowDependencies: ['typescript'],
    timeoutMs: 50,
    now: () => {
      tick += 40;
      return tick;
    },
    loadModule: async () => makeFakeTs(),
  });
  assert.equal(clocked.reason, 'timeout');

  fs.writeFileSync(path.join(root, 'a.ts'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(root, 'b.ts'), 'export const b = 2;\n');
  const fake = makeFakeTs();
  fake.createProgram = (roots: string[]) => ({
    getSourceFiles: () => roots.map((fileName) => ({ fileName })),
    getTypeChecker: () => ({}),
  });
  let fileClockCalls = 0;
  const partialByFiles = await runTsChecker({
    root,
    files: ['a.ts', 'b.ts'],
    allowDependencies: ['typescript'],
    timeoutMs: 50,
    now: () => {
      fileClockCalls += 1;
      return fileClockCalls <= 5 ? 0 : 100;
    },
    loadModule: async () => fake,
  });
  assert.equal(partialByFiles.status, 'partial');
  assert.equal(partialByFiles.reason, 'timeout');
  assert.equal(partialByFiles.files.length, 1);
  assert.equal(partialByFiles.files[0].path, 'a.ts');
  assert.equal(partialByFiles.coverage.coveredFiles, 1);
  assert.equal(partialByFiles.coverage.complete, false);

  const cli = path.resolve(import.meta.dirname, '../bin/ts-checker.ts');
  const cliTimeout = spawnSync(
    process.execPath,
    [cli, '--root', root, '--file', 'a.ts', '--allow-dependency', 'typescript', '--timeout-ms', '0'],
    { encoding: 'utf8' },
  );
  assert.equal(cliTimeout.status, 0, cliTimeout.stderr);
  const parsedCli = JSON.parse(cliTimeout.stdout);
  assert.equal(parsedCli.status, 'partial');
  assert.equal(parsedCli.reason, 'timeout');
  assert.equal(parsedCli.coverage.complete, false);
  fs.rmSync(rawRoot, { recursive: true, force: true });
});

test('performance fixtures respect limits, chunking, and byte budgets without writes or stale cache', async () => {
  const steps = 500;
  const p0 = makeP0(steps);
  const started = performance.now();
  const validated = validateIr(p0);
  const elapsed = performance.now() - started;
  assert.equal(validated.valid, true, JSON.stringify(validated.issues));
  assert.equal(validated.stats.steps, steps);
  assert.ok(elapsed < 5000, `validation took ${elapsed}ms`);

  const cwdBefore = fs.readdirSync(process.cwd()).sort();
  const rendered = renderIr(p0, { chunkSize: 100, chunk: 1 });
  assert.equal(rendered.status, 'partial');
  assert.equal(rendered.manifest.chunkCount, 5);
  assert.equal(rendered.manifest.nextChunk, 2);
  assert.equal(rendered.manifest.chunkStepIds.length, 100);
  assert.ok(rendered.manifest.chunkStepIds.includes('ST1'));
  assert.ok(!rendered.manifest.chunkStepIds.includes('ST101'));

  const capped = renderIr(p0, { chunkSize: 50, chunk: 1, maxBytes: 2000 });
  assert.equal(capped.status, 'partial');
  assert.equal(capped.manifest.truncated, true);
  assert.ok(capped.manifest.remainingStepIds.length > 0);
  assert.ok(Buffer.byteLength(capped.output, 'utf8') <= 2000);

  assert.equal(validateIr(p0, { maxSteps: 100 }).valid, false);
  assert.ok(validateIr(p0, { maxSteps: 100 }).issues.some((issue) => issue.code === 'limit-steps'));
  assert.equal(validateIr(p0, { maxBytes: 100 }).valid, false);
  assert.equal(validateIr(p0, { maxDepth: 1 }).valid, false);

  const before = renderIr(p0, { format: 'ascii' });
  const changed = makeP0();
  changed.claims[0].assertion = 'changed claim';
  const after = renderIr(changed, { format: 'ascii' });
  assert.ok(before.output.includes('claim <script>'));
  assert.ok(after.output.includes('changed claim'));
  assert.ok(!after.output.includes('claim <script>'));

  let deep: unknown = 1;
  for (let i = 0; i < 20_000; i += 1) deep = { a: deep };
  const deepResult = validateIr(deep, { maxDepth: 10 });
  assert.equal(deepResult.valid, false);
  assert.ok(deepResult.issues.some((issue) => issue.code === 'limit-depth'));

  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-cache-check-'));
  const realCacheRoot = fs.realpathSync(cacheRoot);
  fs.writeFileSync(path.join(realCacheRoot, 'tsconfig.json'), JSON.stringify({ compilerOptions: {} }));
  fs.writeFileSync(path.join(realCacheRoot, 'a.ts'), 'one');
  const makeReadingFake = () => {
    const fake = makeFakeTs();
    fake.parseJsonConfigFileContent = () => ({
      options: {},
      fileNames: [path.join(realCacheRoot, 'a.ts')],
      errors: [],
    });
    const sourceFile = {
      fileName: path.join(realCacheRoot, 'a.ts'),
      getLineAndCharacterOfPosition: () => ({ line: 0, character: 0 }),
    };
    fake.createProgram = () => ({
      getSourceFiles: () => [sourceFile],
      getTypeChecker: () => ({}),
    });
    fake.getPreEmitDiagnostics = () => [
      {
        code: 1,
        category: 1,
        messageText: fs.readFileSync(path.join(realCacheRoot, 'a.ts'), 'utf8'),
        start: 0,
        length: 1,
        file: sourceFile,
      },
    ];
    return fake;
  };
  const entriesBefore = fs.readdirSync(realCacheRoot).sort();
  const firstCheck = await runTsChecker({
    root: realCacheRoot,
    files: ['a.ts'],
    allowDependencies: ['typescript'],
    loadModule: async () => makeReadingFake(),
  });
  assert.equal(firstCheck.files[0].diagnostics[0].message, 'one');
  fs.writeFileSync(path.join(realCacheRoot, 'a.ts'), 'two');
  const secondCheck = await runTsChecker({
    root: realCacheRoot,
    files: ['a.ts'],
    allowDependencies: ['typescript'],
    loadModule: async () => makeReadingFake(),
  });
  assert.equal(secondCheck.files[0].diagnostics[0].message, 'two');
  assert.deepEqual(fs.readdirSync(realCacheRoot).sort(), entriesBefore);
  fs.rmSync(cacheRoot, { recursive: true, force: true });
  assert.deepEqual(fs.readdirSync(process.cwd()).sort(), cwdBefore);
});

test('validator enforces P1 excludedUnits reason and CLI timeout option', () => {
  const p1 = makeP1();
  p1.coverages[0].excludedUnits = [{ unit: 'ST2' }];
  const missingReason = validateIr(p1);
  assert.equal(missingReason.valid, false);
  assert.ok(missingReason.issues.some((issue) => issue.code === 'required'));

  p1.coverages[0].excludedUnits = [{ unit: 'ST2', reason: 'not requested' }];
  const withReason = validateIr(p1);
  assert.equal(withReason.valid, true, JSON.stringify(withReason.issues));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-cli-timeout-'));
  const file = path.join(dir, 'p0.json');
  fs.writeFileSync(file, JSON.stringify(makeP0()));
  const cli = path.resolve(import.meta.dirname, '../bin/ir.ts');
  const proc = spawnSync(process.execPath, [cli, 'validate', file, '--timeout-ms', '0', '--json'], { encoding: 'utf8' });
  assert.equal(proc.status, 1, proc.stderr);
  const parsed = JSON.parse(proc.stdout);
  assert.equal(parsed.valid, false);
  assert.ok(parsed.issues.some((issue: { code: string }) => issue.code === 'limit-timeout'));
  fs.rmSync(dir, { recursive: true, force: true });
});
