import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  SCHEMA_VERSION,
  redactString,
  validateEvent,
  type Confidence,
  type EventType,
  type SessionEvent,
} from './contract.ts';
import { dataDirFor, isDisabled, isRepoExcluded, loadConfig, resolveDbPath } from './config.ts';
import { Store } from './storage.ts';

export const CLI_NAME = 'claude-code';
export const SPOOL_FILE = 'incoming.jsonl';
export const ERROR_LOG_FILE = 'errors.log';

export interface MapOptions {
  now?: string;
  cliVersion?: string;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function basenameOf(cwd: string): string | undefined {
  const cleaned = cwd.replace(/[\\/]+$/, '');
  if (!cleaned) return undefined;
  const parts = cleaned.split(/[\\/]/);
  const base = parts[parts.length - 1];
  return base && base.trim() ? base : undefined;
}

const TEST_COMMAND_RE =
  /(?:^|[;&|]\s*)(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bnode\s+--test\b|\bpytest\b|\bpython3?\s+-m\s+pytest\b|\bgo\s+test\b|\bcargo\s+test\b|\bvitest\b|\bjest\b|\bnpx\s+(?:vitest|jest)\b|\bdeno\s+test\b|\bmake\s+test\b|\bbash\s+scripts\/check_[A-Za-z0-9_]+\.sh\b/;

/** Heuristic only: the command itself is inspected in memory and never stored. */
export function isTestCommand(toolName: unknown, toolInput: unknown): boolean {
  if (toolName !== 'Bash') return false;
  if (!toolInput || typeof toolInput !== 'object') return false;
  const cmd = (toolInput as Record<string, unknown>).command;
  if (typeof cmd !== 'string') return false;
  return TEST_COMMAND_RE.test(cmd);
}

/**
 * Heuristic pass/fail signal from PostToolUse tool_response.
 * Only booleans/derived labels leave this function; response text is never stored.
 */
export function responseLooksFailed(response: unknown): boolean {
  if (response === null || response === undefined) return false;
  if (typeof response === 'string') {
    return (
      /\bexit code [1-9]\d*\b/i.test(response) ||
      /(?:^|\n)\s*FAIL(?:ED|URE)?\b/.test(response) ||
      /(?:^|\n)\s*not ok\b/i.test(response) ||
      /\b[1-9]\d*\s+(?:failed|failing)\b/i.test(response)
    );
  }
  if (typeof response === 'object') {
    const r = response as Record<string, unknown>;
    if (r.is_error === true || r.isError === true) return true;
    const exitCode = r.exitCode ?? r.exit_code;
    if (typeof exitCode === 'number' && exitCode !== 0) return true;
    if (r.interrupted === true) return true;
    if (typeof r.stdout === 'string' && responseLooksFailed(r.stdout)) return true;
    if (typeof r.stderr === 'string' && /(?:^|\n)\s*(?:FAIL|Error:)/.test(r.stderr)) return true;
  }
  return false;
}

function stableEventId(
  sessionId: string,
  hookEvent: string,
  kind: string,
  discriminator: string,
): string {
  const h = createHash('sha256')
    .update([CLI_NAME, sessionId, hookEvent, kind, discriminator].join('|'))
    .digest('hex');
  return `cc-${h.slice(0, 40)}`;
}

/**
 * Map a Claude Code hook payload (stdin JSON, official hook schema) to contract v1 events.
 * Never copies prompt, tool_input, tool_response, error text, cwd, transcript_path or messages.
 */
export function mapHookPayload(payload: unknown, opts: MapOptions = {}): SessionEvent[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const p = payload as Record<string, unknown>;
  const sessionIdRaw = str(p.session_id);
  if (!sessionIdRaw) return [];
  const hookEvent = str(p.hook_event_name);
  if (!hookEvent) return [];
  const tsRaw = opts.now ?? new Date().toISOString();
  const tsDate = new Date(tsRaw);
  if (Number.isNaN(tsDate.getTime())) return [];
  const ts = tsDate.toISOString();
  const cliVersion = opts.cliVersion ?? process.env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';

  const sessionId = redactString(sessionIdRaw, 128);
  const promptId = str(p.prompt_id);
  const toolUseId = str(p.tool_use_id);
  const taskIdRaw = str(p.task_id);
  const discriminator = toolUseId ?? taskIdRaw ?? promptId ?? ts;
  const toolName = str(p.tool_name);
  const cwd = str(p.cwd);
  const repo = cwd ? basenameOf(cwd) : undefined;
  const agentIdRaw = str(p.agent_id);
  const agentTypeRaw = str(p.agent_type);

  const events: SessionEvent[] = [];

  const add = (
    kind: string,
    type: EventType,
    extra: Partial<Omit<SessionEvent, 'schemaVersion' | 'eventId' | 'ts' | 'sessionId' | 'cli' | 'cliVersion' | 'type' | 'confidence'>> & {
      confidence?: Confidence;
    } = {},
  ): void => {
    const raw: Record<string, unknown> = {
      schemaVersion: SCHEMA_VERSION,
      eventId: stableEventId(sessionIdRaw, hookEvent, kind, discriminator),
      ts,
      sessionId,
      cli: CLI_NAME,
      cliVersion: cliVersion === 'unknown' ? 'unknown' : redactString(cliVersion, 128),
      type,
      confidence: extra.confidence ?? 'measured',
    };
    if (promptId) raw.turnId = promptId;
    if (repo) raw.repo = repo;
    if (agentIdRaw) raw.agentId = agentIdRaw;
    if (agentTypeRaw) raw.agentType = agentTypeRaw;
    for (const [k, v] of Object.entries(extra)) {
      if (k === 'confidence') continue;
      if (v !== undefined) raw[k] = v;
    }
    const res = validateEvent(raw);
    if (res.ok) events.push(res.event);
  };

  const toolInput = p.tool_input;
  let skillName: string | undefined;
  if (toolName === 'Skill' && toolInput && typeof toolInput === 'object') {
    const sk = (toolInput as Record<string, unknown>).skill;
    if (typeof sk === 'string' && sk.trim()) skillName = sk.trim();
  }

  switch (hookEvent) {
    case 'SessionStart': {
      const source = str(p.source);
      const allow = ['startup', 'resume', 'clear', 'compact', 'fork'];
      add('session.start', 'session.start', {
        result: source && allow.includes(source) ? source : 'other',
      });
      break;
    }
    case 'SessionEnd': {
      const reason = str(p.reason);
      const allow = ['clear', 'resume', 'logout', 'prompt_input_exit', 'other'];
      add('session.end', 'session.end', {
        result: reason && allow.includes(reason) ? reason : 'other',
      });
      break;
    }
    case 'UserPromptSubmit': {
      // Only metadata: the prompt text is ignored.
      add('user.prompt', 'user.prompt', { result: 'submitted' });
      add('turn.start', 'turn.start', { result: 'started' });
      break;
    }
    case 'Stop': {
      add('turn.end.stop', 'turn.end', { result: 'completed' });
      break;
    }
    case 'StopFailure': {
      const err = str(p.error);
      const allow = [
        'rate_limit',
        'authentication_failed',
        'oauth_org_not_allowed',
        'account_on_hold',
        'billing_error',
        'invalid_request',
        'model_not_found',
        'server_error',
        'max_output_tokens',
        'cloud_credential_error',
        'unknown',
      ];
      add('turn.end.failure', 'turn.end', {
        result: 'error',
        errorClass: err && allow.includes(err) ? err : 'api_error',
      });
      break;
    }
    case 'Interrupt': {
      const source = str(p.source);
      add('turn.end.interrupt', 'turn.end', {
        result: 'interrupted',
        errorClass: `interrupt:${source && ['user', 'session', 'system'].includes(source) ? source : 'unknown'}`,
      });
      break;
    }
    case 'PreToolUse': {
      if (!toolName) break;
      if (toolName === 'Skill' && skillName) {
        add('skill.invoke', 'skill.invoke', {
          tool: 'Skill',
          skill: skillName,
          result: 'started',
          evidenceRef: toolUseId,
        });
      } else {
        add('tool.start', 'tool.start', {
          tool: toolName,
          result: 'started',
          evidenceRef: toolUseId,
        });
      }
      break;
    }
    case 'PostToolUse': {
      if (!toolName) break;
      const durationMs = num(p.duration_ms);
      const isSkill = toolName === 'Skill' && skillName;
      if (isSkill) {
        add('skill.executed', 'skill.executed', {
          tool: 'Skill',
          skill: skillName,
          result: 'completed',
          durationMs,
          evidenceRef: toolUseId,
        });
      } else {
        add('tool.end', 'tool.end', {
          tool: toolName,
          result: 'completed',
          durationMs,
          evidenceRef: toolUseId,
        });
      }
      if (isTestCommand(toolName, toolInput)) {
        const failed = responseLooksFailed(p.tool_response);
        add('test.result', 'test.result', {
          tool: toolName,
          result: failed ? 'failed' : 'passed',
          durationMs,
          errorClass: failed ? 'test_failure' : undefined,
          evidenceRef: toolUseId,
          confidence: 'estimated',
        });
      }
      break;
    }
    case 'PostToolUseFailure': {
      if (!toolName) break;
      const durationMs = num(p.duration_ms);
      const isSkill = toolName === 'Skill' && skillName;
      if (isSkill) {
        add('skill.executed', 'skill.executed', {
          tool: 'Skill',
          skill: skillName,
          result: 'failed',
          errorClass: 'tool_failure',
          durationMs,
          evidenceRef: toolUseId,
        });
      } else {
        add('tool.failure', 'tool.failure', {
          tool: toolName,
          result: 'failed',
          errorClass: 'tool_failure',
          durationMs,
          evidenceRef: toolUseId,
        });
      }
      if (isTestCommand(toolName, toolInput)) {
        add('test.result', 'test.result', {
          tool: toolName,
          result: 'failed',
          errorClass: 'test_failure',
          durationMs,
          evidenceRef: toolUseId,
          confidence: 'estimated',
        });
      }
      break;
    }
    case 'SubagentStart': {
      add('agent.start', 'agent.start', {
        result: 'started',
        agentId: agentIdRaw,
        agentType: agentTypeRaw,
      });
      break;
    }
    case 'SubagentStop': {
      add('agent.end', 'agent.end', {
        result: 'completed',
        agentId: agentIdRaw,
        agentType: agentTypeRaw,
      });
      break;
    }
    case 'TaskCompleted': {
      if (!taskIdRaw) break;
      add('task.end', 'task.end', { taskId: taskIdRaw, result: 'completed' });
      break;
    }
    default:
      // Unsupported / non-installed hook events are ignored; no invented events.
      break;
  }
  return events;
}

export interface RecordResult {
  recorded: number;
  skipped?: 'disabled' | 'repo-excluded' | 'unusable-payload';
  events: SessionEvent[];
  writeError?: string;
}

/** Append to the local error log; never throws and never records payload content. */
export function appendErrorLog(dataDir: string, context: string, err: unknown): void {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const msg = err instanceof Error ? err.message : String(err);
    const line = `${new Date().toISOString()}\t${redactString(context, 80)}\t${redactString(msg, 300)}\n`;
    fs.appendFileSync(path.join(dataDir, ERROR_LOG_FILE), line, { encoding: 'utf8' });
  } catch {
    // Degradation: nothing else can be done safely.
  }
}

/**
 * Record a hook payload locally. Writes a durable JSONL spool line first, then
 * attempts the SQLite insert. Never throws (caller exits 0).
 */
export function recordHookPayload(
  payload: unknown,
  opts: { dbPath?: string; env?: NodeJS.ProcessEnv; now?: string; cliVersion?: string } = {},
): RecordResult {
  const env = opts.env ?? process.env;
  const dbPath = resolveDbPath(opts.dbPath, env);
  const dataDir = dataDirFor(dbPath);
  const events: SessionEvent[] = [];
  try {
    if (isDisabled(dbPath, env)) return { recorded: 0, skipped: 'disabled', events };
    const cfg = loadConfig(dbPath);
    const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    const cwd = typeof p.cwd === 'string' ? p.cwd : undefined;
    if (isRepoExcluded(cwd, cfg.excludedRepos, env)) {
      return { recorded: 0, skipped: 'repo-excluded', events };
    }
    const mapped = mapHookPayload(payload, { now: opts.now, cliVersion: opts.cliVersion });
    for (const ev of mapped) {
      if (ev.repo && isRepoExcluded(ev.repo, cfg.excludedRepos, env)) continue;
      events.push(ev);
    }
    if (events.length === 0) {
      appendErrorLog(dataDir, `recorder:${String(p.hook_event_name ?? 'unknown')}`, 'no usable payload (missing session_id/hook_event_name or unsupported event)');
      return { recorded: 0, skipped: 'unusable-payload', events };
    }
    // 1) durable JSONL spool (cheap append, survives SQLite failures)
    fs.mkdirSync(dataDir, { recursive: true });
    const spoolPath = path.join(dataDir, SPOOL_FILE);
    fs.appendFileSync(
      spoolPath,
      events.map((e) => JSON.stringify(e)).join('\n') + '\n',
      { encoding: 'utf8' },
    );
    // 2) fast SQLite insert (idempotent by eventId)
    let writeError: string | undefined;
    let recorded = 0;
    let store: Store | null = null;
    try {
      store = new Store(dbPath);
      for (const ev of events) {
        const r = store.insertEvent(ev, 'claude-code-hook');
        if (r === 'inserted') recorded += 1;
      }
    } catch (err) {
      writeError = err instanceof Error ? err.message : String(err);
      appendErrorLog(dataDir, 'recorder:sqlite', err);
    } finally {
      store?.close();
    }
    return { recorded, events, writeError };
  } catch (err) {
    appendErrorLog(dataDir, 'recorder:fatal', err);
    return { recorded: 0, events };
  }
}
