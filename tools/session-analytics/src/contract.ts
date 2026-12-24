// Event contract v1 for the local-first session analytics collector.
// Metadata only: raw prompts, tool input args, and file contents are never stored.

export const SCHEMA_VERSION = 1 as const;

export const EVENT_TYPES = [
  'session.start',
  'session.end',
  'user.prompt',
  'turn.start',
  'turn.end',
  'agent.start',
  'agent.end',
  'tool.start',
  'tool.end',
  'tool.failure',
  'skill.invoke',
  'skill.executed',
  'proposal.shown',
  'hook.failure',
  'test.result',
  'task.end',
  'estimate.set',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const CONFIDENCE_VALUES = ['measured', 'estimated', 'unknown'] as const;
export type Confidence = (typeof CONFIDENCE_VALUES)[number];

export interface SessionEvent {
  schemaVersion: 1;
  eventId: string;
  ts: string;
  sessionId: string;
  taskId?: string;
  turnId?: string;
  cli: string;
  cliVersion: string;
  repo?: string;
  branch?: string;
  commit?: string;
  type: EventType;
  tool?: string;
  skill?: string;
  result?: string;
  durationMs?: number;
  errorClass?: string;
  evidenceRef?: string;
  confidence: Confidence;
  // Optional additive v1 metadata (all metadata-only, no content).
  agentId?: string;
  agentType?: string;
  tokens?: number;
  costUsd?: number;
}

export type ValidationResult =
  | { ok: true; event: SessionEvent }
  | { ok: false; reason: string };

const MAX_STRING = 200;
const MAX_ID = 128;

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*/g, '[REDACTED:private-key]'],
  [/\bsk-(?:ant-)?[A-Za-z0-9_-]{8,}/g, '[REDACTED:api-key]'],
  [/\bgh[pousr]_[A-Za-z0-9]{12,}/g, '[REDACTED:github-token]'],
  [/\bgithub_pat_[A-Za-z0-9_]{16,}/g, '[REDACTED:github-token]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED:aws-key]'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/g, '[REDACTED:slack-token]'],
  [/\bsk_live_[A-Za-z0-9]{10,}/g, '[REDACTED:stripe-key]'],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, '[REDACTED:google-key]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[REDACTED:jwt]'],
  [/\bBearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [REDACTED]'],
  [
    /\b(?:password|passwd|pwd|secret|token|api[_-]?key|authorization)\s*[:=]\s*[^\s,;]+/gi,
    '[REDACTED:secret]',
  ],
];

/** Redact secret-like substrings and strip control characters / newlines. */
export function redactString(input: string, maxLen = MAX_STRING): string {
  let out = String(input);
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  // Metadata fields must never carry line breaks or control characters.
  out = out.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  out = out.replace(/\s+/g, ' ');
  if (out.length > maxLen) {
    out = out.slice(0, maxLen) + '…';
  }
  return out;
}

export function containsSecretLike(input: string): boolean {
  for (const [pattern] of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(input)) return true;
  }
  return false;
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function optionalString(v: unknown): string | undefined {
  if (!nonEmptyString(v)) return undefined;
  return v;
}

function optionalNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function requiredNumberField(raw: unknown, field: string, max: number): string | null {
  if (raw === undefined) return null;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > max) {
    return `${field} must be a finite number in [0, ${max}]`;
  }
  return null;
}

function requiredStringField(raw: unknown, field: string, maxLen: number): string | null {
  if (!nonEmptyString(raw)) return `${field} must be a non-empty string`;
  if (raw.length > maxLen * 4) return `${field} is too long`;
  return null;
}

/**
 * Validate and sanitize one incoming event object.
 * Unknown extra fields are dropped so accidental content never enters storage.
 */
