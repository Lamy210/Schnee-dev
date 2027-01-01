// IR-lite (P0) and complete IR (P1, schemaVersion=1) validator.
// Pure, local, deterministic validation. No file writes, network, or code execution.
export type IrProfile = 'auto' | 'p0' | 'p1';
export type IrLevel = 'p0' | 'p1';

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface ValidateIrOptions {
  profile?: IrProfile;
  maxBytes?: number;
  maxSteps?: number;
  maxDepth?: number;
  timeoutMs?: number;
  now?: () => number;
}

export interface ValidationLimits {
  maxBytes: number;
  maxSteps: number;
  maxDepth: number;
  timeoutMs: number;
}

export interface ValidationStats {
  bytes: number;
  steps: number;
  records: number;
}

export interface ValidationResult {
  valid: boolean;
  profile: IrProfile;
  level: IrLevel | null;
  schemaVersion: 1 | null;
  issues: ValidationIssue[];
  warnings: ValidationIssue[];
  limits: ValidationLimits;
  stats: ValidationStats;
}

export const DEFAULT_LIMITS: ValidationLimits = {
  maxBytes: 1_000_000,
  maxSteps: 10_000,
  maxDepth: 32,
  timeoutMs: 30_000,
};

export const P0_COLLECTIONS = ['snapshots', 'evidences', 'claims', 'coverages', 'steps', 'scenarios', 'docEvidences'] as const;
export const P1_COLLECTIONS = [
  ...P0_COLLECTIONS,
  'changes',
  'codeUnits',
  'edges',
  'values',
  'issues',
] as const;

const EVIDENCE_KINDS = new Set(['static', 'observed', 'manual', 'hypothesis', 'unknown']);
const CLAIM_STATUSES = new Set(['confirmed', 'inferred', 'hypothesis', 'unknown']);
const CHANGE_STATUSES = new Set(['add', 'delete', 'modify', 'rename', 'copy', 'mode', 'binary']);
const EDGE_RELATIONS = new Set(['call', 'import', 'read', 'write', 'return', 'event', 'await', 'type']);
const RESOLUTIONS = new Set(['confirmed', 'candidate', 'unknown']);
const VALUE_TYPE_KINDS = new Set(['declared', 'inferred', 'runtime']);

type JsonObject = Record<string, unknown>;
type Ctx = { issues: ValidationIssue[] };

