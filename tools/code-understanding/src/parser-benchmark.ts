// Deterministic comparison harness for existing-LSP capabilities/position encoding
// and Tree-sitter grammar/CST fixtures (task 4.3).
// It compares accuracy and declared load; it does not run a real LSP server,
// load a native Tree-sitter runtime, execute target code, or perform network I/O.
import path from 'node:path';
import {
  LSP_FEATURES,
  lspLocationToSourceSpan,
  normalizeLspCapabilities,
  type LspCapabilitySummary,
  type LspFeature,
} from './lsp-adapter.ts';
import type { LspPositionEncoding } from './position-encoding.ts';
import {
  parseTreeSitterTree,
  selectTreeSitterGrammar,
  validateTreeSitterGrammar,
  type TreeSitterIssue,
  type TreeSitterParseResult,
} from './tree-sitter-adapter.ts';

export const PARSER_COMPARISON_MODES = ['lsp', 'tree-sitter', 'combined'] as const;
export type ParserComparisonMode = (typeof PARSER_COMPARISON_MODES)[number];
export type ExpectedKind = 'semantic' | 'syntax';

export interface ParserFixtureIssue {
  path: string;
  code: string;
  message: string;
}

export interface SpanShape {
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
}

export interface ComparisonSpan extends SpanShape {
  path: string;
  startOffset?: number;
  endOffset?: number;
  startByteOffset?: number;
  endByteOffset?: number;
}

export interface ParserBenchmarkFixture {
  fixtureVersion: string;
  language: string;
  root: string;
  path: string;
  source: string;
  lsp: {
    initialize: unknown;
    requests: Array<{
      id: string;
      caseId: string;
      feature: LspFeature;
      locations: Array<{
        uri: string;
        range: { start: { line: number; character: number }; end: { line: number; character: number } };
      }>;
    }>;
    load: { elapsedMs: number; requests: number; responseBytes: number };
  };
  treeSitter: {
    grammar: unknown;
    tree: unknown;
    load: { elapsedMs: number; parseBytes: number; nodesVisited: number };
  };
  expected: Array<{
    id: string;
    caseId: string;
    kind: ExpectedKind;
    feature: string;
    span: SpanShape;
  }>;
}

export interface ComparisonClaim {
  id: string;
  caseId: string | null;
  kind: ExpectedKind;
  feature: string;
  span: ComparisonSpan;
  source: 'lsp' | 'tree-sitter';
  confidence: 'resolved' | 'syntax-only';
}

export interface ComparisonItem {
  id: string;
  caseId: string;
  kind: ExpectedKind;
  feature: string;
  status: 'matched' | 'mismatch' | 'unresolved' | 'unavailable' | 'unsupported';
  reason: string | null;
  expectedSpan: ComparisonSpan;
  actualSpan: ComparisonSpan | null;
  source: 'lsp' | 'tree-sitter' | null;
}

export interface ComparisonLoad {
  source: 'fixture-declared';
  elapsedMs: number;
  requests: number;
  responseBytes: number;
  parseBytes: number;
  nodesVisited: number;
}

export interface ModeEvaluation {
  mode: ParserComparisonMode;
  status: 'complete' | 'partial' | 'unavailable';
  reason: string | null;
  evaluated: boolean;
  matched: number | null;
  totalExpected: number;
  produced: number | null;
  falsePositives: number | null;
  recall: number | null;
  precision: number | null;
  accuracy: number | null;
  items: ComparisonItem[];
  load: ComparisonLoad;
  limitations: string[];
}

export interface ParserComparisonOptions {
  clientPositionEncodings?: unknown;
  maxNodes?: number;
  maxDepth?: number;
}

export interface TreeSitterSummary {
  status: 'complete' | 'partial' | 'unavailable';
  reason: string | null;
  grammar: { name: string; version: string; abiVersion: number } | null;
  syntaxErrorCount: number;
  nodeCount: number;
  limitations: string[];
}

