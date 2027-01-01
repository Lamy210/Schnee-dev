// Read-only normalization of `git diff --raw -z` and `--numstat -z` output.
// This module never invokes git, reads files, or calls external services.

export type GitDiffStatus = 'add' | 'delete' | 'modify' | 'rename' | 'copy' | 'mode' | 'binary';

export interface GitRawEntry {
  statusCode: string;
  oldMode: string;
  newMode: string;
  oldSha: string;
  newSha: string;
  oldPath: string | null;
  newPath: string | null;
}

export interface GitNumstatEntry {
  path: string;
  oldPath: string | null;
  newPath: string | null;
  added: number | null;
  deleted: number | null;
  binary: boolean;
}

export interface NormalizedGitChange {
  id: string;
  status: GitDiffStatus;
  rawStatus: string;
  oldPath: string | null;
  newPath: string | null;
  oldMode: string;
  newMode: string;
  oldSha: string;
  newSha: string;
  added: number | null;
  deleted: number | null;
  binary: boolean;
}

export interface NormalizedGitDiff {
  snapshotId?: string;
  changes: NormalizedGitChange[];
}

export interface NormalizeGitDiffOptions {
  raw: string;
  numstat?: string;
  snapshotId?: string;
}

const RAW_HEADER_RE = /^:([0-7]{6}) ([0-7]{6}) ([0-9a-fA-F]+) ([0-9a-fA-F]+) ([A-Z])(\d*)$/;

function parseNonNegativeIntegerOrDash(value: string): { value: number | null; binary: boolean } {
  if (value === '-') return { value: null, binary: true };
  if (!/^\d+$/.test(value)) throw new Error(`numstat の数値が不正です: ${value}`);
  return { value: Number(value), binary: false };
}

export function parseGitRawZ(output: string): GitRawEntry[] {
  if (output.length === 0) return [];
  const tokens = output.split('\0');
  if (tokens[tokens.length - 1] !== '') {
    throw new Error('git diff --raw -z の終端が NUL ではありません');
  }
  tokens.pop();
  const entries: GitRawEntry[] = [];
  let index = 0;
  while (index < tokens.length) {
    const header = tokens[index++];
    const match = RAW_HEADER_RE.exec(header);
    if (!match) throw new Error(`raw ヘッダが不正です: ${header}`);
    const statusCode = `${match[5]}${match[6]}`;
    const kind = match[5];
    let firstPath: string;
    if (index >= tokens.length) throw new Error(`raw エントリのパスがありません: ${header}`);
    firstPath = tokens[index++];
    if (kind === 'R' || kind === 'C') {
      if (index >= tokens.length) throw new Error(`raw リネームの新パスがありません: ${header}`);
      const newPath = tokens[index++];
      entries.push({
        statusCode,
        oldMode: match[1],
        newMode: match[2],
        oldSha: match[3],
        newSha: match[4],
        oldPath: firstPath,
        newPath,
      });
      continue;
    }
    entries.push({
      statusCode,
      oldMode: match[1],
      newMode: match[2],
      oldSha: match[3],
      newSha: match[4],
      oldPath: kind === 'A' ? null : firstPath,
      newPath: kind === 'D' ? null : firstPath,
    });
  }
  return entries;
}

export function parseGitNumstatZ(output: string): GitNumstatEntry[] {
  if (output.length === 0) return [];
  const tokens = output.split('\0');
  if (tokens[tokens.length - 1] !== '') {
    throw new Error('git diff --numstat -z の終端が NUL ではありません');
  }
  tokens.pop();
  const entries: GitNumstatEntry[] = [];
  let index = 0;
  while (index < tokens.length) {
    const record = tokens[index++];
    const firstTab = record.indexOf('\t');
    const secondTab = firstTab < 0 ? -1 : record.indexOf('\t', firstTab + 1);
    if (firstTab < 0 || secondTab < 0) throw new Error(`numstat レコードが不正です: ${record}`);
    const added = parseNonNegativeIntegerOrDash(record.slice(0, firstTab));
    const deleted = parseNonNegativeIntegerOrDash(record.slice(firstTab + 1, secondTab));
    const pathToken = record.slice(secondTab + 1);
    let path: string;
    let oldPath: string | null = null;
    let newPath: string | null = null;
    if (pathToken === '') {
      if (index + 1 >= tokens.length) throw new Error('numstat リネームのパスが足りません');
      oldPath = tokens[index++];
      newPath = tokens[index++];
      path = newPath;
    } else {
      path = pathToken;
    }
    entries.push({
      path,
      oldPath,
      newPath,
      added: added.value,
      deleted: deleted.value,
      binary: added.binary || deleted.binary,
    });
  }
  return entries;
}

function findNumstat(
  raw: GitRawEntry,
  byPath: Map<string, GitNumstatEntry>,
): GitNumstatEntry | undefined {
  if (raw.statusCode.startsWith('R') || raw.statusCode.startsWith('C')) {
    if (raw.newPath && byPath.has(raw.newPath)) return byPath.get(raw.newPath);
    if (raw.oldPath && byPath.has(raw.oldPath)) return byPath.get(raw.oldPath);
    return undefined;
  }
  const path = raw.newPath ?? raw.oldPath;
  return path ? byPath.get(path) : undefined;
}

function classify(raw: GitRawEntry, numstat: GitNumstatEntry | undefined): GitDiffStatus {
  if (numstat?.binary) return 'binary';
  const kind = raw.statusCode[0];
  if (kind === 'A') return 'add';
  if (kind === 'D') return 'delete';
  if (kind === 'R') return 'rename';
  if (kind === 'C') return 'copy';
  if (raw.oldMode !== raw.newMode && (numstat?.added ?? 0) === 0 && (numstat?.deleted ?? 0) === 0) {
    return 'mode';
  }
  return 'modify';
}

export function normalizeGitDiff(options: NormalizeGitDiffOptions): NormalizedGitDiff {
  const rawEntries = parseGitRawZ(options.raw);
  const numstatEntries = options.numstat === undefined ? [] : parseGitNumstatZ(options.numstat);
  const byPath = new Map<string, GitNumstatEntry>();
  for (const entry of numstatEntries) {
    byPath.set(entry.path, entry);
    if (entry.oldPath) byPath.set(entry.oldPath, entry);
    if (entry.newPath) byPath.set(entry.newPath, entry);
  }
  const changes = rawEntries.map((raw, index): NormalizedGitChange => {
    const numstat = findNumstat(raw, byPath);
    return {
      id: `C${String(index + 1).padStart(2, '0')}`,
      status: classify(raw, numstat),
      rawStatus: raw.statusCode,
      oldPath: raw.oldPath,
      newPath: raw.newPath,
      oldMode: raw.oldMode,
      newMode: raw.newMode,
      oldSha: raw.oldSha,
      newSha: raw.newSha,
      added: numstat ? numstat.added : null,
      deleted: numstat ? numstat.deleted : null,
      binary: numstat ? numstat.binary : false,
    };
  });
  return options.snapshotId === undefined
    ? { changes }
    : { snapshotId: options.snapshotId, changes };
}
