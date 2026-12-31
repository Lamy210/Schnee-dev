// LSP 3.17 capability normalization and position conversion for an existing LSP server.
// This module consumes initialize-result data and locations only; it never spawns a server,
// performs I/O, installs dependencies, or sends network requests.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createUtf8Index,
  isLspPositionEncoding,
  lspPositionToOffset,
  offsetToLspPosition,
  type LspPosition,
  type LspPositionEncoding,
} from './position-encoding.ts';

export const LSP_FEATURES = ['definition', 'references', 'documentSymbol', 'callHierarchy'] as const;
export type LspFeature = (typeof LSP_FEATURES)[number];

export interface LspIssue {
  path: string;
  code: string;
  message: string;
}

export interface LspFeatureCapability {
  supported: boolean;
  kind: 'boolean' | 'object' | 'missing' | 'disabled' | 'invalid';
}

export interface LspCapabilitySummary {
  status: 'available' | 'unavailable';
  reason: string | null;
  server: {
    name: string | null;
    version: string | null;
  };
  positionEncoding: LspPositionEncoding | null;
  clientPositionEncodings: LspPositionEncoding[];
  features: Record<LspFeature, LspFeatureCapability>;
  limitations: string[];
  issues: LspIssue[];
}

export interface LspCapabilityOptions {
  clientPositionEncodings?: unknown;
}

export interface NormalizedSourceSpan {
  path: string;
  positionEncoding: LspPositionEncoding;
  startOffset: number;
  endOffset: number;
  startByteOffset: number;
  endByteOffset: number;
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
}

export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

export interface LspLocation {
  uri: string;
  range: LspRange;
}

export type LspSpanConversion =
  | { ok: true; span: NormalizedSourceSpan }
  | { ok: false; reason: string };

const FEATURE_PROVIDER_KEYS: Record<LspFeature, string> = {
  definition: 'definitionProvider',
  references: 'referencesProvider',
  documentSymbol: 'documentSymbolProvider',
  callHierarchy: 'callHierarchyProvider',
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function emptyFeatures(): Record<LspFeature, LspFeatureCapability> {
  return {
    definition: { supported: false, kind: 'missing' },
    references: { supported: false, kind: 'missing' },
    documentSymbol: { supported: false, kind: 'missing' },
    callHierarchy: { supported: false, kind: 'missing' },
  };
}

function normalizeClientEncodings(value: unknown): LspPositionEncoding[] | null {
  if (value === undefined) return ['utf-16'];
  if (!Array.isArray(value) || value.length === 0) return null;
  const result: LspPositionEncoding[] = [];
  for (const item of value) {
    if (!isLspPositionEncoding(item)) return null;
    if (!result.includes(item)) result.push(item);
  }
  return result;
}

export function normalizeLspCapabilities(
  initializeResult: unknown,
  options: LspCapabilityOptions = {},
): LspCapabilitySummary {
  const issues: LspIssue[] = [];
  const limitations: string[] = [];
  const base = (status: 'available' | 'unavailable', reason: string | null, clientEncodings: LspPositionEncoding[]): LspCapabilitySummary => ({
    status,
    reason,
    server: { name: null, version: null },
    positionEncoding: null,
    clientPositionEncodings: clientEncodings,
    features: emptyFeatures(),
    limitations,
    issues,
  });

  const clientEncodings = normalizeClientEncodings(options.clientPositionEncodings);
  if (!clientEncodings) {
    issues.push({
      path: 'clientPositionEncodings',
      code: 'invalid-client-position-encodings',
      message: 'clientPositionEncodings は utf-8 / utf-16 / utf-32 の非空配列が必要です',
    });
    return base('unavailable', 'invalid-client-position-encodings', []);
  }

  if (!isObject(initializeResult)) {
    issues.push({ path: '$', code: 'invalid-initialize-result', message: 'initialize result はオブジェクトが必要です' });
    return base('unavailable', 'invalid-initialize-result', clientEncodings);
  }
  if (!isObject(initializeResult.capabilities)) {
    issues.push({
      path: 'capabilities',
      code: 'invalid-initialize-result',
      message: 'initialize result.capabilities はオブジェクトが必要です',
    });
    return base('unavailable', 'invalid-initialize-result', clientEncodings);
  }

  const summary = base('available', null, clientEncodings);
  const capabilities = initializeResult.capabilities;

  if (isObject(initializeResult.serverInfo)) {
    const name = initializeResult.serverInfo.name;
    const version = initializeResult.serverInfo.version;
    summary.server.name = typeof name === 'string' && name.length > 0 ? name : null;
    summary.server.version = typeof version === 'string' && version.length > 0 ? version : null;
  }

  for (const feature of LSP_FEATURES) {
    const key = FEATURE_PROVIDER_KEYS[feature];
    const raw = capabilities[key];
    if (raw === undefined || raw === null) {
      summary.features[feature] = { supported: false, kind: 'missing' };
    } else if (raw === false) {
      summary.features[feature] = { supported: false, kind: 'disabled' };
    } else if (raw === true) {
      summary.features[feature] = { supported: true, kind: 'boolean' };
    } else if (isObject(raw)) {
      summary.features[feature] = { supported: true, kind: 'object' };
    } else {
      summary.features[feature] = { supported: false, kind: 'invalid' };
      issues.push({
        path: `capabilities.${key}`,
        code: 'invalid-capability',
        message: `${key} は真偽値またはオブジェクトが必要です`,
      });
      limitations.push(`invalid-capability:${key}`);
    }
  }

  const rawEncoding = capabilities.positionEncoding;
  let encoding: LspPositionEncoding;
  if (rawEncoding === undefined) {
    // LSP 3.17: when the server omits positionEncoding the client uses UTF-16.
    encoding = 'utf-16';
  } else if (!isLspPositionEncoding(rawEncoding)) {
    issues.push({
      path: 'capabilities.positionEncoding',
      code: 'position-encoding-unknown',
      message: 'positionEncoding は utf-8 / utf-16 / utf-32 のいずれかが必要です',
    });
    return { ...summary, status: 'unavailable', reason: 'position-encoding-unknown', positionEncoding: null };
  } else {
    encoding = rawEncoding;
  }

  if (!clientEncodings.includes(encoding)) {
    issues.push({
      path: 'capabilities.positionEncoding',
      code: 'position-encoding-unsupported',
      message: `server の positionEncoding (${encoding}) は client の候補 (${clientEncodings.join(', ')}) に含まれません`,
    });
    return { ...summary, status: 'unavailable', reason: 'position-encoding-unsupported', positionEncoding: null };
  }

  summary.positionEncoding = encoding;
  limitations.push('lsp-capabilities-depend-on-server-implementation');
  return summary;
}

function isSafeRelativePath(value: string): boolean {
  if (value.length === 0 || /[\0-\x1f\x7f]/.test(value)) return false;
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value) || value.includes('\\')) return false;
  return value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

