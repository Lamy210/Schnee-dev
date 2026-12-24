import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const TOOL_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(TOOL_ROOT, '..', '..');
export const CLI_BIN = path.join(TOOL_ROOT, 'bin', 'session-analytics.ts');
export const RECORDER_BIN = path.join(TOOL_ROOT, 'bin', 'hook-recorder.ts');
export const FIXTURES = path.join(TOOL_ROOT, 'fixtures');
export const FIXTURE_EVENTS = path.join(FIXTURES, 'fictional-events.jsonl');
export const HOOK_PAYLOADS = path.join(FIXTURES, 'hook-payloads');

export function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.SCHNEE_ANALYTICS_DB;
  delete env.SCHNEE_ANALYTICS_DISABLED;
  delete env.SCHNEE_ANALYTICS_CLI_VERSION;
  delete env.CLAUDE_CONFIG_DIR;
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  return env;
}

export function makeTmpDir(prefix = 'schnee-sa-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function runCli(args: string[], opts: { env?: NodeJS.ProcessEnv; input?: string; cwd?: string } = {}) {
  return spawnSync(process.execPath, [CLI_BIN, ...args], {
    encoding: 'utf8',
    env: opts.env ?? cleanEnv(),
    input: opts.input,
    cwd: opts.cwd ?? REPO_ROOT,
  });
}

export function runRecorder(payload: string | object, opts: { env?: NodeJS.ProcessEnv } = {}) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [RECORDER_BIN], {
    encoding: 'utf8',
    env: opts.env ?? cleanEnv(),
    input,
  });
}

export function readPayload(name: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(HOOK_PAYLOADS, name), 'utf8'));
}

export function readFixtureEvents(): Array<Record<string, unknown>> {
  return fs
    .readFileSync(FIXTURE_EVENTS, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}
