import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  CODEX_HOOK_TAG,
  buildCodexHandler,
  codexRecorderScriptPath,
  installCodexHooks,
  isOwnCodexHandler,
  mapCodexHookPayload,
  resolveCodexHooksPath,
  uninstallCodexHooks,
} from '../adapters/codex.ts';
import {
  OPENCODE_PLUGIN_ID,
  createOpenCodePlugin,
  mapOpenCodeApiEvent,
  mapOpenCodeInferredSessionStart,
  mapOpenCodePromptHook,
  mapOpenCodeToolHook,
} from '../adapters/opencode.ts';
import { Store } from '../src/storage.ts';
import { cleanEnv, makeTmpDir, runCli } from './helpers.ts';

const ADAPTERS = path.resolve(import.meta.dirname, '..', 'adapters');
const CODEX_RECORDER = path.join(ADAPTERS, 'codex-hook-recorder.ts');
const CODEX_INSTALLER = path.join(ADAPTERS, 'codex-install.ts');
const FIXED_NOW = '2030-03-01T12:00:00.000Z';
const FIXED_MS = new Date(FIXED_NOW).getTime();

function setupStore(t: { after: (fn: () => void) => void }): {
  dir: string;
  db: string;
  env: NodeJS.ProcessEnv;
} {
  const dir = makeTmpDir('schnee-adapter-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = path.join(dir, 'events.sqlite');
  return { dir, db, env: cleanEnv({ SCHNEE_ANALYTICS_DB: db }) };
}

function runCodexRecorder(payload: string | object, env: NodeJS.ProcessEnv) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [CODEX_RECORDER], { encoding: 'utf8', env, input });
}

function runCodexInstaller(args: string[], env: NodeJS.ProcessEnv = cleanEnv()) {
  return spawnSync(process.execPath, [CODEX_INSTALLER, ...args], { encoding: 'utf8', env });
}

function listEvents(db: string) {
  const store = new Store(db);
  try {
    return store.listEvents();
  } finally {
    store.close();
  }
}

test('Codex adapter maps documented hook payloads to contract metadata only', () => {
  const start = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      transcript_path: '/secret/transcript.jsonl',
      cwd: '/home/fictional/codex-repo',
      hook_event_name: 'SessionStart',
      source: 'startup',
      model: 'fictional-model',
      permission_mode: 'default',
    },
    { now: FIXED_NOW, cliVersion: '9.9.9-fictional' },
  );
  assert.equal(start.length, 1);
  assert.equal(start[0].type, 'session.start');
  assert.equal(start[0].result, 'startup');
  assert.equal(start[0].cli, 'codex');
  assert.equal(start[0].cliVersion, '9.9.9-fictional');
  assert.equal(start[0].repo, 'codex-repo');
  assert.equal(JSON.stringify(start).includes('/home/fictional'), false);
  assert.equal(JSON.stringify(start).includes('transcript_path'), false);

  const prompt = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      turn_id: 'turn-1',
      hook_event_name: 'UserPromptSubmit',
      prompt: 'SUPER_SECRET_PROMPT_TEXT sk-ant-FICTIONSECRET1234567890',
      cwd: '/home/fictional/codex-repo',
    },
    { now: FIXED_NOW },
  );
  assert.deepEqual(prompt.map((e) => e.type), ['user.prompt', 'turn.start']);
  assert.equal(prompt[0].turnId, 'turn-1');
  assert.equal(prompt[1].turnId, 'turn-1');
  const promptJson = JSON.stringify(prompt);
  assert.equal(promptJson.includes('SUPER_SECRET'), false);
  assert.equal(promptJson.includes('FICTIONSECRET'), false);

  const pre = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      turn_id: 'turn-1',
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_use_id: 'call-1',
      tool_input: { command: 'cat /secret/FICTIONAL_FILE' },
      cwd: '/home/fictional/codex-repo',
    },
    { now: FIXED_NOW },
  );
  assert.equal(pre[0].type, 'tool.start');
  assert.equal(pre[0].tool, 'Bash');
  assert.equal(pre[0].evidenceRef, 'call-1');
  assert.equal(pre[0].turnId, 'turn-1');
  assert.equal(JSON.stringify(pre).includes('FICTIONAL_FILE'), false);

  const postPass = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      turn_id: 'turn-1',
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_use_id: 'call-1',
      tool_input: { command: 'npm test' },
      tool_response: { exitCode: 0, stdout: 'ok SECRET_OUTPUT' },
      cwd: '/home/fictional/codex-repo',
    },
    { now: FIXED_NOW },
  );
  assert.deepEqual(postPass.map((e) => e.type).sort(), ['test.result', 'tool.end']);
  const passTest = postPass.find((e) => e.type === 'test.result');
  assert.equal(passTest?.result, 'passed');
  assert.equal(passTest?.confidence, 'estimated');
  assert.equal(JSON.stringify(postPass).includes('SECRET_OUTPUT'), false);
  assert.equal(JSON.stringify(postPass).includes('npm test'), false);

  const postFail = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_use_id: 'call-2',
      tool_input: { command: 'node --test foo.test.ts' },
      tool_response: { exit_code: 1, stderr: 'FAIL SECRET_ERROR' },
      cwd: '/home/fictional/codex-repo',
    },
    { now: FIXED_NOW },
  );
  assert.equal(postFail.find((e) => e.type === 'test.result')?.result, 'failed');
  assert.equal(JSON.stringify(postFail).includes('SECRET_ERROR'), false);

  const subStart = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      turn_id: 'turn-1',
      hook_event_name: 'SubagentStart',
      agent_id: 'agent-1',
      agent_type: 'explore',
      cwd: '/x/repo',
    },
    { now: FIXED_NOW },
  );
  assert.equal(subStart[0].type, 'agent.start');
  assert.equal(subStart[0].agentId, 'agent-1');
  assert.equal(subStart[0].agentType, 'explore');

  const subStop = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      hook_event_name: 'SubagentStop',
      agent_id: 'agent-1',
      agent_type: 'explore',
      last_assistant_message: 'SECRET_ASSISTANT_TEXT',
      cwd: '/x/repo',
    },
    { now: FIXED_NOW },
  );
  assert.equal(subStop[0].type, 'agent.end');
  assert.equal(JSON.stringify(subStop).includes('SECRET_ASSISTANT_TEXT'), false);

  const stop = mapCodexHookPayload(
    {
      session_id: 'codex-sess-1',
      turn_id: 'turn-1',
      hook_event_name: 'Stop',
      last_assistant_message: 'SECRET_FINAL_TEXT',
    },
    { now: FIXED_NOW },
  );
  assert.equal(stop[0].type, 'turn.end');
  assert.equal(stop[0].result, 'completed');
  assert.equal(JSON.stringify(stop).includes('SECRET_FINAL_TEXT'), false);

  const intr = mapCodexHookPayload(
    { session_id: 'codex-sess-1', turn_id: 'turn-1', hook_event_name: 'Interrupt' },
    { now: FIXED_NOW },
  );
  assert.equal(intr[0].type, 'turn.end');
  assert.equal(intr[0].result, 'interrupted');
  assert.equal(intr[0].errorClass, 'interrupt:unknown');

  const end = mapCodexHookPayload(
    { session_id: 'codex-sess-1', hook_event_name: 'SessionEnd', reason: 'other' },
    { now: FIXED_NOW },
  );
  assert.equal(end[0].type, 'session.end');
  assert.equal(end[0].result, 'other');
});

