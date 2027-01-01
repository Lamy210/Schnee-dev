import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeChangeReport,
  parseChangeReport,
} from '../src/change-report-normalizer.ts';

const BASE = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);

function header(overrides: Record<string, string> = {}): string {
  const values: Record<string, string> = {
    mode: 'branch',
    base: `base@${BASE}`,
    head: `head@${HEAD}`,
    'merge-base': BASE,
    scope: 'merge-base..head',
    status: 'complete',
    'snapshot-check': 'stable',
    'external-diff': 'disabled',
    textconv: 'disabled',
    'path-encoding': 'nul-json',
    ...overrides,
  };
  return Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n');
}

const SAMPLE = `${header()}

# 変更レポート (branch: base...head)
## 変更ファイル
M  +7 -0  old_path="docs/changelog.md" new_path="docs/changelog.md" state=text mode=100644->100644 hunks=old:10,0>new:11,7 lines=verified
R  +0 -0  old_path="old name.md" new_path="new \\"quoted\\" name.md" state=rename mode=100644->100644 hunks=- lines=n/a
A  +0 -0  old_path=- new_path="assets/icon.bin" state=binary mode=000000->100644 hunks=- lines=n/a
M  +0 -0  old_path="scripts/run.sh" new_path="scripts/run.sh" state=mode-only,mode-change mode=100644->100755 hunks=- lines=n/a

## 合計
files=4 covered=4 total=4 remaining=0 added=7 deleted=0 binary=1 rename=1 mode_only=1 unknown_lines=0 lines_verified=1 lines_mismatch=0 path_warnings=0
`;

test('parses a complete change report with hunk data', () => {
  const report = parseChangeReport(SAMPLE);
  assert.equal(report.header.mode, 'branch');
  assert.equal(report.header.status, 'complete');
  assert.equal(report.header.mergeBase, BASE);
  assert.equal(report.partial, false);
  assert.equal(report.changes.length, 4);
  const first = report.changes[0];
  assert.equal(first.id, 'C01');
  assert.equal(first.status, 'modify');
  assert.equal(first.oldPath, 'docs/changelog.md');
  assert.equal(first.newPath, 'docs/changelog.md');
  assert.equal(first.added, 7);
  assert.equal(first.deleted, 0);
  assert.deepEqual(first.hunks, [{ oldStart: 10, oldCount: 0, newStart: 11, newCount: 7 }]);
  assert.equal(first.lines, 'verified');
  assert.equal(first.partial, false);
  assert.deepEqual(report.totals, {
    files: 4,
    covered: 4,
    total: 4,
    remaining: 0,
    added: 7,
    deleted: 0,
    binary: 1,
    rename: 1,
    mode_only: 1,
    unknown_lines: 0,
    lines_verified: 1,
    lines_mismatch: 0,
    path_warnings: 0,
  });
});

test('normalizes rename, binary, mode-only and quoted paths', () => {
  const report = parseChangeReport(SAMPLE);
  const rename = report.changes[1];
  assert.equal(rename.status, 'rename');
  assert.equal(rename.oldPath, 'old name.md');
  assert.equal(rename.newPath, 'new "quoted" name.md');
  assert.equal(rename.lines, 'n/a');
  assert.equal(rename.partial, false);
  assert.equal(report.changes[2].status, 'binary');
  assert.equal(report.changes[2].oldPath, null);
  assert.equal(report.changes[2].added, 0);
  assert.equal(report.changes[3].status, 'mode');
  assert.deepEqual(report.changes[3].states, ['mode-only', 'mode-change']);
  assert.equal(report.changes[3].mode.old, '100644');
  assert.equal(report.changes[3].mode.new, '100755');
});

test('marks partial reports and partial changes', () => {
  const text = `${header({ status: 'partial', 'snapshot-check': 'unstable' })}
## 変更ファイル
M  +? -?  old_path="a.txt" new_path="a.txt" state=lines-unknown mode=100644->100644 hunks=- lines=unknown
M  +1 -1  old_path="b.txt" new_path="b.txt" state=hunk-mismatch mode=100644->100644 hunks=old:1,1>new:1,1 lines=mismatch
## 合計
files=2 covered=2 total=2 remaining=0 added=1 deleted=1 binary=0 rename=0 mode_only=0 unknown_lines=1 lines_verified=0 lines_mismatch=1 path_warnings=0
`;
  const report = parseChangeReport(text);
  assert.equal(report.header.status, 'partial');
  assert.equal(report.partial, true);
  assert.equal(report.changes[0].added, null);
  assert.equal(report.changes[0].partial, true);
  assert.equal(report.changes[1].partial, true);
});

test('rejects malformed input and attaches snapshotId only when provided', () => {
  assert.throws(() => parseChangeReport('mode=branch\n'));
  assert.throws(() => parseChangeReport(`${header({ status: 'unknown' })}\n## 変更ファイル\n## 合計\nfiles=0\n`));
  assert.throws(() => parseChangeReport(`${header()}\n## 変更ファイル\nnot a change line\n## 合計\nfiles=0\n`));
  assert.throws(() => parseChangeReport(`${header()}\n## 変更ファイル\n## 合計\nfiles=x\n`));
  assert.throws(() => parseChangeReport(`${header()}\n## 変更ファイル\nM  +1 -1  old_path="a" new_path="a" state=text mode=100644->100644 hunks=old:1,1>new:1 lines=verified\n## 合計\nfiles=1\n`));

  const withoutId = normalizeChangeReport(SAMPLE);
  assert.equal(withoutId.snapshotId, undefined);
  assert.equal('snapshotId' in withoutId, false);
  const withId = normalizeChangeReport(SAMPLE, { snapshotId: 'S1' });
  assert.equal(withId.snapshotId, 'S1');
  assert.equal(parseChangeReport(SAMPLE).changes[0].oldPath, 'docs/changelog.md');
});

test('CLI prints JSON, help, and exits nonzero on error', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'change-report-'));
  try {
    const file = path.join(dir, 'report.txt');
    fs.writeFileSync(file, SAMPLE);
    const cli = fileURLToPath(new URL('../bin/change-report-normalizer.ts', import.meta.url));
    const ok = spawnSync(process.execPath, [cli, file, '--snapshot-id', 'S1'], { encoding: 'utf8' });
    assert.equal(ok.status, 0);
    const parsed = JSON.parse(ok.stdout);
    assert.equal(parsed.snapshotId, 'S1');
    assert.equal(parsed.changes.length, 4);
    const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /change-report-normalizer/);
    const bad = spawnSync(process.execPath, [cli, '--unknown'], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /エラー/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
