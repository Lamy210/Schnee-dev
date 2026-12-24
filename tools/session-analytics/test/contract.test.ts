import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  containsSecretLike,
  eventToJsonLine,
  redactString,
  validateEvent,
} from '../src/contract.ts';

const base = {
  schemaVersion: 1,
  eventId: 'ev-1',
  ts: '2030-01-01T00:00:00.000Z',
  sessionId: 'sess-1',
  cli: 'claude-code',
  cliVersion: '0.0.0-fictional',
  type: 'tool.end',
  confidence: 'measured',
};

test('validateEvent accepts contract v1 metadata', () => {
  const res = validateEvent({ ...base, tool: 'Read', durationMs: 100, evidenceRef: 'toolu_1' });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.event.schemaVersion, SCHEMA_VERSION);
    assert.equal(res.event.tool, 'Read');
    assert.equal(res.event.durationMs, 100);
    assert.equal(res.event.ts, '2030-01-01T00:00:00.000Z');
  }
});

test('unknown schemaVersion is rejected with quarantine reason', () => {
  const res = validateEvent({ ...base, schemaVersion: 2 });
  assert.equal(res.ok, false);
  if (!res.ok) assert.match(res.reason, /unsupported_schema_version:2/);
});

test('unknown event type and missing fields are rejected', () => {
  const r1 = validateEvent({ ...base, type: 'invented.type' });
  assert.equal(r1.ok, false);
  if (!r1.ok) assert.match(r1.reason, /unknown_event_type/);
  const r2 = validateEvent({ ...base, sessionId: '' });
  assert.equal(r2.ok, false);
  if (!r2.ok) assert.match(r2.reason, /invalid_event/);
  const r3 = validateEvent({ ...base, confidence: 'certain' });
  assert.equal(r3.ok, false);
  const r4 = validateEvent({ ...base, durationMs: -5 });
  assert.equal(r4.ok, false);
  assert.equal(validateEvent(null).ok, false);
});

test('unknown extra fields (prompt, tool_input, content) are dropped', () => {
  const res = validateEvent({
    ...base,
    prompt: 'SECRET PROMPT TEXT',
    tool_input: { command: 'cat secret' },
    content: 'FILE CONTENT',
    last_assistant_message: 'ASSISTANT TEXT',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    const line = eventToJsonLine(res.event);
    assert.equal(line.includes('SECRET PROMPT'), false);
    assert.equal(line.includes('tool_input'), false);
    assert.equal(line.includes('FILE CONTENT'), false);
    assert.equal(line.includes('ASSISTANT TEXT'), false);
  }
});

test('secret-like strings in metadata are redacted before storage', () => {
  const raw = {
    ...base,
    skill: 'sk-ant-api03-FICTIONSECRET1234567890',
    result: 'token=ghp_FICTIONALsecret1234567890',
    errorClass: 'password=hunter2-fictional',
    evidenceRef: 'Bearer abcdefghijklmnop1234',
    repo: 'AKIAFICTIONAL1234567',
    agentType: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmaWN0aW9uYWwifQ.signature12345',
    branch: '-----BEGIN PRIVATE KEY-----MIIFICTIONAL',
  };
  const res = validateEvent(raw);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const line = eventToJsonLine(res.event);
  for (const secret of [
    'FICTIONSECRET',
    'FICTIONALsecret',
    'hunter2-fictional',
    'abcdefghijklmnop1234',
    'AKIAFICTIONAL1234567',
    'eyJhbGciOiJIUzI1NiJ9',
    'BEGIN PRIVATE KEY',
  ]) {
    assert.equal(line.includes(secret), false, `secret leaked: ${secret}`);
  }
  assert.match(line, /\[REDACTED/);
  assert.equal(containsSecretLike('sk-ant-api03-AAAAAAAAAAAA'), true);
  assert.equal(containsSecretLike('ordinary-value'), false);
});

test('redactString strips control characters and truncates', () => {
  const s = redactString('line1\nline2\t' + 'x'.repeat(500), 20);
  assert.equal(s.includes('\n'), false);
  assert.equal(s.includes('\t'), false);
  assert.ok(s.length <= 21);
});
