import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Store, exportJsonlText, ingestFile, ingestText } from '../src/storage.ts';
import { isDisabled, isRepoExcluded, loadConfig } from '../src/config.ts';
import { FIXTURE_EVENTS, makeTmpDir, runCli } from './helpers.ts';

function setup(t: { after: (fn: () => void) => void }): { dir: string; db: string } {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, db: path.join(dir, 'events.sqlite') };
}

test('idempotent ingest by eventId: duplicate events are ignored and counted', (t) => {
  const { db } = setup(t);
  const text = fs.readFileSync(FIXTURE_EVENTS, 'utf8');
  const store = new Store(db);
  const first = ingestText(store, text, 'fixture');
  assert.equal(first.inserted, 51);
  assert.equal(first.duplicates, 0);
  const second = ingestText(store, text, 'fixture');
  assert.equal(second.inserted, 0);
  assert.equal(second.duplicates, 51);
  assert.equal(store.counts().events, 51);
  // Same event via CLI ingest is idempotent too.
  store.close();
  const cli = runCli(['ingest', FIXTURE_EVENTS, '--db', db]);
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /inserted=0 duplicates=51/);
  const store2 = new Store(db);
  assert.equal(store2.counts().events, 51);
  store2.close();
});

test('corrupted lines are skipped and counted without crashing', (t) => {
  const { db } = setup(t);
  const valid = JSON.stringify({
    schemaVersion: 1,
    eventId: 'ok-1',
    ts: '2030-01-01T00:00:00.000Z',
    sessionId: 's1',
    cli: 'claude-code',
    cliVersion: '0.0.0-fictional',
    type: 'session.start',
    confidence: 'measured',
  });
  const text = [valid, 'not-json-at-all', '{"schemaVersion":1,"eventId":"broken"', '', valid].join('\n');
  const store = new Store(db);
  const stats = ingestText(store, text, 'stdin');
  assert.equal(stats.inserted, 1);
  assert.equal(stats.duplicates, 1);
  assert.ok(stats.badLines >= 2);
  assert.equal(store.counts().events, 1);
  store.close();
});

test('unknown schemaVersion is quarantined, not crashed or inserted', (t) => {
  const { db } = setup(t);
  const good = JSON.stringify({
    schemaVersion: 1,
    eventId: 'v1-ok',
    ts: '2030-01-01T00:00:00.000Z',
    sessionId: 's1',
    cli: 'claude-code',
    cliVersion: '0.0.0-fictional',
    type: 'session.start',
    confidence: 'measured',
  });
  const future = JSON.stringify({
    schemaVersion: 99,
    eventId: 'v99-future',
    ts: '2030-01-02T00:00:00.000Z',
    sessionId: 's1',
    prompt: 'FUTURE PROMPT sk-ant-api03-FUTURESECRET123456',
  });
  const invalid = JSON.stringify({ schemaVersion: 1, eventId: 'missing-required' });
  const store = new Store(db);
  const stats = ingestText(store, [good, future, invalid].join('\n'), 'stdin');
  assert.equal(stats.inserted, 1);
  assert.equal(stats.quarantined, 2);
  assert.equal(store.counts().events, 1);
  assert.equal(store.counts().quarantine, 2);
  const rows = store.quarantineRows();
  assert.ok(rows.some((r) => r.reason === 'unsupported_schema_version:99' && r.schema_version === '99'));
  assert.ok(rows.some((r) => r.reason.startsWith('invalid_event')));
  // Quarantined raw is redacted too and does not keep arbitrary prompt content.
  const rawRows = store.db.prepare('SELECT raw FROM quarantine').all() as Array<{ raw: string }>;
  const allRaw = rawRows.map((r) => r.raw).join('\n');
  assert.equal(allRaw.includes('FUTURESECRET'), false);
  assert.equal(allRaw.includes('FUTURE PROMPT'), false);
  assert.equal(allRaw.includes('"prompt"'), false);
  // Replaying the same quarantined lines does not duplicate quarantine rows.
  const replay = ingestText(store, [future, invalid].join('\n'), 'stdin');
  assert.equal(replay.quarantined, 2);
  assert.equal(store.counts().quarantine, 2);
  store.close();
});