export interface ParserComparisonResult {
  status: 'complete' | 'partial' | 'unavailable' | 'invalid';
  fixtureVersion: string | null;
  language: string | null;
  path: string | null;
  positionEncoding: LspPositionEncoding | null;
  lspCapabilities: LspCapabilitySummary | null;
  treeSitter: TreeSitterSummary | null;
  modes: Record<ParserComparisonMode, ModeEvaluation> | null;
  ranking: {
    byAccuracy: ParserComparisonMode[];
    byLoad: ParserComparisonMode[];
    tradeoff: {
      bestAccuracy: ParserComparisonMode | null;
      lowestLoad: ParserComparisonMode | null;
      combinedAccuracyDeltaVsLsp: number | null;
      combinedAccuracyDeltaVsTreeSitter: number | null;
      combinedLoadDeltaMsVsLsp: number | null;
      combinedLoadDeltaMsVsTreeSitter: number | null;
    };
  } | null;
  issues: ParserFixtureIssue[];
  limitations: string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isSafeRelativePath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (/[\0-\x1f\x7f]/.test(value)) return false;
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value) || value.includes('\\')) return false;
  return value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function isSafeAbsoluteRoot(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (/[\0-\x1f\x7f]/.test(value)) return false;
  if (!path.isAbsolute(value)) return false;
  return path.resolve(value) === value;
}

function addFixtureIssue(issues: ParserFixtureIssue[], path: string, code: string, message: string): void {
  issues.push({ path, code, message });
}

