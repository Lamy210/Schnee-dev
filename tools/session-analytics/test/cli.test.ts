import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  CLI_BIN,
  FIXTURES,
  FIXTURE_EVENTS,
  TOOL_ROOT,
  cleanEnv,
  makeTmpDir,
  runCli,
} from './helpers.ts';

function withDb(t: { after: (fn: () => void) => void }): { dir: string; db: string; settings: string } {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, db: path.join(dir, 'events.sqlite'), settings: path.join(dir, 'settings.json') };
}

test('CLI exit codes: help 0, usage errors 1, ingest/report/doctor/export 0', (t) => {
  const { dir, db } = withDb(t);
  assert.equal(runCli(['help']).status, 0);
  assert.equal(runCli(['--help']).status, 0);
  const noArgs = runCli([]);
  assert.equal(noArgs.status, 1);
  const unknown = runCli(['definitely-not-a-command']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /不明なコマンド/);
  const missingFile = runCli(['ingest', path.join(dir, 'nope.jsonl'), '--db', db]);
  assert.equal(missingFile.status, 1);
  assert.match(missingFile.stderr, /存在しません/);
  const noInput = runCli(['ingest', '--db', db]);
  assert.equal(noInput.status, 1);

  const ingest = runCli(['ingest', FIXTURE_EVENTS, '--db', db]);
  assert.equal(ingest.status, 0, ingest.stderr);
  assert.match(ingest.stdout, /inserted=51/);

  // stdin ingest into another DB
  const db2 = path.join(dir, 'stdin.sqlite');
  const fixtureText = fs.readFileSync(FIXTURE_EVENTS, 'utf8');
  const stdin = runCli(['ingest', '-', '--db', db2], { input: fixtureText });
  assert.equal(stdin.status, 0, stdin.stderr);
  assert.match(stdin.stdout, /inserted=51/);

  const badFormat = runCli(['report', '--format', 'xml', '--db', db]);
  assert.equal(badFormat.status, 1);
  const noSession = runCli(['report', '--session', 'NO-SUCH-SESSION', '--db', db]);
  assert.equal(noSession.status, 1);
  assert.match(noSession.stderr, /セッションが見つかりません/);
  const missingDb = runCli(['report', '--db', path.join(dir, 'missing.sqlite')]);
  assert.equal(missingDb.status, 1);

  const reportMd = runCli(['report', '--session', 'FICTIONAL-A', '--db', db]);
  assert.equal(reportMd.status, 0, reportMd.stderr);
  const expected = fs.readFileSync(path.join(FIXTURES, 'expected-report.md'), 'utf8');
  assert.equal(reportMd.stdout, expected);

  const reportJson = runCli(['report', '--session', 'FICTIONAL-A', '--format', 'json', '--db', db]);
  assert.equal(reportJson.status, 0, reportJson.stderr);
  const parsed = JSON.parse(reportJson.stdout);
  assert.equal(parsed.elapsed.unionMs, 1915000);
  assert.equal(parsed.target.sessionId, 'FICTIONAL-A');

  // Default report picks the latest session (FICTIONAL-C) when --session/--all omitted.
  const latest = runCli(['report', '--db', db]);
  assert.equal(latest.status, 0, latest.stderr);
  assert.match(latest.stdout, /セッション FICTIONAL-C/);

  const all = runCli(['report', '--all', '--db', db]);
  assert.equal(all.status, 0, all.stderr);
  assert.equal(all.stdout, fs.readFileSync(path.join(FIXTURES, 'expected-report-all.md'), 'utf8'));

  const doctor = runCli(['doctor', '--db', db, '--settings', path.join(dir, 'no-settings.json')]);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.match(doctor.stdout, /session-analytics doctor/);
  assert.match(doctor.stdout, /events: 51/);
  assert.match(doctor.stdout, /settings: .*no-settings\.json（なし）/);

  const exported = runCli(['export', '--db', db]);
  assert.equal(exported.status, 0);
  assert.equal(exported.stdout.split('\n').filter(Boolean).length, 51);

  const outFile = path.join(dir, 'export.jsonl');
  const exportedFile = runCli(['export', '--db', db, '--out', outFile]);
  assert.equal(exportedFile.status, 0);
  assert.match(exportedFile.stdout, /exported 51 events/);
  assert.equal(fs.readFileSync(outFile, 'utf8'), exported.stdout);
});

test('CLI ingest skips when collection is disabled; report still reads existing data', (t) => {
  const { dir, db } = withDb(t);
  assert.equal(runCli(['ingest', FIXTURE_EVENTS, '--db', db]).status, 0);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ disabled: true }), 'utf8');
  const ingest = runCli(['ingest', FIXTURE_EVENTS, '--db', db]);
  assert.equal(ingest.status, 0);
  assert.match(ingest.stdout, /無効化/);
  const env = cleanEnv({ SCHNEE_ANALYTICS_DB: db, SCHNEE_ANALYTICS_DISABLED: '1' });
  const report = runCli(['report', '--session', 'FICTIONAL-A'], { env });
  assert.equal(report.status, 0);
  const doctor = runCli(['doctor', '--db', db]);
  assert.equal(doctor.status, 0);
  assert.match(doctor.stdout, /disabled: yes/);
});