export function fileUriToRelativePath(uri: string, root: string): { ok: true; path: string } | { ok: false; reason: string } {
  if (typeof uri !== 'string' || typeof root !== 'string') return { ok: false, reason: 'invalid-artifact' };
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return { ok: false, reason: 'invalid-uri' };
  }
  if (url.protocol !== 'file:') return { ok: false, reason: 'unsupported-uri-scheme' };
  let absolute: string;
  try {
    absolute = fileURLToPath(url);
  } catch {
    return { ok: false, reason: 'invalid-uri' };
  }
  const resolvedRoot = path.resolve(root);
  const relative = path.relative(resolvedRoot, absolute);
  if (relative.length === 0) return { ok: false, reason: 'uri-outside-root' };
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return { ok: false, reason: 'uri-outside-root' };
  }
  const posixRelative = relative.split(path.sep).join('/');
  if (!isSafeRelativePath(posixRelative)) return { ok: false, reason: 'unsafe-path' };
  return { ok: true, path: posixRelative };
}

export function lspRangeToSourceSpan(
  filePath: string,
  text: string,
  range: unknown,
  encoding: LspPositionEncoding,
): LspSpanConversion {
  if (!isLspPositionEncoding(encoding)) return { ok: false, reason: 'invalid-position-encoding' };
  if (typeof filePath !== 'string' || !isSafeRelativePath(filePath)) return { ok: false, reason: 'unsafe-path' };
  if (typeof text !== 'string') return { ok: false, reason: 'invalid-text' };
  if (!isObject(range) || !isObject(range.start) || !isObject(range.end)) {
    return { ok: false, reason: 'invalid-range' };
  }
  const startPosition = { line: range.start.line as number, character: range.start.character as number };
  const endPosition = { line: range.end.line as number, character: range.end.character as number };
  const startOffset = lspPositionToOffset(text, startPosition, encoding);
  const endOffset = lspPositionToOffset(text, endPosition, encoding);
  if (startOffset === null || endOffset === null) return { ok: false, reason: 'invalid-range-position' };
  if (startOffset > endOffset) return { ok: false, reason: 'range-start-after-end' };

  const startNormalized = offsetToLspPosition(text, startOffset, 'utf-16');
  const endNormalized = offsetToLspPosition(text, endOffset, 'utf-16');
  const index = createUtf8Index(text);
  const startByteOffset = index.toByte(startOffset);
  const endByteOffset = index.toByte(endOffset);
  if (
    !startNormalized ||
    !endNormalized ||
    startByteOffset === null ||
    endByteOffset === null
  ) {
    return { ok: false, reason: 'invalid-range-position' };
  }
  return {
    ok: true,
    span: {
      path: filePath,
      positionEncoding: encoding,
      startOffset,
      endOffset,
      startByteOffset,
      endByteOffset,
      startLine: startNormalized.line,
      startCharacter: startNormalized.character,
      endLine: endNormalized.line,
      endCharacter: endNormalized.character,
    },
  };
}

export function lspLocationToSourceSpan(
  location: unknown,
  text: string,
  options: { root: string; encoding: LspPositionEncoding },
): LspSpanConversion {
  if (!isObject(location) || typeof location.uri !== 'string') return { ok: false, reason: 'invalid-location' };
  if (!isObject(location.range)) return { ok: false, reason: 'invalid-range' };
  const uriResult = fileUriToRelativePath(location.uri, options.root);
  if (!uriResult.ok) return uriResult;
  return lspRangeToSourceSpan(uriResult.path, text, location.range, options.encoding);
}
