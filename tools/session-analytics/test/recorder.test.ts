import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mapHookPayload, isTestCommand, responseLooksFailed } from '../src/recorder.ts';
import { Store } from '../src/storage.ts';
import { cleanEnv, makeTmpDir, readPayload, runCli, runRecorder } from './helpers.ts';

const ALL_PAYLOADS = [
  'session-start.json',
  'user-prompt.json',
  'pre-skill.json',
  'post-skill.json',
  'pre-read.json',
  'post-read.json',
  'post-bash-test-fail.json',
  'post-bash-test-pass.json',
  'subagent-start.json',
  'subagent-tool.json',
  'subagent-stop.json',
  'task-completed.json',
  'stop.json',
  'stop-failure.json',
  'session-end.json',
];

function setup(t: { after: (fn: () => void) => void }): { dir: string; db: string; env: NodeJS.ProcessEnv } {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = path.join(dir, 'events.sqlite');
  return { dir, db, env: cleanEnv({ SCHNEE_ANALYTICS_DB: db }) };
}

test('maps official hook payloads to separate contract event types (proposal != invoke != executed)', () => {
  const now = '2030-03-01T12:00:00.000Z';
  const pre = mapHookPayload(readPayload('pre-skill.json'), { now });
  assert.deepEqual(pre.map((e) => e.type), ['skill.invoke']);
  assert.equal(pre[0].skill, 'schnee-review');
  assert.equal(pre[0].tool, 'Skill');
  assert.equal(pre[0].confidence, 'measured');
  assert.equal(pre[0].evidenceRef, 'toolu_fictional_skill_1');

  const post = mapHookPayload(readPayload('post-skill.json'), { now });
  assert.deepEqual(post.map((e) => e.type), ['skill.executed']);
  assert.equal(post[0].skill, 'schnee-review');
  assert.equal(post[0].result, 'completed');
  assert.equal(post[0].durationMs, 5000);

  const prompt = mapHookPayload(readPayload('user-prompt.json'), { now });
  assert.deepEqual(prompt.map((e) => e.type), ['user.prompt', 'turn.start']);
  assert.equal(prompt[0].turnId, 'fictional-prompt-1');
  assert.equal(JSON.stringify(prompt).includes('FICTIONSECRET'), false);
  assert.equal(JSON.stringify(prompt).includes('FICTIONAL PROMPT'), false);
  assert.equal(JSON.stringify(prompt).includes('hunter2'), false);
});

test('maps session, turn, subagent, task, token-free metadata events', () => {
  const now = '2030-03-01T12:00:00.000Z';
  const ss = mapHookPayload(readPayload('session-start.json'), { now });
  assert.equal(ss[0].type, 'session.start');
  assert.equal(ss[0].result, 'startup');
  assert.equal(ss[0].repo, 'fictional-repo');
  assert.equal(JSON.stringify(ss).includes('/home/fictional'), false);

  const subStart = mapHookPayload(readPayload('subagent-start.json'), { now });
  assert.equal(subStart[0].type, 'agent.start');
  assert.equal(subStart[0].agentId, 'fictional-agent-1');
  assert.equal(subStart[0].agentType, 'Explore');

  const subTool = mapHookPayload(readPayload('subagent-tool.json'), { now });
  assert.equal(subTool[0].type, 'tool.end');
  assert.equal(subTool[0].tool, 'Grep');
  assert.equal(subTool[0].agentId, 'fictional-agent-1');
  assert.equal(subTool[0].durationMs, 800);

  const subStop = mapHookPayload(readPayload('subagent-stop.json'), { now });
  assert.equal(subStop[0].type, 'agent.end');
  assert.equal(JSON.stringify(subStop).includes('FICTIONAL assistant'), false);

  const task = mapHookPayload(readPayload('task-completed.json'), { now });
  assert.equal(task[0].type, 'task.end');
  assert.equal(task[0].taskId, '1');
  assert.equal(JSON.stringify(task).includes('FICTIONAL task'), false);

  const stop = mapHookPayload(readPayload('stop.json'), { now });
  assert.equal(stop[0].type, 'turn.end');
  assert.equal(stop[0].result, 'completed');
  assert.equal(JSON.stringify(stop).includes('FICTIONAL final'), false);

  const stopFail = mapHookPayload(readPayload('stop-failure.json'), { now });
  assert.equal(stopFail[0].type, 'turn.end');
  assert.equal(stopFail[0].result, 'error');
  assert.equal(stopFail[0].errorClass, 'rate_limit');
  assert.equal(JSON.stringify(stopFail).includes('FICTIONSECRET'), false);

  const se = mapHookPayload(readPayload('session-end.json'), { now });
  assert.equal(se[0].type, 'session.end');
  assert.equal(se[0].result, 'other');

  // Interrupt is supported when present.
  const intr = mapHookPayload(
    { session_id: 's', hook_event_name: 'Interrupt', source: 'user', reason: 'stop', cwd: '/x/repo' },
    { now },
  );
  assert.equal(intr[0].type, 'turn.end');
  assert.equal(intr[0].result, 'interrupted');
  assert.equal(intr[0].errorClass, 'interrupt:user');
});

