// Builds a minimal P1 IR document from a change_report branch report.
// Reads local data only; never executes git, runs code, or writes files.
import { parseChangeReport, type NormalizedChange } from './change-report-normalizer.ts';
import { snapshotFromParsedChangeReport } from './snapshot.ts';
import { isSafeSourcePath } from './source-range.ts';

export interface ChangeReportIrOptions {
  snapshotId?: string;
  capturedAt?: string;
  environmentId?: string;
}

function toIrChange(change: NormalizedChange): Record<string, unknown> {
  if (change.oldPath !== null && !isSafeSourcePath(change.oldPath)) {
    throw new Error(`old_path が安全な相対パスではありません: ${change.id}`);
  }
  if (change.newPath !== null && !isSafeSourcePath(change.newPath)) {
    throw new Error(`new_path が安全な相対パスではありません: ${change.id}`);
  }
  return {
    id: change.id,
    status: change.status,
    oldPath: change.oldPath,
    newPath: change.newPath,
    // Standard P1 spans/exactLines stay empty; hunk ranges are preserved in reportHunks.
    oldSpan: null,
    newSpan: null,
    exactLines: [],
    reasonEvidenceIds: [],
    impactIds: [],
    reportStates: change.states,
    reportHunks: change.hunks,
    reportLines: change.lines,
    reportAdded: change.added,
    reportDeleted: change.deleted,
    partial: change.partial,
    reportPartial: change.partial,
  };
}

const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isIsoDateTime(value: string): boolean {
  return typeof value === 'string' && ISO_DATE_TIME_RE.test(value) && !Number.isNaN(Date.parse(value));
}

export function changeReportToP1Ir(text: string, options: ChangeReportIrOptions = {}): Record<string, unknown> {
  const report = parseChangeReport(text);
  const metadata = snapshotFromParsedChangeReport(
    report,
    options.snapshotId === undefined ? {} : { id: options.snapshotId },
  );
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  if (!isIsoDateTime(capturedAt)) throw new Error('capturedAt は ISO 8601 日時が必要です');
  const environmentId = options.environmentId ?? 'unspecified';
  if (environmentId.trim().length === 0) throw new Error('environmentId は空にできません');
  const changes = report.changes.map(toIrChange);
  const snapshot = {
    id: metadata.id,
    baseRef: metadata.baseRef,
    headRef: metadata.headRef,
    SHA: metadata.headSha,
    mergeBase: Array.isArray(metadata.mergeBase) ? metadata.mergeBase : [metadata.mergeBase],
    comparisonMode: metadata.comparisonMode,
    completeness: metadata.completeness,
    capturedAt,
    fileHashes: [],
    environmentId,
    scope: metadata.scope,
    reportStatus: metadata.reportStatus,
    snapshotCheck: metadata.snapshotCheck,
    baseSha: metadata.baseSha,
    headSha: metadata.headSha,
    reportPartial: report.partial,
  };
  return {
    schemaVersion: 1,
    snapshots: [snapshot],
    evidences: [],
    changes,
    codeUnits: [],
    edges: [],
    scenarios: [],
    steps: [],
    values: [],
    claims: [],
    coverages: [],
    issues: [],
    docEvidences: [],
  };
}
