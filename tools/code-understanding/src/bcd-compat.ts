// Local Browser Compat Data (BCD) fixture loader, schema migration, and lookup.
// Deterministic, offline, and fixture-oriented. Does not fetch upstream data.
export interface VersionRange {
  start: string;
  end: string;
}

export interface BcdSupportStatement {
  versionAdded: string | null;
  versionRemoved: string | null;
  range: VersionRange | null;
  flags: string[];
  partial: boolean;
  notes: string | null;
  derivedFrom: string | null;
}

export interface BcdDataset {
  schemaVersion: 2;
  datasetVersion: string;
  entries: Record<string, Record<string, BcdSupportStatement[]>>;
}

export interface BcdIssue {
  path: string;
  code: string;
  message: string;
}

export interface BcdLookupQuery {
  api: string;
  browser: string;
  version: string;
}

export interface BcdStatementEvaluation extends BcdSupportStatement {
  matched: boolean;
  reason: string;
  statementStatus: 'supported' | 'partial' | 'flagged' | 'unsupported' | 'unknown';
}

export interface BcdLookupResult {
  datasetVersion: string;
  api: string;
  browser: string;
  targetVersion: string;
  status: 'supported' | 'partial' | 'flagged' | 'unsupported' | 'unknown';
  reason: string;
  basis: 'direct' | 'browser-derived' | 'unknown';
  derivedFrom: string | null;
  correctness: 'not-evaluated';
  statements: BcdStatementEvaluation[];
}

const VERSION_RE = /^\d+(\.\d+){0,3}$/;
const STATEMENT_KEYS = new Set([
  'versionAdded',
  'versionRemoved',
  'range',
  'flags',
  'partial',
  'notes',
  'derivedFrom',
]);

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function has(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function pick(obj: Record<string, unknown>, camel: string, snake: string, fallback: unknown): unknown {
  if (has(obj, camel)) return obj[camel];
  if (has(obj, snake)) return obj[snake];
  return fallback;
}

export function parseBrowserVersion(value: string): number[] | null {
  if (typeof value !== 'string' || !VERSION_RE.test(value)) return null;
  return value.split('.').map((part) => Number(part));
}

/** Numeric segment comparison; string lexicographic order is never used. */
export function compareBrowserVersions(a: string, b: string): number | null {
  const left = parseBrowserVersion(a);
  const right = parseBrowserVersion(b);
  if (!left || !right) return null;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const x = left[i] ?? 0;
    const y = right[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

function normalizeRange(raw: unknown): VersionRange | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw) && raw.length === 2) {
    if (typeof raw[0] === 'string' && typeof raw[1] === 'string') return { start: raw[0], end: raw[1] };
    return undefined;
  }
  if (isObject(raw) && typeof raw.start === 'string' && typeof raw.end === 'string') {
    return { start: raw.start, end: raw.end };
  }
  return undefined;
}

function normalizeNotes(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw) && raw.every((item) => typeof item === 'string')) return (raw as string[]).join('\n');
  return undefined;
}

function normalizeStatement(raw: unknown): BcdSupportStatement | null {
  if (!isObject(raw)) return null;
  const versionAdded = pick(raw, 'versionAdded', 'version_added', null);
  const versionRemoved = pick(raw, 'versionRemoved', 'version_removed', null);
  if (versionAdded !== null && typeof versionAdded !== 'string') return null;
  if (versionRemoved !== null && typeof versionRemoved !== 'string') return null;
  const rawRange = pick(raw, 'range', 'range', null);
  const range = normalizeRange(rawRange);
  if (range === undefined) return null;
  const rawFlags = pick(raw, 'flags', 'flags', []);
  if (rawFlags !== null && (!Array.isArray(rawFlags) || !rawFlags.every((item) => typeof item === 'string'))) {
    return null;
  }
  const flags = rawFlags === null ? [] : (rawFlags as string[]);
  const partialRaw = pick(raw, 'partial', 'partial_implementation', false);
  if (partialRaw !== null && typeof partialRaw !== 'boolean') return null;
  const notesRaw = pick(raw, 'notes', 'notes', null);
  const notes = normalizeNotes(notesRaw);
  if (notes === undefined) return null;
  const derivedRaw = pick(raw, 'derivedFrom', 'derived_from', null);
  if (derivedRaw !== null && typeof derivedRaw !== 'string') return null;
  return {
    versionAdded,
    versionRemoved,
    range,
    flags: [...flags],
    partial: partialRaw === true,
    notes,
    derivedFrom: derivedRaw,
  };
}

function normalizeEntries(entries: unknown): BcdDataset['entries'] | null {
  if (!isObject(entries)) return null;
  const result: BcdDataset['entries'] = {};
  for (const [api, browsers] of Object.entries(entries)) {
    if (!isObject(browsers)) return null;
    const normalizedBrowsers: Record<string, BcdSupportStatement[]> = {};
    for (const [browser, rawStatements] of Object.entries(browsers)) {
      const list = Array.isArray(rawStatements) ? rawStatements : [rawStatements];
      const statements: BcdSupportStatement[] = [];
      for (const raw of list) {
        const statement = normalizeStatement(raw);
        if (!statement) return null;
        statements.push(statement);
      }
      normalizedBrowsers[browser] = statements;
    }
    result[api] = normalizedBrowsers;
  }
  return result;
}

