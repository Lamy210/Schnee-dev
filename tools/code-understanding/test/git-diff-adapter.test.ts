import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeGitDiff,
  parseGitNumstatZ,
  parseGitRawZ,
} from '../src/git-diff-adapter.ts';

const rawOutput = [
  ':100644 100644 7759e3f 155bfd0 M',
  'docs/changelog.md',
  ':000000 100755 0000000 6a71e4a A',
  'tools/code-understanding/bin/snapshot.ts',
  ':100644 100644 1111111 2222222 D',
  'old/deleted.ts',
  ':100644 100644 3333333 4444444 R100',
  'old name.md',
  'new name.md',
  ':100644 100644 5555555 6666666 C100',
  'copy-source.md',
  'copy-dest.md',
  ':100644 100644 7777777 8888888 M',
  'scripts/run.sh',
  '',
].join('\0');

const numstatOutput = [
  '6\t0\tdocs/changelog.md',
  '3\t0\ttools/code-understanding/bin/snapshot.ts',
  '0\t2\told/deleted.ts',
  '0\t0\t',
  'old name.md',
  'new name.md',
  '0\t0\t',
  'copy-source.md',
  'copy-dest.md',
  '0\t0\tscripts/run.sh',
  '-\t-\tassets/icon.bin',
  '',
].join('\0');

test('parseGitRawZ parses modify, add, delete, rename, copy, and mode statuses', () => {
  const entries = parseGitRawZ(rawOutput);
  assert.equal(entries.length, 6);
  assert.deepEqual(entries[0], {
    statusCode: 'M',
    oldMode: '100644',
    newMode: '100644',
    oldSha: '7759e3f',
    newSha: '155bfd0',
    oldPath: 'docs/changelog.md',
    newPath: 'docs/changelog.md',
  });
  assert.equal(entries[1].oldPath, null);
  assert.equal(entries[1].newPath, 'tools/code-understanding/bin/snapshot.ts');
  assert.equal(entries[2].oldPath, 'old/deleted.ts');
  assert.equal(entries[2].newPath, null);
  assert.equal(entries[3].statusCode, 'R100');
  assert.equal(entries[3].oldPath, 'old name.md');
  assert.equal(entries[3].newPath, 'new name.md');
  assert.equal(entries[4].statusCode, 'C100');
  assert.equal(entries[5].oldMode, '100644');
  assert.equal(entries[5].newMode, '100644');
});

test('parseGitNumstatZ parses text, binary, and rename records', () => {
  const entries = parseGitNumstatZ(numstatOutput);
  assert.equal(entries.length, 7);
  assert.equal(entries[0].added, 6);
  assert.equal(entries[0].deleted, 0);
  assert.equal(entries[0].binary, false);
  assert.equal(entries[2].deleted, 2);
  assert.equal(entries[3].oldPath, 'old name.md');
  assert.equal(entries[3].newPath, 'new name.md');
  assert.equal(entries[4].oldPath, 'copy-source.md');
  assert.equal(entries[4].newPath, 'copy-dest.md');
  assert.equal(entries[6].binary, true);
  assert.equal(entries[6].added, null);
  assert.equal(entries[6].deleted, null);
});

test('normalizeGitDiff joins raw and numstat and classifies changes', () => {
  const result = normalizeGitDiff({ raw: rawOutput, numstat: numstatOutput, snapshotId: 'S1' });
  assert.equal(result.snapshotId, 'S1');
  assert.equal(result.changes.length, 6);
  assert.deepEqual(result.changes.map((change) => change.id), ['C01', 'C02', 'C03', 'C04', 'C05', 'C06']);
  assert.equal(result.changes[0].status, 'modify');
  assert.equal(result.changes[0].added, 6);
  assert.equal(result.changes[1].status, 'add');
  assert.equal(result.changes[1].deleted, 0);
  assert.equal(result.changes[2].status, 'delete');
  assert.equal(result.changes[2].oldPath, 'old/deleted.ts');
  assert.equal(result.changes[2].newPath, null);
  assert.equal(result.changes[3].status, 'rename');
  assert.equal(result.changes[3].oldPath, 'old name.md');
  assert.equal(result.changes[3].newPath, 'new name.md');
  assert.equal(result.changes[4].status, 'copy');
  assert.equal(result.changes[5].oldMode, '100644');
  assert.equal(result.changes[5].newMode, '100644');
});

test('normalizeGitDiff handles binary, mode-only, missing numstat, and snapshotId omission', () => {
  const raw = [
    ':100644 100644 1111111 2222222 M',
    'scripts/run.sh',
    ':000000 100644 0000000 3333333 A',
    'assets/icon.bin',
    ':100644 100644 4444444 5555555 M',
    'unmatched.ts',
    '',
  ].join('\0');
  const numstat = [
    '0\t0\tscripts/run.sh',
    '-\t-\tassets/icon.bin',
    '',
  ].join('\0');
  const result = normalizeGitDiff({ raw, numstat });
  assert.equal('snapshotId' in result, false);
  assert.equal(result.changes[0].status, 'modify');
  assert.equal(result.changes[0].added, 0);
  assert.equal(result.changes[0].deleted, 0);
  assert.equal(result.changes[1].status, 'binary');
  assert.equal(result.changes[1].binary, true);
  assert.equal(result.changes[1].added, null);
  assert.equal(result.changes[2].status, 'modify');
  assert.equal(result.changes[2].added, null);
  assert.equal(result.changes[2].deleted, null);
  assert.equal(result.changes[2].binary, false);
});

test('parsers reject malformed NUL-delimited output and normalize accepts empty raw', () => {
  assert.deepEqual(parseGitRawZ(''), []);
  assert.deepEqual(parseGitNumstatZ(''), []);
  assert.deepEqual(normalizeGitDiff({ raw: '' }), { changes: [] });
  assert.throws(() => parseGitRawZ('not-a-header\0'), /raw/);
  assert.throws(() => parseGitRawZ(':100644 100644 1111111 2222222 M\0path'), /NUL/);
  assert.throws(() => parseGitRawZ(':100644 100644 1111111 2222222 R100\0only-old\0'), /リネーム/);
  assert.throws(() => parseGitNumstatZ('1\t2\tpath'), /NUL/);
  assert.throws(() => parseGitNumstatZ('x\t2\tpath\0'), /numstat/);
  assert.throws(() => parseGitNumstatZ('1\t2\t\0only-old\0'), /リネーム/);
});
