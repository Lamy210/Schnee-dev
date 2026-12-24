#!/usr/bin/env node
// Codex hook adapter: reads official hook JSON from stdin, records contract v1 metadata.
// Always exits 0 and never writes to stdout/stderr, so it cannot block a Codex session.
// Wired into ~/.codex/hooks.json only by the user's opt-in install; never touches it by default.
import fs from 'node:fs';
import { dataDirFor, resolveDbPath } from '../src/config.ts';
import { appendErrorLog } from '../src/recorder.ts';
import { isValidUnmappedCodexHookPayload, mapCodexHookPayload } from './codex.ts';
import { recordAdapterEvents, safeErrorLabel } from './shared.ts';

function safeExit(): never {
  process.exit(0);
}

function log(context: string, err: unknown): void {
  try {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), context, safeErrorLabel(err));
  } catch {
    // degrade silently
  }
}

process.on('uncaughtException', (err) => {
  log('adapter:codex:uncaught', err);
  safeExit();
});
process.on('unhandledRejection', (err) => {
  log('adapter:codex:rejection', err);
  safeExit();
});

try {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch (err) {
    log('adapter:codex:stdin', err);
    safeExit();
  }
  if (!raw || !raw.trim()) {
    log('adapter:codex:empty-stdin', 'no stdin payload');
    safeExit();
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    log('adapter:codex:parse', err);
    safeExit();
  }
  const cwd =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>).cwd
      : undefined;
  const events = mapCodexHookPayload(payload, {
    cliVersion: process.env.SCHNEE_ANALYTICS_CLI_VERSION,
  });
  if (events.length === 0 && isValidUnmappedCodexHookPayload(payload)) {
    // Structurally valid official event that this adapter intentionally does not map.
    safeExit();
  }
  recordAdapterEvents(events, {
    source: 'codex-hook',
    env: process.env,
    cwd: typeof cwd === 'string' ? cwd : undefined,
  });
} catch (err) {
  log('adapter:codex:fatal', err);
}
safeExit();
