// Tree-sitter grammar compatibility and CST normalization for P2 (task 4.3).
// This module does not load a native Tree-sitter runtime or grammar. It validates
// pinned grammar metadata and normalizes prepared CST data with UTF-8 byte positions.
import path from 'node:path';
import {
  createUtf8Index,
  offsetToLspPosition,
  type Utf8Index,
} from './position-encoding.ts';

export const MIN_TREE_SITTER_ABI = 13;
export const MAX_TREE_SITTER_ABI = 15;

export interface TreeSitterGrammar {
  name: string;
  version: string;
  abiVersion: number;
  fileExtensions: string[];
}

export interface TreeSitterIssue {
  path: string;
  code: string;
  message: string;
}

export interface GrammarValidation {
  valid: boolean;
  status: 'available' | 'unavailable';
  reason: string | null;
  grammar: TreeSitterGrammar | null;
  issues: TreeSitterIssue[];
  limitations: string[];
}

export interface GrammarSelection {
  status: 'available' | 'unavailable';
  reason: string | null;
  grammar: TreeSitterGrammar | null;
  issues: TreeSitterIssue[];
}

export interface TreeSitterPoint {
  row: number;
  column: number;
}

export interface TreeSitterNodeInput {
  type: string;
  named?: boolean;
  missing?: boolean;
  startByte: number;
  endByte: number;
  startPosition?: TreeSitterPoint;
  endPosition?: TreeSitterPoint;
  text?: string;
  children?: TreeSitterNodeInput[];
}

export interface TreeSitterTreeInput {
  language: string;
  rootNode: TreeSitterNodeInput;
}

export interface TreeSitterSourceSpan {
  startOffset: number;
  endOffset: number;
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
}

export interface TreeSitterNodeRecord {
  type: string;
  named: boolean;
  missing: boolean;
  startByte: number;
  endByte: number;
  startPosition: TreeSitterPoint;
  endPosition: TreeSitterPoint;
  sourceSpan: TreeSitterSourceSpan;
  text?: string;
}

export interface TreeSitterParseResult {
  status: 'complete' | 'partial' | 'unavailable';
  reason: string | null;
  grammar: TreeSitterGrammar | null;
  nodes: TreeSitterNodeRecord[];
  syntaxErrors: TreeSitterNodeRecord[];
  coverage: {
    includedNodes: number;
    errorNodes: number;
    truncated: boolean;
    complete: boolean;
  };
  issues: TreeSitterIssue[];
  limitations: string[];
  semanticResolution: 'not-evaluated';
}

export interface TreeSitterParseOptions {
  maxNodes?: number;
  maxDepth?: number;
}

const GRAMMAR_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const GRAMMAR_VERSION_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$/;
const EXTENSION_PATTERN = /^\.[A-Za-z0-9][A-Za-z0-9._-]*$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function grammarIssue(issues: TreeSitterIssue[], field: string, code: string, message: string): void {
  issues.push({ path: field, code, message });
}

export function validateTreeSitterGrammar(input: unknown): GrammarValidation {
  const issues: TreeSitterIssue[] = [];
  const unavailable = (): GrammarValidation => ({
    valid: false,
    status: 'unavailable',
    reason: issues[0]?.code ?? 'invalid-grammar',
    grammar: null,
    issues,
    limitations: ['native-tree-sitter-runtime-not-loaded'],
  });

  if (!isObject(input)) {
    grammarIssue(issues, '$', 'invalid-type', 'grammar はオブジェクトが必要です');
    return unavailable();
  }
  const name = input.name;
  if (typeof name !== 'string' || !GRAMMAR_NAME_PATTERN.test(name)) {
    grammarIssue(issues, 'name', 'invalid-name', 'grammar name が不正です');
  }
  const version = input.version;
  if (typeof version !== 'string' || !GRAMMAR_VERSION_PATTERN.test(version)) {
    grammarIssue(issues, 'version', 'invalid-version', 'grammar version は固定された版番号が必要です');
  }
  const abiVersion = input.abiVersion;
  if (typeof abiVersion !== 'number' || !Number.isInteger(abiVersion) || abiVersion < 1) {
    grammarIssue(issues, 'abiVersion', 'invalid-abi', 'abiVersion は正の整数が必要です');
  } else if (abiVersion < MIN_TREE_SITTER_ABI || abiVersion > MAX_TREE_SITTER_ABI) {
    grammarIssue(
      issues,
      'abiVersion',
      'grammar-abi-incompatible',
      `対応 ABI は ${MIN_TREE_SITTER_ABI}–${MAX_TREE_SITTER_ABI} です（${abiVersion}）`,
    );
  }
  const fileExtensions = input.fileExtensions;
  if (!Array.isArray(fileExtensions) || fileExtensions.length === 0) {
    grammarIssue(issues, 'fileExtensions', 'invalid-extensions', 'fileExtensions は非空の配列が必要です');
  } else {
    for (let i = 0; i < fileExtensions.length; i += 1) {
      const ext = fileExtensions[i];
      if (typeof ext !== 'string' || !EXTENSION_PATTERN.test(ext)) {
        grammarIssue(issues, `fileExtensions[${i}]`, 'invalid-extensions', 'file extension が不正です');
      }
    }
  }
  if (issues.length > 0) return unavailable();

  return {
    valid: true,
    status: 'available',
    reason: null,
    grammar: {
      name: name as string,
      version: version as string,
      abiVersion: abiVersion as number,
      fileExtensions: (fileExtensions as string[]).map((ext) => ext.toLowerCase()),
    },
    issues: [],
    limitations: ['native-tree-sitter-runtime-not-loaded'],
  };
}

