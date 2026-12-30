// OpenCode v2 plugin adapter.
// Based on official docs accessed 2026-12-25:
// - https://opencode.ai/docs/build/plugins/server/ (Plugin.define, ctx.event.subscribe,
//   ctx.tool.hook("execute.before"|"execute.after"), ctx.session.hook("prompt"))
// - https://opencode.ai/docs/build/api/ (event types and {id, created, type, data} envelope)
// Exact event payload fields were cross-checked against @opencode/plugin@2.3.2 and
// @opencode/client@2.3.2 generated types (matching installed OpenCode v2.3.2).
// Never stores prompt/file/tool input/output/error text. Never throws to OpenCode.
import fs from 'node:fs';
import { appendErrorLog } from '../src/recorder.ts';
import { dataDirFor, resolveDbPath } from '../src/config.ts';
import { Store } from '../src/storage.ts';
import {
  SCHEMA_VERSION,
  redactString,
  validateEvent,
  type Confidence,
  type EventType,
  type SessionEvent,
} from '../src/contract.ts';
import { basenameOf, isTestCommandForTool, num, recordAdapterEvents, safeErrorLabel, stableAdapterEventId, str } from './shared.ts';

export const OPENCODE_CLI_NAME = 'opencode';
export const OPENCODE_PLUGIN_ID = 'schnee-session-analytics';

/** Event stream types documented in the OpenCode v2 API and used by this adapter. */
export const OPENCODE_SUBSCRIBED_EVENTS = [
  'session.created',
  'session.deleted',
  'session.execution.started',
  'session.execution.succeeded',
  'session.execution.failed',
  'session.execution.interrupted',
  'session.skill.activated',
] as const;

export interface OpenCodeMapOptions {
  now?: string;
  cliVersion?: string;
  repo?: string;
}