test('Codex adapter tolerates malformed payloads, ignores unmapped events, and redacts metadata', () => {
  const now = FIXED_NOW;
  assert.deepEqual(mapCodexHookPayload(null, { now }), []);
  assert.deepEqual(mapCodexHookPayload([], { now }), []);
  assert.deepEqual(mapCodexHookPayload('x', { now }), []);
  assert.deepEqual(mapCodexHookPayload({}, { now }), []);
  assert.deepEqual(mapCodexHookPayload({ session_id: 's' }, { now }), []);
  assert.deepEqual(mapCodexHookPayload({ hook_event_name: 'Stop' }, { now }), []);
  assert.deepEqual(mapCodexHookPayload({ session_id: 's', hook_event_name: 'Stop' }, { now: 'bad-ts' }), []);
  assert.deepEqual(
    mapCodexHookPayload(
      { session_id: 's', hook_event_name: 'PostModelRequest', token_usage: { input: 1 }, status: 'completed' },
      { now },
    ),
    [],
  );
  assert.deepEqual(
    mapCodexHookPayload({ session_id: 's', hook_event_name: 'UnknownFutureEvent' }, { now }),
    [],
  );

  const secret = mapCodexHookPayload(
    {
      session_id: 'sess-sk-ant-FICTIONSECRET1234567890',
      hook_event_name: 'SessionStart',
      source: 'evil-token=ghp_FICTIONALsecret1234567890',
      cwd: '/x/AKIAFICTIONAL1234567',
    },
    { now },
  );
  assert.equal(secret.length, 1);
  const line = JSON.stringify(secret[0]);
  assert.equal(line.includes('FICTIONSECRET'), false);
  assert.equal(line.includes('ghp_FICTIONALsecret'), false);
  assert.equal(line.includes('AKIAFICTIONAL1234567'), false);
  assert.match(line, /\[REDACTED/);
});

test('Codex hook recorder CLI exits 0, writes spool/SQLite, is idempotent, redacts, and skips when disabled/excluded', (t) => {
  const { dir, db, env } = setupStore(t);
  const payload = {
    session_id: 'codex-sess-cli',
    turn_id: 'turn-cli-1',
    hook_event_name: 'UserPromptSubmit',
    prompt: 'PROMPT_MUST_NOT_BE_STORED sk-ant-FICTIONSECRET1234567890',
    cwd: '/home/fictional/codex-repo',
  };
  const first = runCodexRecorder(payload, env);
  assert.equal(first.status, 0, String(first.stderr));
  assert.equal(first.stdout, '');
  assert.equal(first.stderr, '');
  const dup = runCodexRecorder(payload, env);
  assert.equal(dup.status, 0);
  assert.equal(dup.stdout, '');
  assert.equal(dup.stderr, '');

  const events = listEvents(db);
  assert.deepEqual(events.map((e) => e.type).sort(), ['turn.start', 'user.prompt']);
  assert.equal(events.find((e) => e.type === 'user.prompt')?.repo, 'codex-repo');
  assert.equal(fs.existsSync(path.join(dir, 'incoming.jsonl')), true);
  assert.equal(fs.existsSync(path.join(dir, 'errors.log')), false);
  const exported = runCli(['export', '--db', db], { env });
  assert.equal(exported.status, 0);
  const rawDb = fs.readFileSync(db).toString('latin1');
  for (const forbidden of ['PROMPT_MUST_NOT_BE_STORED', 'FICTIONSECRET', '/home/fictional']) {
    assert.equal(exported.stdout.includes(forbidden), false, `export leaked ${forbidden}`);
    assert.equal(rawDb.includes(forbidden), false, `sqlite leaked ${forbidden}`);
  }

  // Malformed input never throws, logs locally, exits 0.
  const bad = runCodexRecorder('{broken json', env);
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.equal(bad.stderr, '');
  const empty = runCodexRecorder('', env);
  assert.equal(empty.status, 0);
  const errLog = path.join(dir, 'errors.log');
  assert.equal(fs.existsSync(errLog), true);
  assert.equal(fs.readFileSync(errLog, 'utf8').split('\n').filter(Boolean).length, 2);

  // Disabled skips silently.
  const dir2 = makeTmpDir('schnee-adapter-disabled-');
  t.after(() => fs.rmSync(dir2, { recursive: true, force: true }));
  const db2 = path.join(dir2, 'events.sqlite');
  const disabledEnv = cleanEnv({ SCHNEE_ANALYTICS_DB: db2, SCHNEE_ANALYTICS_DISABLED: '1' });
  const disabled = runCodexRecorder(payload, disabledEnv);
  assert.equal(disabled.status, 0);
  assert.equal(fs.existsSync(db2), false);
  assert.equal(fs.existsSync(path.join(dir2, 'incoming.jsonl')), false);

  // Repo excluded by config.json.
  fs.writeFileSync(path.join(dir2, 'config.json'), JSON.stringify({ excludedRepos: ['codex-repo'] }), 'utf8');
  const excluded = runCodexRecorder(payload, cleanEnv({ SCHNEE_ANALYTICS_DB: db2 }));
  assert.equal(excluded.status, 0);
  assert.equal(fs.existsSync(db2), false);
  assert.equal(fs.existsSync(path.join(dir2, 'incoming.jsonl')), false);
});

test('Codex recorder keeps the JSONL spool and exits 0 when SQLite cannot be opened', (t) => {
  const dir = makeTmpDir('schnee-adapter-sqlitefail-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const blockedDb = path.join(dir, 'blocked-as-dir');
  fs.mkdirSync(blockedDb, { recursive: true });
  const env = cleanEnv({ SCHNEE_ANALYTICS_DB: blockedDb });
  const r = runCodexRecorder(
    { session_id: 's', hook_event_name: 'Stop', turn_id: 't1' },
    env,
  );
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, '');
  const spool = path.join(dir, 'incoming.jsonl');
  assert.equal(fs.existsSync(spool), true);
  assert.equal(JSON.parse(fs.readFileSync(spool, 'utf8').split('\n').filter(Boolean)[0]).type, 'turn.end');
  assert.match(fs.readFileSync(path.join(dir, 'errors.log'), 'utf8'), /adapter:sqlite/);
});

test('Codex hooks installer preserves existing config, is dry-run by default, idempotent, and uninstalls only its handlers', (t) => {
  const dir = makeTmpDir('schnee-codex-install-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hooksPath = path.join(dir, 'hooks.json');
  const existing = {
    description: 'fictional existing hooks',
    hooks: {
      Stop: [
        {
          hooks: [{ type: 'command', command: 'echo existing-stop' }],
        },
      ],
      PreToolUse: [
        {
          matcher: 'Bash',
          hooks: [{ type: 'command', command: 'echo existing-guard' }],
        },
      ],
    },
  };
  const original = JSON.stringify(existing, null, 2) + '\n';
  fs.writeFileSync(hooksPath, original, 'utf8');
  fs.chmodSync(hooksPath, 0o600);

  const dry = runCodexInstaller(['install', '--hooks', hooksPath]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /dry-run/);
  assert.match(dry.stdout, /schnee-session-analytics-codex/);
  assert.equal(fs.readFileSync(hooksPath, 'utf8'), original);

  const apply = runCodexInstaller(['install', '--hooks', hooksPath, '--apply']);
  assert.equal(apply.status, 0, apply.stderr);
  assert.match(apply.stdout, /適用しました/);
  const backups = fs.readdirSync(dir).filter((f) => f.startsWith('hooks.json.bak-'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), original);
  assert.equal(fs.statSync(hooksPath).mode & 0o777, 0o600);
  const after = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
  assert.equal(after.description, 'fictional existing hooks');
  assert.equal(after.hooks.Stop[0].hooks[0].command, 'echo existing-stop');
  assert.equal(after.hooks.PreToolUse[0].matcher, 'Bash');
  assert.equal(after.hooks.PreToolUse[0].hooks[0].command, 'echo existing-guard');
  for (const event of [
    'SessionStart',
    'SessionEnd',
    'UserPromptSubmit',
    'PreToolUse',
    'PostToolUse',
    'SubagentStart',
    'SubagentStop',
    'Stop',
    'Interrupt',
  ]) {
    assert.ok(Array.isArray(after.hooks[event]), `missing ${event}`);
    const own = after.hooks[event].flatMap((g: { hooks?: unknown[] }) => g.hooks ?? []).filter(isOwnCodexHandler);
    assert.equal(own.length, 1, `own handler count for ${event}`);
    const handler = own[0] as { command: string; async: boolean; timeout: number };
    assert.match(handler.command, /codex-hook-recorder\.ts' --tag schnee-session-analytics-codex$/);
    assert.equal(handler.async, true);
    if (event === 'SessionEnd' || event === 'Interrupt') assert.equal(handler.timeout, 3);
  }
  assert.equal(
    after.hooks.PreToolUse.find((g: { matcher?: string }) => g.matcher === '*').hooks[0].type,
    'command',
  );

  const again = runCodexInstaller(['install', '--hooks', hooksPath, '--apply']);
  assert.equal(again.status, 0);
  assert.match(again.stdout, /変更なし/);
  assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith('hooks.json.bak-')).length, 1);

  const uninstallDry = runCodexInstaller(['uninstall', '--hooks', hooksPath]);
  assert.equal(uninstallDry.status, 0);
  assert.match(uninstallDry.stdout, /dry-run/);
  assert.notEqual(fs.readFileSync(hooksPath, 'utf8'), original);

  const uninstall = runCodexInstaller(['uninstall', '--hooks', hooksPath, '--apply']);
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.equal(fs.readFileSync(hooksPath, 'utf8'), original);
  assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith('hooks.json.bak-')).length, 2);

  const noop = runCodexInstaller(['uninstall', '--hooks', hooksPath, '--apply']);
  assert.equal(noop.status, 0);
  assert.match(noop.stdout, /変更なし/);

  // New file is 0600; uninstall removes hooks key when only ours exists.
  const fresh = path.join(dir, 'nested', 'hooks.json');
  assert.equal(runCodexInstaller(['install', '--hooks', fresh, '--apply']).status, 0);
  assert.equal(fs.statSync(fresh).mode & 0o777, 0o600);
  const freshObj = JSON.parse(fs.readFileSync(fresh, 'utf8'));
  const removed = uninstallCodexHooks(freshObj);
  assert.deepEqual(removed.next, {});
  assert.equal(removed.removedHandlers, 9);

  // Invalid JSON / empty flag value fail with exit 1 and leave file untouched.
  fs.writeFileSync(hooksPath, '{ invalid', 'utf8');
  const invalid = runCodexInstaller(['install', '--hooks', hooksPath, '--apply']);
  assert.equal(invalid.status, 1);
  assert.equal(fs.readFileSync(hooksPath, 'utf8'), '{ invalid');
  assert.equal(runCodexInstaller(['install', '--hooks=']).status, 1);
  assert.equal(runCodexInstaller(['install', '--hooks']).status, 1);
  assert.equal(isOwnCodexHandler({ type: 'command', command: 'echo unrelated-codex-hook-recorder.ts' }), false);
  assert.equal(isOwnCodexHandler(buildCodexHandler('Stop')), true);
  assert.equal(resolveCodexHooksPath(undefined, cleanEnv({ HOME: dir, CODEX_HOME: '' })), path.join(dir, '.codex', 'hooks.json'));
  assert.equal(resolveCodexHooksPath(undefined, cleanEnv({ HOME: dir, CODEX_HOME: path.join(dir, 'cx') })), path.join(dir, 'cx', 'hooks.json'));
});

