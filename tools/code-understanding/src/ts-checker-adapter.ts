// Optional TypeScript Compiler API checker adapter.
// No TypeScript dependency is loaded unless the caller explicitly allows `typescript`.
// The adapter never emits, executes target code, installs packages, or writes files.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export type CheckerStatus = 'complete' | 'partial' | 'unavailable';

export interface SourceSpan {
  path: string;
  startOffset: number;
  endOffset: number;
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
}

export interface SymbolOccurrence {
  name: string;
  symbolKind: string;
  declaration: boolean;
  resolution: 'resolved' | 'unresolved';
  type: string;
  typeStatus: 'resolved' | 'unknown';
  sourceSpan: SourceSpan;
  reason?: string;
}

export interface CheckerDiagnostic {
  code: number;
  category: string;
  message: string;
  sourceSpan?: SourceSpan;
}

export interface FileResult {
  path: string;
  status: 'complete' | 'unavailable' | 'error';
  symbols: SymbolOccurrence[];
  diagnostics: CheckerDiagnostic[];
  reason?: string;
}

export interface CheckerResult {
  status: CheckerStatus;
  reason?: string;
  compiler: { name: 'typescript'; version: string; classicApi: boolean };
  dependency: { name: 'typescript'; allowed: boolean };
  snapshot: {
    tsconfig: string;
    fileCount: number;
    configDiagnostics: CheckerDiagnostic[];
  };
  files: FileResult[];
  coverage: {
    requestedFiles: number;
    coveredFiles: number;
    unresolvedSymbols: number;
    unknownTypes: number;
    diagnostics: number;
    complete: boolean;
  };
  limitations: string[];
}

export interface CheckerOptions {
  root: string;
  tsconfig?: string;
  files: string[];
  allowDependencies: string[];
  compilerModule?: string;
  loadModule?: (modulePath: string | undefined, root: string) => Promise<unknown>;
  timeoutMs?: number;
  now?: () => number;
}

const REQUIRED_FUNCTIONS = [
  'createCompilerHost',
  'createProgram',
  'getPreEmitDiagnostics',
  'readConfigFile',
  'parseJsonConfigFileContent',
  'forEachChild',
  'isIdentifier',
  'flattenDiagnosticMessageText',
] as const;

const REQUIRED_OBJECTS = ['sys', 'SyntaxKind', 'TypeFlags'] as const;

const CATEGORY_NAMES = ['warning', 'error', 'suggestion', 'message'];

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function relativePath(root: string, target: string): string {
  return toPosix(path.relative(root, target));
}