function openCodeTs(created: unknown, fallbackNow?: string): string | null {
  if (typeof created === 'number' && Number.isFinite(created) && created > 0) {
    // OpenCode event timestamps are numeric; treat milliseconds directly and seconds defensively.
    const ms = created > 1e11 ? created : created * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const raw = fallbackNow ?? new Date().toISOString();
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function buildEvent(
  adapter: 'opencode',
  opts: {
    sourceType: string;
    kind: string;
    identity: string;
    sessionIdRaw: string;
    ts: string;
    cliVersion: string;
    repo?: string;
    type: EventType;
    confidence?: Confidence;
    extra?: Record<string, unknown>;
  },
): SessionEvent | null {
  const raw: Record<string, unknown> = {
    schemaVersion: SCHEMA_VERSION,
    eventId: stableAdapterEventId(
      adapter,
      opts.sessionIdRaw,
      opts.sourceType,
      opts.kind,
      opts.identity,
    ),
    ts: opts.ts,
    sessionId: redactString(opts.sessionIdRaw, 128),
    cli: OPENCODE_CLI_NAME,
    cliVersion: opts.cliVersion === 'unknown' ? 'unknown' : redactString(opts.cliVersion, 128),
    type: opts.type,
    confidence: opts.confidence ?? 'measured',
  };
  if (opts.repo) raw.repo = opts.repo;
  for (const [k, v] of Object.entries(opts.extra ?? {})) {
    if (k === 'confidence') continue;
    if (v !== undefined) raw[k] = v;
  }
  const res = validateEvent(raw);
  return res.ok ? res.event : null;
}

/**
 * Map a documented OpenCode public server event to contract v1 metadata.
 * event.text / data.text / tool inputs / results are never read for storage.
 */
export function mapOpenCodeApiEvent(payload: unknown, opts: OpenCodeMapOptions = {}): SessionEvent[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const p = payload as Record<string, unknown>;
  const type = str(p.type);
  if (!type) return [];
  const data = p.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const d = data as Record<string, unknown>;
  const sessionIdRaw = str(d.sessionID);
  if (!sessionIdRaw) return [];
  const ts = openCodeTs(p.created, opts.now);
  if (!ts) return [];
  const identity = str(p.id) ?? ts;
  const cliVersion = opts.cliVersion ?? process.env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';
  const base = {
    sourceType: type,
    identity,
    sessionIdRaw,
    ts,
    cliVersion,
    repo: opts.repo,
  };

  const make = (
    kind: string,
    eventType: EventType,
    extra: Record<string, unknown> = {},
    confidence?: Confidence,
  ): SessionEvent[] => {
    const ev = buildEvent('opencode', {
      ...base,
      kind,
      type: eventType,
      confidence,
      extra,
    });
    return ev ? [ev] : [];
  };

  switch (type) {
    case 'session.created': {
      const parentId = str(d.parentID);
      return make('session.start', 'session.start', { result: parentId ? 'fork' : 'created' });
    }
    case 'session.deleted':
      return make('session.end', 'session.end', { result: 'deleted' });
    case 'session.execution.started':
      return make('turn.start', 'turn.start', { result: 'started' });
    case 'session.execution.succeeded':
      return make('turn.end.succeeded', 'turn.end', { result: 'completed' });
    case 'session.execution.failed':
      return make('turn.end.failed', 'turn.end', {
        result: 'error',
        errorClass: 'execution_failed',
      });
    case 'session.execution.interrupted': {
      const reason = str(d.reason);
      const allow = ['user', 'shutdown', 'superseded', 'inactivity'];
      return make('turn.end.interrupted', 'turn.end', {
        result: 'interrupted',
        errorClass: `interrupt:${reason && allow.includes(reason) ? reason : 'unknown'}`,
      });
    }
    case 'session.skill.activated': {
      const name = str(d.name);
      if (!name) return [];
      const skillId = str(d.id);
      return make('skill.invoke', 'skill.invoke', {
        skill: name,
        tool: 'skill',
        result: 'activated',
        evidenceRef: skillId,
      });
    }
    default:
      return [];
  }
}

/**
 * Infer a session.start when OpenCode does not emit session.created to the plugin
 * (observed in OpenCode v2.3.2). Recorded once per session with estimated confidence.
 */
export function mapOpenCodeInferredSessionStart(
  sessionIdRaw: string,
  opts: OpenCodeMapOptions & { ts?: string; evidenceRef?: string } = {},
): SessionEvent[] {
  if (!sessionIdRaw) return [];
  const ts = opts.ts ?? openCodeTs(undefined, opts.now);
  if (!ts) return [];
  const cliVersion = opts.cliVersion ?? process.env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';
  const ev = buildEvent('opencode', {
    sourceType: 'inferred.session.start',
    kind: 'session.start.inferred',
    identity: 'first-observed',
    sessionIdRaw,
    ts,
    cliVersion,
    repo: opts.repo,
    type: 'session.start',
    confidence: 'estimated',
    extra: { result: 'inferred', evidenceRef: opts.evidenceRef },
  });
  return ev ? [ev] : [];
}

/** Map the documented session prompt hook (admission metadata only; ignores prompt text/files). */
export function mapOpenCodePromptHook(payload: unknown, opts: OpenCodeMapOptions = {}): SessionEvent[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const p = payload as Record<string, unknown>;
  const sessionIdRaw = str(p.sessionID);
  if (!sessionIdRaw) return [];
  const ts = openCodeTs(undefined, opts.now);
  if (!ts) return [];
  const messageId = str(p.messageID);
  const identity = messageId ?? ts;
  const cliVersion = opts.cliVersion ?? process.env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';
  const ev = buildEvent('opencode', {
    sourceType: 'hook.prompt',
    kind: 'user.prompt',
    identity,
    sessionIdRaw,
    ts,
    cliVersion,
    repo: opts.repo,
    type: 'user.prompt',
    extra: { result: 'submitted', evidenceRef: messageId },
  });
  return ev ? [ev] : [];
}

/** Map documented tool hook events (execute.before / execute.after). Input is never stored. */
export function mapOpenCodeToolHook(
  phase: 'execute.before' | 'execute.after',
  payload: unknown,
  opts: OpenCodeMapOptions & { durationMs?: number } = {},
): SessionEvent[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const p = payload as Record<string, unknown>;
  const tool = str(p.tool);
  const sessionIdRaw = str(p.sessionID);
  const callId = str(p.id);
  if (!tool || !sessionIdRaw || !callId) return [];
  const ts = openCodeTs(undefined, opts.now);
  if (!ts) return [];
  const cliVersion = opts.cliVersion ?? process.env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';
  const base = {
    sourceType: `hook.tool.${phase}`,
    identity: `${tool}|${callId}`,
    sessionIdRaw,
    ts,
    cliVersion,
    repo: opts.repo,
  };
  const events: SessionEvent[] = [];

  // OpenCode v2.3.2 does not publish session.skill.activated for the model's
  // `skill` tool call; its tool hook still carries the skill id in input.id.
  // Record the same skill.invoke/skill.executed contract as Claude Code.
  const input = p.input && typeof p.input === 'object' && !Array.isArray(p.input)
    ? (p.input as Record<string, unknown>)
    : undefined;
  const skillId = tool.toLowerCase() === 'skill' ? str(input?.id) : undefined;
  if (phase === 'execute.before') {
    const ev = skillId
      ? buildEvent('opencode', {
          ...base,
          kind: 'skill.invoke',
          type: 'skill.invoke',
          extra: { tool: 'skill', skill: skillId, result: 'started', evidenceRef: callId },
        })
      : buildEvent('opencode', {
          ...base,
          kind: 'tool.start',
          type: 'tool.start',
          extra: { tool, result: 'started', evidenceRef: callId },
        });
    if (ev) events.push(ev);
    return events;
  }

  const status = str(p.status);
  if (status !== 'completed' && status !== 'error') return [];
  const durationMs = num(opts.durationMs);
  const failed = status === 'error';
  if (skillId) {
    const skillEvent = buildEvent('opencode', {
      ...base,
      kind: failed ? 'skill.executed.failed' : 'skill.executed',
      type: 'skill.executed',
      extra: {
        tool: 'skill',
        skill: skillId,
        result: failed ? 'failed' : 'completed',
        errorClass: failed ? 'tool_failure' : undefined,
        durationMs,
        evidenceRef: callId,
      },
    });
    if (skillEvent) events.push(skillEvent);
    return events;
  }
  const failureEvent = buildEvent('opencode', {
    ...base,
    kind: failed ? 'tool.failure' : 'tool.end',
    type: failed ? 'tool.failure' : 'tool.end',
    extra: {
      tool,
      result: failed ? 'failed' : 'completed',
      errorClass: failed ? 'tool_failure' : undefined,
      durationMs,
      evidenceRef: callId,
    },
  });
  if (failureEvent) events.push(failureEvent);

  if (isTestCommandForTool(tool, p.input)) {
    const testEvent = buildEvent('opencode', {
      ...base,
      kind: 'test.result',
      type: 'test.result',
      confidence: 'estimated',
      extra: {
        tool,
        result: failed ? 'failed' : 'passed',
        errorClass: failed ? 'test_failure' : undefined,
        durationMs,
        evidenceRef: callId,
      },
    });
    if (testEvent) events.push(testEvent);
  }
  return events;
}

function directoryFromLocationHolder(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const holder = value as Record<string, unknown>;
  const location = holder.location;
  if (!location || typeof location !== 'object' || Array.isArray(location)) return undefined;
  return str((location as Record<string, unknown>).directory);
}

function openCodeEventDirectoryInfo(payload: unknown): {
  topDirectory?: string;
  dataDirectory?: string;
  sessionId?: string;
  type?: string;
} {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  const p = payload as Record<string, unknown>;
  const data =
    p.data && typeof p.data === 'object' && !Array.isArray(p.data)
      ? (p.data as Record<string, unknown>)
      : undefined;
  return {
    topDirectory: directoryFromLocationHolder(p),
    dataDirectory: data ? directoryFromLocationHolder(data) : undefined,
    sessionId: data ? str(data.sessionID) : undefined,
    type: str(p.type),
  };
}

function hookSessionId(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  return str((payload as Record<string, unknown>).sessionID);
}

export interface OpenCodeAdapterOptions {
  dbPath?: string;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  cliVersion?: string;
}

interface OpenCodeHookRegistration {
  dispose?: () => Promise<void> | void;
}

interface OpenCodePluginContext {
  app?: { version?: unknown };
  location?: { directory?: unknown };
  event?: {
    subscribe?: (options: { types?: readonly string[]; signal?: AbortSignal }) => AsyncIterable<unknown>;
  };
  tool?: {
    hook?: (
      name: 'execute.before' | 'execute.after',
      callback: (event: unknown) => Promise<void> | void,
    ) => Promise<OpenCodeHookRegistration> | OpenCodeHookRegistration;
  };
  session?: {
    hook?: (
      name: 'prompt',
      callback: (event: unknown) => Promise<void> | void,
    ) => Promise<OpenCodeHookRegistration> | OpenCodeHookRegistration;
  };
}

/**
 * Create a Plugin.define-compatible OpenCode v2 plugin ({ id, setup }).
 * setup never throws; hook/event failures are logged locally and degraded.
 */
export function createOpenCodePlugin(options: OpenCodeAdapterOptions = {}) {
  return {
    id: OPENCODE_PLUGIN_ID,
    async setup(rawCtx: unknown): Promise<() => void> {
      const ctx = (rawCtx && typeof rawCtx === 'object' ? rawCtx : {}) as OpenCodePluginContext;
      const env = options.env ?? process.env;
      let cliVersion = options.cliVersion;
      try {
        if (!cliVersion && typeof ctx.app?.version === 'string' && ctx.app.version.trim()) {
          cliVersion = ctx.app.version;
        }
      } catch {
        // ignore
      }
      cliVersion = cliVersion ?? env.SCHNEE_ANALYTICS_CLI_VERSION ?? 'unknown';

      let fallbackDirectory: string | undefined;
      try {
        const dir = ctx.location?.directory;
        if (typeof dir === 'string' && dir.trim()) fallbackDirectory = dir;
      } catch {
        // ignore
      }
      // ctx.location is the plugin instance location, not necessarily the session/event location.
      const sessionDirectories = new Map<string, string>();
      const seenSessions = new Set<string>();
      const MAX_SEEN_SESSIONS = 1024;
      const directoryForSession = (sessionId?: string): string | undefined =>
        (sessionId ? sessionDirectories.get(sessionId) : undefined) ?? fallbackDirectory;
      const nowDate = (): Date => (options.now ? options.now() : new Date());
      const nowIso = (): string => nowDate().toISOString();
      const mapOpts = (directory?: string): OpenCodeMapOptions => ({
        now: nowIso(),
        cliVersion,
        repo: basenameOf(directory),
      });
      const startedAt = new Map<string, number>();
      const MAX_STARTED_ENTRIES = 1024;
      const controller = new AbortController();

      const log = (context: string, err: unknown): void => {
        try {
          const dbPath = resolveDbPath(options.dbPath, env);
          appendErrorLog(dataDirFor(dbPath), `adapter:opencode:${context}`, safeErrorLabel(err));
        } catch {
          // Degrade silently.
        }
      };
      const record = (events: SessionEvent[], directory?: string): void => {
        if (events.length === 0) return;
        try {
          recordAdapterEvents(events, {
            dbPath: options.dbPath,
            env,
            source: 'opencode-plugin',
            cwd: directory ?? fallbackDirectory,
          });
        } catch (err) {
          log('record', err);
        }
      };
      const hasRecordedSessionStart = (sessionId: string): boolean => {
        try {
          const dbPath = resolveDbPath(options.dbPath, env);
          if (!fs.existsSync(dbPath)) return false;
          const store = new Store(dbPath);
          try {
            return store.listEvents({ sessionId }).some((event) => event.type === 'session.start');
          } finally {
            store.close();
          }
        } catch (err) {
          log('session-start-check', err);
          return false;
        }
      };
      const recordWithSessionStart = (events: SessionEvent[], directory?: string): void => {
        if (events.length === 0) return;
        const sessionId = events[0].sessionId;
        const alreadySeen = seenSessions.has(sessionId);
        let next = events;
        if (alreadySeen) {
          next = events.filter((e) => e.type !== 'session.start');
          if (next.length === 0) return;
        } else {
          seenSessions.add(sessionId);
          while (seenSessions.size > MAX_SEEN_SESSIONS) {
            const oldest = seenSessions.values().next().value;
            if (typeof oldest === 'string') seenSessions.delete(oldest);
            else break;
          }
          // Global/auto-discovered plugins can create one instance per location in the
          // same OpenCode server. Another instance may already have persisted a measured
          // session.start; do not add an estimated duplicate for the same session.
          if (
            !events.some((e) => e.type === 'session.start') &&
            !hasRecordedSessionStart(sessionId)
          ) {
            const inferred = mapOpenCodeInferredSessionStart(sessionId, {
              now: nowIso(),
              cliVersion,
              repo: basenameOf(directory),
              ts: events[0].ts,
              evidenceRef: events[0].eventId,
            });
            next = [...inferred, ...events];
          }
        }
        record(next, directory);
      };
      const callKey = (event: unknown): string | null => {
        if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
        const e = event as Record<string, unknown>;
        const sid = str(e.sessionID);
        const id = str(e.id);
        return sid && id ? `${sid}|${id}` : null;
      };

      // Event stream subscription.
      try {
        const stream = ctx.event?.subscribe?.({
          types: OPENCODE_SUBSCRIBED_EVENTS,
          signal: controller.signal,
        });
        if (stream && typeof (stream as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function') {
          void (async () => {
            try {
              for await (const ev of stream) {
                try {
                  const info = openCodeEventDirectoryInfo(ev);
                  const explicitDirectory = info.topDirectory ?? info.dataDirectory;
                  const directory = explicitDirectory ?? directoryForSession(info.sessionId);
                  if (info.type === 'session.created' && info.sessionId && explicitDirectory) {
                    sessionDirectories.set(info.sessionId, explicitDirectory);
                    while (sessionDirectories.size > 1024) {
                      const oldest = sessionDirectories.keys().next().value;
                      if (typeof oldest === 'string') sessionDirectories.delete(oldest);
                      else break;
                    }
                  }
                  recordWithSessionStart(mapOpenCodeApiEvent(ev, mapOpts(directory)), directory);
                  if (info.type === 'session.deleted' && info.sessionId) {
                    sessionDirectories.delete(info.sessionId);
                    for (const key of startedAt.keys()) {
                      if (key.startsWith(`${info.sessionId}|`)) startedAt.delete(key);
                    }
                  }
                } catch (err) {
                  log('event', err);
                }
              }
            } catch (err) {
              if (!controller.signal.aborted) log('event-stream', err);
            }
          })();
        }
      } catch (err) {
        log('subscribe', err);
      }

      // Tool hooks: start/end/failure + estimated test result.
      try {
        await ctx.tool?.hook?.('execute.before', async (event) => {
          try {
            const directory = directoryForSession(hookSessionId(event));
            const key = callKey(event);
            if (key) {
              startedAt.set(key, nowDate().getTime());
              while (startedAt.size > MAX_STARTED_ENTRIES) {
                const oldest = startedAt.keys().next().value;
                if (typeof oldest === 'string') startedAt.delete(oldest);
                else break;
              }
            }
            recordWithSessionStart(mapOpenCodeToolHook('execute.before', event, mapOpts(directory)), directory);
          } catch (err) {
            log('tool.before', err);
          }
        });
      } catch (err) {
        log('tool.before-register', err);
      }
      try {
        await ctx.tool?.hook?.('execute.after', async (event) => {
          try {
            const directory = directoryForSession(hookSessionId(event));
            const key = callKey(event);
            let durationMs: number | undefined;
            if (key) {
              const start = startedAt.get(key);
              startedAt.delete(key);
              if (typeof start === 'number') {
                const d = nowDate().getTime() - start;
                if (Number.isFinite(d) && d >= 0) durationMs = d;
              }
            }
            recordWithSessionStart(
              mapOpenCodeToolHook('execute.after', event, { ...mapOpts(directory), durationMs }),
              directory,
            );
          } catch (err) {
            log('tool.after', err);
          }
        });
      } catch (err) {
        log('tool.after-register', err);
      }

      // Prompt admission hook: metadata only, never modifies or stores prompt content.
      try {
        await ctx.session?.hook?.('prompt', async (event) => {
          try {
            const directory = directoryForSession(hookSessionId(event));
            recordWithSessionStart(mapOpenCodePromptHook(event, mapOpts(directory)), directory);
          } catch (err) {
            log('prompt', err);
          }
        });
      } catch (err) {
        log('prompt-register', err);
      }

      return () => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
        startedAt.clear();
        sessionDirectories.clear();
        seenSessions.clear();
      };
    },
  };
}