test('file ingest records offset/sync state, tolerates partial trailing line, and resumes incrementally', (t) => {
  const { dir, db } = setup(t);
  const file = path.join(dir, 'events.jsonl');
  const mk = (id: string, minute: number) =>
    JSON.stringify({
      schemaVersion: 1,
      eventId: id,
      ts: `2030-01-01T00:${String(minute).padStart(2, '0')}:00.000Z`,
      sessionId: 's1',
      cli: 'claude-code',
      cliVersion: '0.0.0-fictional',
      type: 'turn.start',
      confidence: 'measured',
    });
  const l1 = mk('f1', 1);
  const l2 = mk('f2', 2);
  const l3 = mk('f3', 3);
  const partialLen = Math.floor(l3.length / 2);
  fs.writeFileSync(file, `${l1}\n${l2}\n${l3.slice(0, partialLen)}`, 'utf8');
  const store = new Store(db);
  const first = ingestFile(store, file);
  assert.equal(first.inserted, 2);
  assert.equal(first.partialTrailing, true);
  assert.equal(first.badLines, 1);
  assert.equal(first.offset, Buffer.byteLength(`${l1}\n${l2}\n`));
  const sync = store.getSyncState(path.resolve(file));
  assert.ok(sync);
  assert.equal(sync?.offset, first.offset);
  assert.equal(sync?.lines_inserted, 2);
  // Transient partial line is not added to cumulative persisted counters.
  assert.equal(sync?.lines_total, 2);
  assert.equal(sync?.lines_bad, 0);
  assert.ok((sync?.size ?? 0) > first.offset);

  // Complete the partial line + append a new one; offset resumes at the partial line.
  const l4 = mk('f4', 4);
  fs.appendFileSync(file, `${l3.slice(partialLen)}\n${l4}\n`, 'utf8');
  const second = ingestFile(store, file);
  assert.equal(second.inserted, 2);
  assert.equal(second.partialTrailing, false);
  assert.equal(second.offset, fs.statSync(file).size);
  assert.equal(store.counts().events, 4);
  const sync2 = store.getSyncState(path.resolve(file));
  assert.equal(sync2?.lines_total, 4);
  assert.equal(sync2?.lines_inserted, 4);
  assert.equal(sync2?.lines_bad, 0);

  // No growth → nothing re-processed.
  const third = ingestFile(store, file);
  assert.equal(third.linesProcessed, 0);
  assert.equal(third.inserted, 0);
  assert.equal(third.duplicates, 0);
  assert.equal(third.offset, fs.statSync(file).size);

  // Truncated/replaced file restarts from 0 but dedupe prevents duplicates.
  fs.writeFileSync(file, `${l1}\n${l2}\n`, 'utf8');
  const fourth = ingestFile(store, file);
  assert.equal(fourth.inserted, 0);
  assert.equal(fourth.duplicates, 2);
  assert.equal(store.counts().events, 4);
  store.close();
});

