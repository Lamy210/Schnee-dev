// Snapshot metadata extracted from change_report branch output.
// Pure local parsing: does not invoke git or modify files.
import { parseChangeReport, type NormalizedChangeReport } from './change-report-normalizer.ts';

export type SnapshotCompleteness = 'complete' | 'partial';

export interface SnapshotMetadata {
  id: string;
  comparisonMode: string;
  baseRef: string;
  baseSha: string;
  headRef: string;
  headSha: string;
  mergeBase: string[];
  scope: string;
  reportStatus: 'complete' | 'partial';
  snapshotCheck: string;
  completeness: SnapshotCompleteness;
}

export interface SnapshotOptions {
  id?: string;
}

export interface RefSha {
  ref: string;
  sha: string;
}

const SHA_RE = /^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/;

export function isFullSha(value: string): boolean {
  return typeof value === 'string' && SHA_RE.test(value);
}

export function parseRefSha(value: string): RefSha | null {
  if (typeof value !== 'string') return null;
  const separator = value.lastIndexOf('@');
  if (separator <= 0 || separator === value.length - 1) return null;
  const ref = value.slice(0, separator);
  const sha = value.slice(separator + 1);
  if (!isFullSha(sha)) return null;
  return { ref, sha: sha.toLowerCase() };
}

export function snapshotFromParsedChangeReport(
  report: NormalizedChangeReport,
  options: SnapshotOptions = {},
): SnapshotMetadata {
  const base = parseRefSha(report.header.base);
  if (!base) throw new Error(`base の ref@SHA が不正です: ${report.header.base}`);
  const head = parseRefSha(report.header.head);
  if (!head) throw new Error(`head の ref@SHA が不正です: ${report.header.head}`);
  if (!isFullSha(report.header.mergeBase)) {
    throw new Error(`merge-base の SHA が不正です: ${report.header.mergeBase}`);
  }
  const id = options.id === undefined ? 'S1' : options.id.trim();
  if (id.length === 0) throw new Error('snapshot id は空にできません');
  const reportStatus = report.header.status;
  const snapshotCheck = report.header.snapshotCheck;
  const completeness: SnapshotCompleteness =
    reportStatus === 'complete' && !report.partial && snapshotCheck === 'stable' ? 'complete' : 'partial';
  return {
    id,
    comparisonMode: report.header.mode,
    baseRef: base.ref,
    baseSha: base.sha,
    headRef: head.ref,
    headSha: head.sha,
    mergeBase: [report.header.mergeBase.toLowerCase()],
    scope: report.header.scope,
    reportStatus,
    snapshotCheck,
    completeness,
  };
}

export function snapshotFromChangeReport(text: string, options: SnapshotOptions = {}): SnapshotMetadata {
  return snapshotFromParsedChangeReport(parseChangeReport(text), options);
}
