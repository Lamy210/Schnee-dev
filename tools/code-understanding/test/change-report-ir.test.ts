import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changeReportToP1Ir } from '../src/change-report-ir.ts';
import { validateIr } from '../src/ir-validator.ts';

const HEAD = 'a'.repeat(40);
const BASE = 'b'.repeat(40);
const MERGE = 'c'.repeat(40);

function report(options: { status?: string; snapshotCheck?: string; lines?: string; extra?: string } = {}): string {
  return [
    'mode=branch',
    `base=base@${BASE}`,
    `head=head@${HEAD}`,
    `merge-base=${MERGE}`,
    'scope=merge-base..head',
    `status=${options.status ?? 'complete'}`,
    `snapshot-check=${options.snapshotCheck ?? 'stable'}`,
    'external-diff=disabled',
    'textconv=disabled',
    'path-encoding=nul-json',
    '',
    '## 変更ファイル',
    'M  +7 -0  old_path="docs/changelog.md" new_path="docs/changelog.md" state=text mode=100644->100644 hunks=old:10,0>new:11,7 lines=verified',
    'A  +2 -0  old_path=- new_path="src/new file.ts" state=text mode=000000->100644 hunks=old:0,0>new:1,2 lines=verified',
    'D  +0 -3  old_path="src/old.ts" new_path=- state=text mode=100644->000000 hunks=old:1,3>new:0,0 lines=verified',
    'R  +0 -0  old_path="old name.md" new_path="new name.md" state=rename mode=100644->100644 hunks=- lines=n/a',
    'M  +0 -0  old_path="scripts/run.sh" new_path="scripts/run.sh" state=mode-only mode=100644->100755 hunks=- lines=n/a',
    'A  +0 -0  old_path=- new_path="assets/icon.bin" state=binary mode=000000->100644 hunks=- lines=n/a',
    options.extra ?? '',
    '## 合計',
    'files=6 covered=6 total=6 remaining=0 added=9 deleted=3 binary=1 rename=1 mode_only=1 unknown_lines=0 lines_verified=3 lines_mismatch=0 path_warnings=0',
  ].join('\n');
}

test('builds a P1 IR document with snapshot metadata and normalized changes', () => {
  const ir = changeReportToP1Ir(report(), { capturedAt: '2027-01-02T00:00:00Z' });
  const snapshots = ir.snapshots as Record<string, unknown>[];
  const changes = ir.changes as Record<string, unknown>[];
  assert.equal(ir.schemaVersion, 1);
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].id, 'S1');
  assert.equal(snapshots[0].baseRef, 'base');
  assert.equal(snapshots[0].headRef, 'head');
  assert.equal(snapshots[0].SHA, HEAD);
  assert.deepEqual(snapshots[0].mergeBase, [MERGE]);
  assert.equal(snapshots[0].completeness, 'complete');
  assert.equal(snapshots[0].capturedAt, '2027-01-02T00:00:00Z');
  assert.equal(snapshots[0].environmentId, 'unspecified');
  assert.equal(changes.length, 6);
  assert.deepEqual(changes.map((item) => item.status), ['modify', 'add', 'delete', 'rename', 'mode', 'binary']);
  assert.deepEqual(changes[0].reportHunks, [{ oldStart: 10, oldCount: 0, newStart: 11, newCount: 7 }]);
  assert.deepEqual(changes[0].exactLines, []);
  assert.deepEqual(changes[0].reasonEvidenceIds, []);
  assert.equal(changes[3].oldPath, 'old name.md');
  assert.equal(changes[3].newPath, 'new name.md');
  assert.equal(changes[4].reportLines, 'n/a');
  assert.equal(changes[5].oldPath, null);
  assert.equal(validateIr(ir, { profile: 'p1' }).valid, true);
});

test('propagates partial report state into snapshot completeness', () => {
  const ir = changeReportToP1Ir(report({ status: 'partial', snapshotCheck: 'changed' }), {
    snapshotId: 'SNAP',
    environmentId: 'local-test',
    capturedAt: '2027-01-02T00:00:00Z',
  });
  const snapshots = ir.snapshots as Record<string, unknown>[];
  assert.equal(snapshots[0].id, 'SNAP');
  assert.equal(snapshots[0].completeness, 'partial');
  assert.equal(snapshots[0].environmentId, 'local-test');
  assert.equal(validateIr(ir, { profile: 'p1' }).valid, true);
});

test('accepts hunk mismatch and partial flags in change entries', () => {
  const ir = changeReportToP1Ir(report({
    extra: 'M  +1 -1  old_path="src/mismatch.ts" new_path="src/mismatch.ts" state=hunk-mismatch mode=100644->100644 hunks=old:1,1>new:2,1;old:4,1>new:5,1 lines=mismatch',
    status: 'partial',
  }), { capturedAt: '2027-01-02T00:00:00Z' });
  const changes = ir.changes as Record<string, unknown>[];
  const last = changes[6];
  assert.equal(last.partial, true);
  assert.equal(last.reportLines, 'mismatch');
  assert.equal((last.reportHunks as unknown[]).length, 2);
  assert.equal(validateIr(ir, { profile: 'p1' }).valid, true);
});

test('rejects unsafe paths and empty environment ids', () => {
  const unsafe = report({
    extra: 'M  +1 -1  old_path="../escape.ts" new_path="../escape.ts" state=text mode=100644->100644 hunks=- lines=verified',
  });
  assert.throws(() => changeReportToP1Ir(unsafe), /安全な相対パス/);
  assert.throws(() => changeReportToP1Ir(report(), { environmentId: '   ' }), /environmentId/);
  assert.throws(() => changeReportToP1Ir(report(), { capturedAt: 'not-a-date' }), /capturedAt/);
  const ir = changeReportToP1Ir(report(), { capturedAt: '2027-01-02T00:00:00Z' });
  const changes = ir.changes as Record<string, unknown>[];
  const binary = { ...changes[5], oldPath: null, newPath: null };
  const invalid = { ...ir, changes: [binary] };
  const validation = validateIr(invalid, { profile: 'p1' });
  assert.equal(validation.valid, false);
  assert.ok(validation.issues.some((issue) => issue.message.includes('binary は oldPath または newPath')));
});

test('CLI prints validated P1 IR JSON and handles help and errors', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'change-report-ir-'));
  try {
    const file = path.join(dir, 'report.txt');
    fs.writeFileSync(file, report());
    const cli = fileURLToPath(new URL('../bin/change-report-ir.ts', import.meta.url));
    const result = spawnSync(process.execPath, [cli, file, '--snapshot-id', 'S9', '--captured-at', '2027-01-02T00:00:00Z', '--environment-id', 'ci'], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(parsed.schemaVersion, 1);
    assert.equal((parsed.snapshots as Record<string, unknown>[])[0].id, 'S9');
    assert.equal(validateIr(parsed, { profile: 'p1' }).valid, true);
    const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /change_report/);
    const bad = spawnSync(process.execPath, [cli, path.join(dir, 'missing.txt')], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /ファイルを読めません/);
    const duplicate = spawnSync(process.execPath, [cli, file, '--snapshot-id', 'S9', '--snapshot-id', 'S10'], { encoding: 'utf8' });
    assert.equal(duplicate.status, 1);
    assert.match(duplicate.stderr, /オプションが重複/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