test('CLI install/uninstall hooks on temp settings with --apply and backup', (t) => {
  const { dir, settings } = withDb(t);
  fs.writeFileSync(
    settings,
    JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo keep-me' }] }] } }, null, 2) + '\n',
    'utf8',
  );
  const dry = runCli(['install-hooks', '--settings', settings]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /dry-run/);
  const apply = runCli(['install-hooks', '--settings', settings, '--apply']);
  assert.equal(apply.status, 0, apply.stderr);
  const parsed = JSON.parse(fs.readFileSync(settings, 'utf8'));
  assert.equal(parsed.hooks.Stop[0].hooks[0].command, 'echo keep-me');
  assert.equal(parsed.hooks.Stop.length, 2);
  const baks = fs.readdirSync(dir).filter((f) => f.startsWith('settings.json.bak-'));
  assert.equal(baks.length, 1);
  const un = runCli(['uninstall-hooks', '--settings', settings, '--apply']);
  assert.equal(un.status, 0, un.stderr);
  const final = JSON.parse(fs.readFileSync(settings, 'utf8'));
  assert.equal(final.hooks.Stop.length, 1);
  assert.equal(final.hooks.Stop[0].hooks[0].command, 'echo keep-me');
  assert.equal(Object.keys(final.hooks).length, 1);
});

test('value flags reject missing/empty values without touching default settings or DB', (t) => {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fakeHome = path.join(dir, 'home');
  const configDir = path.join(dir, 'claude');
  fs.mkdirSync(path.join(fakeHome, '.claude'), { recursive: true });
  fs.mkdirSync(configDir, { recursive: true });
  const homeSettings = path.join(fakeHome, '.claude', 'settings.json');
  const configSettings = path.join(configDir, 'settings.json');
  const original = JSON.stringify({ hooks: {} }, null, 2) + '\n';
  fs.writeFileSync(homeSettings, original, 'utf8');
  fs.writeFileSync(configSettings, original, 'utf8');
  const env = cleanEnv({ HOME: fakeHome, CLAUDE_CONFIG_DIR: configDir });

  const badInvocations: string[][] = [
    ['install-hooks', '--settings', '', '--apply'],
    ['install-hooks', '--settings=', '--apply'],
    ['install-hooks', '--settings'],
    ['install-hooks', '--apply', '--settings', ''],
    ['uninstall-hooks', '--settings', '', '--apply'],
    ['uninstall-hooks', '--settings=', '--apply'],
    ['ingest', FIXTURE_EVENTS, '--db', ''],
    ['ingest', FIXTURE_EVENTS, '--db='],
    ['ingest', FIXTURE_EVENTS, '--db'],
    ['report', '--db', '', '--all'],
    ['report', '--db=', '--all'],
    ['report', '--all', '--format', ''],
    ['report', '--all', '--format'],
    ['report', '--session=', '--db', path.join(dir, 'x.sqlite')],
    ['export', '--db', path.join(dir, 'missing.sqlite'), '--out', ''],
    ['purge', '--before', '', '--all'],
    ['purge', '--before', '--all'],
  ];
  for (const args of badInvocations) {
    const r = runCli(args, { env });
    assert.equal(r.status, 1, `expected exit 1 for: ${args.join(' ')} (stdout=${r.stdout})`);
  }
  // Neither default nor CLAUDE_CONFIG_DIR settings were modified/created.
  assert.equal(fs.readFileSync(homeSettings, 'utf8'), original);
  assert.equal(fs.readFileSync(configSettings, 'utf8'), original);
  assert.equal(fs.existsSync(path.join(dir, 'x.sqlite')), false);
  assert.equal(fs.existsSync(path.join(fakeHome, '.local')), false);
});

test('report --session without a value still targets the latest session', (t) => {
  const { db } = withDb(t);
  assert.equal(runCli(['ingest', FIXTURE_EVENTS, '--db', db]).status, 0);
  const r = runCli(['report', '--session', '--db', db]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /セッション FICTIONAL-C/);
});

test('wrapper script actually executes CLI commands', (t) => {
  const { dir, db } = withDb(t);
  const wrapper = path.join(TOOL_ROOT, '..', '..', 'scripts', 'session_analytics.sh');
  const st = fs.statSync(wrapper);
  assert.ok((st.mode & 0o111) !== 0);
  const cliSt = fs.statSync(CLI_BIN);
  assert.ok((cliSt.mode & 0o111) !== 0);
  const env = cleanEnv();
  const help = spawnSync(wrapper, ['help'], { encoding: 'utf8', env });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /schnee session-analytics/);
  const ingest = spawnSync(wrapper, ['ingest', FIXTURE_EVENTS, '--db', db], { encoding: 'utf8', env });
  assert.equal(ingest.status, 0, ingest.stderr);
  assert.match(ingest.stdout, /inserted=51/);
  const report = spawnSync(wrapper, ['report', '--session', 'FICTIONAL-A', '--db', db], { encoding: 'utf8', env });
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /実測 elapsed/);
});
