#!/usr/bin/env node
// Claude Code hook adapter: reads hook JSON from stdin, records contract v1 metadata.
// Always exits 0 and never writes to stdout/stderr, so it can never block a session.
import fs from 'node:fs';
import { dataDirFor, resolveDbPath } from '../src/config.ts';
import { appendErrorLog, recordHookPayload } from '../src/recorder.ts';

function safeExit(): never {
  process.exit(0);
}

process.on('uncaughtException', (err) => {
  try {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), 'recorder:uncaught', err);
  } catch {
    // degrade silently
  }
  safeExit();
});
process.on('unhandledRejection', (err) => {
  try {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), 'recorder:rejection', err);
  } catch {
    // degrade silently
  }
  safeExit();
});

try {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch (err) {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), 'recorder:stdin', err);
    safeExit();
  }
  if (!raw || !raw.trim()) {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), 'recorder:empty-stdin', 'no stdin payload');
    safeExit();
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), 'recorder:parse', err);
    safeExit();
  }
  recordHookPayload(payload, { env: process.env });
} catch (err) {
  try {
    const dbPath = resolveDbPath(undefined, process.env);
    appendErrorLog(dataDirFor(dbPath), 'recorder:fatal', err);
  } catch {
    // ignore
  }
}
safeExit();