export function selectTreeSitterGrammar(
  grammars: unknown,
  options: { language: string; filePath: string; grammarVersion?: string },
): GrammarSelection {
  const issues: TreeSitterIssue[] = [];
  if (!Array.isArray(grammars) || grammars.length === 0) {
    return {
      status: 'unavailable',
      reason: 'grammar-not-installed',
      grammar: null,
      issues: [{ path: 'grammars', code: 'grammar-not-installed', message: '導入済み grammar がありません' }],
    };
  }
  const extension = path.extname(options.filePath).toLowerCase();
  let languageSeen = false;
  let invalidReason: string | null = null;
  const validCandidates: TreeSitterGrammar[] = [];
  for (let i = 0; i < grammars.length; i += 1) {
    const validation = validateTreeSitterGrammar(grammars[i]);
    const raw = grammars[i];
    if (!validation.valid || !validation.grammar) {
      if (isObject(raw) && raw.name === options.language) {
        languageSeen = true;
        if (invalidReason === null) invalidReason = validation.reason;
      }
      issues.push(...validation.issues.map((issue) => ({ ...issue, path: `grammars[${i}].${issue.path}` })));
      continue;
    }
    const grammar = validation.grammar;
    if (grammar.name !== options.language) continue;
    languageSeen = true;
    if (!grammar.fileExtensions.includes(extension)) continue;
    validCandidates.push(grammar);
  }
  if (!languageSeen) {
    return {
      status: 'unavailable',
      reason: 'grammar-not-installed',
      grammar: null,
      issues: [{ path: 'language', code: 'grammar-not-installed', message: `grammar が未導入です: ${options.language}` }],
    };
  }
  if (validCandidates.length === 0) {
    return {
      status: 'unavailable',
      reason: invalidReason ?? 'grammar-extension-mismatch',
      grammar: null,
      issues: issues.length > 0
        ? issues
        : [{ path: 'filePath', code: 'grammar-extension-mismatch', message: `拡張子に一致する grammar がありません: ${extension}` }],
    };
  }
  const pinned = options.grammarVersion === undefined
    ? validCandidates
    : validCandidates.filter((grammar) => grammar.version === options.grammarVersion);
  if (pinned.length === 0) {
    return {
      status: 'unavailable',
      reason: 'grammar-version-not-installed',
      grammar: null,
      issues: [{ path: 'version', code: 'grammar-version-not-installed', message: '指定した grammar 版が導入されていません' }],
    };
  }
  const versions = new Set(pinned.map((grammar) => grammar.version));
  if (versions.size > 1 && options.grammarVersion === undefined) {
    return {
      status: 'unavailable',
      reason: 'grammar-version-ambiguous',
      grammar: null,
      issues: [{ path: 'version', code: 'grammar-version-ambiguous', message: '固定版を指定してください（複数版が存在）' }],
    };
  }
  return { status: 'available', reason: null, grammar: pinned[0], issues: [] };
}

function emptyParseResult(reason: string, issues: TreeSitterIssue[] = []): TreeSitterParseResult {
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

function isPoint(value: unknown): value is TreeSitterPoint {
  return isObject(value)
    && typeof value.row === 'number'
    && Number.isInteger(value.row)
    && value.row >= 0
    && typeof value.column === 'number'
    && Number.isInteger(value.column)
    && value.column >= 0;
}

function byteLineStarts(bytes: Buffer): number[] {
  const starts = [0];
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0x0a) starts.push(i + 1);
  }
  return starts;
}

