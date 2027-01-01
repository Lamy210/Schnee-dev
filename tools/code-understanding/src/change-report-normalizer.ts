// Local, read-only normalizer for scripts/change_report.sh branch-mode output.
// Does not run Git, execute target code, write files, or use the network.

export type ChangeLineStatus = 'verified' | 'mismatch' | 'unknown' | 'n/a';
export type NormalizedChangeStatus =
  | 'add'
  | 'delete'
  | 'modify'
  | 'rename'
  | 'copy'
  | 'mode'
  | 'binary';

export interface ChangeHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
}

export interface ChangeReportHeader {
  mode: string;
  base: string;
  head: string;
  mergeBase: string;
  scope: string;
  status: 'complete' | 'partial';
  snapshotCheck: string;
  externalDiff: string;
  textconv: string;
  pathEncoding: string;
}

export interface NormalizedChange {
  id: string;
  status: NormalizedChangeStatus;
  rawStatus: string;
  oldPath: string | null;
  newPath: string | null;
  added: number | null;
  deleted: number | null;
  states: string[];
  mode: { old: string; new: string };
  hunks: ChangeHunk[];
  lines: ChangeLineStatus;
  partial: boolean;
}

export interface NormalizedChangeReport {
  header: ChangeReportHeader;
  changes: NormalizedChange[];
  totals: Record<string, number>;
  partial: boolean;
  snapshotId?: string;
}

export interface NormalizeChangeReportOptions {
  snapshotId?: string;
}

const CHANGE_LINE_RE =
  /^([A-Z?]+)\s+\+(\?|\d+)\s+-(\?|\d+)\s+old_path=("(?:[^"\\]|\\.)*"|-)\s+new_path=("(?:[^"\\]|\\.)*"|-)\s+state=([^\s]+)\s+mode=(\S+)->(\S+)\s+hunks=(\S+)\s+lines=(verified|mismatch|unknown|n\/a)$/;

function decodePath(token: string): string | null {
  if (token === '-') return null;
  const value: unknown = JSON.parse(token);
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`パスが空または文字列ではありません: ${token}`);
  }
  return value;
}

function parseHunks(token: string): ChangeHunk[] {
  if (token === '-') return [];
  const hunks: ChangeHunk[] = [];
  for (const part of token.split(';')) {
    const match = /^old:(\d+),(\d+)>new:(\d+),(\d+)$/.exec(part);
    if (!match) throw new Error(`hunks 形式が不正です: ${token}`);
    hunks.push({
      oldStart: Number(match[1]),
      oldCount: Number(match[2]),
      newStart: Number(match[3]),
      newCount: Number(match[4]),
    });
  }
  if (hunks.length === 0) throw new Error(`hunks が空です: ${token}`);
  return hunks;
}

function parseCount(token: string): number | null {
  return token === '?' ? null : Number(token);
}

function parseChangeLine(line: string, index: number): NormalizedChange {
  const match = CHANGE_LINE_RE.exec(line);
  if (!match) throw new Error(`変更ファイル行が不正です (${index + 1}行目)`);
  const rawStatus = match[1];
  const states = match[6].split(',').filter((state) => state.length > 0);
  const lines = match[10] as ChangeLineStatus;
  let status: NormalizedChangeStatus = 'modify';
  if (states.includes('binary')) status = 'binary';
  else if (states.includes('mode-only')) status = 'mode';
  else if (rawStatus.startsWith('A')) status = 'add';
  else if (rawStatus.startsWith('D')) status = 'delete';
  else if (rawStatus.startsWith('R')) status = 'rename';
  else if (rawStatus.startsWith('C')) status = 'copy';

  const partial =
    lines === 'mismatch' ||
    lines === 'unknown' ||
    states.includes('hunk-mismatch') ||
    states.includes('untrusted-path') ||
    states.includes('lines-unknown');

  return {
    id: `C${String(index + 1).padStart(2, '0')}`,
    status,
    rawStatus,
    oldPath: decodePath(match[4]),
    newPath: decodePath(match[5]),
    added: parseCount(match[2]),
    deleted: parseCount(match[3]),
    states,
    mode: { old: match[7], new: match[8] },
    hunks: parseHunks(match[9]),
    lines,
    partial,
  };
}

export function parseChangeReport(text: string): NormalizedChangeReport {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const rawHeader: Record<string, string> = {};
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === '' || line.startsWith('#')) break;
    const equals = line.indexOf('=');
    if (equals > 0) rawHeader[line.slice(0, equals).trim()] = line.slice(equals + 1).trim();
    index += 1;
  }
  const required = ['mode', 'base', 'head', 'merge-base', 'status', 'scope', 'snapshot-check'];
  for (const key of required) {
    if (!rawHeader[key]) throw new Error(`change report ヘッダに ${key} がありません`);
  }
  const status = rawHeader.status;
  if (status !== 'complete' && status !== 'partial') {
    throw new Error(`change report の status が不正です: ${status}`);
  }
  const header: ChangeReportHeader = {
    mode: rawHeader.mode,
    base: rawHeader.base,
    head: rawHeader.head,
    mergeBase: rawHeader['merge-base'],
    scope: rawHeader.scope,
    status,
    snapshotCheck: rawHeader['snapshot-check'],
    externalDiff: rawHeader['external-diff'] ?? 'unknown',
    textconv: rawHeader.textconv ?? 'unknown',
    pathEncoding: rawHeader['path-encoding'] ?? 'unknown',
  };

  let section = '';
  let totals: Record<string, number> | null = null;
  const changes: NormalizedChange[] = [];
  for (; index < lines.length; index += 1) {
    const line = lines[index].trimEnd();
    if (line.startsWith('## ')) {
      section = line.slice(3).trim();
      continue;
    }
    if (line.trim() === '' || line.startsWith('#')) continue;
    if (section === '変更ファイル') {
      changes.push(parseChangeLine(line, changes.length));
    } else if (section === '合計') {
      const parsed: Record<string, number> = {};
      for (const token of line.trim().split(/\s+/)) {
        const equals = token.indexOf('=');
        if (equals <= 0) throw new Error(`合計行が不正です: ${line}`);
        const key = token.slice(0, equals);
        const value = token.slice(equals + 1);
        if (!/^\d+$/.test(value)) throw new Error(`合計値が数値ではありません: ${key}=${value}`);
        parsed[key] = Number(value);
      }
      totals = parsed;
      break;
    }
  }
  if (!totals) throw new Error('change report に合計セクションがありません');
  return {
    header,
    changes,
    totals,
    partial: header.status === 'partial' || changes.some((change) => change.partial),
  };
}

export function normalizeChangeReport(
  text: string,
  options: NormalizeChangeReportOptions = {},
): NormalizedChangeReport {
  const parsed = parseChangeReport(text);
  if (options.snapshotId === undefined) return parsed;
  return { ...parsed, snapshotId: options.snapshotId };
}