test('skill Pre/Post/PostToolUseFailure mapping and test result classification', () => {
  const now = '2030-03-01T12:00:00.000Z';
  const fail = mapHookPayload(readPayload('post-bash-test-fail.json'), { now });
  assert.deepEqual(fail.map((e) => e.type).sort(), ['test.result', 'tool.failure']);
  const testFail = fail.find((e) => e.type === 'test.result');
  assert.equal(testFail?.result, 'failed');
  assert.equal(testFail?.confidence, 'estimated');
  assert.equal(testFail?.durationMs, 4000);
  assert.equal(JSON.stringify(fail).includes('FICTIONSECRET'), false);
  assert.equal(JSON.stringify(fail).includes('ghp_FICTIONAL'), false);
  assert.equal(JSON.stringify(fail).includes('npm test'), false);

  const pass = mapHookPayload(readPayload('post-bash-test-pass.json'), { now });
  assert.deepEqual(pass.map((e) => e.type).sort(), ['test.result', 'tool.end']);
  const testPass = pass.find((e) => e.type === 'test.result');
  assert.equal(testPass?.result, 'passed');
  assert.equal(testPass?.confidence, 'estimated');
  assert.equal(testPass?.durationMs, 3000);

  const readPre = mapHookPayload(readPayload('pre-read.json'), { now });
  assert.deepEqual(readPre.map((e) => e.type), ['tool.start']);
  assert.equal(readPre[0].tool, 'Read');
  assert.equal(readPre[0].result, 'started');
  assert.equal(readPre[0].evidenceRef, 'toolu_fictional_read_1');
  assert.equal(JSON.stringify(readPre).includes('secret-file.txt'), false);
  assert.equal(JSON.stringify(readPre).includes('file_path'), false);

  const read = mapHookPayload(readPayload('post-read.json'), { now });
  assert.deepEqual(read.map((e) => e.type), ['tool.end']);
  assert.equal(JSON.stringify(read).includes('FILE CONTENT'), false);
  assert.equal(JSON.stringify(read).includes('secret-file.txt'), false);

  const skillFail = mapHookPayload(
    {
      session_id: 's',
      hook_event_name: 'PostToolUseFailure',
      tool_name: 'Skill',
      tool_input: { skill: 'schnee-test' },
      tool_use_id: 'toolu_x',
      duration_ms: 1000,
      error: 'SECRET ERROR',
    },
    { now },
  );
  assert.equal(skillFail[0].type, 'skill.executed');
  assert.equal(skillFail[0].result, 'failed');
  assert.equal(skillFail[0].durationMs, 1000);
  assert.equal(JSON.stringify(skillFail).includes('SECRET ERROR'), false);

  assert.equal(isTestCommand('Bash', { command: 'npm test' }), true);
  assert.equal(isTestCommand('Bash', { command: 'node --test foo.test.ts' }), true);
  assert.equal(isTestCommand('Bash', { command: 'ls -la' }), false);
  assert.equal(isTestCommand('Read', { command: 'npm test' }), false);
  assert.equal(responseLooksFailed({ exitCode: 1 }), true);
  assert.equal(responseLooksFailed({ stdout: '3 passed' }), false);
  assert.equal(responseLooksFailed('FAIL src/x.test.ts'), true);
});