function validateFixture(input: unknown): { valid: boolean; issues: ParserFixtureIssue[]; fixture: ParserBenchmarkFixture | null } {
  const issues: ParserFixtureIssue[] = [];
  if (!isObject(input)) {
    addFixtureIssue(issues, '$', 'invalid-type', 'fixture はオブジェクトが必要です');
    return { valid: false, issues, fixture: null };
  }
  if (typeof input.fixtureVersion !== 'string' || input.fixtureVersion.length === 0) {
    addFixtureIssue(issues, 'fixtureVersion', 'required', 'fixtureVersion が必要です');
  }
  if (typeof input.language !== 'string' || input.language.length === 0) {
    addFixtureIssue(issues, 'language', 'required', 'language が必要です');
  }
  if (typeof input.root !== 'string' || input.root.length === 0) {
    addFixtureIssue(issues, 'root', 'required', 'root が必要です');
  } else if (!isSafeAbsoluteRoot(input.root)) {
    addFixtureIssue(issues, 'root', 'invalid-root', 'root は正規化済みの絶対パスが必要です');
  }
  if (!isSafeRelativePath(input.path)) {
    addFixtureIssue(issues, 'path', 'invalid-path', 'path は安全な相対パスが必要です');
  }
  if (typeof input.source !== 'string') {
    addFixtureIssue(issues, 'source', 'invalid-type', 'source は文字列が必要です');
  }

  if (!isObject(input.lsp)) {
    addFixtureIssue(issues, 'lsp', 'required', 'lsp が必要です');
  } else {
    if (!isObject(input.lsp.initialize)) {
      addFixtureIssue(issues, 'lsp.initialize', 'required', 'lsp.initialize が必要です');
    }
    if (!Array.isArray(input.lsp.requests)) {
      addFixtureIssue(issues, 'lsp.requests', 'invalid-type', 'lsp.requests は配列が必要です');
    } else {
      for (let i = 0; i < input.lsp.requests.length; i += 1) {
        const request = input.lsp.requests[i];
        const at = `lsp.requests[${i}]`;
        if (!isObject(request)) {
          addFixtureIssue(issues, at, 'invalid-type', 'request はオブジェクトが必要です');
          continue;
        }
        if (typeof request.id !== 'string' || request.id.length === 0) addFixtureIssue(issues, `${at}.id`, 'required', 'id が必要です');
        if (typeof request.caseId !== 'string' || request.caseId.length === 0) addFixtureIssue(issues, `${at}.caseId`, 'required', 'caseId が必要です');
        if (typeof request.feature !== 'string' || !(LSP_FEATURES as readonly string[]).includes(request.feature)) {
          addFixtureIssue(issues, `${at}.feature`, 'invalid-feature', 'feature は LSP 機能のいずれかが必要です');
        }
        if (!Array.isArray(request.locations)) {
          addFixtureIssue(issues, `${at}.locations`, 'invalid-type', 'locations は配列が必要です');
        } else {
          for (let j = 0; j < request.locations.length; j += 1) {
            const location = request.locations[j];
            const locAt = `${at}.locations[${j}]`;
            if (!isObject(location) || typeof location.uri !== 'string' || !isObject(location.range)) {
              addFixtureIssue(issues, locAt, 'invalid-location', 'location は uri と range が必要です');
              continue;
            }
            for (const side of ['start', 'end'] as const) {
              const pos = location.range[side];
              if (!isObject(pos) || !isNonNegativeInteger(pos.line) || !isNonNegativeInteger(pos.character)) {
                addFixtureIssue(issues, `${locAt}.range.${side}`, 'invalid-position', 'position は非負整数の line/character が必要です');
              }
            }
          }
        }
      }
    }
    if (!isObject(input.lsp.load)
      || !isNonNegativeNumber(input.lsp.load.elapsedMs)
      || !isNonNegativeNumber(input.lsp.load.requests)
      || !isNonNegativeNumber(input.lsp.load.responseBytes)) {
      addFixtureIssue(issues, 'lsp.load', 'invalid-load', 'lsp.load は非負の elapsedMs/requests/responseBytes が必要です');
    }
  }

  if (!isObject(input.treeSitter)) {
    addFixtureIssue(issues, 'treeSitter', 'required', 'treeSitter が必要です');
  } else {
    if (!isObject(input.treeSitter.grammar)) {
      addFixtureIssue(issues, 'treeSitter.grammar', 'required', 'grammar が必要です');
    }
    if (!isObject(input.treeSitter.tree)) {
      addFixtureIssue(issues, 'treeSitter.tree', 'required', 'tree が必要です');
    }
    if (!isObject(input.treeSitter.load)
      || !isNonNegativeNumber(input.treeSitter.load.elapsedMs)
      || !isNonNegativeNumber(input.treeSitter.load.parseBytes)
      || !isNonNegativeNumber(input.treeSitter.load.nodesVisited)) {
      addFixtureIssue(issues, 'treeSitter.load', 'invalid-load', 'treeSitter.load は非負の elapsedMs/parseBytes/nodesVisited が必要です');
    }
  }

  if (!Array.isArray(input.expected) || input.expected.length === 0) {
    addFixtureIssue(issues, 'expected', 'required', 'expected は非空の配列が必要です');
  } else {
    const ids = new Set<string>();
    for (let i = 0; i < input.expected.length; i += 1) {
      const expected = input.expected[i];
      const at = `expected[${i}]`;
      if (!isObject(expected)) {
        addFixtureIssue(issues, at, 'invalid-type', 'expected item はオブジェクトが必要です');
        continue;
      }
      if (typeof expected.id !== 'string' || expected.id.length === 0) {
        addFixtureIssue(issues, `${at}.id`, 'required', 'id が必要です');
      } else if (ids.has(expected.id)) {
        addFixtureIssue(issues, `${at}.id`, 'duplicate-id', 'expected id が重複しています');
      } else {
        ids.add(expected.id);
      }
      if (typeof expected.caseId !== 'string' || expected.caseId.length === 0) addFixtureIssue(issues, `${at}.caseId`, 'required', 'caseId が必要です');
      if (expected.kind !== 'semantic' && expected.kind !== 'syntax') {
        addFixtureIssue(issues, `${at}.kind`, 'invalid-kind', 'kind は semantic または syntax が必要です');
      }
      if (typeof expected.feature !== 'string' || expected.feature.length === 0) {
        addFixtureIssue(issues, `${at}.feature`, 'required', 'feature が必要です');
      } else if (expected.kind === 'semantic' && !(LSP_FEATURES as readonly string[]).includes(expected.feature)) {
        addFixtureIssue(issues, `${at}.feature`, 'invalid-feature', 'semantic feature は LSP 機能のいずれかが必要です');
      } else if (expected.kind === 'syntax' && expected.feature !== 'syntax') {
        addFixtureIssue(issues, `${at}.feature`, 'invalid-feature', 'syntax feature は syntax が必要です');
      }
      const span = expected.span;
      if (!isObject(span)
        || !isNonNegativeInteger(span.startLine)
        || !isNonNegativeInteger(span.startCharacter)
        || !isNonNegativeInteger(span.endLine)
        || !isNonNegativeInteger(span.endCharacter)
        || span.startLine > span.endLine
        || (span.startLine === span.endLine && span.startCharacter > span.endCharacter)) {
        addFixtureIssue(issues, `${at}.span`, 'invalid-span', 'span は0-basedの正しい範囲が必要です');
      }
    }
  }

  if (issues.length > 0) return { valid: false, issues, fixture: null };
  return { valid: true, issues: [], fixture: input as unknown as ParserBenchmarkFixture };
}

