import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFullSha, parseRefSha, snapshotFromChangeReport } from '../src/snapshot.ts';

const BASE_SHA = 'ffd3d8531e9b817dc671079cacb99b7e8ff071c7';
const HEAD_SHA = '8e1526cf4c88bf56b931c273a4c585211a518cd8';

function sample(overrides: { status?: string; snapshotCheck?: string; base?: string; head?: string; mergeBase?: string } = {}): string {
  return `mode=branch
base=${overrides.base ?? `HEAD~1@${BASE_SHA}`}
head=${overrides.head ?? `HEAD@${HEAD_SHA}`}
merge-base=${overrides.mergeBase ?? BASE_SHA}
scope=merge-base..head
status=${overrides.status ?? 'complete'}
snapshot-check=${overrides.snapshotCheck ?? 'stable'}
external-diff=disabled
textconv=disabled
path-encoding=nul-json

# 変更レポート (branch: HEAD~1...HEAD)
## 変更ファイル
M  +1 -0  old_path="docs/a.md" new_path="docs/a.md" state=text mode=100644->100644 hunks=old:1,0>new:1,1 lines=verified

## 合計
files=1 covered=1 total=1 remaining=0 added=1 deleted=0 binary=0 rename=0 mode_only=0 unknown_lines=0 lines_verified=1 lines_mismatch=0 path_warnings=0
`;
}

test('extracts complete snapshot metadata from a change report', () => {
  const snapshot = snapshotFromChangeReport(sample());
  assert.deepEqual(snapshot, {
    id: 'S1',
    comparisonMode: 'branch',
    baseRef: 'HEAD~1',
    baseSha: BASE_SHA,
    headRef: 'HEAD',
    headSha: HEAD_SHA,
    mergeBase: [BASE_SHA],
    scope: 'merge-base..head',
    reportStatus: 'complete',
    snapshotCheck: 'stable',
    completeness: 'complete',
  });
  assert.equal(snapshotFromChangeReport(sample(), { id: 'S0' }).id, 'S0');
});

test('marks partial reports or changed snapshots as partial', () => {
  const partialReport = snapshotFromChangeReport(sample({ status: 'partial' }));
  assert.equal(partialReport.completeness, 'partial');
  assert.equal(partialReport.reportStatus, 'partial');
  const changed = snapshotFromChangeReport(sample({ snapshotCheck: 'changed' }));
  assert.equal(changed.completeness, 'partial');
  assert.equal(changed.snapshotCheck, 'changed');
});

test('parses ref@SHA values and rejects invalid SHAs', () => {
  assert.deepEqual(parseRefSha(`refs/heads/main@${HEAD_SHA}`), { ref: 'refs/heads/main', sha: HEAD_SHA });
  assert.deepEqual(parseRefSha(`feature@name@${HEAD_SHA.toUpperCase()}`), { ref: 'feature@name', sha: HEAD_SHA });
  assert.equal(parseRefSha('main'), null);
  assert.equal(parseRefSha(`@${HEAD_SHA}`), null);
  assert.equal(parseRefSha('main@abc123'), null);
  assert.equal(parseRefSha(`main@${'g'.repeat(40)}`), null);
  assert.equal(isFullSha('a'.repeat(40)), true);
  assert.equal(isFullSha('a'.repeat(64)), true);
  assert.equal(isFullSha('a'.repeat(39)), false);
});

test('rejects malformed snapshot headers and empty id', () => {
  assert.throws(() => snapshotFromChangeReport(sample({ base: 'broken@abc' })), /base/);
  assert.throws(() => snapshotFromChangeReport(sample({ mergeBase: 'not-a-sha' })), /merge-base/);
  assert.throws(() => snapshotFromChangeReport(sample(), { id: '   ' }), /id/);
});

test('CLI prints snapshot JSON, help, and fails on bad input', () => {
  const cli = fileURLToPath(new URL('../bin/snapshot.ts', import.meta.url));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshot-test-'));
  try {
    const report = path.join(dir, 'report.txt');
    fs.writeFileSync(report, sample(), 'utf8');
    const ok = spawnSync(process.execPath, [cli, report, '--id', 'S9'], { encoding: 'utf8' });
    assert.equal(ok.status, 0);
    assert.equal(JSON.parse(ok.stdout).id, 'S9');
    assert.equal(JSON.parse(ok.stdout).completeness, 'complete');
    const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /snapshot\.ts/);
    const missing = spawnSync(process.execPath, [cli, path.join(dir, 'missing.txt')], { encoding: 'utf8' });
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /エラー/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