export function validateEvent(raw: unknown): ValidationResult {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid_event:not_object' };
  }
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, reason: `unsupported_schema_version:${String(r.schemaVersion)}` };
  }
  const errs: string[] = [];
  errs.push(requiredStringField(r.eventId, 'eventId', MAX_ID) ?? '');
  errs.push(requiredStringField(r.ts, 'ts', MAX_STRING) ?? '');
  errs.push(requiredStringField(r.sessionId, 'sessionId', MAX_ID) ?? '');
  errs.push(requiredStringField(r.cli, 'cli', MAX_STRING) ?? '');
  errs.push(requiredStringField(r.cliVersion, 'cliVersion', MAX_STRING) ?? '');
  errs.push(requiredStringField(r.type, 'type', MAX_STRING) ?? '');
  if (typeof r.confidence !== 'string' || !CONFIDENCE_VALUES.includes(r.confidence as Confidence)) {
    errs.push('confidence must be measured|estimated|unknown');
  }
  errs.push(requiredNumberField(r.durationMs, 'durationMs', 365 * 24 * 3600 * 1000) ?? '');
  errs.push(requiredNumberField(r.tokens, 'tokens', 1e15) ?? '');
  errs.push(requiredNumberField(r.costUsd, 'costUsd', 1e9) ?? '');
  const filtered = errs.filter(Boolean);
  if (filtered.length > 0) {
    return { ok: false, reason: `invalid_event:${filtered[0]}` };
  }
  if (!EVENT_TYPES.includes(r.type as EventType)) {
    return { ok: false, reason: `unknown_event_type:${String(r.type)}` };
  }
  const tsDate = new Date(r.ts as string);
  if (Number.isNaN(tsDate.getTime())) {
    return { ok: false, reason: 'invalid_event:bad_ts' };
  }
  if (typeof r.tokens === 'number' && !Number.isInteger(r.tokens)) {
    return { ok: false, reason: 'invalid_event:tokens_not_integer' };
  }

  const ev: SessionEvent = {
    schemaVersion: SCHEMA_VERSION,
    eventId: redactString(r.eventId as string, MAX_ID),
    ts: tsDate.toISOString(),
    sessionId: redactString(r.sessionId as string, MAX_ID),
    cli: redactString(r.cli as string),
    cliVersion: redactString(r.cliVersion as string),
    type: r.type as EventType,
    confidence: r.confidence as Confidence,
  };
  const taskId = optionalString(r.taskId);
  if (taskId) ev.taskId = redactString(taskId, MAX_ID);
  const turnId = optionalString(r.turnId);
  if (turnId) ev.turnId = redactString(turnId, MAX_ID);
  const repo = optionalString(r.repo);
  if (repo) ev.repo = redactString(repo, MAX_ID);
  const branch = optionalString(r.branch);
  if (branch) ev.branch = redactString(branch, MAX_ID);
  const commit = optionalString(r.commit);
  if (commit) ev.commit = redactString(commit, MAX_ID);
  const tool = optionalString(r.tool);
  if (tool) ev.tool = redactString(tool, MAX_ID);
  const skill = optionalString(r.skill);
  if (skill) ev.skill = redactString(skill, MAX_ID);
  const result = optionalString(r.result);
  if (result) ev.result = redactString(result, MAX_ID);
  if (typeof r.durationMs === 'number') ev.durationMs = r.durationMs;
  const errorClass = optionalString(r.errorClass);
  if (errorClass) ev.errorClass = redactString(errorClass, MAX_ID);
  const evidenceRef = optionalString(r.evidenceRef);
  if (evidenceRef) ev.evidenceRef = redactString(evidenceRef, MAX_ID);
  const agentId = optionalString(r.agentId);
  if (agentId) ev.agentId = redactString(agentId, MAX_ID);
  const agentType = optionalString(r.agentType);
  if (agentType) ev.agentType = redactString(agentType, MAX_ID);
  if (typeof r.tokens === 'number') ev.tokens = r.tokens;
  if (typeof r.costUsd === 'number') ev.costUsd = r.costUsd;
  return { ok: true, event: ev };
}

const EVENT_FIELDS: Array<keyof SessionEvent> = [
  'schemaVersion',
  'eventId',
  'ts',
  'sessionId',
  'taskId',
  'turnId',
  'cli',
  'cliVersion',
  'repo',
  'branch',
  'commit',
  'type',
  'tool',
  'skill',
  'result',
  'durationMs',
  'errorClass',
  'evidenceRef',
  'confidence',
  'agentId',
  'agentType',
  'tokens',
  'costUsd',
];

/** Serialize an event with a stable field order (undefined fields omitted). */
export function eventToJsonLine(ev: SessionEvent): string {
  const out: Record<string, unknown> = {};
  for (const key of EVENT_FIELDS) {
    if (ev[key] !== undefined) out[key] = ev[key];
  }
  return JSON.stringify(out);
}

export function eventFromRow(row: Record<string, unknown>): SessionEvent {
  const raw: Record<string, unknown> = {
    schemaVersion: row.schema_version,
    eventId: row.event_id,
    ts: row.ts,
    sessionId: row.session_id,
    cli: row.cli,
    cliVersion: row.cli_version,
    type: row.type,
    confidence: row.confidence,
  };
  const map: Array<[string, string]> = [
    ['taskId', 'task_id'],
    ['turnId', 'turn_id'],
    ['repo', 'repo'],
    ['branch', 'branch'],
    ['commit', 'commit_sha'],
    ['tool', 'tool'],
    ['skill', 'skill'],
    ['result', 'result'],
    ['durationMs', 'duration_ms'],
    ['errorClass', 'error_class'],
    ['evidenceRef', 'evidence_ref'],
    ['agentId', 'agent_id'],
    ['agentType', 'agent_type'],
    ['tokens', 'tokens'],
    ['costUsd', 'cost_usd'],
  ];
  for (const [k, col] of map) {
    if (row[col] !== null && row[col] !== undefined) raw[k] = row[col];
  }
  const res = validateEvent(raw);
  if (!res.ok) {
    // Stored rows were validated on insert; this is a defensive fallback.
    throw new Error(`stored event is invalid: ${res.reason}`);
  }
  return res.event;
}