function zeroLoad(): ComparisonLoad {
  return { source: 'fixture-declared', elapsedMs: 0, requests: 0, responseBytes: 0, parseBytes: 0, nodesVisited: 0 };
}

function addLoads(a: ComparisonLoad, b: ComparisonLoad): ComparisonLoad {
  return {
    source: 'fixture-declared',
    elapsedMs: a.elapsedMs + b.elapsedMs,
    requests: a.requests + b.requests,
    responseBytes: a.responseBytes + b.responseBytes,
    parseBytes: a.parseBytes + b.parseBytes,
    nodesVisited: a.nodesVisited + b.nodesVisited,
  };
}

function spanMatches(a: ComparisonSpan, b: ComparisonSpan): boolean {
  return a.path === b.path
    && a.startLine === b.startLine
    && a.startCharacter === b.startCharacter
    && a.endLine === b.endLine
    && a.endCharacter === b.endCharacter;
}

function claimKey(claim: ComparisonClaim): string {
  return `${claim.kind}|${claim.caseId ?? ''}|${claim.feature}|${claim.span.path}|${claim.span.startLine}:${claim.span.startCharacter}-${claim.span.endLine}:${claim.span.endCharacter}`;
}

function claimMatchesExpected(claim: ComparisonClaim, expected: ParserBenchmarkFixture['expected'][number], fixturePath: string): boolean {
  const expectedSpan: ComparisonSpan = { ...expected.span, path: fixturePath };
  if (claim.kind !== expected.kind) return false;
  if (!spanMatches(claim.span, expectedSpan)) return false;
  if (claim.kind === 'semantic') {
    return claim.caseId === expected.caseId && claim.feature === expected.feature;
  }
  return true;
}

function buildUnavailableTreeParse(reason: string, issues: TreeSitterIssue[]): TreeSitterParseResult {
  return {
    status: 'unavailable',
    reason,
    grammar: null,
    nodes: [],
    syntaxErrors: [],
    coverage: { includedNodes: 0, errorNodes: 0, truncated: false, complete: false },
    issues,
    limitations: [
      'syntax-only: type, evaluation order and runtime values are not resolved',
      'native-tree-sitter-runtime-not-loaded',
    ],
    semanticResolution: 'not-evaluated',
  };
}