function isInsideRoot(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

function canonicalExistingPath(root: string, candidate: string): string | null {
  const abs = path.resolve(root, candidate);
  try {
    const real = fs.realpathSync(abs);
    return isInsideRoot(root, real) ? real : null;
  } catch {
    return null;
  }
}

function isAllowedReadPath(root: string, candidate: unknown): candidate is string {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  const abs = path.resolve(candidate);
  if (!isInsideRoot(root, abs)) return false;
  try {
    const real = fs.realpathSync(abs);
    return isInsideRoot(root, real);
  } catch {
    return false;
  }
}

function rootBoundSys(root: string, sys: Record<string, unknown>): Record<string, unknown> {
  const wrapped: Record<string, unknown> = { ...sys };
  const readFile = sys.readFile;
  if (typeof readFile === 'function') {
    wrapped.readFile = (file: unknown, encoding?: unknown) => {
      if (!isAllowedReadPath(root, file)) return undefined;
      return (readFile as (p: string, e?: unknown) => string | undefined).call(sys, file, encoding);
    };
  }
  const fileExists = sys.fileExists;
  if (typeof fileExists === 'function') {
    wrapped.fileExists = (file: unknown) => isAllowedReadPath(root, file) && Boolean((fileExists as (p: string) => boolean).call(sys, file));
  }
  const directoryExists = sys.directoryExists;
  if (typeof directoryExists === 'function') {
    wrapped.directoryExists = (dir: unknown) => isAllowedReadPath(root, dir) && Boolean((directoryExists as (p: string) => boolean).call(sys, dir));
  }
  const readDirectory = sys.readDirectory;
  if (typeof readDirectory === 'function') {
    wrapped.readDirectory = (dir: unknown, ...rest: unknown[]) => {
      if (!isAllowedReadPath(root, dir)) return [];
      return (readDirectory as (...args: unknown[]) => string[]).call(sys, dir, ...rest);
    };
  }
  const realpath = sys.realpath;
  if (typeof realpath === 'function') {
    wrapped.realpath = (file: unknown) => {
      if (!isAllowedReadPath(root, file)) return file;
      return (realpath as (p: string) => string).call(sys, file);
    };
  }
  return wrapped;
}

function restrictCompilerHost(root: string, host: unknown): unknown {
  if (host === null || typeof host !== 'object') return host;
  const record = host as Record<string, unknown>;
  const wrap = (name: string, denied: (...args: unknown[]) => unknown): void => {
    const original = record[name];
    if (typeof original !== 'function') return;
    record[name] = (...args: unknown[]) => {
      const p = args[0];
      if (!isAllowedReadPath(root, p)) return denied(...args);
      return (original as (...a: unknown[]) => unknown).apply(record, args);
    };
  };
  wrap('getSourceFile', () => undefined);
  wrap('readFile', () => undefined);
  wrap('fileExists', () => false);
  wrap('directoryExists', () => false);
  wrap('readDirectory', () => []);
  wrap('realpath', (file) => file);
  return host;
}

function emptyCoverage(requestedFiles: number): CheckerResult['coverage'] {
  return {
    requestedFiles,
    coveredFiles: 0,
    unresolvedSymbols: 0,
    unknownTypes: 0,
    diagnostics: 0,
    complete: false,
  };
}

function unavailableResult(
  reason: string,
  requestedFiles: number,
  opts: { allowed?: boolean; version?: string; classicApi?: boolean; tsconfig?: string; limitations?: string[] },
): CheckerResult {
  return {
    status: 'unavailable',
    reason,
    compiler: {
      name: 'typescript',
      version: opts.version ?? 'unknown',
      classicApi: opts.classicApi ?? false,
    },
    dependency: { name: 'typescript', allowed: opts.allowed ?? false },
    snapshot: {
      tsconfig: opts.tsconfig ?? 'tsconfig.json',
      fileCount: 0,
      configDiagnostics: [],
    },
    files: [],
    coverage: emptyCoverage(requestedFiles),
    limitations: opts.limitations ?? [],
  };
}

function timeoutPartialResult(
  requestedFiles: number,
  timeoutMs: number,
  opts: {
    version?: string;
    classicApi?: boolean;
    tsconfig?: string;
    files?: FileResult[];
    fileCount?: number;
    configDiagnostics?: CheckerDiagnostic[];
  } = {},
): CheckerResult {
  const files = opts.files ?? [];
  const symbols = files.flatMap((file) => file.symbols);
  const diagnostics = files.flatMap((file) => file.diagnostics);
  const configDiagnostics = opts.configDiagnostics ?? [];
  const coveredFiles = files.filter((file) => file.status === 'complete').length;
  return {
    status: 'partial',
    reason: 'timeout',
    compiler: {
      name: 'typescript',
      version: opts.version ?? 'unknown',
      classicApi: opts.classicApi ?? false,
    },
    dependency: { name: 'typescript', allowed: true },
    snapshot: {
      tsconfig: opts.tsconfig ?? 'tsconfig.json',
      fileCount: opts.fileCount ?? 0,
      configDiagnostics,
    },
    files,
    coverage: {
      requestedFiles,
      coveredFiles,
      unresolvedSymbols: symbols.filter((symbol) => symbol.resolution === 'unresolved').length,
      unknownTypes: symbols.filter((symbol) => symbol.typeStatus === 'unknown').length,
      diagnostics: diagnostics.length + configDiagnostics.length,
      complete: false,
    },
    limitations: [`timeout: ${timeoutMs}ms の上限に達したため部分結果を返しました`],
  };
}

function unwrapModule(imported: unknown): Record<string, unknown> {
  if (imported && typeof imported === 'object') {
    const mod = imported as Record<string, unknown>;
    if (typeof mod.createProgram === 'function' || typeof mod.version === 'string') return mod;
    if (mod.default && typeof mod.default === 'object') return mod.default as Record<string, unknown>;
  }
  return {};
}

async function defaultLoadModule(modulePath: string | undefined, root: string): Promise<unknown> {
  let target = modulePath;
  if (target) {
    target = path.resolve(root, target);
  } else {
    const requireFromRoot = createRequire(path.join(root, 'package.json'));
    target = requireFromRoot.resolve('typescript');
  }
  return import(pathToFileURL(target).href);
}

function hasClassicApi(ts: Record<string, unknown>): boolean {
  for (const name of REQUIRED_FUNCTIONS) {
    if (typeof ts[name] !== 'function') return false;
  }
  for (const name of REQUIRED_OBJECTS) {
    if (!ts[name] || typeof ts[name] !== 'object') return false;
  }
  const typeFlags = ts.TypeFlags as Record<string, unknown>;
  if (typeof typeFlags.Any !== 'number') return false;
  return true;
}

function syntaxKindName(ts: Record<string, unknown>, kind: unknown): string {
  const syntaxKind = ts.SyntaxKind as Record<string, unknown> | undefined;
  if (syntaxKind && typeof kind === 'number' && typeof syntaxKind[kind] === 'string') {
    return syntaxKind[kind] as string;
  }
  return typeof kind === 'number' ? `kind:${kind}` : 'unknown';
}

function diagnosticText(ts: Record<string, unknown>, diagnostic: Record<string, unknown>): string {
  const raw = diagnostic.messageText;
  if (typeof raw === 'string') return raw;
  const flatten = ts.flattenDiagnosticMessageText as ((text: unknown, newline: string) => string) | undefined;
  if (typeof flatten === 'function') {
    try {
      return String(flatten(raw, '\n'));
    } catch {
      return 'unknown diagnostic message';
    }
  }
  return 'unknown diagnostic message';
}

function spanFromPosition(
  relPath: string,
  sourceFile: Record<string, unknown>,
  start: number,
  end: number,
): SourceSpan | undefined {
  const getLine = sourceFile.getLineAndCharacterOfPosition as
    | ((position: number) => { line: number; character: number })
    | undefined;
  if (typeof getLine !== 'function') return undefined;
  try {
    const a = getLine.call(sourceFile, start);
    const b = getLine.call(sourceFile, end);
    return {
      path: relPath,
      startOffset: start,
      endOffset: end,
      startLine: a.line,
      startCharacter: a.character,
      endLine: b.line,
      endCharacter: b.character,
    };
  } catch {
    return undefined;
  }
}

function nodeSpanInFile(
  relPath: string,
  sourceFile: Record<string, unknown>,
  node: Record<string, unknown>,
): SourceSpan | undefined {
  const getStart = node.getStart as ((sf: unknown) => number) | undefined;
  const getEnd = node.getEnd as (() => number) | undefined;
  if (typeof getStart !== 'function' || typeof getEnd !== 'function') return undefined;
  try {
    return spanFromPosition(relPath, sourceFile, getStart.call(node, sourceFile), getEnd.call(node));
  } catch {
    return undefined;
  }
}

function mapDiagnostic(
  ts: Record<string, unknown>,
  diagnostic: Record<string, unknown>,
  root: string,
): CheckerDiagnostic {
  let sourceSpan: SourceSpan | undefined;
  const file = diagnostic.file as Record<string, unknown> | undefined;
  const start = diagnostic.start;
  const length = typeof diagnostic.length === 'number' ? diagnostic.length : 0;
  if (file && typeof start === 'number' && typeof file.fileName === 'string') {
    const abs = path.resolve(file.fileName);
    if (isInsideRoot(root, abs)) {
      sourceSpan = spanFromPosition(relativePath(root, abs), file, start, start + length);
    }
  }
  const category = typeof diagnostic.category === 'number' ? CATEGORY_NAMES[diagnostic.category] ?? 'unknown' : 'unknown';
  return {
    code: typeof diagnostic.code === 'number' ? diagnostic.code : 0,
    category,
    message: diagnosticText(ts, diagnostic),
    ...(sourceSpan ? { sourceSpan } : {}),
  };
}

function inspectIdentifier(
  ts: Record<string, unknown>,
  checker: Record<string, unknown>,
  node: Record<string, unknown>,
  sourceFile: Record<string, unknown>,
  root: string,
  relPath: string,
): SymbolOccurrence | null {
  const sourceSpan = nodeSpanInFile(relPath, sourceFile, node);
  if (!sourceSpan) return null;
  const name = typeof node.text === 'string' ? node.text : '';
  if (!name) return null;

  let symbol: Record<string, unknown> | undefined;
  try {
    const getSymbol = checker.getSymbolAtLocation as
      | ((location: unknown) => Record<string, unknown> | undefined)
      | undefined;
    symbol = typeof getSymbol === 'function' ? getSymbol.call(checker, node) : undefined;
  } catch {
    symbol = undefined;
  }

  if (!symbol) {
    return {
      name,
      symbolKind: 'unknown',
      declaration: false,
      resolution: 'unresolved',
      type: 'unknown',
      typeStatus: 'unknown',
      sourceSpan,
      reason: 'symbol-unresolved',
    };
  }

  const declarations = Array.isArray(symbol.declarations) ? (symbol.declarations as Array<Record<string, unknown>>) : [];
  const declaration = declarations.some((decl) => decl && decl.name === node);
  const firstDecl = declarations[0];
  const symbolKind = firstDecl ? syntaxKindName(ts, firstDecl.kind) : 'unknown';

  let typeText = 'unknown';
  let typeStatus: 'resolved' | 'unknown' = 'unknown';
  let reason: string | undefined;
  try {
    const getType = checker.getTypeAtLocation as
      | ((location: unknown) => Record<string, unknown> | undefined)
      | undefined;
    const typeObj = typeof getType === 'function' ? getType.call(checker, node) : undefined;
    const typeFlags = (ts.TypeFlags as Record<string, unknown>).Any as number;
    const isErrorType =
      typeObj && typeof typeObj.flags === 'number' && (typeObj.flags & typeFlags) !== 0 && typeObj.intrinsicName === 'error';
    if (!typeObj) {
      reason = 'type-unavailable';
    } else if (isErrorType) {
      reason = 'type-error';
    } else {
      const typeToString = checker.typeToString as ((type: unknown) => string) | undefined;
      const printed = typeof typeToString === 'function' ? typeToString.call(checker, typeObj) : '';
      if (typeof printed === 'string' && printed.length > 0) {
        typeText = printed;
        typeStatus = 'resolved';
      } else {
        reason = 'type-unavailable';
      }
    }
  } catch {
    reason = 'type-unavailable';
  }

  return {
    name,
    symbolKind,
    declaration,
    resolution: 'resolved',
    type: typeText,
    typeStatus,
    sourceSpan,
    ...(reason ? { reason } : {}),
  };
}

function extractFile(
  ts: Record<string, unknown>,
  program: Record<string, unknown>,
  sourceFile: Record<string, unknown>,
  root: string,
  relPath: string,
): FileResult {
  const symbols: SymbolOccurrence[] = [];
  const diagnostics: CheckerDiagnostic[] = [];

  try {
    const checker = program.getTypeChecker as (() => Record<string, unknown>) | undefined;
    if (typeof checker !== 'function') {
      return { path: relPath, status: 'error', symbols, diagnostics, reason: 'checker-unavailable' };
    }
    const typeChecker = checker.call(program);
    const visit = (node: Record<string, unknown>): void => {
      const isIdentifier = ts.isIdentifier as (n: unknown) => boolean;
      if (isIdentifier.call(ts, node)) {
        const occurrence = inspectIdentifier(ts, typeChecker, node, sourceFile, root, relPath);
        if (occurrence) symbols.push(occurrence);
      }
      const forEachChild = ts.forEachChild as (n: unknown, cb: (child: unknown) => void) => void;
      forEachChild.call(ts, node, (child) => visit(child as Record<string, unknown>));
    };
    visit(sourceFile);

    const getDiagnostics = ts.getPreEmitDiagnostics as
      | ((p: unknown, sf?: unknown) => Array<Record<string, unknown>>)
      | undefined;
    if (typeof getDiagnostics === 'function') {
      const list = getDiagnostics.call(ts, program, sourceFile) ?? [];
      for (const diagnostic of list) diagnostics.push(mapDiagnostic(ts, diagnostic, root));
    }
    return { path: relPath, status: 'complete', symbols, diagnostics };
  } catch {
    return { path: relPath, status: 'error', symbols, diagnostics, reason: 'extraction-failed' };
  }
}

export async function runTsChecker(options: CheckerOptions): Promise<CheckerResult> {
  const requested = Array.isArray(options.files) ? options.files : [];
  const requestedCount = requested.length;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;
  const timedOut = (): boolean => timeoutMs <= 0 || now() >= deadline;
  const allowed = Array.isArray(options.allowDependencies) && options.allowDependencies.includes('typescript');
  const rootInput = path.resolve(options.root);
  if (!allowed) {
    return unavailableResult('dependency-not-allowed', requestedCount, {
      allowed: false,
      limitations: ['typescript を読み込むには --allow-dependency typescript が必要です'],
    });
  }

  let root: string;
  try {
    root = fs.realpathSync(rootInput);
    if (!fs.statSync(root).isDirectory()) {
      return unavailableResult('root-not-directory', requestedCount, { allowed: true });
    }
  } catch {
    return unavailableResult('root-not-found', requestedCount, { allowed: true });
  }

  const tsconfigCandidate = options.tsconfig ?? 'tsconfig.json';
  const tsconfigPath = path.resolve(root, tsconfigCandidate);
  if (!isInsideRoot(root, tsconfigPath)) {
    return unavailableResult('tsconfig-outside-root', requestedCount, {
      allowed: true,
      tsconfig: tsconfigCandidate,
    });
  }
  if (!fs.existsSync(tsconfigPath)) {
    return unavailableResult('tsconfig-not-found', requestedCount, {
      allowed: true,
      tsconfig: tsconfigCandidate,
    });
  }
  const tsconfigRel = relativePath(root, fs.realpathSync(tsconfigPath));
  const tsconfigResolved = fs.realpathSync(tsconfigPath);
  if (!isInsideRoot(root, tsconfigResolved)) {
    return unavailableResult('tsconfig-outside-root', requestedCount, {
      allowed: true,
      tsconfig: tsconfigRel,
    });
  }

  if (timedOut()) {
    return timeoutPartialResult(requestedCount, timeoutMs, { tsconfig: tsconfigRel });
  }

  const loader = options.loadModule ?? defaultLoadModule;
  let imported: unknown;
  try {
    imported = await loader(options.compilerModule, root);
  } catch (error) {
    const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
    const reason = code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND' ? 'dependency-not-found' : 'dependency-load-failed';
    return unavailableResult(reason, requestedCount, {
      allowed: true,
      tsconfig: tsconfigRel,
    });
  }
  const ts = unwrapModule(imported);
  const version = typeof ts.version === 'string' ? ts.version : 'unknown';
  if (!hasClassicApi(ts)) {
    return unavailableResult('compiler-api-incompatible', requestedCount, {
      allowed: true,
      version,
      classicApi: false,
      tsconfig: tsconfigRel,
      limitations: [
        'TypeScript の classic Compiler API (Program/TypeChecker) が必要です。TS 7 系など API が異なる版は未対応です',
      ],
    });
  }

  if (timedOut()) {
    return timeoutPartialResult(requestedCount, timeoutMs, { version, classicApi: true, tsconfig: tsconfigRel });
  }

  const sys = rootBoundSys(root, ts.sys as Record<string, unknown>);
  const readConfigFile = ts.readConfigFile as (
    fileName: string,
    readFile: (fileName: string) => string | undefined,
  ) => { config?: unknown; error?: Record<string, unknown> };
  let configRead: { config?: unknown; error?: Record<string, unknown> };
  try {
    configRead = readConfigFile.call(ts, tsconfigResolved, sys.readFile as (fileName: string) => string | undefined);
  } catch {
    return unavailableResult('tsconfig-read-failed', requestedCount, {
      allowed: true,
      version,
      classicApi: true,
      tsconfig: tsconfigRel,
    });
  }
  if (configRead.error) {
    const result = unavailableResult('tsconfig-read-failed', requestedCount, {
      allowed: true,
      version,
      classicApi: true,
      tsconfig: tsconfigRel,
    });
    result.snapshot.configDiagnostics.push(mapDiagnostic(ts, configRead.error, root));
    result.coverage.diagnostics = 1;
    return result;
  }

  let parsed: { options?: Record<string, unknown>; fileNames?: string[]; errors?: Array<Record<string, unknown>> };
  try {
    const parse = ts.parseJsonConfigFileContent as (...args: unknown[]) => typeof parsed;
    parsed = parse.call(ts, configRead.config ?? {}, sys, path.dirname(tsconfigResolved), undefined, tsconfigResolved);
  } catch {
    return unavailableResult('tsconfig-parse-failed', requestedCount, {
      allowed: true,
      version,
      classicApi: true,
      tsconfig: tsconfigRel,
    });
  }

  const configDiagnostics = (Array.isArray(parsed.errors) ? parsed.errors : []).map((d) => mapDiagnostic(ts, d, root));
  const compilerOptions = parsed.options ?? {};
  const fileNames: string[] = [];
  let excludedConfigFiles = 0;
  for (const f of Array.isArray(parsed.fileNames) ? parsed.fileNames : []) {
    if (typeof f !== 'string' || f.length === 0) continue;
    const canonical = canonicalExistingPath(root, f);
    if (canonical) fileNames.push(canonical);
    else excludedConfigFiles += 1;
  }

  const fileResults: FileResult[] = [];
  const requestedResolved: Array<{ abs: string; rel: string } | null> = [];
  const requestedReasons: string[] = [];
  const rootNames = [...fileNames];
  const rootSet = new Set(rootNames);
  for (const file of requested) {
    if (typeof file !== 'string' || !file.trim()) {
      requestedResolved.push(null);
      requestedReasons.push('invalid-path');
      continue;
    }
    const abs = path.resolve(root, file);
    if (!isInsideRoot(root, abs)) {
      requestedResolved.push(null);
      requestedReasons.push('path-outside-root');
      continue;
    }
    let real = abs;
    try {
      real = fs.realpathSync(abs);
    } catch {
      requestedResolved.push(null);
      requestedReasons.push('file-not-found');
      continue;
    }
    if (!isInsideRoot(root, real)) {
      requestedResolved.push(null);
      requestedReasons.push('path-outside-root');
      continue;
    }
    const resolved = { abs: real, rel: relativePath(root, real) };
    requestedResolved.push(resolved);
    requestedReasons.push('');
    if (!rootSet.has(resolved.abs)) {
      rootSet.add(resolved.abs);
      rootNames.push(resolved.abs);
    }
  }

  let program: Record<string, unknown>;
  try {
    const hostFactory = ts.createCompilerHost as (opts: unknown) => unknown;
    const createProgram = ts.createProgram as (roots: string[], opts: unknown, host: unknown) => Record<string, unknown>;
    const host = restrictCompilerHost(root, hostFactory.call(ts, compilerOptions));
    program = createProgram.call(ts, rootNames, compilerOptions, host);
  } catch {
    return unavailableResult('program-create-failed', requestedCount, {
      allowed: true,
      version,
      classicApi: true,
      tsconfig: tsconfigRel,
    });
  }

  if (timedOut()) {
    return timeoutPartialResult(requestedCount, timeoutMs, {
      version,
      classicApi: true,
      tsconfig: tsconfigRel,
      fileCount: rootNames.length,
      configDiagnostics,
    });
  }

  const sourceFiles = (program.getSourceFiles as (() => Array<Record<string, unknown>>) | undefined)?.call(program) ?? [];
  const sourceByPath = new Map<string, Record<string, unknown>>();
  for (const sf of sourceFiles) {
    if (!sf || typeof sf.fileName !== 'string') continue;
    const canonical = canonicalExistingPath(root, sf.fileName);
    if (canonical) sourceByPath.set(canonical, sf);
  }

  let timedOutDuringFiles = false;
  for (let i = 0; i < requested.length; i += 1) {
    if (timedOut()) {
      timedOutDuringFiles = true;
      break;
    }
    const resolved = requestedResolved[i];
    if (!resolved) {
      const raw = typeof requested[i] === 'string' ? requested[i] : String(requested[i] ?? '');
      const display = raw ? relativePath(root, path.resolve(root, raw)) || raw : '';
      fileResults.push({
        path: display,
        status: 'unavailable',
        symbols: [],
        diagnostics: [],
        reason: requestedReasons[i] || 'invalid-path',
      });
      continue;
    }
    const sf = sourceByPath.get(resolved.abs);
    if (!sf) {
      fileResults.push({
        path: resolved.rel,
        status: 'unavailable',
        symbols: [],
        diagnostics: [],
        reason: 'source-file-unavailable',
      });
      continue;
    }
    fileResults.push(extractFile(ts, program, sf, root, resolved.rel));
  }

  const symbols = fileResults.flatMap((f) => f.symbols);
  const diagnostics = fileResults.flatMap((f) => f.diagnostics);
  const coveredFiles = fileResults.filter((f) => f.status === 'complete').length;
  const unresolvedSymbols = symbols.filter((s) => s.resolution === 'unresolved').length;
  const unknownTypes = symbols.filter((s) => s.typeStatus === 'unknown').length;
  if (!timedOutDuringFiles && timedOut()) timedOutDuringFiles = true;
  const limitations: string[] = [];
  if (excludedConfigFiles > 0) limitations.push(`tsconfig の fileNames から root 外のファイルを ${excludedConfigFiles} 件除外しました`);
  if (configDiagnostics.length > 0) limitations.push('tsconfig の解析診断があります');
  if (fileResults.some((f) => f.status !== 'complete')) limitations.push('未解析の要求ファイルがあります');
  if (timedOutDuringFiles) limitations.push(`timeout: ${timeoutMs}ms の上限に達したため部分結果を返しました`);
  if (unresolvedSymbols > 0) limitations.push('未解決シンボルは unresolved として記録しました');
  if (unknownTypes > 0) limitations.push('型を確定できない箇所は unknown として記録しました');
  const partial = timedOutDuringFiles || configDiagnostics.length > 0 || coveredFiles !== requestedCount || excludedConfigFiles > 0;
  return {
    status: partial ? 'partial' : 'complete',
    ...(timedOutDuringFiles ? { reason: 'timeout' } : {}),
    compiler: { name: 'typescript', version, classicApi: true },
    dependency: { name: 'typescript', allowed: true },
    snapshot: {
      tsconfig: tsconfigRel,
      fileCount: rootNames.length,
      configDiagnostics,
    },
    files: fileResults,
    coverage: {
      requestedFiles: requestedCount,
      coveredFiles,
      unresolvedSymbols,
      unknownTypes,
      diagnostics: diagnostics.length + configDiagnostics.length,
      complete: coveredFiles === requestedCount && configDiagnostics.length === 0 && !timedOutDuringFiles && excludedConfigFiles === 0,
    },
    limitations,
  };
}