/** Migrate schemaVersion/schema_version 1 fixtures (or normalize v2) to canonical v2. */
export function migrateBcdDataset(input: unknown): BcdDataset {
  if (!isObject(input)) throw new Error('BCD dataset はオブジェクトが必要です');
  const rawVersion = has(input, 'schemaVersion') ? input.schemaVersion : input.schema_version;
  if (rawVersion !== 1 && rawVersion !== 2) {
    throw new Error(`未対応の BCD schema version です: ${String(rawVersion)}`);
  }
  const datasetVersion = has(input, 'datasetVersion') ? input.datasetVersion : input.dataset_version;
  if (typeof datasetVersion !== 'string' || datasetVersion.trim().length === 0) {
    throw new Error('datasetVersion が必要です');
  }
  const entries = normalizeEntries(input.entries);
  if (!entries) throw new Error('BCD entries の形式が不正です');
  return { schemaVersion: 2, datasetVersion, entries };
}

export function validateBcdDataset(input: unknown): { valid: boolean; issues: BcdIssue[] } {
  const issues: BcdIssue[] = [];
  const add = (path: string, code: string, message: string): void => {
    issues.push({ path, code, message });
  };
  if (!isObject(input)) {
    add('$', 'invalid-type', 'dataset はオブジェクトが必要です');
    return { valid: false, issues };
  }
  for (const key of Object.keys(input)) {
    if (!['schemaVersion', 'datasetVersion', 'entries'].includes(key)) add(`$.${key}`, 'unknown-property', 'unknown property');
  }
  if (input.schemaVersion !== 2) add('$.schemaVersion', 'invalid-schema-version', 'schemaVersion は 2 が必要です');
  if (typeof input.datasetVersion !== 'string' || input.datasetVersion.trim().length === 0) {
    add('$.datasetVersion', 'required', 'datasetVersion は空でない文字列が必要です');
  }
  if (!isObject(input.entries)) {
    add('$.entries', 'invalid-type', 'entries はオブジェクトが必要です');
    return { valid: issues.length === 0, issues };
  }
  for (const [api, browsers] of Object.entries(input.entries)) {
    const apiPath = `$.entries[${JSON.stringify(api)}]`;
    if (!isObject(browsers) || Object.keys(browsers).length === 0) {
      add(apiPath, 'invalid-type', 'browser のマップが必要です');
      continue;
    }
    for (const [browser, statements] of Object.entries(browsers)) {
      const browserPath = `${apiPath}[${JSON.stringify(browser)}]`;
      if (!Array.isArray(statements)) {
        add(browserPath, 'invalid-type', 'support statement の配列が必要です');
        continue;
      }
      statements.forEach((statement, index) => {
        const path = `${browserPath}[${index}]`;
        if (!isObject(statement)) {
          add(path, 'invalid-type', 'statement はオブジェクトが必要です');
          return;
        }
        for (const key of Object.keys(statement)) {
          if (!STATEMENT_KEYS.has(key)) add(`${path}.${key}`, 'unknown-property', 'unknown property');
        }
        for (const key of ['versionAdded', 'versionRemoved', 'range', 'flags', 'partial', 'notes', 'derivedFrom']) {
          if (!has(statement, key)) add(`${path}.${key}`, 'required', 'required property');
        }
        for (const field of ['versionAdded', 'versionRemoved'] as const) {
          const value = statement[field];
          if (value !== null && (typeof value !== 'string' || parseBrowserVersion(value) === null)) {
            add(`${path}.${field}`, 'invalid-version', 'version は数値セグメント形式または null が必要です');
          }
        }
        const range = statement.range;
        if (range !== null) {
          if (!isObject(range) || typeof range.start !== 'string' || typeof range.end !== 'string') {
            add(`${path}.range`, 'invalid-range', 'range は {start,end} または null が必要です');
          } else {
            if (parseBrowserVersion(range.start) === null) add(`${path}.range.start`, 'invalid-version', 'version 形式が不正です');
            if (parseBrowserVersion(range.end) === null) add(`${path}.range.end`, 'invalid-version', 'version 形式が不正です');
            const cmp = compareBrowserVersions(range.start, range.end);
            if (cmp !== null && cmp > 0) add(`${path}.range`, 'invalid-range', 'range.start は range.end 以下が必要です');
          }
        }
        if (!Array.isArray(statement.flags) || !statement.flags.every((item) => typeof item === 'string')) {
          add(`${path}.flags`, 'invalid-flags', 'flags は文字列配列が必要です');
        }
        if (typeof statement.partial !== 'boolean') add(`${path}.partial`, 'invalid-partial', 'partial は真偽値が必要です');
        if (statement.notes !== null && typeof statement.notes !== 'string') {
          add(`${path}.notes`, 'invalid-notes', 'notes は文字列または null が必要です');
        }
        if (statement.derivedFrom !== null && typeof statement.derivedFrom !== 'string') {
          add(`${path}.derivedFrom`, 'invalid-derived-from', 'derivedFrom は文字列または null が必要です');
        }
      });
    }
  }
  return { valid: issues.length === 0, issues };
}