function evaluateMode(
  mode: ParserComparisonMode,
  fixture: ParserBenchmarkFixture,
  claims: ComparisonClaim[],
  options: {
    lspAvailable: boolean;
    lspReason: string | null;
    capabilities: LspCapabilitySummary;
    treeAvailable: boolean;
    treeReason: string | null;
    treeParse: TreeSitterParseResult;
    lspPartial?: boolean;
    lspPartialReason?: string | null;
    load: ComparisonLoad;
    limitations: string[];
  },
): ModeEvaluation {
  const totalExpected = fixture.expected.length;
  const items: ComparisonItem[] = fixture.expected.map((expected) => {
    const expectedSpan: ComparisonSpan = { ...expected.span, path: fixture.path };
    const base = {
      id: expected.id,
      caseId: expected.caseId,
      kind: expected.kind,
      feature: expected.feature,
      expectedSpan,
    };
    const lspCandidates = claims.filter(
      (claim) => claim.kind === 'semantic'
        && claim.caseId === expected.caseId
        && claim.feature === expected.feature,
    );
    const syntaxClaims = claims.filter((claim) => claim.kind === 'syntax');
    const syntaxMatch = syntaxClaims.find((claim) => spanMatches(claim.span, expectedSpan));

    if (mode === 'lsp') {
      if (!options.lspAvailable) {
        return { ...base, status: 'unavailable', reason: options.lspReason ?? 'lsp-unavailable', actualSpan: null, source: null };
      }
      if (expected.kind === 'syntax') {
        return { ...base, status: 'unsupported', reason: 'lsp-syntax-not-modeled', actualSpan: null, source: null };
      }
      if (!options.capabilities.features[expected.feature as LspFeature]?.supported) {
        return { ...base, status: 'unavailable', reason: `capability-unavailable:${expected.feature}`, actualSpan: null, source: null };
      }
      const match = lspCandidates.find((claim) => spanMatches(claim.span, expectedSpan));
      if (match) return { ...base, status: 'matched', reason: null, actualSpan: match.span, source: 'lsp' };
      if (lspCandidates.length > 0) {
        return { ...base, status: 'mismatch', reason: 'span-mismatch', actualSpan: lspCandidates[0].span, source: 'lsp' };
      }
      return { ...base, status: 'unresolved', reason: 'no-result', actualSpan: null, source: null };
    }

    if (mode === 'tree-sitter') {
      if (!options.treeAvailable) {
        return { ...base, status: 'unavailable', reason: options.treeReason ?? 'tree-sitter-unavailable', actualSpan: null, source: null };
      }
      if (expected.kind === 'semantic') {
        return { ...base, status: 'unresolved', reason: 'syntax-only', actualSpan: null, source: null };
      }
      if (syntaxMatch) return { ...base, status: 'matched', reason: null, actualSpan: syntaxMatch.span, source: 'tree-sitter' };
      if (syntaxClaims.length > 0) {
        return { ...base, status: 'mismatch', reason: 'span-mismatch', actualSpan: syntaxClaims[0].span, source: 'tree-sitter' };
      }
      return { ...base, status: 'unresolved', reason: 'no-syntax-error', actualSpan: null, source: null };
    }

    // combined
    if (expected.kind === 'semantic') {
      if (!options.lspAvailable) {
        return { ...base, status: 'unavailable', reason: options.lspReason ?? 'lsp-unavailable', actualSpan: null, source: null };
      }
      if (!options.capabilities.features[expected.feature as LspFeature]?.supported) {
        return { ...base, status: 'unavailable', reason: `capability-unavailable:${expected.feature}`, actualSpan: null, source: null };
      }
      const match = lspCandidates.find((claim) => spanMatches(claim.span, expectedSpan));
      if (match) return { ...base, status: 'matched', reason: null, actualSpan: match.span, source: 'lsp' };
      if (lspCandidates.length > 0) {
        return { ...base, status: 'mismatch', reason: 'span-mismatch', actualSpan: lspCandidates[0].span, source: 'lsp' };
      }
      return { ...base, status: 'unresolved', reason: 'no-result', actualSpan: null, source: null };
    }
    if (!options.treeAvailable) {
      return { ...base, status: 'unavailable', reason: options.treeReason ?? 'tree-sitter-unavailable', actualSpan: null, source: null };
    }
    if (syntaxMatch) return { ...base, status: 'matched', reason: null, actualSpan: syntaxMatch.span, source: 'tree-sitter' };
    if (syntaxClaims.length > 0) {
      return { ...base, status: 'mismatch', reason: 'span-mismatch', actualSpan: syntaxClaims[0].span, source: 'tree-sitter' };
    }
    return { ...base, status: 'unresolved', reason: 'no-syntax-error', actualSpan: null, source: null };
  });

  let status: ModeEvaluation['status'];
  let reason: string | null;
  if (mode === 'lsp') {
    if (!options.lspAvailable) {
      status = 'unavailable';
      reason = options.lspReason ?? 'lsp-unavailable';
    } else if (options.limitations.some((item) =>
      item.startsWith('capability-unavailable:') ||
      item.startsWith('location-rejected:') ||
      item.startsWith('invalid-capability:'))) {
      status = 'partial';
      reason = 'partial-capabilities-or-locations';
    } else {
      status = 'complete';
      reason = null;
    }
  } else if (mode === 'tree-sitter') {
    if (!options.treeAvailable) {
      status = 'unavailable';
      reason = options.treeReason ?? 'tree-sitter-unavailable';
    } else {
      status = options.treeParse.status === 'unavailable' ? 'unavailable' : options.treeParse.status;
      reason = options.treeParse.reason;
    }
  } else if (!options.lspAvailable && !options.treeAvailable) {
    status = 'unavailable';
    reason = 'all-adapters-unavailable';
  } else if (!options.lspAvailable) {
    status = 'partial';
    reason = options.lspReason ?? 'lsp-unavailable';
  } else if (!options.treeAvailable) {
    status = 'partial';
    reason = options.treeReason ?? 'tree-sitter-unavailable';
  } else if (options.lspPartial || options.treeParse.status !== 'complete') {
    status = 'partial';
    reason = options.lspPartial
      ? (options.lspPartialReason ?? 'partial-capabilities-or-locations')
      : (options.treeParse.reason ?? 'partial');
  } else {
    status = 'complete';
    reason = null;
  }

  const unavailable = status === 'unavailable';
  const matchedCount = items.filter((item) => item.status === 'matched').length;
  const matchedClaims = claims.filter((claim) => fixture.expected.some((expected) => claimMatchesExpected(claim, expected, fixture.path))).length;
  const matched = unavailable ? null : matchedCount;
  const produced = unavailable ? null : claims.length;
  const falsePositives = unavailable ? null : claims.length - matchedClaims;
  const recall = unavailable ? null : (totalExpected === 0 ? 1 : matchedCount / totalExpected);
  const accuracy = unavailable ? null : (totalExpected === 0 ? 1 : matchedCount / totalExpected);
  const precision = unavailable
    ? null
    : (claims.length === 0 ? (totalExpected === 0 ? 1 : 0) : matchedClaims / claims.length);

  return {
    mode,
    status,
    reason,
    evaluated: !unavailable,
    matched,
    totalExpected,
    produced,
    falsePositives,
    recall,
    precision,
    accuracy,
    items,
    load: options.load,
    limitations: options.limitations,
  };
}