test('redaction: secret-like strings never reach sqlite or export', (t) => {
  const { dir, db } = setup(t);
  const line = JSON.stringify({
    schemaVersion: 1,
    eventId: 'sec-1',
    ts: '2030-01-01T00:00:00.000Z',
    sessionId: 's1',
    cli: 'claude-code',
    cliVersion: '0.0.0-fictional',
    type: 'tool.end',
    tool: 'Bash',
    result: 'api_key=sk-ant-api03-SUPERSECRET1234567890',
    errorClass: 'token=ghp_SUPERSECRET1234567890',
    evidenceRef: 'password=topsecret-fictional',
    confidence: 'measured',
    prompt: 'RAW PROMPT MUST NOT BE STORED',
    tool_input: { command: 'echo RAW TOOL INPUT' },
    content: 'RAW FILE CONTENT',
  });
  const store = new Store(db);
  const stats = ingestText(store, line, 'stdin');
  assert.equal(stats.inserted, 1);
  const exported = exportJsonlText(store);
  // Query stored rows directly while open to assert redaction (not just export).
  const row = store.db.prepare('SELECT * FROM events WHERE event_id = ?').get('sec-1') as Record<string, unknown>;
  assert.match(String(row.result), /\[REDACTED/);
  assert.match(String(row.error_class), /\[REDACTED/);
  assert.match(String(row.evidence_ref), /\[REDACTED/);
  // Close first so WAL is flushed/checkpointed; inspect main DB and any WAL/SHM files.
  store.close();
  const dbFiles = [db, `${db}-wal`, `${db}-shm`].filter((f) => fs.existsSync(f));
  const rawBytes = dbFiles.map((f) => fs.readFileSync(f).toString('latin1')).join('\n');
  for (const secret of [
    'SUPERSECRET',
    'topsecret-fictional',
    'RAW PROMPT MUST NOT BE STORED',
    'RAW TOOL INPUT',
    'RAW FILE CONTENT',
  ]) {
    assert.equal(exported.includes(secret), false, `export leaked ${secret}`);
    assert.equal(rawBytes.includes(secret), false, `sqlite files leaked ${secret}`);
    assert.equal(JSON.stringify(row).includes(secret), false, `stored row leaked ${secret}`);
  }
  assert.match(exported, /\[REDACTED/);
});

test('blank lines are counted as badLines in both text/stdin and file ingest', (t) => {
  const { dir, db } = setup(t);
  const mk = (id: string) =>
    JSON.stringify({
      schemaVersion: 1,
      eventId: id,
      ts: '2030-01-01T00:00:00.000Z',
      sessionId: 's1',
      cli: 'claude-code',
      cliVersion: '0.0.0-fictional',
      type: 'session.start',
      confidence: 'measured',
    });
  const text = `${mk('a')}\n\n${mk('b')}\n   \n`;
  const store = new Store(db);
  const stats = ingestText(store, text, 'stdin');
  assert.equal(stats.inserted, 2);
  assert.equal(stats.badLines, 2); // one empty line + one whitespace-only line
  assert.equal(stats.linesProcessed, 4);
  store.close();

  const db2 = path.join(dir, 'file.sqlite');
  const file = path.join(dir, 'blank.jsonl');
  fs.writeFileSync(file, text, 'utf8');
  const store2 = new Store(db2);
  const stats2 = ingestFile(store2, file);
  assert.equal(stats2.inserted, 2);
  assert.equal(stats2.badLines, 2);
  assert.equal(stats2.linesProcessed, 4);
  store2.close();
});

test('purge removes deleted content from WAL and main DB (secure_delete + checkpoint/VACUUM)', (t) => {
  const { db } = setup(t);
  const mk = (id: string, sessionId: string, marker: string) =>
    JSON.stringify({
      schemaVersion: 1,
      eventId: id,
      ts: '2030-01-01T00:00:00.000Z',
      sessionId,
      cli: 'claude-code',
      cliVersion: '0.0.0-fictional',
      type: 'session.start',
      result: marker,
      confidence: 'measured',
    });
  const markerKeep = 'PURGE_KEEP_MARKER_XYZ';
  const markerGone = 'PURGE_DELETE_MARKER_ABC';
  const store = new Store(db);
  ingestText(store, `${mk('k', 'keep', markerKeep)}\n${mk('d', 'gone', markerGone)}\n`, 'stdin');
  const filesText = () =>
    [db, `${db}-wal`, `${db}-shm`]
      .filter((f) => fs.existsSync(f))
      .map((f) => fs.readFileSync(f).toString('latin1'))
      .join('\n');
  assert.ok(filesText().includes(markerGone)); // present before purge
  const deleted = store.purge({ sessionId: 'gone' });
  assert.equal(deleted, 1);
  assert.equal(filesText().includes(markerGone), false, 'marker still present right after purge');
  assert.ok(filesText().includes(markerKeep));
  store.close();
  assert.equal(filesText().includes(markerGone), false, 'marker present after close');
  const store2 = new Store(db);
  assert.equal(store2.counts().events, 1);
  store2.close();
});

test('purge by before/session/all and export JSONL round-trip', (t) => {
  const { db } = setup(t);
  const store = new Store(db);
  ingestText(store, fs.readFileSync(FIXTURE_EVENTS, 'utf8'), 'fixture');
  assert.equal(store.counts().events, 51);
  const beforeDelete = store.purge({ sessionId: 'FICTIONAL-B' });
  assert.equal(beforeDelete, 5);
  assert.equal(store.counts().events, 46);
  const purged = store.purge({ before: '2030-01-08T00:00:00.000Z' });
  assert.equal(purged, 35); // FICTIONAL-A
  assert.equal(store.counts().events, 11); // FICTIONAL-C remains
  const exp = store.exportJsonl();
  assert.equal(exp.count, 11);
  assert.ok(exp.lines.every((l) => JSON.parse(l).sessionId === 'FICTIONAL-C'));
  const all = store.purge({ all: true });
  assert.equal(all, 11);
  assert.equal(store.counts().events, 0);
  assert.equal(store.counts().quarantine, 0);
  assert.equal(store.counts().syncSources, 0);
  assert.equal(exportJsonlText(store), '');
  store.close();
});

test('config: total disable env/config and per-repo exclusion on ingest', (t) => {
  const { dir, db } = setup(t);
  assert.equal(isDisabled(db), false);
  assert.equal(isDisabled(db, { SCHNEE_ANALYTICS_DISABLED: '1' }), true);
  fs.writeFileSync(
    path.join(dir, 'config.json'),
    JSON.stringify({ disabled: true, excludedRepos: ['excluded-repo', '/tmp/fictional-excluded-path'] }),
    'utf8',
  );
  assert.equal(isDisabled(db), true);
  assert.equal(isDisabled(db, { SCHNEE_ANALYTICS_DISABLED: undefined }), true);
  const cfg = loadConfig(db);
  assert.deepEqual(cfg.excludedRepos, ['excluded-repo', '/tmp/fictional-excluded-path']);
  assert.equal(isRepoExcluded('/home/fictional/projects/excluded-repo', cfg.excludedRepos), true);
  assert.equal(isRepoExcluded('/tmp/fictional-excluded-path/sub', cfg.excludedRepos), true);
  assert.equal(isRepoExcluded('/home/fictional/projects/other-repo', cfg.excludedRepos), false);

  // Excluded repo events are not inserted.
  const mk = (id: string, repo: string) =>
    JSON.stringify({
      schemaVersion: 1,
      eventId: id,
      ts: '2030-01-01T00:00:00.000Z',
      sessionId: 's1',
      cli: 'claude-code',
      cliVersion: '0.0.0-fictional',
      repo,
      type: 'session.start',
      confidence: 'measured',
    });
  const store = new Store(db);
  const stats = ingestText(store, [mk('a', 'excluded-repo'), mk('b', 'allowed-repo')].join('\n'), 'stdin');
  assert.equal(stats.excluded, 1);
  assert.equal(stats.inserted, 1);
  assert.equal(store.listEvents().length, 1);
  assert.equal(store.listEvents()[0].repo, 'allowed-repo');
  store.close();
});

test('CLI purge requires an explicit selector and validates --before', (t) => {
  const { db } = setup(t);
  assert.equal(runCli(['ingest', FIXTURE_EVENTS, '--db', db]).status, 0);
  const noFlag = runCli(['purge', '--db', db]);
  assert.equal(noFlag.status, 1);
  assert.match(noFlag.stderr, /--before|--session|--all/);
  const badDate = runCli(['purge', '--before', 'not-a-date', '--db', db]);
  assert.equal(badDate.status, 1);
  const bySession = runCli(['purge', '--session', 'FICTIONAL-B', '--db', db]);
  assert.equal(bySession.status, 0);
  assert.match(bySession.stdout, /deleted=5/);
  const byBefore = runCli(['purge', '--before', '2030-01-14T00:00:00.000Z', '--db', db]);
  assert.equal(byBefore.status, 0);
  assert.match(byBefore.stdout, /deleted=35/);
  const exported = runCli(['export', '--db', db, '--out', path.join(path.dirname(db), 'out.jsonl')]);
  assert.equal(exported.status, 0);
  assert.match(exported.stdout, /exported 11 events/);
  const all = runCli(['purge', '--all', '--db', db]);
  assert.equal(all.status, 0);
  assert.match(all.stdout, /deleted=11/);
  const expEmpty = runCli(['export', '--db', db]);
  assert.equal(expEmpty.status, 0);
  assert.equal(expEmpty.stdout, '');
});