function evaluateStatement(statement: BcdSupportStatement, target: string): BcdStatementEvaluation {
  const base: BcdSupportStatement = { ...statement, flags: [...statement.flags] };
  if (parseBrowserVersion(target) === null) {
    return { ...base, matched: false, reason: 'invalid-version', statementStatus: 'unknown' };
  }
  if (statement.range) {
    const startCmp = compareBrowserVersions(target, statement.range.start);
    const endCmp = compareBrowserVersions(target, statement.range.end);
    if (startCmp === null || endCmp === null) {
      return { ...base, matched: false, reason: 'invalid-range', statementStatus: 'unknown' };
    }
    if (startCmp >= 0 && endCmp <= 0) {
      const statementStatus = statement.flags.length > 0 ? 'flagged' : statement.partial ? 'partial' : 'supported';
      return { ...base, matched: true, reason: statementStatus, statementStatus };
    }
    return {
      ...base,
      matched: false,
      reason: startCmp < 0 ? 'not-yet-added' : 'range-ended',
      statementStatus: 'unsupported',
    };
  }
  if (statement.versionAdded === null) {
    return { ...base, matched: false, reason: 'version-unknown', statementStatus: 'unknown' };
  }
  const addedCmp = compareBrowserVersions(target, statement.versionAdded);
  if (addedCmp === null) return { ...base, matched: false, reason: 'invalid-version', statementStatus: 'unknown' };
  if (addedCmp < 0) return { ...base, matched: false, reason: 'not-yet-added', statementStatus: 'unsupported' };
  if (statement.versionRemoved !== null) {
    const removedCmp = compareBrowserVersions(target, statement.versionRemoved);
    if (removedCmp === null) return { ...base, matched: false, reason: 'invalid-version', statementStatus: 'unknown' };
    if (removedCmp >= 0) return { ...base, matched: false, reason: 'removed', statementStatus: 'unsupported' };
  }
  const statementStatus = statement.flags.length > 0 ? 'flagged' : statement.partial ? 'partial' : 'supported';
  return { ...base, matched: true, reason: statementStatus, statementStatus };
}

export function lookupBcdSupport(dataset: BcdDataset, query: BcdLookupQuery): BcdLookupResult {
  const base = {
    datasetVersion: dataset.datasetVersion,
    api: query.api,
    browser: query.browser,
    targetVersion: query.version,
    correctness: 'not-evaluated' as const,
  };
  const apiEntry = dataset.entries[query.api];
  const statements = apiEntry ? apiEntry[query.browser] : undefined;
  if (!statements || statements.length === 0) {
    return {
      ...base,
      status: 'unknown',
      reason: apiEntry ? 'browser-not-found' : 'api-not-found',
      basis: 'unknown',
      derivedFrom: null,
      statements: [],
    };
  }
  if (parseBrowserVersion(query.version) === null) {
    return {
      ...base,
      status: 'unknown',
      reason: 'invalid-version',
      basis: 'unknown',
      derivedFrom: null,
      statements: statements.map((statement) => evaluateStatement(statement, query.version)),
    };
  }
  const evaluated = statements.map((statement) => evaluateStatement(statement, query.version));
  const matched = evaluated.filter((item) => item.matched);
  if (matched.length > 0) {
    let status: BcdLookupResult['status'];
    if (matched.some((item) => item.statementStatus === 'supported')) status = 'supported';
    else if (matched.some((item) => item.statementStatus === 'partial')) status = 'partial';
    else status = 'flagged';
    const selected = matched.find((item) => item.statementStatus === status) ?? matched[0];
    const derivedFrom = selected.derivedFrom ?? matched.find((item) => item.derivedFrom)?.derivedFrom ?? null;
    return {
      ...base,
      status,
      reason: status,
      basis: derivedFrom ? 'browser-derived' : 'direct',
      derivedFrom,
      statements: evaluated,
    };
  }
  const removed = evaluated.find((item) => item.reason === 'removed');
  if (removed) {
    return { ...base, status: 'unsupported', reason: 'removed', basis: 'direct', derivedFrom: removed.derivedFrom, statements: evaluated };
  }
  const unsupported = evaluated.find((item) => item.reason === 'not-yet-added' || item.reason === 'range-ended');
  if (unsupported) {
    return {
      ...base,
      status: 'unsupported',
      reason: unsupported.reason,
      basis: unsupported.derivedFrom ? 'browser-derived' : 'direct',
      derivedFrom: unsupported.derivedFrom,
      statements: evaluated,
    };
  }
  const invalid = evaluated.find((item) => item.reason === 'invalid-version' || item.reason === 'invalid-range');
  if (invalid) {
    return { ...base, status: 'unknown', reason: invalid.reason, basis: 'unknown', derivedFrom: null, statements: evaluated };
  }
  return { ...base, status: 'unknown', reason: 'version-unknown', basis: 'unknown', derivedFrom: null, statements: evaluated };
}
