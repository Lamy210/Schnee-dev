// Shared, provider-neutral helpers for the Codex and OpenCode adapters.
// Adapter code is isolated from the Claude Code hook recorder; nothing here is
// imported by the Claude Code path.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { dataDirFor, isDisabled, isRepoExcluded, loadConfig, resolveDbPath } from '../src/config.ts';
import { appendErrorLog, SPOOL_FILE } from '../src/recorder.ts';
import { eventToJsonLine, type SessionEvent } from '../src/contract.ts';
import { Store } from '../src/storage.ts';

export const ADAPTER_TEST_COMMAND_RE =
  /(?:^|[;&|]\s*)(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bnode\s+--test\b|\bpytest\b|\bpython3?\s+-m\s+pytest\b|\bgo\s+test\b|\bcargo\s+test\b|\bvitest\b|\bjest\b|\bnpx\s+(?:vitest|jest)\b|\bdeno\s+test\b|\bmake\s+test\b|\bbash\s+scripts\/check_[A-Za-z0-9_]+\.sh\b/;

export function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v : undefined;
}

/** Safe local error label: never includes thrown message text (which may carry payload content). */
export function safeErrorLabel(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as Error & { code?: unknown }).code;
    return code !== undefined ? `${err.name}:${String(code)}` : err.name;
  }
  return typeof err;
}

export function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

export function basenameOf(cwd: unknown): string | undefined {
  const s = str(cwd);
  if (!s) return undefined;
  const cleaned = s.replace(/[\\/]+$/, '');
  if (!cleaned) return undefined;
  const parts = cleaned.split(/[\\/]/);
  const base = parts[parts.length - 1];
  return base && base.trim() ? base : undefined;
}

export function stableAdapterEventId(
  adapter: string,
  sessionId: string,
  sourceType: string,
  kind: string,
  discriminator: string,
): string {
  const h = createHash('sha256')
    .update([adapter, sessionId, sourceType, kind, discriminator].join('|'))
    .digest('hex');
  return `${adapter === 'opencode' ? 'oc' : 'codex'}-${h.slice(0, 40)}`;
}

/**
 * Heuristic only: the command is inspected in memory and never stored or returned.
 * Accepts a small set of shell-like tool names because host tool naming differs.
 */
export function isTestCommandForTool(toolName: unknown, toolInput: unknown): boolean {
  const name = str(toolName);
  if (!name || !/^(bash|shell|exec_command)$/i.test(name)) return false;
  if (!toolInput || typeof toolInput !== 'object') return false;
  const cmd = (toolInput as Record<string, unknown>).command;
  if (typeof cmd !== 'string') return false;
  return ADAPTER_TEST_COMMAND_RE.test(cmd);
}

export interface AdapterRecordOptions {
  dbPath?: string;
  env?: NodeJS.ProcessEnv;
  source: string;
  /** Full path used only in memory for excludedRepos matching; never stored. */
  cwd?: string;
}

export interface AdapterRecordResult {
  recorded: number;
  skipped?: 'disabled' | 'repo-excluded' | 'unusable-payload';
  events: SessionEvent[];
  writeError?: string;
}

/**
 * Record already-validated adapter events through the existing local JSONL spool
 * and SQLite path. Never throws; failures are logged locally with redaction.
 */
export function recordAdapterEvents(
  events: SessionEvent[],
  opts: AdapterRecordOptions,
): AdapterRecordResult {
  const env = opts.env ?? process.env;
  const incoming = [...events];
  try {
    const dbPath = resolveDbPath(opts.dbPath, env);
    const dataDir = dataDirFor(dbPath);
    if (isDisabled(dbPath, env)) {
      return { recorded: 0, skipped: 'disabled', events: incoming };
    }
    const cfg = loadConfig(dbPath);
    if (isRepoExcluded(opts.cwd, cfg.excludedRepos, env)) {
      return { recorded: 0, skipped: 'repo-excluded', events: incoming };
    }
    const filtered = incoming.filter(
      (ev) => !(ev.repo && isRepoExcluded(ev.repo, cfg.excludedRepos, env)),
    );
    if (filtered.length === 0) {
      if (incoming.length === 0) {
        appendErrorLog(dataDir, `adapter:${opts.source}`, 'no usable payload (missing metadata or unsupported event)');
        return { recorded: 0, skipped: 'unusable-payload', events: [] };
      }
      return { recorded: 0, skipped: 'repo-excluded', events: [] };
    }
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(
      path.join(dataDir, SPOOL_FILE),
      filtered.map((e) => eventToJsonLine(e)).join('\n') + '\n',
      { encoding: 'utf8' },
    );
    let recorded = 0;
    let writeError: string | undefined;
    let store: Store | null = null;
    try {
      store = new Store(dbPath);
      for (const ev of filtered) {
        const r = store.insertEvent(ev, opts.source);
        if (r === 'inserted') recorded += 1;
      }
    } catch (err) {
      writeError = safeErrorLabel(err);
      appendErrorLog(dataDir, 'adapter:sqlite', safeErrorLabel(err));
    } finally {
      store?.close();
    }
    return { recorded, events: filtered, writeError };
  } catch (err) {
    try {
      const dbPath = resolveDbPath(opts.dbPath, env);
      appendErrorLog(dataDirFor(dbPath), 'adapter:fatal', safeErrorLabel(err));
    } catch {
      // Degrade silently.
    }
    return { recorded: 0, events: incoming };
  }
}
