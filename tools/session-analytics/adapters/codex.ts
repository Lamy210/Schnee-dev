// Codex CLI hook adapter.
// Based only on official Codex hooks documentation accessed 2026-12-25:
// https://developers.openai.com/codex/hooks
// Codex CLI is not installed on this machine; payload schemas are implemented from
// the docs and verified only with fictional payloads in tests.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SCHEMA_VERSION,
  redactString,
  validateEvent,
  type Confidence,
  type EventType,
  type SessionEvent,
} from '../src/contract.ts';
import { homeDir } from '../src/config.ts';
import { responseLooksFailed } from '../src/recorder.ts';
import { basenameOf, isTestCommandForTool, safeErrorLabel, stableAdapterEventId, str } from './shared.ts';

export const CODEX_CLI_NAME = 'codex';
export const CODEX_HOOK_TAG = 'schnee-session-analytics-codex';

/** Official Codex hook event names mapped by this adapter (hooks reference, accessed 2026-12-25). */
export const CODEX_INSTALLED_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'Interrupt',
] as const;

const CODEX_TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse']);

/** Official Codex hook events that are intentionally recognized but not mapped to contract events. */
export const CODEX_UNMAPPED_OFFICIAL_EVENTS = new Set([
  'PermissionRequest',
  'PreCompact',
  'PostCompact',
  'PreModelRequest',
  'PostModelRequest',
]);

/**
 * True only for a structurally valid official hook payload whose event is intentionally unmapped.
 * Missing required metadata or unknown event names remain errors in the recorder.
 */
export function isValidUnmappedCodexHookPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const p = payload as Record<string, unknown>;
  const event = str(p.hook_event_name);
  const sessionId = str(p.session_id);
  return Boolean(event && sessionId && CODEX_UNMAPPED_OFFICIAL_EVENTS.has(event));
}

export interface CodexMapOptions {
  now?: string;
  cliVersion?: string;
}