function hasOwn(obj: unknown, key: string): boolean {
  return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function issue(ctx: Ctx, path: string, code: string, message: string): void {
  ctx.issues.push({ path, code, message });
}

function reqString(ctx: Ctx, obj: JsonObject, field: string, path: string, nonEmpty = true): string | null {
  if (!hasOwn(obj, field) || typeof obj[field] !== 'string') {
    issue(ctx, `${path}.${field}`, 'required', `${field} は文字列が必要です`);
    return null;
  }
  const value = obj[field] as string;
  if (nonEmpty && value.trim().length === 0) {
    issue(ctx, `${path}.${field}`, 'empty', `${field} は空にできません`);
    return null;
  }
  return value;
}

function reqBool(ctx: Ctx, obj: JsonObject, field: string, path: string): boolean | null {
  if (!hasOwn(obj, field) || typeof obj[field] !== 'boolean') {
    issue(ctx, `${path}.${field}`, 'required', `${field} は真偽値が必要です`);
    return null;
  }
  return obj[field] as boolean;
}

function reqInt(ctx: Ctx, obj: JsonObject, field: string, path: string, min = 0): number | null {
  if (!hasOwn(obj, field) || !Number.isInteger(obj[field]) || (obj[field] as number) < min) {
    issue(ctx, `${path}.${field}`, 'required', `${field} は ${min} 以上の整数が必要です`);
    return null;
  }
  return obj[field] as number;
}

function reqEnum(ctx: Ctx, obj: JsonObject, field: string, path: string, allowed: Set<string>): string | null {
  const value = reqString(ctx, obj, field, path);
  if (value === null) return null;
  if (!allowed.has(value)) {
    issue(ctx, `${path}.${field}`, 'enum', `${field} は ${[...allowed].join('/')} のいずれかが必要です`);
    return null;
  }
  return value;
}

function reqStringArray(ctx: Ctx, obj: JsonObject, field: string, path: string): string[] | null {
  if (!hasOwn(obj, field) || !Array.isArray(obj[field])) {
    issue(ctx, `${path}.${field}`, 'required', `${field} は文字列配列が必要です`);
    return null;
  }
  const arr = obj[field] as unknown[];
  let ok = true;
  arr.forEach((item, index) => {
    if (typeof item !== 'string' || item.trim().length === 0) {
      issue(ctx, `${path}.${field}[${index}]`, 'type', '文字列が必要です');
      ok = false;
    }
  });
  return ok ? (arr as string[]) : null;
}

function reqObject(ctx: Ctx, obj: JsonObject, field: string, path: string): JsonObject | null {
  if (!hasOwn(obj, field) || !isObject(obj[field])) {
    issue(ctx, `${path}.${field}`, 'required', `${field} はオブジェクトが必要です`);
    return null;
  }
  return obj[field] as JsonObject;
}

function requireValue(ctx: Ctx, obj: JsonObject, field: string, path: string): void {
  if (!hasOwn(obj, field)) issue(ctx, `${path}.${field}`, 'required', `${field} が必要です`);
}

function isSafeRelativePath(value: string): boolean {
  if (!value || value.includes('\0')) return false;
  if (value.startsWith('/') || value.startsWith('\\') || /^[A-Za-z]:/.test(value)) return false;
  return !value.split(/[\\/]/).includes('..');
}

function validSourceSpan(span: JsonObject): string | null {
  if (!hasOwn(span, 'path') || typeof span.path !== 'string' || !isSafeRelativePath(span.path)) {
    return 'sourceSpan.path は root 相対の安全なパスが必要です';
  }
  const keys = ['startOffset', 'endOffset', 'startLine', 'startCharacter', 'endLine', 'endCharacter'];
  for (const key of keys) {
    if (!hasOwn(span, key) || !Number.isInteger(span[key]) || (span[key] as number) < 0) {
      return `sourceSpan.${key} は 0 以上の整数が必要です`;
    }
  }
  const startOffset = span.startOffset as number;
  const endOffset = span.endOffset as number;
  const startLine = span.startLine as number;
  const endLine = span.endLine as number;
  const startCharacter = span.startCharacter as number;
  const endCharacter = span.endCharacter as number;
  if (endOffset < startOffset) return 'sourceSpan.endOffset は startOffset 以上が必要です';
  if (endLine < startLine) return 'sourceSpan.endLine は startLine 以上が必要です';
  if (endLine === startLine && endCharacter < startCharacter) {
    return 'sourceSpan.endCharacter は同じ行で startCharacter 以上が必要です';
  }
  return null;
}

function validateSpan(ctx: Ctx, obj: JsonObject, field: string, path: string): void {
  if (!hasOwn(obj, field) || !isObject(obj[field])) {
    issue(ctx, `${path}.${field}`, 'required', `${field} は sourceSpan オブジェクトが必要です`);
    return;
  }
  const error = validSourceSpan(obj[field] as JsonObject);
  if (error) issue(ctx, `${path}.${field}`, 'span', error);
}

function optionalSpanOrNull(ctx: Ctx, obj: JsonObject, field: string, path: string): void {
  if (!hasOwn(obj, field)) {
    issue(ctx, `${path}.${field}`, 'required', `${field} が必要です`);
    return;
  }
  if (obj[field] === null) return;
  if (!isObject(obj[field])) {
    issue(ctx, `${path}.${field}`, 'type', `${field} は sourceSpan または null が必要です`);
    return;
  }
  const error = validSourceSpan(obj[field] as JsonObject);
  if (error) issue(ctx, `${path}.${field}`, 'span', error);
}

function validUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

function validateSnapshot(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  reqString(ctx, rec, 'id', path);
  reqString(ctx, rec, 'baseRef', path);
  reqString(ctx, rec, 'headRef', path);
  reqString(ctx, rec, 'SHA', path);
  reqStringArray(ctx, rec, 'mergeBase', path);
  reqString(ctx, rec, 'comparisonMode', path);
  reqString(ctx, rec, 'completeness', path);
  if (p1) {
    const capturedAt = reqString(ctx, rec, 'capturedAt', path);
    if (capturedAt !== null && !validDate(capturedAt)) {
      issue(ctx, `${path}.capturedAt`, 'date', 'capturedAt は日付形式が必要です');
    }
    reqString(ctx, rec, 'environmentId', path);
    if (!hasOwn(rec, 'fileHashes') || !Array.isArray(rec.fileHashes)) {
      issue(ctx, `${path}.fileHashes`, 'required', 'fileHashes は配列が必要です');
    } else {
      (rec.fileHashes as unknown[]).forEach((item, index) => {
        const itemPath = `${path}.fileHashes[${index}]`;
        if (!isObject(item)) {
          issue(ctx, itemPath, 'type', 'fileHashes 要素はオブジェクトが必要です');
          return;
        }
        const filePath = reqString(ctx, item, 'path', itemPath);
        if (filePath !== null && !isSafeRelativePath(filePath)) {
          issue(ctx, `${itemPath}.path`, 'path', 'fileHashes.path は root 相対の安全なパスが必要です');
        }
        reqString(ctx, item, 'hash', itemPath);
      });
    }
  }
}

function validateEvidence(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  reqString(ctx, rec, 'id', path);
  reqEnum(ctx, rec, 'kind', path, EVIDENCE_KINDS);
  reqString(ctx, rec, 'locator', path);
  reqString(ctx, rec, 'snapshotId', path);
  reqString(ctx, rec, 'confidence', path);
  reqString(ctx, rec, 'limitation', path, false);
  if (p1) reqString(ctx, rec, 'verification', path);
}

function validateClaim(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  reqString(ctx, rec, 'id', path);
  reqString(ctx, rec, 'assertion', path);
  const evidenceIds = reqStringArray(ctx, rec, 'evidenceIds', path);
  const status = reqEnum(ctx, rec, 'status', path, CLAIM_STATUSES);
  if (status === 'confirmed' && evidenceIds && evidenceIds.length === 0) {
    issue(ctx, `${path}.evidenceIds`, 'semantic', 'confirmed の Claim には evidenceIds が必要です');
  }
  if (p1) {
    reqString(ctx, rec, 'scope', path);
    reqString(ctx, rec, 'applicability', path);
  }
}

function validateCoverage(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  const requested = reqInt(ctx, rec, 'requestedUnits', path);
  const covered = reqInt(ctx, rec, 'coveredUnits', path);
  if (!hasOwn(rec, 'excludedUnits') || !Array.isArray(rec.excludedUnits)) {
    issue(ctx, `${path}.excludedUnits`, 'required', 'excludedUnits は配列が必要です');
  } else {
    (rec.excludedUnits as unknown[]).forEach((item, index) => {
      const itemPath = `${path}.excludedUnits[${index}]`;
      if (p1) {
        if (!isObject(item)) {
          issue(ctx, itemPath, 'type', 'P1 の excludedUnits 要素は {unit, reason} が必要です');
          return;
        }
        reqString(ctx, item, 'unit', itemPath);
        reqString(ctx, item, 'reason', itemPath);
      } else if (typeof item === 'string') {
        if (item.trim().length === 0) issue(ctx, itemPath, 'empty', 'unit は空にできません');
      } else if (isObject(item)) {
        reqString(ctx, item, 'unit', itemPath);
        if (hasOwn(item, 'reason') && typeof item.reason !== 'string') {
          issue(ctx, `${itemPath}.reason`, 'type', 'reason は文字列が必要です');
        }
      } else {
        issue(ctx, itemPath, 'type', 'excludedUnits 要素は文字列またはオブジェクトが必要です');
      }
    });
  }
  const pendingIds = reqStringArray(ctx, rec, 'pendingIds', path);
  const complete = reqBool(ctx, rec, 'complete', path);
  if (requested !== null && covered !== null && covered > requested) {
    issue(ctx, path, 'coverage', 'coveredUnits は requestedUnits 以下が必要です');
  }
  if (complete === true && requested !== null && covered !== null) {
    if (covered !== requested) issue(ctx, path, 'coverage', 'complete=true では coveredUnits と requestedUnits が一致する必要があります');
    if (pendingIds && pendingIds.length > 0) issue(ctx, `${path}.pendingIds`, 'coverage', 'complete=true では pendingIds は空が必要です');
  }
  if (complete === false && pendingIds && pendingIds.length === 0 && Array.isArray(rec.excludedUnits) && rec.excludedUnits.length === 0) {
    issue(ctx, `${path}.pendingIds`, 'coverage', 'complete=false では pendingIds または excludedUnits が必要です');
  }
}

function validateStep(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  reqString(ctx, rec, 'id', path);
  validateSpan(ctx, rec, 'sourceSpan', path);
  reqString(ctx, rec, 'operation', path);
  requireValue(ctx, rec, 'before', path);
  requireValue(ctx, rec, 'after', path);
  reqString(ctx, rec, 'outcome', path);
  reqStringArray(ctx, rec, 'evidenceIds', path);
  if (p1) {
    reqString(ctx, rec, 'scenarioId', path);
    reqStringArray(ctx, rec, 'predecessorIds', path);
    reqInt(ctx, rec, 'index', path);
    if (!hasOwn(rec, 'iterationPath') || !Array.isArray(rec.iterationPath)) {
      issue(ctx, `${path}.iterationPath`, 'required', 'iterationPath は数値配列が必要です');
    } else {
      (rec.iterationPath as unknown[]).forEach((value, index) => {
        if (!Number.isInteger(value) || (value as number) < 0) {
          issue(ctx, `${path}.iterationPath[${index}]`, 'type', 'iterationPath 要素は 0 以上の整数が必要です');
        }
      });
    }
    reqString(ctx, rec, 'frameId', path);
    if (hasOwn(rec, 'expressionSpan')) optionalSpanOrNull(ctx, rec, 'expressionSpan', path);
    requireValue(ctx, rec, 'input', path);
    requireValue(ctx, rec, 'output', path);
    requireValue(ctx, rec, 'condition', path);
    requireValue(ctx, rec, 'result', path);
    requireValue(ctx, rec, 'effects', path);
  }
}

function validateScenario(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  reqString(ctx, rec, 'id', path);
  reqString(ctx, rec, 'title', path);
  requireValue(ctx, rec, 'input', path);
  reqStringArray(ctx, rec, 'assumptions', path);
  if (p1) {
    requireValue(ctx, rec, 'initialState', path);
    if (hasOwn(rec, 'oracle') && rec.oracle !== null && typeof rec.oracle !== 'string' && !isObject(rec.oracle)) {
      issue(ctx, `${path}.oracle`, 'type', 'oracle は文字列・オブジェクト・null が必要です');
    }
    reqString(ctx, rec, 'branchRef', path);
    reqString(ctx, rec, 'environmentId', path);
  }
}

function validateDocEvidence(ctx: Ctx, rec: JsonObject, path: string, p1: boolean): void {
  reqString(ctx, rec, 'id', path);
  reqString(ctx, rec, 'provider', path);
  const url = reqString(ctx, rec, 'officialUrl', path);
  if (url !== null && !validUrl(url)) issue(ctx, `${path}.officialUrl`, 'url', 'officialUrl は http/https URL が必要です');
  reqString(ctx, rec, 'title', path);
  reqString(ctx, rec, 'section', path);
  reqString(ctx, rec, 'product', path);
  reqString(ctx, rec, 'requestedVersion', path);
  reqString(ctx, rec, 'actualDocVersion', path);
  reqString(ctx, rec, 'matching', path);
  const retrievedAt = reqString(ctx, rec, 'retrievedAt', path);
  if (retrievedAt !== null && !validDate(retrievedAt)) {
    issue(ctx, `${path}.retrievedAt`, 'date', 'retrievedAt は日付形式が必要です');
  }
  reqString(ctx, rec, 'applicability', path);
  reqStringArray(ctx, rec, 'claimIds', path);
  if (p1 && hasOwn(rec, 'sourceRevision') && rec.sourceRevision !== null && typeof rec.sourceRevision !== 'string') {
    issue(ctx, `${path}.sourceRevision`, 'type', 'sourceRevision は文字列または null が必要です');
  }
}

function validateChange(ctx: Ctx, rec: JsonObject, path: string): void {
  reqString(ctx, rec, 'id', path);
  const status = reqEnum(ctx, rec, 'status', path, CHANGE_STATUSES);
  for (const field of ['oldPath', 'newPath']) {
    if (!hasOwn(rec, field) || (rec[field] !== null && typeof rec[field] !== 'string')) {
      issue(ctx, `${path}.${field}`, 'required', `${field} は文字列または null が必要です`);
    } else if (typeof rec[field] === 'string' && !isSafeRelativePath(rec[field] as string)) {
      issue(ctx, `${path}.${field}`, 'path', `${field} は root 相対の安全なパスが必要です`);
    }
  }
  if (status === 'add') {
    if (rec.oldPath !== null || typeof rec.newPath !== 'string') issue(ctx, path, 'semantic', 'add は oldPath=null と newPath が必要です');
  } else if (status === 'delete') {
    if (typeof rec.oldPath !== 'string' || rec.newPath !== null) issue(ctx, path, 'semantic', 'delete は oldPath と newPath=null が必要です');
  } else if (status === 'binary') {
    if (rec.oldPath === null && rec.newPath === null) {
      issue(ctx, path, 'semantic', 'binary は oldPath または newPath の文字列が必要です');
    }
  } else if (status) {
    if (typeof rec.oldPath !== 'string' || typeof rec.newPath !== 'string') {
      issue(ctx, path, 'semantic', `${status} は oldPath/newPath の文字列が必要です`);
    }
  }
  if (status === 'add') {
    if (!hasOwn(rec, 'oldSpan') || rec.oldSpan !== null) issue(ctx, `${path}.oldSpan`, 'semantic', 'add の oldSpan は null が必要です');
  } else {
    optionalSpanOrNull(ctx, rec, 'oldSpan', path);
  }
  if (status === 'delete') {
    if (!hasOwn(rec, 'newSpan') || rec.newSpan !== null) issue(ctx, `${path}.newSpan`, 'semantic', 'delete の newSpan は null が必要です');
  } else {
    optionalSpanOrNull(ctx, rec, 'newSpan', path);
  }
  if (!hasOwn(rec, 'exactLines') || !Array.isArray(rec.exactLines)) {
    issue(ctx, `${path}.exactLines`, 'required', 'exactLines は配列が必要です');
  } else {
    (rec.exactLines as unknown[]).forEach((item, index) => {
      const itemPath = `${path}.exactLines[${index}]`;
      if (!isObject(item)) {
        issue(ctx, itemPath, 'type', 'exactLines 要素はオブジェクトが必要です');
        return;
      }
      for (const field of ['oldLine', 'newLine']) {
        if (!hasOwn(item, field) || (item[field] !== null && (!Number.isInteger(item[field]) || (item[field] as number) < 0))) {
          issue(ctx, `${itemPath}.${field}`, 'type', `${field} は 0 以上の整数または null が必要です`);
        }
      }
    });
  }
  reqStringArray(ctx, rec, 'reasonEvidenceIds', path);
  reqStringArray(ctx, rec, 'impactIds', path);
}

function validateCodeUnit(ctx: Ctx, rec: JsonObject, path: string): void {
  reqString(ctx, rec, 'id', path);
  validateSpan(ctx, rec, 'span', path);
  reqString(ctx, rec, 'exactText', path, false);
  reqString(ctx, rec, 'kind', path);
  if (!hasOwn(rec, 'parentId') || (rec.parentId !== null && typeof rec.parentId !== 'string')) {
    issue(ctx, `${path}.parentId`, 'required', 'parentId は文字列または null が必要です');
  }
  if (hasOwn(rec, 'symbolId') && rec.symbolId !== null && typeof rec.symbolId !== 'string') {
    issue(ctx, `${path}.symbolId`, 'type', 'symbolId は文字列または null が必要です');
  }
  reqStringArray(ctx, rec, 'evidenceIds', path);
}

function validateEdge(ctx: Ctx, rec: JsonObject, path: string): void {
  reqString(ctx, rec, 'from', path);
  reqString(ctx, rec, 'to', path);
  reqEnum(ctx, rec, 'relation', path, EDGE_RELATIONS);
  reqStringArray(ctx, rec, 'evidenceIds', path);
  reqEnum(ctx, rec, 'resolution', path, RESOLUTIONS);
}

function validateValue(ctx: Ctx, rec: JsonObject, path: string): void {
  reqString(ctx, rec, 'logicalId', path);
  const typeObj = reqObject(ctx, rec, 'type', path);
  if (typeObj) {
    reqEnum(ctx, typeObj, 'kind', `${path}.type`, VALUE_TYPE_KINDS);
    reqString(ctx, typeObj, 'text', `${path}.type`);
  }
  reqString(ctx, rec, 'preview', path, false);
  reqString(ctx, rec, 'origin', path);
  if (hasOwn(rec, 'refId') && rec.refId !== null && typeof rec.refId !== 'string') {
    issue(ctx, `${path}.refId`, 'type', 'refId は文字列または null が必要です');
  }
  reqBool(ctx, rec, 'mutation', path);
  reqBool(ctx, rec, 'truncated', path);
}

function validateRootCauseIssue(ctx: Ctx, rec: JsonObject, path: string): void {
  reqString(ctx, rec, 'id', path);
  reqString(ctx, rec, 'symptom', path);
  reqString(ctx, rec, 'firstDivergenceStep', path);
  reqString(ctx, rec, 'directCause', path);
  reqStringArray(ctx, rec, 'rootCauseHypotheses', path);
  reqStringArray(ctx, rec, 'contributors', path);
  reqString(ctx, rec, 'trigger', path);
  reqString(ctx, rec, 'impact', path);
  reqString(ctx, rec, 'severity', path);
  reqString(ctx, rec, 'confidence', path);
  reqStringArray(ctx, rec, 'regressionTestIds', path);
}

function measureDepth(value: unknown): number {
  if (value === null || typeof value !== 'object') return 0;
  const stack: Array<[unknown, number]> = [[value, 1]];
  const seen = new WeakSet<object>();
  let deepest = 0;
  while (stack.length > 0) {
    const [current, depth] = stack.pop() as [unknown, number];
    if (depth > deepest) deepest = depth;
    if (current === null || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    const values = Array.isArray(current) ? current : Object.values(current as JsonObject);
    for (const child of values) {
      if (child !== null && typeof child === 'object') stack.push([child, depth + 1]);
    }
  }
  return deepest;
}

function collection(input: JsonObject, name: string): JsonObject[] {
  const value = input[name];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is JsonObject => isObject(item));
}

function idsOf(input: JsonObject, name: string, key = 'id'): Set<string> {
  const result = new Set<string>();
  for (const rec of collection(input, name)) {
    const id = rec[key];
    if (typeof id === 'string' && id.length > 0) result.add(id);
  }
  return result;
}

function checkRefs(
  ctx: Ctx,
  obj: JsonObject,
  field: string,
  path: string,
  known: Set<string>,
  code: string,
): void {
  if (!hasOwn(obj, field)) return;
  const value = obj[field];
  if (typeof value === 'string') {
    if (!known.has(value)) issue(ctx, `${path}.${field}`, code, `参照先が存在しません: ${value}`);
    return;
  }
  if (!Array.isArray(value)) return;
  value.forEach((item, index) => {
    if (typeof item === 'string' && !known.has(item)) {
      issue(ctx, `${path}.${field}[${index}]`, code, `参照先が存在しません: ${item}`);
    }
  });
}

export function validateIr(input: unknown, options: ValidateIrOptions = {}): ValidationResult {
  const ctx: Ctx = { issues: [] };
  const rawTimeout = options.timeoutMs ?? DEFAULT_LIMITS.timeoutMs;
  const timeoutValid = Number.isInteger(rawTimeout) && rawTimeout >= 0;
  if (!timeoutValid) {
    issue(ctx, 'options.timeoutMs', 'invalid-option', 'timeoutMs は0以上の整数が必要です');
  }
  const limits: ValidationLimits = {
    maxBytes: options.maxBytes ?? DEFAULT_LIMITS.maxBytes,
    maxSteps: options.maxSteps ?? DEFAULT_LIMITS.maxSteps,
    maxDepth: options.maxDepth ?? DEFAULT_LIMITS.maxDepth,
    timeoutMs: timeoutValid ? rawTimeout : 0,
  };
  const profile: IrProfile = options.profile ?? 'auto';
  const now = options.now ?? Date.now;
  const startedAt = now();
  const deadline = startedAt + limits.timeoutMs;
  let timeoutIssued = false;
  const checkTimeout = (): boolean => {
    if (limits.timeoutMs <= 0 || now() >= deadline) {
      if (!timeoutIssued) {
        timeoutIssued = true;
        issue(ctx, '$', 'limit-timeout', `検証が ${limits.timeoutMs}ms の上限を超えました`);
      }
      return true;
    }
    return false;
  };
  let bytes = 0;
  try {
    const serialized = JSON.stringify(input);
    bytes = Buffer.byteLength(serialized ?? '', 'utf8');
  } catch {
    issue(ctx, '$', 'serialization', '入力を JSON に変換できません');
  }
  if (bytes > limits.maxBytes) {
    issue(ctx, '$', 'limit-bytes', `入力 ${bytes} bytes が上限 ${limits.maxBytes} を超えています`);
  }
  const depth = measureDepth(input);
  if (depth > limits.maxDepth) {
    issue(ctx, '$', 'limit-depth', `入力の深さ ${depth} が上限 ${limits.maxDepth} を超えています`);
  }
  if (!isObject(input)) {
    issue(ctx, '$', 'type', 'IR は JSON オブジェクトが必要です');
    return {
      valid: false,
      profile,
      level: null,
      schemaVersion: null,
      issues: ctx.issues,
      warnings: [],
      limits,
      stats: { bytes, steps: 0, records: 0 },
    };
  }
  if (checkTimeout()) {
    return {
      valid: false,
      profile,
      level: null,
      schemaVersion: null,
      issues: ctx.issues,
      warnings: [],
      limits,
      stats: { bytes, steps: Array.isArray(input.steps) ? input.steps.length : 0, records: 0 },
    };
  }

  const hasVersion = hasOwn(input, 'schemaVersion');
  const wantsP1 = profile === 'p1' || (profile === 'auto' && hasVersion);
  let level: IrLevel = profile === 'p0' || (profile === 'auto' && !hasVersion) ? 'p0' : 'p1';
  if (profile === 'p0' && hasVersion) {
    issue(ctx, 'schemaVersion', 'profile-p0', 'P0 は schemaVersion を名乗れません');
  }
  if (wantsP1) {
    if (!hasOwn(input, 'schemaVersion') || input.schemaVersion !== 1) {
      issue(ctx, 'schemaVersion', 'schema-version', 'P1 は schemaVersion: 1 が必要です');
    }
  }

  const requiredCollections: readonly string[] = wantsP1 ? P1_COLLECTIONS : ['snapshots'];
  for (const name of requiredCollections) {
    if (!hasOwn(input, name)) {
      issue(ctx, name, 'missing-collection', `${name} 配列が必要です`);
    } else if (!Array.isArray(input[name])) {
      issue(ctx, name, 'type', `${name} は配列が必要です`);
    }
  }
  if (hasOwn(input, 'snapshots') && Array.isArray(input.snapshots) && input.snapshots.length === 0) {
    issue(ctx, 'snapshots', 'empty', 'snapshots は1件以上必要です');
  }
  if (!wantsP1) {
    for (const name of P0_COLLECTIONS) {
      if (hasOwn(input, name) && !Array.isArray(input[name])) {
        issue(ctx, name, 'type', `${name} は配列が必要です`);
      }
    }
  }

  const seenIds = new Map<string, string>();
  const registerId = (id: string | null, path: string): void => {
    if (!id) return;
    const previous = seenIds.get(id);
    if (previous) issue(ctx, path, 'duplicate-id', `ID ${id} が重複しています（${previous}）`);
    else seenIds.set(id, path);
  };

  const runRecords = (name: string, validate: (rec: JsonObject, path: string) => void): void => {
    if (!hasOwn(input, name) || !Array.isArray(input[name])) return;
    for (let index = 0; index < (input[name] as unknown[]).length; index += 1) {
      if (checkTimeout()) return;
      const record = (input[name] as unknown[])[index];
      const path = `${name}[${index}]`;
      if (!isObject(record)) {
        issue(ctx, path, 'type', 'レコードは JSON オブジェクトが必要です');
        continue;
      }
      validate(record, path);
      if (typeof record.id === 'string') registerId(record.id, path);
      if (name === 'values' && typeof record.logicalId === 'string') registerId(record.logicalId, path);
    }
  };

  runRecords('snapshots', (rec, path) => validateSnapshot(ctx, rec, path, wantsP1));
  runRecords('evidences', (rec, path) => validateEvidence(ctx, rec, path, wantsP1));
  runRecords('claims', (rec, path) => validateClaim(ctx, rec, path, wantsP1));
  runRecords('coverages', (rec, path) => validateCoverage(ctx, rec, path, wantsP1));
  runRecords('steps', (rec, path) => validateStep(ctx, rec, path, wantsP1));
  runRecords('scenarios', (rec, path) => validateScenario(ctx, rec, path, wantsP1));
  runRecords('docEvidences', (rec, path) => validateDocEvidence(ctx, rec, path, wantsP1));
  if (wantsP1) {
    runRecords('changes', (rec, path) => validateChange(ctx, rec, path));
    runRecords('codeUnits', (rec, path) => validateCodeUnit(ctx, rec, path));
    runRecords('edges', (rec, path) => validateEdge(ctx, rec, path));
    runRecords('values', (rec, path) => validateValue(ctx, rec, path));
    runRecords('issues', (rec, path) => validateRootCauseIssue(ctx, rec, path));
  }

  const stepsCount = Array.isArray(input.steps) ? input.steps.length : 0;
  if (stepsCount > limits.maxSteps) {
    issue(ctx, 'steps', 'limit-steps', `steps ${stepsCount} 件が上限 ${limits.maxSteps} を超えています`);
  }

  const snapshotIds = idsOf(input, 'snapshots');
  const evidenceIds = idsOf(input, 'evidences');
  const claimIds = idsOf(input, 'claims');
  const stepIds = idsOf(input, 'steps');
  const scenarioIds = idsOf(input, 'scenarios');
  const codeUnitIds = idsOf(input, 'codeUnits');
  const valueIds = idsOf(input, 'values', 'logicalId');

  for (const [name, validator] of [
    ['evidences', (rec: JsonObject, path: string) => checkRefs(ctx, rec, 'snapshotId', path, snapshotIds, 'ref-snapshot')],
    ['claims', (rec: JsonObject, path: string) => checkRefs(ctx, rec, 'evidenceIds', path, evidenceIds, 'ref-evidence')],
    ['steps', (rec: JsonObject, path: string) => {
      checkRefs(ctx, rec, 'evidenceIds', path, evidenceIds, 'ref-evidence');
      checkRefs(ctx, rec, 'scenarioId', path, scenarioIds, 'ref-scenario');
      checkRefs(ctx, rec, 'predecessorIds', path, stepIds, 'ref-step');
    }],
    ['docEvidences', (rec: JsonObject, path: string) => checkRefs(ctx, rec, 'claimIds', path, claimIds, 'ref-claim')],
    ['changes', (rec: JsonObject, path: string) => checkRefs(ctx, rec, 'reasonEvidenceIds', path, evidenceIds, 'ref-evidence')],
    ['codeUnits', (rec: JsonObject, path: string) => {
      checkRefs(ctx, rec, 'evidenceIds', path, evidenceIds, 'ref-evidence');
      checkRefs(ctx, rec, 'parentId', path, codeUnitIds, 'ref-code-unit');
    }],
    ['edges', (rec: JsonObject, path: string) => {
      checkRefs(ctx, rec, 'evidenceIds', path, evidenceIds, 'ref-evidence');
      checkRefs(ctx, rec, 'from', path, codeUnitIds, 'ref-code-unit');
      checkRefs(ctx, rec, 'to', path, codeUnitIds, 'ref-code-unit');
    }],
    ['values', (rec: JsonObject, path: string) => checkRefs(ctx, rec, 'refId', path, valueIds, 'ref-value')],
    ['issues', (rec: JsonObject, path: string) => checkRefs(ctx, rec, 'firstDivergenceStep', path, stepIds, 'ref-step')],
  ] as Array<[string, (rec: JsonObject, path: string) => void]>) {
    if (!hasOwn(input, name) || !Array.isArray(input[name])) continue;
    for (let index = 0; index < (input[name] as unknown[]).length; index += 1) {
      if (checkTimeout()) break;
      const rec = (input[name] as unknown[])[index];
      if (isObject(rec)) validator(rec, `${name}[${index}]`);
    }
  }

  let records = 0;
  for (const name of P1_COLLECTIONS) {
    if (Array.isArray(input[name])) records += (input[name] as unknown[]).length;
  }
  const valid = ctx.issues.length === 0;
  const finalLevel = valid ? level : null;
  return {
    valid,
    profile,
    level: finalLevel,
    schemaVersion: finalLevel === 'p1' ? 1 : null,
    issues: ctx.issues,
    warnings: [],
    limits,
    stats: { bytes, steps: stepsCount, records },
  };
}