test('OpenCode API events map to contract v1 metadata without content', () => {
  const base = (type: string, data: Record<string, unknown>, id = 'ev-1', created = FIXED_MS) => ({
    id,
    created,
    type,
    data: { sessionID: 'oc-sess-1', ...data },
    location: { directory: '/home/fictional/opencode-repo' },
  });
  const opts = { now: FIXED_NOW, cliVersion: '2.3.2-fictional', repo: 'opencode-repo' };

  const created = mapOpenCodeApiEvent(base('session.created', { projectID: 'p', slug: 's' }), opts);
  assert.equal(created[0].type, 'session.start');
  assert.equal(created[0].cli, 'opencode');
  assert.equal(created[0].cliVersion, '2.3.2-fictional');
  assert.equal(created[0].repo, 'opencode-repo');

  const deleted = mapOpenCodeApiEvent(base('session.deleted', {}, 'ev-2'), opts);
  assert.equal(deleted[0].type, 'session.end');
  assert.equal(deleted[0].result, 'deleted');

  const started = mapOpenCodeApiEvent(base('session.execution.started', {}, 'ev-3'), opts);
  assert.equal(started[0].type, 'turn.start');

  const succeeded = mapOpenCodeApiEvent(base('session.execution.succeeded', {}, 'ev-4'), opts);
  assert.equal(succeeded[0].type, 'turn.end');
  assert.equal(succeeded[0].result, 'completed');

  const failed = mapOpenCodeApiEvent(base('session.execution.failed', { error: { type: 'x', message: 'SECRET_ERROR_TEXT' } }, 'ev-5'), opts);
  assert.equal(failed[0].type, 'turn.end');
  assert.equal(failed[0].result, 'error');
  assert.equal(JSON.stringify(failed).includes('SECRET_ERROR_TEXT'), false);

  const interrupted = mapOpenCodeApiEvent(base('session.execution.interrupted', { reason: 'user' }, 'ev-6'), opts);
  assert.equal(interrupted[0].result, 'interrupted');
  assert.equal(interrupted[0].errorClass, 'interrupt:user');

  const skill = mapOpenCodeApiEvent(
    base('session.skill.activated', { id: 'sk-1', name: 'schnee-review', text: 'SECRET_SKILL_BODY' }, 'ev-7'),
    opts,
  );
  assert.equal(skill[0].type, 'skill.invoke');
  assert.equal(skill[0].skill, 'schnee-review');
  assert.equal(skill[0].evidenceRef, 'sk-1');
  assert.equal(JSON.stringify(skill).includes('SECRET_SKILL_BODY'), false);

  const secretSkill = mapOpenCodeApiEvent(
    base('session.skill.activated', { id: 'sk-2', name: 'sk-ant-FICTIONSECRET1234567890', text: 'x' }, 'ev-8'),
    opts,
  );
  assert.equal(JSON.stringify(secretSkill).includes('FICTIONSECRET'), false);
  assert.match(JSON.stringify(secretSkill), /\[REDACTED/);

  // Unmapped / malformed events are ignored, never throw.
  assert.deepEqual(mapOpenCodeApiEvent(null, opts), []);
  assert.deepEqual(mapOpenCodeApiEvent([], opts), []);
  assert.deepEqual(mapOpenCodeApiEvent({ type: 'session.created', data: {} }, opts), []);
  assert.deepEqual(mapOpenCodeApiEvent({ id: 'x', type: 'session.text.delta', data: { sessionID: 's', text: 'SECRET' } }, opts), []);
  assert.deepEqual(mapOpenCodeApiEvent(base('session.usage.updated', { cost: 1, tokens: {} }, 'ev-9'), opts), []);
  // Seconds-scale numeric timestamps are accepted defensively.
  const sec = mapOpenCodeApiEvent(base('session.created', {}, 'ev-10', Math.floor(FIXED_MS / 1000)), opts);
  assert.equal(sec[0].ts, FIXED_NOW);

  const inferred = mapOpenCodeInferredSessionStart('oc-sess-1', { ...opts, now: FIXED_NOW, evidenceRef: 'ev-first' });
  assert.equal(inferred.length, 1);
  assert.equal(inferred[0].type, 'session.start');
  assert.equal(inferred[0].confidence, 'estimated');
  assert.equal(inferred[0].result, 'inferred');
  assert.equal(inferred[0].evidenceRef, 'ev-first');
  assert.equal(inferred[0].repo, 'opencode-repo');
  assert.deepEqual(mapOpenCodeInferredSessionStart('', opts), []);
});

test('OpenCode tool and prompt hooks map metadata and estimate test results without storing inputs', () => {
  const opts = { now: FIXED_NOW, cliVersion: '2.3.2', repo: 'fictional-repo' };
  const before = mapOpenCodeToolHook(
    'execute.before',
    { tool: 'bash', sessionID: 'oc-1', agent: 'build', messageID: 'm1', id: 'call-1', input: { command: 'npm test SECRET_ARG' } },
    opts,
  );
  assert.equal(before[0].type, 'tool.start');
  assert.equal(before[0].tool, 'bash');
  assert.equal(before[0].evidenceRef, 'call-1');
  assert.equal(JSON.stringify(before).includes('SECRET_ARG'), false);

  const pass = mapOpenCodeToolHook(
    'execute.after',
    {
      tool: 'bash',
      sessionID: 'oc-1',
      agent: 'build',
      messageID: 'm1',
      id: 'call-1',
      input: { command: 'node --test foo.test.ts SECRET_CMD' },
      status: 'completed',
      result: { content: 'SECRET_RESULT_TEXT' },
    },
    { ...opts, durationMs: 1234 },
  );
  assert.deepEqual(pass.map((e) => e.type).sort(), ['test.result', 'tool.end']);
  const toolEnd = pass.find((e) => e.type === 'tool.end');
  assert.equal(toolEnd?.durationMs, 1234);
  const testPass = pass.find((e) => e.type === 'test.result');
  assert.equal(testPass?.result, 'passed');
  assert.equal(testPass?.confidence, 'estimated');
  assert.equal(JSON.stringify(pass).includes('SECRET_CMD'), false);
  assert.equal(JSON.stringify(pass).includes('SECRET_RESULT_TEXT'), false);

  const fail = mapOpenCodeToolHook(
    'execute.after',
    {
      tool: 'bash',
      sessionID: 'oc-1',
      id: 'call-2',
      input: { command: 'pytest' },
      status: 'error',
      error: { type: 'tool', message: 'SECRET_ERROR_MESSAGE' },
    },
    { ...opts, durationMs: 50 },
  );
  assert.deepEqual(fail.map((e) => e.type).sort(), ['test.result', 'tool.failure']);
  assert.equal(fail.find((e) => e.type === 'tool.failure')?.result, 'failed');
  assert.equal(fail.find((e) => e.type === 'test.result')?.result, 'failed');
  assert.equal(JSON.stringify(fail).includes('SECRET_ERROR_MESSAGE'), false);

  const read = mapOpenCodeToolHook(
    'execute.after',
    { tool: 'read', sessionID: 'oc-1', id: 'call-3', input: { filePath: '/secret/file' }, status: 'completed', result: { content: 'FILE CONTENT' } },
    opts,
  );
  assert.deepEqual(read.map((e) => e.type), ['tool.end']);
  assert.equal(JSON.stringify(read).includes('FILE CONTENT'), false);
  assert.equal(JSON.stringify(read).includes('/secret/file'), false);
  assert.equal('durationMs' in read[0], false);

  const skillBefore = mapOpenCodeToolHook(
    'execute.before',
    { tool: 'skill', sessionID: 'oc-1', id: 'call-skill', input: { id: 'demo-skill', text: 'SECRET_SKILL_BODY' } },
    opts,
  );
  assert.deepEqual(skillBefore.map((e) => e.type), ['skill.invoke']);
  assert.equal(skillBefore[0].skill, 'demo-skill');
  assert.equal(skillBefore[0].tool, 'skill');
  assert.equal(skillBefore[0].evidenceRef, 'call-skill');
  assert.equal(JSON.stringify(skillBefore).includes('SECRET_SKILL_BODY'), false);

  const skillAfter = mapOpenCodeToolHook(
    'execute.after',
    {
      tool: 'skill',
      sessionID: 'oc-1',
      id: 'call-skill',
      input: { id: 'demo-skill' },
      status: 'completed',
      result: { content: 'SECRET_SKILL_RESULT' },
    },
    { ...opts, durationMs: 42 },
  );
  assert.deepEqual(skillAfter.map((e) => e.type), ['skill.executed']);
  assert.equal(skillAfter[0].skill, 'demo-skill');
  assert.equal(skillAfter[0].result, 'completed');
  assert.equal(skillAfter[0].durationMs, 42);
  assert.equal(JSON.stringify(skillAfter).includes('SECRET_SKILL_RESULT'), false);

  const skillFail = mapOpenCodeToolHook(
    'execute.after',
    { tool: 'skill', sessionID: 'oc-1', id: 'call-skill', input: { id: 'demo-skill' }, status: 'error' },
    { ...opts, durationMs: 7 },
  );
  assert.deepEqual(skillFail.map((e) => e.type), ['skill.executed']);
  assert.equal(skillFail[0].result, 'failed');
  assert.equal(skillFail[0].errorClass, 'tool_failure');

  assert.deepEqual(mapOpenCodeToolHook('execute.before', null, opts), []);
  assert.deepEqual(mapOpenCodeToolHook('execute.before', { tool: 'bash', sessionID: 's' }, opts), []);
  assert.deepEqual(mapOpenCodeToolHook('execute.after', { tool: 'bash', sessionID: 's', id: 'x', status: 'weird' }, opts), []);

  const prompt = mapOpenCodePromptHook(
    {
      sessionID: 'oc-1',
      messageID: 'm1',
      prompt: {
        text: 'SECRET_PROMPT_TEXT',
        files: [{ uri: 'file:///secret.txt' }],
        skills: [{ name: 'schnee-review' }],
      },
      delivery: 'steer',
    },
    opts,
  );
  assert.deepEqual(prompt.map((e) => e.type), ['user.prompt']);
  assert.equal(prompt[0].result, 'submitted');
  assert.equal(prompt[0].evidenceRef, 'm1');
  assert.equal(JSON.stringify(prompt).includes('SECRET_PROMPT_TEXT'), false);
  assert.equal(JSON.stringify(prompt).includes('secret.txt'), false);
  assert.equal(JSON.stringify(prompt).includes('schnee-review'), false);
  assert.deepEqual(mapOpenCodePromptHook(null, opts), []);
  assert.deepEqual(mapOpenCodePromptHook({ prompt: { text: 'x' } }, opts), []);
});

function makePluginHarness(
  events: unknown[],
  locationDirectory = '/home/fictional/opencode-repo',
) {
  const regs: Record<string, (event: unknown) => Promise<void> | void> = {};
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const ctx = {
    app: { version: '2.3.2-fictional' },
    location: { directory: locationDirectory },
    event: {
      subscribe(input: { types?: readonly string[]; signal?: AbortSignal }) {
        assert.ok(Array.isArray(input.types));
        assert.ok(input.types?.includes('session.created'));
        return {
          async *[Symbol.asyncIterator]() {
            try {
              for (const ev of events) yield ev;
            } finally {
              resolveDone();
            }
          },
        };
      },
    },
    tool: {
      async hook(name: string, cb: (event: unknown) => Promise<void> | void) {
        regs[name] = cb;
        return { dispose() {} };
      },
    },
    session: {
      async hook(name: string, cb: (event: unknown) => Promise<void> | void) {
        regs[`session.${name}`] = cb;
        return { dispose() {} };
      },
    },
  };
  return { ctx, regs, done };
}

test('OpenCode plugin records API events and hooks idempotently, never throws, and respects disabled/env', async (t) => {
  const { dir, db, env } = setupStore(t);
  let tick = FIXED_MS;
  const plugin = createOpenCodePlugin({ dbPath: db, env, now: () => new Date(tick), cliVersion: '2.3.2-fictional' });
  assert.equal(plugin.id, OPENCODE_PLUGIN_ID);

  const apiEvent = {
    id: 'oc-evt-1',
    created: FIXED_MS,
    type: 'session.skill.activated',
    data: { sessionID: 'oc-sess', id: 'skill-1', name: 'schnee-review', text: 'SECRET_SKILL_TEXT' },
  };
  const { ctx, regs, done } = makePluginHarness([apiEvent, apiEvent, null, { type: 'session.created' }]);
  const cleanup = await plugin.setup(ctx);
  await done;

  // Prompt + tool hooks, including duplicate delivery and malformed payloads.
  await regs['session.prompt']({
    sessionID: 'oc-sess',
    messageID: 'msg-1',
    prompt: { text: 'SECRET_PROMPT', skills: [{ name: 'schnee-review' }] },
  });
  await regs['session.prompt']({
    sessionID: 'oc-sess',
    messageID: 'msg-1',
    prompt: { text: 'SECRET_PROMPT' },
  });
  await regs['execute.before']({ tool: 'bash', sessionID: 'oc-sess', id: 'call-1', input: { command: 'npm test SECRET_CMD' } });
  tick += 250;
  await regs['execute.after']({
    tool: 'bash',
    sessionID: 'oc-sess',
    id: 'call-1',
    input: { command: 'npm test SECRET_CMD' },
    status: 'completed',
    result: { content: 'SECRET_OUTPUT' },
  });
  await regs['execute.after']({ tool: 'bash', sessionID: 'oc-sess', id: 'call-missing', input: { command: 'npm test' }, status: 'completed' });
  // Malformed hook events must not throw or write garbage.
  await regs['execute.before'](null);
  await regs['execute.after']({});
  await regs['session.prompt'](null);

  const events = listEvents(db);
  assert.equal(events.filter((e) => e.type === 'skill.invoke').length, 1);
  assert.equal(events.filter((e) => e.type === 'user.prompt').length, 1);
  assert.equal(events.filter((e) => e.type === 'tool.start').length, 1);
  assert.equal(events.filter((e) => e.type === 'tool.end').length, 2);
  assert.equal(events.filter((e) => e.type === 'test.result').length, 2);
  assert.equal(events.find((e) => e.type === 'tool.end' && e.evidenceRef === 'call-1')?.durationMs, 250);
  assert.equal(events.find((e) => e.type === 'tool.end' && e.evidenceRef === 'call-missing')?.durationMs, undefined);

  const exported = runCli(['export', '--db', db], { env });
  assert.equal(exported.status, 0);
  const rawDb = fs.readFileSync(db).toString('latin1');
  for (const forbidden of ['SECRET_SKILL_TEXT', 'SECRET_PROMPT', 'SECRET_CMD', 'SECRET_OUTPUT', '/home/fictional']) {
    assert.equal(exported.stdout.includes(forbidden), false, `export leaked ${forbidden}`);
    assert.equal(rawDb.includes(forbidden), false, `sqlite leaked ${forbidden}`);
  }
  assert.equal(fs.existsSync(path.join(dir, 'incoming.jsonl')), true);

  cleanup();
  assert.equal(fs.existsSync(path.join(dir, 'errors.log')), false);

  // Disabled: plugin setup + hooks write nothing.
  const dir2 = makeTmpDir('schnee-opencode-disabled-');
  t.after(() => fs.rmSync(dir2, { recursive: true, force: true }));
  const db2 = path.join(dir2, 'events.sqlite');
  const disabled = createOpenCodePlugin({ dbPath: db2, env: cleanEnv({ SCHNEE_ANALYTICS_DB: db2, SCHNEE_ANALYTICS_DISABLED: '1' }) });
  const h2 = makePluginHarness([{ id: 'e', created: FIXED_MS, type: 'session.created', data: { sessionID: 's' } }]);
  const c2 = await disabled.setup(h2.ctx);
  await h2.done;
  await h2.regs['session.prompt']({ sessionID: 's', messageID: 'm' });
  c2();
  assert.equal(fs.existsSync(db2), false);
  assert.equal(fs.existsSync(path.join(dir2, 'incoming.jsonl')), false);
});

test('OpenCode plugin infers one estimated session.start when session.created is not emitted', async (t) => {
  const { db, env } = setupStore(t);
  let tick = FIXED_MS;
  const plugin = createOpenCodePlugin({
    dbPath: db,
    env,
    now: () => new Date(tick),
    cliVersion: '2.3.2-fictional',
  });
  const events = [
    {
      id: 'evt-started',
      created: FIXED_MS,
      type: 'session.execution.started',
      data: { sessionID: 'oc-no-created' },
    },
    {
      id: 'evt-succeeded',
      created: FIXED_MS + 100,
      type: 'session.execution.succeeded',
      data: { sessionID: 'oc-no-created' },
    },
  ];
  const h = makePluginHarness(events, '/home/fictional/inferred-repo');
  const cleanup = await plugin.setup(h.ctx);
  await h.done;
  tick += 200;
  await h.regs['session.prompt']({ sessionID: 'oc-no-created', messageID: 'm1', prompt: { text: 'SECRET' } });
  await h.regs['execute.before']({ tool: 'read', sessionID: 'oc-no-created', id: 'call-1', input: {} });
  await h.regs['execute.after']({
    tool: 'read',
    sessionID: 'oc-no-created',
    id: 'call-1',
    input: {},
    status: 'completed',
  });
  cleanup();

  const stored = listEvents(db);
  const starts = stored.filter((e) => e.type === 'session.start');
  assert.equal(starts.length, 1);
  assert.equal(starts[0].confidence, 'estimated');
  assert.equal(starts[0].result, 'inferred');
  assert.equal(starts[0].repo, 'inferred-repo');
  const firstTurn = stored.find((e) => e.type === 'turn.start');
  assert.ok(firstTurn);
  assert.equal(starts[0].ts, firstTurn.ts);
  assert.equal(starts[0].evidenceRef, firstTurn.eventId);
  assert.equal(stored.filter((e) => e.type === 'turn.end').length, 1);
  assert.equal(stored.filter((e) => e.type === 'user.prompt').length, 1);
  assert.equal(stored.filter((e) => e.type === 'tool.start').length, 1);
  assert.equal(JSON.stringify(stored).includes('SECRET'), false);
  assert.equal(JSON.stringify(stored).includes('/home/fictional'), false);
});

test('OpenCode plugin does not infer duplicate session.start when another instance recorded measured start', async (t) => {
  const { db, env } = setupStore(t);
  let tick = FIXED_MS;
  const pluginA = createOpenCodePlugin({
    dbPath: db,
    env,
    now: () => new Date(tick),
    cliVersion: '2.3.2-fictional',
  });
  const pluginB = createOpenCodePlugin({
    dbPath: db,
    env,
    now: () => new Date(tick),
    cliVersion: '2.3.2-fictional',
  });
  const created = {
    id: 'evt-created-global',
    created: FIXED_MS,
    type: 'session.created',
    data: { sessionID: 'oc-global-shared', location: { directory: '/home/fictional/shared-repo' } },
  };
  const hA = makePluginHarness([created], '/home/fictional/shared-repo');
  const hB = makePluginHarness([], '/home/fictional/shared-repo');
  const cleanupA = await pluginA.setup(hA.ctx);
  await hA.done;
  const cleanupB = await pluginB.setup(hB.ctx);
  tick += 100;
  await hB.regs['session.prompt']({ sessionID: 'oc-global-shared', messageID: 'm-shared', prompt: { text: 'SECRET' } });
  cleanupB();
  cleanupA();

  const stored = listEvents(db);
  const starts = stored.filter((e) => e.type === 'session.start');
  assert.equal(starts.length, 1);
  assert.equal(starts[0].confidence, 'measured');
  assert.equal(starts[0].result, 'created');
  assert.equal(starts[0].repo, 'shared-repo');
  assert.equal(stored.filter((e) => e.type === 'user.prompt').length, 1);
});

test('OpenCode plugin records skill tool hooks as skill.invoke and skill.executed without session.skill.activated', async (t) => {
  const { db, env } = setupStore(t);
  let tick = FIXED_MS;
  const plugin = createOpenCodePlugin({ dbPath: db, env, now: () => new Date(tick), cliVersion: '2.3.2-fictional' });
  const h = makePluginHarness([
    { id: 'evt-start', created: FIXED_MS, type: 'session.created', data: { sessionID: 'oc-skill-tool' } },
  ]);
  const cleanup = await plugin.setup(h.ctx);
  await h.done;
  tick += 100;
  await h.regs['execute.before']({
    tool: 'skill',
    sessionID: 'oc-skill-tool',
    id: 'call-skill',
    input: { id: 'demo-skill', text: 'SECRET_SKILL_BODY' },
  });
  tick += 25;
  await h.regs['execute.after']({
    tool: 'skill',
    sessionID: 'oc-skill-tool',
    id: 'call-skill',
    input: { id: 'demo-skill' },
    status: 'completed',
    result: { content: 'SECRET_SKILL_RESULT' },
  });
  cleanup();
  const stored = listEvents(db);
  assert.deepEqual(
    stored.filter((e) => e.type === 'skill.invoke' || e.type === 'skill.executed').map((e) => e.type),
    ['skill.invoke', 'skill.executed'],
  );
  const invoke = stored.find((e) => e.type === 'skill.invoke');
  const executed = stored.find((e) => e.type === 'skill.executed');
  assert.equal(invoke?.skill, 'demo-skill');
  assert.equal(executed?.skill, 'demo-skill');
  assert.equal(executed?.durationMs, 25);
  assert.equal(stored.filter((e) => e.type === 'tool.start' || e.type === 'tool.end').length, 0);
  assert.equal(JSON.stringify(stored).includes('SECRET_SKILL'), false);
});

test('OpenCode plugin setup degrades safely when context methods fail or are missing', async (t) => {
  const { dir, db, env } = setupStore(t);
  const plugin = createOpenCodePlugin({ dbPath: db, env });

  // Missing/empty context: must not throw and still returns a cleanup function.
  const cleanupNull = await plugin.setup(null);
  assert.equal(typeof cleanupNull, 'function');
  cleanupNull();

  // Subscribe, hook registration, and stream errors are caught and logged locally.
  const regs: Record<string, (event: unknown) => Promise<void> | void> = {};
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const ctx = {
    app: { version: '2.3.2-fictional' },
    location: { directory: '/home/fictional/opencode-repo' },
    event: {
      subscribe() {
        return {
          async *[Symbol.asyncIterator]() {
            try {
              yield { id: 'bad', created: FIXED_MS, type: 'session.execution.succeeded' };
              throw new Error('SECRET_STREAM_FAILURE');
            } finally {
              resolveDone();
            }
          },
        };
      },
    },
    tool: {
      hook(name: string, cb: (event: unknown) => Promise<void> | void) {
        regs[name] = cb;
        return Promise.reject(new Error('SECRET_REGISTER_FAILURE'));
      },
    },
    session: {
      hook(name: string, cb: (event: unknown) => Promise<void> | void) {
        regs[`session.${name}`] = cb;
        return Promise.reject(new Error('SECRET_REGISTER_FAILURE'));
      },
    },
  };
  const cleanup = await plugin.setup(ctx);
  await done;
  // The stream event was malformed (no data) and the stream error was caught.
  assert.equal(fs.existsSync(db), false);
  const logPath = path.join(dir, 'errors.log');
  assert.equal(fs.existsSync(logPath), true);
  const logText = fs.readFileSync(logPath, 'utf8');
  assert.match(logText, /adapter:opencode/);
  assert.equal(logText.includes('SECRET_STREAM_FAILURE'), false);
  assert.equal(logText.includes('SECRET_REGISTER_FAILURE'), false);
  cleanup();
});

test('Codex recorder silently skips official events that are intentionally unmapped and still logs malformed payloads', (t) => {
  const { dir, db, env } = setupStore(t);
  const unmapped = [
    { session_id: 'codex-sess', hook_event_name: 'PermissionRequest', tool_name: 'Bash' },
    { session_id: 'codex-sess', hook_event_name: 'PreCompact', trigger: 'auto' },
    { session_id: 'codex-sess', hook_event_name: 'PostCompact', trigger: 'manual' },
    { session_id: 'codex-sess', hook_event_name: 'PreModelRequest', model: 'fictional-model' },
    { session_id: 'codex-sess', hook_event_name: 'PostModelRequest', status: 'completed', token_usage: null },
  ];
  for (const payload of unmapped) {
    const r = runCodexRecorder(payload, env);
    assert.equal(r.status, 0, String(r.stderr));
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, '');
  }
  // Valid but unmapped official events are not errors and create no analytics files.
  assert.equal(fs.existsSync(path.join(dir, 'errors.log')), false);
  assert.equal(fs.existsSync(path.join(dir, 'incoming.jsonl')), false);
  assert.equal(fs.existsSync(db), false);

  // Malformed official payload (missing session_id) is still logged locally, without blocking.
  const bad = runCodexRecorder({ hook_event_name: 'PreCompact', trigger: 'auto' }, env);
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.equal(bad.stderr, '');
  const errLog = path.join(dir, 'errors.log');
  assert.equal(fs.existsSync(errLog), true);
  assert.match(fs.readFileSync(errLog, 'utf8'), /adapter:codex-hook/);
  assert.equal(fs.existsSync(path.join(dir, 'incoming.jsonl')), false);
  assert.equal(fs.existsSync(db), false);

  // Unknown event names remain errors as well.
  const unknown = runCodexRecorder({ session_id: 'codex-sess', hook_event_name: 'FutureEvent' }, env);
  assert.equal(unknown.status, 0);
  assert.equal(fs.readFileSync(errLog, 'utf8').split('\n').filter(Boolean).length, 2);
});

