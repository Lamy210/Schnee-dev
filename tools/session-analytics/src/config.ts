import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SUBDIR = path.join('.local', 'share', 'schnee-dev', 'session-analytics');
export const DEFAULT_DB_NAME = 'events.sqlite';

export interface AnalyticsConfig {
  disabled: boolean;
  excludedRepos: string[];
}

export function homeDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.HOME && env.HOME.trim() ? env.HOME : os.homedir();
}

export function defaultDbPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(homeDir(env), DEFAULT_SUBDIR, DEFAULT_DB_NAME);
}

export function resolveDbPath(explicit?: string, env: NodeJS.ProcessEnv = process.env): string {
  if (explicit !== undefined) {
    if (!explicit.trim()) throw new Error('DB path must be a non-empty string');
    return path.resolve(explicit);
  }
  if (env.SCHNEE_ANALYTICS_DB && env.SCHNEE_ANALYTICS_DB.trim()) {
    return path.resolve(env.SCHNEE_ANALYTICS_DB);
  }
  return defaultDbPath(env);
}

export function dataDirFor(dbPath: string): string {
  return path.dirname(path.resolve(dbPath));
}

export function configPathFor(dbPath: string): string {
  return path.join(dataDirFor(dbPath), 'config.json');
}

export function loadConfig(dbPath: string): AnalyticsConfig {
  const cfgPath = configPathFor(dbPath);
  let disabled = false;
  let excludedRepos: string[] = [];
  try {
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        disabled = parsed.disabled === true;
        if (Array.isArray(parsed.excludedRepos)) {
          excludedRepos = parsed.excludedRepos.filter(
            (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0,
          );
        }
      }
    }
  } catch {
    // Broken config is treated as default (enabled) but never crashes the recorder.
  }
  return { disabled, excludedRepos };
}

export function isDisabled(dbPath: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = env.SCHNEE_ANALYTICS_DISABLED;
  if (flag && ['1', 'true', 'yes', 'on'].includes(flag.toLowerCase())) return true;
  return loadConfig(dbPath).disabled;
}

function normalizeForMatch(p: string): string {
  return path.resolve(p).replace(/\/+$/, '');
}

/**
 * Match a working directory or repo label against excluded entries.
 * Absolute / ~ paths match by path prefix; plain names match the repo basename.
 */
export function isRepoExcluded(
  cwdOrRepo: string | undefined,
  excludedRepos: string[],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!cwdOrRepo || excludedRepos.length === 0) return false;
  const raw = cwdOrRepo.trim();
  if (!raw) return false;
  const expanded = raw.startsWith('~') ? path.join(homeDir(env), raw.slice(1)) : raw;
  const isAbs = path.isAbsolute(expanded);
  const cwdNorm = isAbs ? normalizeForMatch(expanded) : null;
  const base = isAbs ? path.basename(cwdNorm as string) : path.basename(raw);
  for (const entry of excludedRepos) {
    const eRaw = entry.trim();
    if (!eRaw) continue;
    const eExp = eRaw.startsWith('~') ? path.join(homeDir(env), eRaw.slice(1)) : eRaw;
    if (path.isAbsolute(eExp)) {
      if (cwdNorm) {
        const eNorm = normalizeForMatch(eExp);
        if (cwdNorm === eNorm || cwdNorm.startsWith(eNorm + path.sep)) return true;
      }
      continue;
    }
    // Plain name or relative entry: compare basename or relative path suffix.
    const eNorm = eRaw.replace(/\/+$/, '');
    if (base === eNorm || raw === eNorm || raw.endsWith('/' + eNorm)) return true;
  }
  return false;
}
