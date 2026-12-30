import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeDir } from './config.ts';

export const HOOK_TAG = 'schnee-session-analytics';

/** Hook events installed by this tool. All names confirmed in the official Claude Code hooks reference. */
export const INSTALLED_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'Stop',
  'StopFailure',
  'Interrupt',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'SubagentStart',
  'SubagentStop',
  'TaskCompleted',
] as const;

const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure']);

/** ターン終了・中断はプロセス終了と競合するため同期実行にする（実機で async 時に取りこぼしを確認）。 */
export const SYNC_HOOK_EVENTS = new Set(['Stop', 'StopFailure', 'Interrupt']);

export function recorderScriptPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', 'bin', 'hook-recorder.ts');
}

export function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function buildHookCommand(recorderPath = recorderScriptPath()): string {
  return `node ${shellQuote(recorderPath)} --tag ${HOOK_TAG}`;
}

export function buildHandler(
  recorderPath = recorderScriptPath(),
  async = true,
): Record<string, unknown> {
  return {
    type: 'command',
    command: buildHookCommand(recorderPath),
    timeout: 5,
    async,
  };
}

export function buildGroup(event: string, recorderPath = recorderScriptPath()): Record<string, unknown> {
  const group: Record<string, unknown> = {};
  if (TOOL_EVENTS.has(event)) group.matcher = '*';
  group.hooks = [buildHandler(recorderPath, !SYNC_HOOK_EVENTS.has(event))];
  return group;
}