test('OpenCode plugin prefers per-event locations and tracks session directories from session.created', async (t) => {
  const { db, env } = setupStore(t);
  const plugin = createOpenCodePlugin({ dbPath: db, env, cliVersion: '2.3.2-fictional' });
  const events = [
    {
      id: 'evt-created',
      created: FIXED_MS,
      type: 'session.created',
      data: { sessionID: 'oc-loc', location: { directory: '/home/fictional/inner-repo' } },
    },
    {
      id: 'evt-started',
      created: FIXED_MS + 1,
      type: 'session.execution.started',
      data: { sessionID: 'oc-loc' },
    },
    {
      id: 'evt-succeeded',
      created: FIXED_MS + 2,
      type: 'session.execution.succeeded',
      data: { sessionID: 'oc-loc' },
      location: { directory: '/home/fictional/override-repo' },
    },
  ];
  const h = makePluginHarness(events, '/home/fictional/outer-repo');
  const cleanup = await plugin.setup(h.ctx);
  await h.done;
  await h.regs['session.prompt']({ sessionID: 'oc-loc', messageID: 'msg-1', prompt: { text: 'SECRET' } });
  await h.regs['execute.before']({ tool: 'read', sessionID: 'oc-loc', id: 'call-1', input: { filePath: '/secret' } });
  await h.regs['execute.after']({
    tool: 'read',
    sessionID: 'oc-loc',
    id: 'call-1',
    input: { filePath: '/secret' },
    status: 'completed',
    result: { content: 'SECRET' },
  });
  cleanup();

  const stored = listEvents(db);
  const byType = (type: string) => stored.find((e) => e.type === type);
  assert.equal(byType('session.start')?.repo, 'inner-repo');
  assert.equal(byType('session.start')?.confidence, 'measured');
  assert.equal(byType('turn.start')?.repo, 'inner-repo');
  assert.equal(byType('turn.end')?.repo, 'override-repo'); // per-event location.directory wins
  assert.equal(byType('user.prompt')?.repo, 'inner-repo'); // session.created map, not ctx.location
  assert.equal(byType('tool.start')?.repo, 'inner-repo');
  assert.equal(byType('tool.end')?.repo, 'inner-repo');
  assert.equal(JSON.stringify(stored).includes('outer-repo'), false);
  assert.equal(JSON.stringify(stored).includes('/home/fictional'), false);
});