function codexTs(now: string | undefined): string | null {
  const raw = now ?? new Date().toISOString();
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/**
 * Map one official Codex command-hook stdin payload to contract v1 events.
 * Never copies prompt, tool_input, tool_response, error text, cwd, transcript_path,
 * last_assistant_message, or permission_mode.
 */
export function mapCodexHookPayload(payload: unknown, opts: CodexMapOptions = {}): SessionEvent[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const p = payload as Record<string, unknown>;
  const sessionIdRaw = str(p.session_id);
  if (!sessionIdRaw) return [];
  const hookEvent = str(p.hook_event_name);
  if (!hookEvent) return [];
  const ts = codexTs(opts.now);
  if (!ts) return [];

  const cliVersion = opts.cliVersion ?? process.env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';
  const sessionId = redactString(sessionIdRaw, 128);
  const cwd = str(p.cwd);
  const repo = cwd ? basenameOf(cwd) : undefined;
  const turnId = str(p.turn_id);
  const toolUseId = str(p.tool_use_id);
  const toolName = str(p.tool_name);
  const agentIdRaw = str(p.agent_id);
  const agentTypeRaw = str(p.agent_type);
  const discriminator = toolUseId ?? turnId ?? agentIdRaw ?? ts;

  const events: SessionEvent[] = [];
  const add = (
    kind: string,
    type: EventType,
    extra: Partial<
      Omit<SessionEvent, 'schemaVersion' | 'eventId' | 'ts' | 'sessionId' | 'cli' | 'cliVersion' | 'type' | 'confidence'>
    > & { confidence?: Confidence } = {},
  ): void => {
    const raw: Record<string, unknown> = {
      schemaVersion: SCHEMA_VERSION,
      eventId: stableAdapterEventId('codex', sessionIdRaw, hookEvent, kind, discriminator),
      ts,
      sessionId,
      cli: CODEX_CLI_NAME,
      cliVersion: cliVersion === 'unknown' ? 'unknown' : redactString(cliVersion, 128),
      type,
      confidence: extra.confidence ?? 'measured',
    };
    if (turnId) raw.turnId = turnId;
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
      add('session.end', 'session.end', { result: 'other' });
      break;
    }
    case 'UserPromptSubmit': {
      // prompt is explicitly ignored; metadata only.
      add('user.prompt', 'user.prompt', { result: 'submitted' });
      add('turn.start', 'turn.start', { result: 'started' });
      break;
    }
    case 'Stop': {
      add('turn.end.stop', 'turn.end', { result: 'completed' });
      break;
    }
    case 'Interrupt': {
      add('turn.end.interrupt', 'turn.end', {
        result: 'interrupted',
        errorClass: 'interrupt:unknown',
      });
      break;
    }
    case 'PreToolUse': {
      if (!toolName) break;
      add('tool.start', 'tool.start', {
        tool: toolName,
        result: 'started',
        evidenceRef: toolUseId,
      });
      break;
    }
    case 'PostToolUse': {
      if (!toolName) break;
      add('tool.end', 'tool.end', {
        tool: toolName,
        result: 'completed',
        evidenceRef: toolUseId,
      });
      // Heuristic test classification: command/output are inspected in memory only.
      if (isTestCommandForTool(toolName, p.tool_input)) {
        const failed = responseLooksFailed(p.tool_response);
        add('test.result', 'test.result', {
          tool: toolName,
          result: failed ? 'failed' : 'passed',
          errorClass: failed ? 'test_failure' : undefined,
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
    default:
      // Other Codex hook events (PreModelRequest, PostModelRequest, PermissionRequest,
      // PreCompact, PostCompact) are intentionally not mapped to invent contract types.
      break;
  }
  return events;
}

export function codexRecorderScriptPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, 'codex-hook-recorder.ts');
}

export function resolveCodexHooksPath(explicit?: string, env: NodeJS.ProcessEnv = process.env): string {
  if (explicit !== undefined) {
    if (!explicit.trim()) throw new Error('hooks path must be a non-empty string');
    return path.resolve(explicit);
  }
  const codexHome = env.CODEX_HOME && env.CODEX_HOME.trim()
    ? env.CODEX_HOME
    : path.join(homeDir(env), '.codex');
  return path.resolve(codexHome, 'hooks.json');
}

export function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function buildCodexHookCommand(recorderPath = codexRecorderScriptPath()): string {
  return `node ${shellQuote(recorderPath)} --tag ${CODEX_HOOK_TAG}`;
}

export function buildCodexHandler(
  event: string,
  recorderPath = codexRecorderScriptPath(),
): Record<string, unknown> {
  // SessionEnd and Interrupt support up to 3 seconds per the hooks reference.
  const timeout = event === 'SessionEnd' || event === 'Interrupt' ? 3 : 5;
  return {
    type: 'command',
    command: buildCodexHookCommand(recorderPath),
    timeout,
    async: true,
  };
}

export function buildCodexGroup(
  event: string,
  recorderPath = codexRecorderScriptPath(),
): Record<string, unknown> {
  const group: Record<string, unknown> = {};
  if (CODEX_TOOL_EVENTS.has(event)) group.matcher = '*';
  group.hooks = [buildCodexHandler(event, recorderPath)];
  return group;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Own-handler detection: exact tag token or exact canonical recorder path only. */
export function isOwnCodexHandler(handler: unknown): boolean {
  const h = asRecord(handler);
  if (!h || h.type !== 'command') return false;
  const command = typeof h.command === 'string' ? h.command : '';
  if (!command) return false;
  if (/(^|[^A-Za-z0-9_-])schnee-session-analytics-codex([^A-Za-z0-9_-]|$)/.test(command)) return true;
  const canonical = codexRecorderScriptPath();
  const pathRe = new RegExp(`(^|[\\s'"=])${escapeRegExp(canonical)}($|[\\s'"])`);
  return pathRe.test(command);
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const keys = Object.keys(v as Record<string, unknown>).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

function validateHooksShape(hooksJson: unknown): Record<string, unknown> {
  const s = asRecord(hooksJson);
  if (!s) throw new Error('hooks JSON must be an object');
  if (s.hooks !== undefined) {
    const hooks = asRecord(s.hooks);
    if (!hooks) throw new Error('hooks must be an object');
    for (const [event, groups] of Object.entries(hooks)) {
      if (!Array.isArray(groups)) throw new Error(`hooks.${event} must be an array`);
      for (const g of groups) {
        const gr = asRecord(g);
        if (!gr) throw new Error(`hooks.${event} matcher group must be an object`);
        if (gr.hooks !== undefined && !Array.isArray(gr.hooks)) {
          throw new Error(`hooks.${event} group hooks must be an array`);
        }
      }
    }
  }
  return s;
}

export interface CodexInstallResult {
  next: Record<string, unknown>;
  changedEvents: string[];
  updatedEvents: string[];
  addedEvents: string[];
  alreadyInstalled: boolean;
}

export function installCodexHooks(
  hooksJson: Record<string, unknown>,
  recorderPath = codexRecorderScriptPath(),
): CodexInstallResult {
  const s = validateHooksShape(hooksJson);
  const next = structuredClone(s);
  let hooks = asRecord(next.hooks);
  if (!hooks) {
    hooks = {};
    next.hooks = hooks;
  }
  const changedEvents: string[] = [];
  const updatedEvents: string[] = [];
  const addedEvents: string[] = [];
  for (const event of CODEX_INSTALLED_EVENTS) {
    const existingGroups = Array.isArray(hooks[event]) ? (hooks[event] as unknown[]) : [];
    let ownCount = 0;
    let ownHandlerObj: Record<string, unknown> | null = null;
    let ownGroupObj: Record<string, unknown> | null = null;
    for (const g of existingGroups) {
      const gr = asRecord(g);
      if (!gr) continue;
      const gh = Array.isArray(gr.hooks) ? gr.hooks : [];
      for (const h of gh) {
        if (isOwnCodexHandler(h)) {
          ownCount += 1;
          ownHandlerObj = h as Record<string, unknown>;
          ownGroupObj = gr;
        }
      }
    }
    const desiredGroup = buildCodexGroup(event, recorderPath);
    const desiredHandler = buildCodexHandler(event, recorderPath);
    const desiredMatcher = CODEX_TOOL_EVENTS.has(event) ? '*' : undefined;
    const exact =
      ownCount === 1 &&
      ownGroupObj !== null &&
      ownHandlerObj !== null &&
      Array.isArray(ownGroupObj.hooks) &&
      (ownGroupObj.hooks as unknown[]).length === 1 &&
      ownGroupObj.matcher === desiredMatcher &&
      canonical(ownHandlerObj) === canonical(desiredHandler);
    if (exact) continue;

    const cleaned: Record<string, unknown>[] = [];
    for (const g of existingGroups) {
      const gr = asRecord(g);
      if (!gr) {
        cleaned.push(g as Record<string, unknown>);
        continue;
      }
      const gh = Array.isArray(gr.hooks) ? (gr.hooks as unknown[]) : [];
      const kept = gh.filter((h) => !isOwnCodexHandler(h));
      if (kept.length > 0 || gh.length === 0) {
        const clone = structuredClone(gr);
        if (Array.isArray(gr.hooks)) clone.hooks = kept;
        cleaned.push(clone);
      }
    }
    cleaned.push(desiredGroup);
    hooks[event] = cleaned;
    changedEvents.push(event);
    if (ownCount > 0) updatedEvents.push(event);
    else addedEvents.push(event);
  }
  return {
    next,
    changedEvents,
    updatedEvents,
    addedEvents,
    alreadyInstalled: changedEvents.length === 0,
  };
}

export interface CodexUninstallResult {
  next: Record<string, unknown>;
  changedEvents: string[];
  removedHandlers: number;
  alreadyAbsent: boolean;
}

export function uninstallCodexHooks(hooksJson: Record<string, unknown>): CodexUninstallResult {
  const s = validateHooksShape(hooksJson);
  const next = structuredClone(s);
  const hooks = asRecord(next.hooks);
  const changedEvents: string[] = [];
  let removedHandlers = 0;
  if (!hooks) return { next, changedEvents, removedHandlers, alreadyAbsent: true };
  for (const event of Object.keys(hooks)) {
    const groups = hooks[event];
    if (!Array.isArray(groups)) continue;
    let removedHere = 0;
    const newGroups: unknown[] = [];
    for (const g of groups) {
      const gr = asRecord(g);
      if (!gr || !Array.isArray(gr.hooks)) {
        newGroups.push(g);
        continue;
      }
      const kept = (gr.hooks as unknown[]).filter((h) => {
        if (isOwnCodexHandler(h)) {
          removedHere += 1;
          return false;
        }
        return true;
      });
      if (kept.length > 0) {
        const clone = structuredClone(gr);
        clone.hooks = kept;
        newGroups.push(clone);
      } else if ((gr.hooks as unknown[]).length === 0) {
        newGroups.push(g);
      }
    }
    if (removedHere > 0) {
      removedHandlers += removedHere;
      changedEvents.push(event);
      if (newGroups.length === 0) delete hooks[event];
      else hooks[event] = newGroups;
    }
  }
  if (removedHandlers > 0 && Object.keys(hooks).length === 0) delete next.hooks;
  return { next, changedEvents, removedHandlers, alreadyAbsent: removedHandlers === 0 };
}