function bytePointAt(starts: number[], byteOffset: number): TreeSitterPoint {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (starts[mid] <= byteOffset) low = mid;
    else high = mid - 1;
  }
  return { row: low, column: byteOffset - starts[low] };
}

export function parseTreeSitterTree(
  text: string,
  grammarInput: unknown,
  treeInput: unknown,
  options: TreeSitterParseOptions = {},
): TreeSitterParseResult {
  if (typeof text !== 'string') return emptyParseResult('invalid-text', [{ path: 'text', code: 'invalid-text', message: 'text は文字列が必要です' }]);
  const grammarValidation = validateTreeSitterGrammar(grammarInput);
  if (!grammarValidation.valid || !grammarValidation.grammar) {
    return emptyParseResult(grammarValidation.reason ?? 'invalid-grammar', grammarValidation.issues);
  }
  const grammar = grammarValidation.grammar;

  const maxNodes = options.maxNodes === undefined ? 10000 : options.maxNodes;
  const maxDepth = options.maxDepth === undefined ? 256 : options.maxDepth;
  if (!Number.isInteger(maxNodes) || maxNodes < 1 || !Number.isInteger(maxDepth) || maxDepth < 1) {
    return emptyParseResult('invalid-options', [{ path: 'options', code: 'invalid-options', message: 'maxNodes / maxDepth は正の整数が必要です' }]);
  }
  if (!isObject(treeInput)) {
    return emptyParseResult('invalid-tree', [{ path: 'tree', code: 'invalid-tree', message: 'tree はオブジェクトが必要です' }]);
  }
  if (typeof treeInput.language !== 'string' || treeInput.language !== grammar.name) {
    return emptyParseResult('language-mismatch', [{ path: 'tree.language', code: 'language-mismatch', message: 'tree.language が grammar.name と一致しません' }]);
  }
  if (!isObject(treeInput.rootNode)) {
    return emptyParseResult('invalid-tree', [{ path: 'tree.rootNode', code: 'invalid-tree', message: 'rootNode が必要です' }]);
  }

  const bytes = Buffer.from(text, 'utf8');
  const index: Utf8Index = createUtf8Index(text);
  const lineStarts = byteLineStarts(bytes);
  const issues: TreeSitterIssue[] = [];
  const nodes: TreeSitterNodeRecord[] = [];
  const truncated = { value: false };
  let partialReason: string | null = null;
  let notedLimitNodes = false;
  let notedLimitDepth = false;

  const notePartial = (code: string): void => {
    if (partialReason === null) partialReason = code;
  };
  const addIssue = (at: string, code: string, message: string): void => {
    issues.push({ path: at, code, message });
    notePartial(code);
  };

  let rootValid = true;
  const visit = (
    input: unknown,
    depth: number,
    at: string,
    parentRange: { startByte: number; endByte: number } | null,
  ): void => {
    if (depth > maxDepth) {
      truncated.value = true;
      if (!notedLimitDepth) {
        notedLimitDepth = true;
        addIssue(at, 'limit-depth', `maxDepth (${maxDepth}) を超えました`);
      }
      return;
    }
    if (nodes.length >= maxNodes) {
      truncated.value = true;
      if (!notedLimitNodes) {
        notedLimitNodes = true;
        addIssue(at, 'limit-nodes', `maxNodes (${maxNodes}) を超えました`);
      }
      return;
    }
    if (!isObject(input)) {
      addIssue(at, 'invalid-node', 'node はオブジェクトが必要です');
      if (depth === 1) rootValid = false;
      return;
    }
    const type = input.type;
    if (typeof type !== 'string' || type.length === 0) {
      addIssue(`${at}.type`, 'invalid-node', 'node.type は非空文字列が必要です');
      if (depth === 1) rootValid = false;
      return;
    }
    const startByte = input.startByte;
    const endByte = input.endByte;
    if (
      typeof startByte !== 'number' || !Number.isInteger(startByte) || startByte < 0 ||
      typeof endByte !== 'number' || !Number.isInteger(endByte) || endByte < 0 ||
      startByte > endByte || endByte > bytes.length
    ) {
      addIssue(at, 'invalid-span', 'node の byte 範囲が不正です');
      if (depth === 1) rootValid = false;
      return;
    }
    const startOffset = index.toCodeUnit(startByte);
    const endOffset = index.toCodeUnit(endByte);
    if (startOffset === null || endOffset === null) {
      addIssue(at, 'invalid-byte-boundary', 'node の byte 範囲が UTF-8 の文字境界にありません');
      if (depth === 1) rootValid = false;
      return;
    }
    if (parentRange && (startByte < parentRange.startByte || endByte > parentRange.endByte)) {
      addIssue(at, 'child-outside-parent', '子 node が親 node の範囲外です');
      if (depth === 1) rootValid = false;
      return;
    }
    const derivedStart = bytePointAt(lineStarts, startByte);
    const derivedEnd = bytePointAt(lineStarts, endByte);
    const suppliedStart = input.startPosition;
    const suppliedEnd = input.endPosition;
    if (suppliedStart !== undefined) {
      if (!isPoint(suppliedStart)) {
        addIssue(`${at}.startPosition`, 'invalid-position', 'startPosition が不正です');
      } else if (suppliedStart.row !== derivedStart.row || suppliedStart.column !== derivedStart.column) {
        addIssue(`${at}.startPosition`, 'position-mismatch', 'startPosition が byte 範囲から導出した位置と一致しません');
      }
    }
    if (suppliedEnd !== undefined) {
      if (!isPoint(suppliedEnd)) {
        addIssue(`${at}.endPosition`, 'invalid-position', 'endPosition が不正です');
      } else if (suppliedEnd.row !== derivedEnd.row || suppliedEnd.column !== derivedEnd.column) {
        addIssue(`${at}.endPosition`, 'position-mismatch', 'endPosition が byte 範囲から導出した位置と一致しません');
      }
    }
    const normalizedStart = offsetToLspPosition(text, startOffset, 'utf-16');
    const normalizedEnd = offsetToLspPosition(text, endOffset, 'utf-16');
    if (!normalizedStart || !normalizedEnd) {
      addIssue(at, 'invalid-span', 'source span を正規化できません');
      if (depth === 1) rootValid = false;
      return;
    }
    if (input.text !== undefined) {
      if (typeof input.text !== 'string') {
        addIssue(`${at}.text`, 'invalid-text', 'node.text は文字列が必要です');
      } else {
        const actual = bytes.subarray(startByte, endByte).toString('utf8');
        if (actual !== input.text) {
          addIssue(`${at}.text`, 'text-mismatch', 'node.text が byte 範囲の内容と一致しません');
        }
      }
    }
    const named = typeof input.named === 'boolean' ? input.named : true;
    const missing = typeof input.missing === 'boolean' ? input.missing : false;
    const record: TreeSitterNodeRecord = {
      type,
      named,
      missing,
      startByte,
      endByte,
      startPosition: derivedStart,
      endPosition: derivedEnd,
      sourceSpan: {
        startOffset,
        endOffset,
        startLine: normalizedStart.line,
        startCharacter: normalizedStart.character,
        endLine: normalizedEnd.line,
        endCharacter: normalizedEnd.character,
      },
    };
    if (typeof input.text === 'string') record.text = input.text;
    nodes.push(record);

    const children = input.children;
    if (children !== undefined) {
      if (!Array.isArray(children)) {
        addIssue(`${at}.children`, 'invalid-node', 'children は配列が必要です');
        return;
      }
      for (let i = 0; i < children.length; i += 1) {
        visit(children[i], depth + 1, `${at}.children[${i}]`, { startByte, endByte });
      }
    }
  };

  visit(treeInput.rootNode, 1, 'tree.rootNode', null);
  if (!rootValid) {
    return {
      ...emptyParseResult('invalid-tree', issues),
      grammar,
    };
  }

  const syntaxErrors = nodes.filter((node) => node.type === 'ERROR' || node.missing);
  let status: 'complete' | 'partial' | 'unavailable' = 'complete';
  let reason: string | null = null;
  if (syntaxErrors.length > 0) {
    status = 'partial';
    reason = 'syntax-error';
  } else if (truncated.value || issues.length > 0) {
    status = 'partial';
    reason = partialReason ?? 'tree-inconsistent';
  }
  return {
    status,
    reason,
    grammar,
    nodes,
    syntaxErrors,
    coverage: {
      includedNodes: nodes.length,
      errorNodes: syntaxErrors.length,
      truncated: truncated.value,
      complete: status === 'complete',
    },
    issues,
    limitations: [
      'syntax-only: type, evaluation order and runtime values are not resolved',
      'native-tree-sitter-runtime-not-loaded',
    ],
    semanticResolution: 'not-evaluated',
  };
}