test('OpenCode plugin applies excludedRepos to per-event locations and ctx.location fallback without writing files', async (t) => {
  // 1) Per-event location excludes a repo even when ctx.location is allowed.
  const dir1 = makeTmpDir('schnee-opencode-exclude-event-');
  t.after(() => fs.rmSync(dir1, { recursive: true, force: true }));
  const db1 = path.join(dir1, 'events.sqlite');
  const env1 = cleanEnv({ SCHNEE_ANALYTICS_DB: db1 });
  fs.writeFileSync(path.join(dir1, 'config.json'), JSON.stringify({ excludedRepos: ['blocked-repo'] }), 'utf8');
  const plugin1 = createOpenCodePlugin({ dbPath: db1, env: env1 });
  const h1 = makePluginHarness(
    [
      {
        id: 'evt-1',
        created: FIXED_MS,
        type: 'session.created',
        data: { sessionID: 's-blocked', location: { directory: '/home/fictional/blocked-repo' } },
      },
      {
        id: 'evt-2',
        created: FIXED_MS + 1,
        type: 'session.execution.started',
        data: { sessionID: 's-blocked' },
      },
    ],
    '/home/fictional/allowed-repo',
  );
  const cleanup1 = await plugin1.setup(h1.ctx);
  await h1.done;
  await h1.regs['execute.before']({ tool: 'read', sessionID: 's-blocked', id: 'call-x', input: {} });
  cleanup1();
  assert.equal(fs.existsSync(db1), false);
  assert.equal(fs.existsSync(path.join(dir1, 'incoming.jsonl')), false);
  assert.equal(fs.existsSync(path.join(dir1, 'errors.log')), false);

  // 2) Fallback to ctx.location.directory basename excludes sessions with no event location.
  const dir2 = makeTmpDir('schnee-opencode-exclude-ctx-');
  t.after(() => fs.rmSync(dir2, { recursive: true, force: true }));
  const db2 = path.join(dir2, 'events.sqlite');
  const env2 = cleanEnv({ SCHNEE_ANALYTICS_DB: db2 });
  fs.writeFileSync(path.join(dir2, 'config.json'), JSON.stringify({ excludedRepos: ['ctx-repo'] }), 'utf8');
  const plugin2 = createOpenCodePlugin({ dbPath: db2, env: env2 });
  const h2 = makePluginHarness(
    [
      { id: 'evt-3', created: FIXED_MS, type: 'session.created', data: { sessionID: 's-ctx' } },
      { id: 'evt-4', created: FIXED_MS + 1, type: 'session.execution.started', data: { sessionID: 's-ctx' } },
    ],
    '/home/fictional/ctx-repo',
  );
  const cleanup2 = await plugin2.setup(h2.ctx);
  await h2.done;
  await h2.regs['session.prompt']({ sessionID: 's-ctx', messageID: 'm-ctx', prompt: { text: 'SECRET' } });
  cleanup2();
  assert.equal(fs.existsSync(db2), false);
  assert.equal(fs.existsSync(path.join(dir2, 'incoming.jsonl')), false);
  assert.equal(fs.existsSync(path.join(dir2, 'errors.log')), false);
});