export function resolveSettingsPath(explicit?: string, env: NodeJS.ProcessEnv = process.env): string {
  if (explicit !== undefined) {
    if (!explicit.trim()) throw new Error('settings path must be a non-empty string');
    return path.resolve(explicit);
  }
  const configDir = env.CLAUDE_CONFIG_DIR && env.CLAUDE_CONFIG_DIR.trim()
    ? env.CLAUDE_CONFIG_DIR
    : path.join(homeDir(env), '.claude');
  return path.resolve(configDir, 'settings.json');
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Own-handler detection: exact tag token `schnee-session-analytics` OR the exact
 * canonical recorder path as an argument. An unrelated `hook-recorder.ts` path or
 * substring is NOT treated as ours.
 */
export function isOwnHandler(handler: unknown): boolean {
  const h = asRecord(handler);
  if (!h) return false;
  if (h.type !== 'command') return false;
  const parts: string[] = [];
  if (typeof h.command === 'string') parts.push(h.command);
  if (Array.isArray(h.args)) {
    for (const a of h.args) if (typeof a === 'string') parts.push(a);
  }
  if (parts.length === 0) return false;
  const text = parts.join(' ');
  // Exact tag token (not a substring of another identifier).
  if (/(^|[^A-Za-z0-9_-])schnee-session-analytics([^A-Za-z0-9_-]|$)/.test(text)) return true;
  // Exact canonical recorder path bounded by shell/argument delimiters.
  const canonical = recorderScriptPath();
  for (const part of parts) {
    const trimmed = part.trim().replace(/^['"]|['"]$/g, '');
    if (trimmed === canonical) return true;
  }
  const pathRe = new RegExp(`(^|[\\s'"=])${escapeRegExp(canonical)}($|[\\s'"])`);
  return pathRe.test(text);
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const keys = Object.keys(v as Record<string, unknown>).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

function validateSettingsShape(settings: unknown): Record<string, unknown> {
  const s = asRecord(settings);
  if (!s) throw new Error('settings は JSON オブジェクトである必要があります');
  if (s.hooks !== undefined) {
    const hooks = asRecord(s.hooks);
    if (!hooks) throw new Error('settings.hooks はオブジェクトである必要があります');
    for (const [event, groups] of Object.entries(hooks)) {
      if (!Array.isArray(groups)) {
        throw new Error(`settings.hooks.${event} は配列である必要があります`);
      }
      for (const g of groups) {
        if (!asRecord(g)) throw new Error(`settings.hooks.${event} の matcher group が不正です`);
        const gh = (g as Record<string, unknown>).hooks;
        if (gh !== undefined && !Array.isArray(gh)) {
          throw new Error(`settings.hooks.${event} の hooks が配列ではありません`);
        }
      }
    }
  }
  return s;
}

export interface InstallResult {
  next: Record<string, unknown>;
  changedEvents: string[];
  updatedEvents: string[];
  addedEvents: string[];
  alreadyInstalled: boolean;
}

export function installHooksIntoSettings(
  settings: Record<string, unknown>,
  recorderPath = recorderScriptPath(),
): InstallResult {
  const s = validateSettingsShape(settings) as Record<string, unknown>;
  const next = structuredClone(s);
  let hooks = asRecord(next.hooks);
  if (!hooks) {
    hooks = {};
    next.hooks = hooks;
  }
  const changedEvents: string[] = [];
  const updatedEvents: string[] = [];
  const addedEvents: string[] = [];
  for (const event of INSTALLED_EVENTS) {
    const existingGroups = Array.isArray(hooks[event]) ? (hooks[event] as unknown[]) : [];
    let ownCount = 0;
    let ownHandlerObj: Record<string, unknown> | null = null;
    let ownGroupObj: Record<string, unknown> | null = null;
    for (const g of existingGroups) {
      const gr = g as Record<string, unknown>;
      const gh = Array.isArray(gr.hooks) ? gr.hooks : [];
      for (const h of gh) {
        if (isOwnHandler(h)) {
          ownCount += 1;
          ownHandlerObj = h as Record<string, unknown>;
          ownGroupObj = gr;
        }
      }
    }
    const desiredGroup = buildGroup(event, recorderPath);
    const desiredHandler = buildHandler(recorderPath, !SYNC_HOOK_EVENTS.has(event));
    const desiredMatcher = TOOL_EVENTS.has(event) ? '*' : undefined;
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
      const gr = g as Record<string, unknown>;
      const gh = Array.isArray(gr.hooks) ? (gr.hooks as unknown[]) : [];
      const kept = gh.filter((h) => !isOwnHandler(h));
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

export interface UninstallResult {
  next: Record<string, unknown>;
  changedEvents: string[];
  removedHandlers: number;
  alreadyAbsent: boolean;
}

export function uninstallHooksFromSettings(settings: Record<string, unknown>): UninstallResult {
  const s = validateSettingsShape(settings) as Record<string, unknown>;
  const next = structuredClone(s);
  const hooks = asRecord(next.hooks);
  const changedEvents: string[] = [];
  let removedHandlers = 0;
  if (!hooks) {
    return { next, changedEvents, removedHandlers, alreadyAbsent: true };
  }
  for (const event of Object.keys(hooks)) {
    const groups = hooks[event];
    if (!Array.isArray(groups)) continue;
    let removedHere = 0;
    const newGroups: unknown[] = [];
    for (const g of groups) {
      const gr = g as Record<string, unknown>;
      if (!Array.isArray(gr.hooks)) {
        newGroups.push(g);
        continue;
      }
      const kept = (gr.hooks as unknown[]).filter((h) => {
        if (isOwnHandler(h)) {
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

export interface SettingsFileState {
  path: string;
  exists: boolean;
  validJson: boolean;
  settings: Record<string, unknown> | null;
  installedEvents: string[];
  ownHandlerCount: number;
  commands: string[];
  error?: string;
}

export function readSettingsFile(settingsPath: string): SettingsFileState {
  const abs = path.resolve(settingsPath);
  const state: SettingsFileState = {
    path: abs,
    exists: fs.existsSync(abs),
    validJson: true,
    settings: null,
    installedEvents: [],
    ownHandlerCount: 0,
    commands: [],
  };
  if (!state.exists) return state;
  try {
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const s = asRecord(parsed);
    if (!s) throw new Error('settings は JSON オブジェクトではありません');
    state.settings = s;
    const hooks = asRecord(s.hooks);
    if (hooks) {
      for (const [event, groups] of Object.entries(hooks)) {
        if (!Array.isArray(groups)) continue;
        for (const g of groups) {
          const gr = asRecord(g);
          if (!gr || !Array.isArray(gr.hooks)) continue;
          for (const h of gr.hooks) {
            if (isOwnHandler(h)) {
              state.ownHandlerCount += 1;
              if (!state.installedEvents.includes(event)) state.installedEvents.push(event);
              const hr = h as Record<string, unknown>;
              if (typeof hr.command === 'string') state.commands.push(hr.command);
            }
          }
        }
      }
    }
  } catch (err) {
    state.validJson = false;
    state.error = err instanceof Error ? err.message : String(err);
  }
  return state;
}

export interface ApplyOptions {
  apply: boolean;
  now?: Date;
}

export interface ApplyOutcome {
  settingsPath: string;
  changed: boolean;
  applied: boolean;
  backupPath: string | null;
  beforeText: string | null;
  afterText: string;
  diff: string;
}

/** Apply or dry-run new settings content, backing up any existing file before writing. */
export function applySettingsFile(
  settingsPath: string,
  next: Record<string, unknown>,
  beforeRaw: string | null,
  opts: ApplyOptions,
): ApplyOutcome {
  const abs = path.resolve(settingsPath);
  const afterText = JSON.stringify(next, null, 2) + '\n';
  const normalizeBefore = beforeRaw === null ? '' : beforeRaw;
  const changed = normalizeBefore !== afterText;
  const diff = unifiedDiff(
    beforeRaw === null ? [] : beforeRaw.split('\n'),
    afterText.split('\n'),
    beforeRaw === null ? '/dev/null' : abs,
    abs,
  );
  if (!opts.apply || !changed) {
    return { settingsPath: abs, changed, applied: false, backupPath: null, beforeText: beforeRaw, afterText, diff };
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const existed = fs.existsSync(abs);
  // Preserve the original file mode; new settings files are created 0600.
  const targetMode = existed ? fs.statSync(abs).mode & 0o777 : 0o600;
  let backupPath: string | null = null;
  if (existed) {
    const stamp = (opts.now ?? new Date()).toISOString().replace(/[:.]/g, '-');
    backupPath = `${abs}.bak-${stamp}`;
    let n = 1;
    while (fs.existsSync(backupPath)) {
      backupPath = `${abs}.bak-${stamp}-${n}`;
      n += 1;
    }
    fs.copyFileSync(abs, backupPath);
    fs.chmodSync(backupPath, targetMode);
  }
  const tmp = `${abs}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, afterText, { encoding: 'utf8', mode: targetMode });
  fs.chmodSync(tmp, targetMode);
  fs.renameSync(tmp, abs);
  return { settingsPath: abs, changed, applied: true, backupPath, beforeText: beforeRaw, afterText, diff };
}

/** Minimal line-based unified diff (no external dependency). */
export function unifiedDiff(
  a: string[],
  b: string[],
  fileA: string,
  fileB: string,
  context = 3,
): string {
  const n = a.length;
  const m = b.length;
  // LCS table (settings files are small; fine for CLI use).
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  type Op = { kind: ' ' | '-' | '+'; text: string; ai: number; bj: number };
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ kind: ' ', text: a[i], ai: i, bj: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ kind: '-', text: a[i], ai: i, bj: j });
      i++;
    } else {
      ops.push({ kind: '+', text: b[j], ai: i, bj: j });
      j++;
    }
  }
  while (i < n) {
    ops.push({ kind: '-', text: a[i], ai: i, bj: j });
    i++;
  }
  while (j < m) {
    ops.push({ kind: '+', text: b[j], ai: i, bj: j });
    j++;
  }
  // Group changes with surrounding context.
  const changeIdx = ops.map((o, k) => (o.kind !== ' ' ? k : -1)).filter((k) => k >= 0);
  if (changeIdx.length === 0) return '';
  const hunks: Array<[number, number]> = [];
  let start = Math.max(0, changeIdx[0] - context);
  let end = Math.min(ops.length - 1, changeIdx[0] + context);
  for (let k = 1; k < changeIdx.length; k++) {
    const nextStart = Math.max(0, changeIdx[k] - context);
    const nextEnd = Math.min(ops.length - 1, changeIdx[k] + context);
    if (nextStart <= end + 1) {
      end = Math.max(end, nextEnd);
    } else {
      hunks.push([start, end]);
      start = nextStart;
      end = nextEnd;
    }
  }
  hunks.push([start, end]);
  const out: string[] = [`--- ${fileA}`, `+++ ${fileB}`];
  for (const [hs, he] of hunks) {
    const slice = ops.slice(hs, he + 1);
    const aStart = slice.find((o) => o.kind !== '+')?.ai ?? slice[0].ai;
    const bStart = slice.find((o) => o.kind !== '-')?.bj ?? slice[0].bj;
    const aCount = slice.filter((o) => o.kind !== '+').length;
    const bCount = slice.filter((o) => o.kind !== '-').length;
    out.push(`@@ -${aStart + 1},${aCount} +${bStart + 1},${bCount} @@`);
    for (const o of slice) out.push(`${o.kind}${o.text}`);
  }
  return out.join('\n') + '\n';
}