test('hook recorder CLI appends events idempotently, exits 0, and stores no payload secrets/content', (t) => {
  const { dir, db, env } = setup(t);
  for (const name of ALL_PAYLOADS) {
    const r = runRecorder(readPayload(name), { env });
    assert.equal(r.status, 0, `${name} status`);
    assert.equal(r.stdout, '', `${name} stdout`);
    assert.equal(r.stderr, '', `${name} stderr`);
  }
  // Duplicate PreToolUse Skill with same tool_use_id → deduped in SQLite by eventId.
  const dup = runRecorder(readPayload('pre-skill.json'), { env });
  assert.equal(dup.status, 0);

  const store = new Store(db);
  const events = store.listEvents();
  store.close();
  assert.equal(events.filter((e) => e.type === 'skill.invoke').length, 1);
  assert.equal(events.filter((e) => e.type === 'skill.executed').length, 1);
  assert.equal(events.filter((e) => e.type === 'test.result').length, 2);
  assert.equal(events.filter((e) => e.type === 'user.prompt').length, 1);
  assert.equal(events.filter((e) => e.type === 'proposal.shown').length, 0); // not observable via hooks
  assert.equal(events.some((e) => e.type === 'tool.start' && e.tool === 'Skill'), false);

  const exported = runCli(['export', '--db', db]);
  assert.equal(exported.status, 0);
  const jsonl = exported.stdout;
  const rawDb = fs.readFileSync(db).toString('latin1');
  for (const forbidden of [
    'FICTIONSECRET',
    'FICTIONALsecret',
    'FICTIONSECRET1234567890',
    'hunter2-fictional',
    'FICTIONAL PROMPT',
    'FICTIONAL assistant',
    'FICTIONAL final',
    'FICTIONAL task subject',
    'FILE CONTENT THAT MUST NEVER BE STORED',
    'secret-file.txt',
    '/home/fictional',
    'npm test',
  ]) {
    assert.equal(jsonl.includes(forbidden), false, `export leaked ${forbidden}`);
    assert.equal(rawDb.includes(forbidden), false, `sqlite leaked ${forbidden}`);
  }
  // Spool written locally and replayable.
  const spool = path.join(dir, 'incoming.jsonl');
  assert.equal(fs.existsSync(spool), true);
  assert.ok(fs.readFileSync(spool, 'utf8').split('\n').filter(Boolean).length >= events.length);
  assert.equal(fs.existsSync(path.join(dir, 'errors.log')), false);
});

test('recorder degrades safely: invalid stdin, empty stdin, disabled and repo-excluded write nothing and exit 0', (t) => {
  const { dir, db, env } = setup(t);
  const bad = runRecorder('{broken json', { env });
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.equal(bad.stderr, '');
  const empty = runRecorder('', { env });
  assert.equal(empty.status, 0);
  const errLog = path.join(dir, 'errors.log');
  assert.equal(fs.existsSync(errLog), true);
  assert.equal(fs.readFileSync(errLog, 'utf8').split('\n').filter(Boolean).length, 2);
  assert.equal(fs.existsSync(db), false);

  // Disabled via env
  const disabledEnv = { ...env, SCHNEE_ANALYTICS_DISABLED: '1' };
  const disabled = runRecorder(readPayload('session-start.json'), { env: disabledEnv });
  assert.equal(disabled.status, 0);
  assert.equal(fs.existsSync(db), false);
  assert.equal(fs.existsSync(path.join(dir, 'incoming.jsonl')), false);

  // Disabled via config.json
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ disabled: true }), 'utf8');
  const disabledCfg = runRecorder(readPayload('session-start.json'), { env });
  assert.equal(disabledCfg.status, 0);
  assert.equal(fs.existsSync(db), false);
  fs.rmSync(path.join(dir, 'config.json'));

  // Repo excluded
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ excludedRepos: ['fictional-repo'] }), 'utf8');
  const excluded = runRecorder(readPayload('session-start.json'), { env });
  assert.equal(excluded.status, 0);
  assert.equal(fs.existsSync(db), false);
  assert.equal(fs.existsSync(path.join(dir, 'incoming.jsonl')), false);
});

test('recorder survives SQLite write failure: keeps JSONL spool, logs local error, exits 0', (t) => {
  const { dir } = setup(t);
  const blockedDb = path.join(dir, 'blocked-as-dir');
  fs.mkdirSync(blockedDb, { recursive: true });
  const env = cleanEnv({ SCHNEE_ANALYTICS_DB: blockedDb });
  const r = runRecorder(readPayload('stop.json'), { env });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, '');
  const spool = path.join(dir, 'incoming.jsonl');
  assert.equal(fs.existsSync(spool), true);
  const lines = fs.readFileSync(spool, 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).type, 'turn.end');
  const errLog = path.join(dir, 'errors.log');
  assert.equal(fs.existsSync(errLog), true);
  assert.match(fs.readFileSync(errLog, 'utf8'), /recorder:sqlite/);
});