test('OpenCode plugin prunes pending tool timings when a session is deleted', async (t) => {
  const { db, env } = setupStore(t);
  const regs: Record<string, (event: unknown) => Promise<void> | void> = {};
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const ctx = {
    app: { version: '2.3.2-fictional' },
    location: { directory: '/home/fictional/prune-repo' },
    event: {
      subscribe() {
        return {
          async *[Symbol.asyncIterator]() {
            try {
              yield {
                id: 'evt-created',
                created: FIXED_MS,
                type: 'session.created',
                data: { sessionID: 'oc-prune', location: { directory: '/home/fictional/prune-repo' } },
              };
              await gate;
              yield {
                id: 'evt-deleted',
                created: FIXED_MS + 10,
                type: 'session.deleted',
                data: { sessionID: 'oc-prune' },
              };
            } finally {
              resolveDone();
            }
          },
        };
      },
    },
    tool: {
      hook(name: string, cb: (event: unknown) => Promise<void> | void) {
        regs[name] = cb;
        return Promise.resolve({ dispose() {} });
      },
    },
    session: {
      hook(name: string, cb: (event: unknown) => Promise<void> | void) {
        regs[`session.${name}`] = cb;
        return Promise.resolve({ dispose() {} });
      },
    },
  };
  let tick = FIXED_MS;
  const plugin = createOpenCodePlugin({ dbPath: db, env, now: () => new Date(tick), cliVersion: '2.3.2' });
  const cleanup = await plugin.setup(ctx);
  await new Promise((resolve) => setImmediate(resolve));
  await regs['execute.before']({ tool: 'read', sessionID: 'oc-prune', id: 'call-1', input: {} });
  tick += 300;
  release();
  await done;
  await regs['execute.after']({
    tool: 'read',
    sessionID: 'oc-prune',
    id: 'call-1',
    input: {},
    status: 'completed',
  });
  cleanup();

  const stored = listEvents(db);
  assert.equal(stored.some((e) => e.type === 'session.end'), true);
  const toolEnd = stored.find((e) => e.type === 'tool.end');
  assert.ok(toolEnd);
  assert.equal('durationMs' in (toolEnd as object), false);
});