export function compareParsers(input: unknown, options: ParserComparisonOptions = {}): ParserComparisonResult {
  const validation = validateFixture(input);
  if (!validation.valid || !validation.fixture) {
    return {
      status: 'invalid',
      fixtureVersion: null,
      language: null,
      path: null,
      positionEncoding: null,
      lspCapabilities: null,
      treeSitter: null,
      modes: null,
      ranking: null,
      issues: validation.issues,
      limitations: [],
    };
  }
  const fixture = validation.fixture;

  const capabilities = normalizeLspCapabilities(fixture.lsp.initialize, {
    clientPositionEncodings: options.clientPositionEncodings,
  });
  const lspAvailable = capabilities.status === 'available' && capabilities.positionEncoding !== null;
  const lspClaims: ComparisonClaim[] = [];
  const lspLimitations: string[] = [...capabilities.limitations];
  const lspSeen = new Set<string>();
  if (lspAvailable && capabilities.positionEncoding) {
    for (const request of fixture.lsp.requests) {
      if (!capabilities.features[request.feature].supported) {
        const marker = `capability-unavailable:${request.feature}`;
        if (!lspLimitations.includes(marker)) lspLimitations.push(marker);
        continue;
      }
      for (const location of request.locations) {
        const converted = lspLocationToSourceSpan(location, fixture.source, {
          root: fixture.root,
          encoding: capabilities.positionEncoding,
        });
        if (!converted.ok) {
          const marker = `location-rejected:${converted.reason}`;
          if (!lspLimitations.includes(marker)) lspLimitations.push(marker);
          continue;
        }
        const span = converted.span;
        if (span.path !== fixture.path) {
          const marker = 'location-rejected:path-mismatch';
          if (!lspLimitations.includes(marker)) lspLimitations.push(marker);
          continue;
        }
        const claim: ComparisonClaim = {
          id: '',
          caseId: request.caseId,
          kind: 'semantic',
          feature: request.feature,
          span: {
            path: span.path,
            startLine: span.startLine,
            startCharacter: span.startCharacter,
            endLine: span.endLine,
            endCharacter: span.endCharacter,
            startOffset: span.startOffset,
            endOffset: span.endOffset,
            startByteOffset: span.startByteOffset,
            endByteOffset: span.endByteOffset,
          },
          source: 'lsp',
          confidence: 'resolved',
        };
        const key = claimKey(claim);
        if (lspSeen.has(key)) continue;
        lspSeen.add(key);
        claim.id = `lsp:${lspClaims.length}`;
        lspClaims.push(claim);
      }
    }
  }

  const grammarValidation = validateTreeSitterGrammar(fixture.treeSitter.grammar);
  const selection = grammarValidation.valid
    ? selectTreeSitterGrammar([fixture.treeSitter.grammar], { language: fixture.language, filePath: fixture.path })
    : null;
  let treeParse: TreeSitterParseResult;
  if (!grammarValidation.valid || !grammarValidation.grammar) {
    treeParse = buildUnavailableTreeParse(grammarValidation.reason ?? 'invalid-grammar', grammarValidation.issues);
  } else if (!selection || selection.status !== 'available' || !selection.grammar) {
    treeParse = buildUnavailableTreeParse(selection?.reason ?? 'grammar-not-installed', selection?.issues ?? []);
  } else {
    treeParse = parseTreeSitterTree(fixture.source, selection.grammar, fixture.treeSitter.tree, {
      maxNodes: options.maxNodes,
      maxDepth: options.maxDepth,
    });
  }
  const treeAvailable = treeParse.status !== 'unavailable';
  const treeClaims: ComparisonClaim[] = treeAvailable
    ? treeParse.syntaxErrors.map((node, index) => ({
      id: `syntax:${index}`,
      caseId: null,
      kind: 'syntax' as const,
      feature: 'syntax',
      span: {
        path: fixture.path,
        startLine: node.sourceSpan.startLine,
        startCharacter: node.sourceSpan.startCharacter,
        endLine: node.sourceSpan.endLine,
        endCharacter: node.sourceSpan.endCharacter,
        startOffset: node.sourceSpan.startOffset,
        endOffset: node.sourceSpan.endOffset,
      },
      source: 'tree-sitter' as const,
      confidence: 'syntax-only' as const,
    }))
    : [];

  const combinedClaims: ComparisonClaim[] = [];
  const seenClaims = new Set<string>();
  for (const claim of [...lspClaims, ...treeClaims]) {
    const key = claimKey(claim);
    if (seenClaims.has(key)) continue;
    seenClaims.add(key);
    combinedClaims.push(claim);
  }

  const lspLoad: ComparisonLoad = lspAvailable
    ? {
      source: 'fixture-declared',
      elapsedMs: fixture.lsp.load.elapsedMs,
      requests: fixture.lsp.load.requests,
      responseBytes: fixture.lsp.load.responseBytes,
      parseBytes: 0,
      nodesVisited: 0,
    }
    : zeroLoad();
  const treeLoad: ComparisonLoad = treeAvailable
    ? {
      source: 'fixture-declared',
      elapsedMs: fixture.treeSitter.load.elapsedMs,
      requests: 0,
      responseBytes: 0,
      parseBytes: fixture.treeSitter.load.parseBytes,
      nodesVisited: fixture.treeSitter.load.nodesVisited,
    }
    : zeroLoad();
  const combinedLoad = addLoads(lspLoad, treeLoad);

  const treeLimitations = [...treeParse.limitations];
  if (treeParse.reason) treeLimitations.push(`tree-sitter:${treeParse.reason}`);

  const baseOptions = {
    lspAvailable,
    lspReason: capabilities.reason,
    capabilities,
    treeAvailable,
    treeReason: treeParse.reason,
    treeParse,
    limitations: [] as string[],
  };

  const lspEvaluation = evaluateMode('lsp', fixture, lspAvailable ? lspClaims : [], {
    ...baseOptions,
    load: lspLoad,
    limitations: lspLimitations,
  });
  const treeEvaluation = evaluateMode('tree-sitter', fixture, treeAvailable ? treeClaims : [], {
    ...baseOptions,
    load: treeLoad,
    limitations: treeLimitations,
  });
  const combinedLimitations = [
    ...lspLimitations,
    ...treeLimitations.filter((item) => !lspLimitations.includes(item)),
  ];
  const combinedEvaluation = evaluateMode('combined', fixture, combinedClaims, {
    ...baseOptions,
    lspPartial: lspEvaluation.status === 'partial',
    lspPartialReason: lspEvaluation.reason,
    load: combinedLoad,
    limitations: combinedLimitations,
  });

  const modes: Record<ParserComparisonMode, ModeEvaluation> = {
    lsp: lspEvaluation,
    'tree-sitter': treeEvaluation,
    combined: combinedEvaluation,
  };

  const rankable = PARSER_COMPARISON_MODES.filter((mode) => modes[mode].status !== 'unavailable');
  const rankingPool = rankable.length > 0 ? rankable : [...PARSER_COMPARISON_MODES];
  const accuracyPriority: Record<ParserComparisonMode, number> = { combined: 0, lsp: 1, 'tree-sitter': 2 };
  const loadPriority: Record<ParserComparisonMode, number> = { 'tree-sitter': 0, lsp: 1, combined: 2 };
  const byAccuracy = [...rankingPool].sort((a, b) => {
    const ma = modes[a];
    const mb = modes[b];
    const accuracyA = ma.accuracy ?? -1;
    const accuracyB = mb.accuracy ?? -1;
    if (accuracyB !== accuracyA) return accuracyB - accuracyA;
    const precisionA = ma.precision ?? -1;
    const precisionB = mb.precision ?? -1;
    if (precisionB !== precisionA) return precisionB - precisionA;
    if (ma.load.elapsedMs !== mb.load.elapsedMs) return ma.load.elapsedMs - mb.load.elapsedMs;
    return accuracyPriority[a] - accuracyPriority[b];
  });
  const byLoad = [...rankingPool].sort((a, b) => {
    const ma = modes[a];
    const mb = modes[b];
    if (ma.load.elapsedMs !== mb.load.elapsedMs) return ma.load.elapsedMs - mb.load.elapsedMs;
    if (ma.load.requests !== mb.load.requests) return ma.load.requests - mb.load.requests;
    const accuracyA = ma.accuracy ?? -1;
    const accuracyB = mb.accuracy ?? -1;
    if (accuracyB !== accuracyA) return accuracyB - accuracyA;
    return loadPriority[a] - loadPriority[b];
  });

  const combined = modes.combined;
  const lspMode = modes.lsp;
  const treeMode = modes['tree-sitter'];
  const accuracyDelta = (a: ModeEvaluation, b: ModeEvaluation): number | null => {
    if (a.status === 'unavailable' || b.status === 'unavailable' || a.accuracy === null || b.accuracy === null) {
      return null;
    }
    return a.accuracy - b.accuracy;
  };
  const loadDeltaMs = (a: ModeEvaluation, b: ModeEvaluation): number | null => {
    if (a.status === 'unavailable' || b.status === 'unavailable') return null;
    return a.load.elapsedMs - b.load.elapsedMs;
  };
  const treeSitterSummary: TreeSitterSummary = {
    status: treeParse.status,
    reason: treeParse.reason,
    grammar: treeParse.grammar
      ? { name: treeParse.grammar.name, version: treeParse.grammar.version, abiVersion: treeParse.grammar.abiVersion }
      : null,
    syntaxErrorCount: treeParse.syntaxErrors.length,
    nodeCount: treeParse.nodes.length,
    limitations: treeLimitations,
  };

  return {
    status: combined.status,
    fixtureVersion: fixture.fixtureVersion,
    language: fixture.language,
    path: fixture.path,
    positionEncoding: capabilities.positionEncoding,
    lspCapabilities: capabilities,
    treeSitter: treeSitterSummary,
    modes,
    ranking: {
      byAccuracy,
      byLoad,
      tradeoff: {
        bestAccuracy: byAccuracy[0] ?? null,
        lowestLoad: byLoad[0] ?? null,
        combinedAccuracyDeltaVsLsp: accuracyDelta(combined, lspMode),
        combinedAccuracyDeltaVsTreeSitter: accuracyDelta(combined, treeMode),
        combinedLoadDeltaMsVsLsp: loadDeltaMs(combined, lspMode),
        combinedLoadDeltaMsVsTreeSitter: loadDeltaMs(combined, treeMode),
      },
    },
    issues: [],
    limitations: [
      'load-values-are-fixture-declared; no real LSP server or Tree-sitter runtime was executed',
      'tree-sitter provides syntax structure only; semantic resolution requires LSP or a type checker',
      'lsp capabilities and dynamic-dispatch coverage depend on the existing server implementation',
      'position encoding must be negotiated before interpreting LSP line/character positions',
    ],
  };
}
