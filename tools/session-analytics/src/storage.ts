import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  SCHEMA_VERSION,
  eventFromRow,
  eventToJsonLine,
  redactString,
  validateEvent,
  type SessionEvent,
} from './contract.ts';
import { isRepoExcluded, loadConfig } from './config.ts';

export interface IngestStats {
  inserted: number;
  duplicates: number;
  badLines: number;
  quarantined: number;
  excluded: number;
  linesProcessed: number;
  consumedBytes: number;
  offset: number;
  partialTrailing: boolean;
}

export interface SyncStateRow {
  source_path: string;
  inode: number | null;
  size: number;
  offset: number;
  updated_at: string;
  lines_total: number;
  lines_inserted: number;
  lines_duplicate: number;
  lines_bad: number;
  lines_quarantined: number;
}

export interface StoredEventRow {
  event: SessionEvent;
  source: string;
  ingested_at: string;
}

const MAX_QUARANTINE_RAW = 1000;

export class Store {
  dbPath: string;
  db: DatabaseSync;
  excludedRepos: string[];

  constructor(dbPath: string) {
    this.dbPath = path.resolve(dbPath);
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });
    this.excludedRepos = loadConfig(this.dbPath).excludedRepos;
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec(
      'PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON;',
    );
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS events (
        event_id TEXT PRIMARY KEY,
        schema_version INTEGER NOT NULL,
        ts TEXT NOT NULL,
        session_id TEXT NOT NULL,
        task_id TEXT,
        turn_id TEXT,
        cli TEXT NOT NULL,
        cli_version TEXT NOT NULL,
        repo TEXT,
        branch TEXT,
        commit_sha TEXT,
        type TEXT NOT NULL,
        tool TEXT,
        skill TEXT,
        result TEXT,
        duration_ms REAL,
        error_class TEXT,
        evidence_ref TEXT,
        confidence TEXT NOT NULL,
        agent_id TEXT,
        agent_type TEXT,
        tokens INTEGER,
        cost_usd REAL,
        source TEXT NOT NULL,
        ingested_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_session_ts ON events(session_id, ts);
      CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
      CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
      CREATE TABLE IF NOT EXISTS quarantine (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        received_at TEXT NOT NULL,
        source TEXT NOT NULL,
        reason TEXT NOT NULL,
        schema_version TEXT,
        raw TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sync_state (
        source_path TEXT PRIMARY KEY,
        inode INTEGER,
        size INTEGER NOT NULL DEFAULT 0,
        offset INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        lines_total INTEGER NOT NULL DEFAULT 0,
        lines_inserted INTEGER NOT NULL DEFAULT 0,
        lines_duplicate INTEGER NOT NULL DEFAULT 0,
        lines_bad INTEGER NOT NULL DEFAULT 0,
        lines_quarantined INTEGER NOT NULL DEFAULT 0
      );
    `);
    this.db
      .prepare('INSERT OR IGNORE INTO meta(key, value) VALUES (?, ?)')
      .run('schema_version', String(SCHEMA_VERSION));
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // ignore double-close
    }
  }

  insertEvent(ev: SessionEvent, source: string, now = new Date().toISOString()): 'inserted' | 'duplicate' {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO events (
        event_id, schema_version, ts, session_id, task_id, turn_id, cli, cli_version,
        repo, branch, commit_sha, type, tool, skill, result, duration_ms, error_class,
        evidence_ref, confidence, agent_id, agent_type, tokens, cost_usd, source, ingested_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `);
    const res = stmt.run(
      ev.eventId,
      ev.schemaVersion,
      ev.ts,
      ev.sessionId,
      ev.taskId ?? null,
      ev.turnId ?? null,
      ev.cli,
      ev.cliVersion,
      ev.repo ?? null,
      ev.branch ?? null,
      ev.commit ?? null,
      ev.type,
      ev.tool ?? null,
      ev.skill ?? null,
      ev.result ?? null,
      ev.durationMs ?? null,
      ev.errorClass ?? null,
      ev.evidenceRef ?? null,
      ev.confidence,
      ev.agentId ?? null,
      ev.agentType ?? null,
      ev.tokens ?? null,
      ev.costUsd ?? null,
      source,
      now,
    );
    return Number(res.changes) === 1 ? 'inserted' : 'duplicate';
  }

  quarantine(source: string, reason: string, rawLine: string, schemaVersion?: unknown): void {
    // Never retain arbitrary payload content (prompt/tool_input/content) in quarantine.
    // Keep only a bounded, redacted summary of allowlisted metadata fields for debugging.
    let summary = '[unparseable]';
    try {
      const parsed = JSON.parse(rawLine);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const r = parsed as Record<string, unknown>;
        const keep: Record<string, unknown> = {};
        for (const key of ['schemaVersion', 'eventId', 'ts', 'sessionId', 'cli', 'type', 'tool', 'skill']) {
          const v = r[key];
          if (typeof v === 'string' || typeof v === 'number') {
            keep[key] = typeof v === 'string' ? redactString(v, 128) : v;
          }
        }
        summary = redactString(JSON.stringify(keep), MAX_QUARANTINE_RAW);
      }
    } catch {
      summary = redactString(rawLine, MAX_QUARANTINE_RAW);
    }
    const raw = summary;
    const schema =
      schemaVersion === undefined || schemaVersion === null
        ? null
        : redactString(String(schemaVersion), 64);
    const safeReason = redactString(reason, 200);
    // Replaying the same quarantined input should not duplicate rows.
    const existing = this.db
      .prepare('SELECT 1 AS x FROM quarantine WHERE source = ? AND reason = ? AND raw = ? LIMIT 1')
      .get(source, safeReason, raw) as { x: number } | undefined;
    if (existing) return;
    this.db
      .prepare('INSERT INTO quarantine(received_at, source, reason, schema_version, raw) VALUES (?,?,?,?,?)')
      .run(new Date().toISOString(), source, safeReason, schema, raw);
  }

  processLine(line: string, source: string): 'inserted' | 'duplicate' | 'bad' | 'quarantined' | 'excluded' {
    const trimmed = line.trim();
    if (!trimmed) return 'bad';
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return 'bad';
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const sv = (parsed as Record<string, unknown>).schemaVersion;
      if (sv !== SCHEMA_VERSION) {
        this.quarantine(source, `unsupported_schema_version:${String(sv)}`, trimmed, sv);
        return 'quarantined';
      }
    }
    const res = validateEvent(parsed);
    if (!res.ok) {
      const sv =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>).schemaVersion
          : undefined;
      this.quarantine(source, res.reason, trimmed, sv);
      return 'quarantined';
    }
    if (res.event.repo && isRepoExcluded(res.event.repo, this.excludedRepos)) {
      return 'excluded';
    }
    return this.insertEvent(res.event, source);
  }

  ingestLines(lines: string[], source: string, initial?: Partial<IngestStats>): IngestStats {
    const stats: IngestStats = {
      inserted: 0,
      duplicates: 0,
      badLines: 0,
      quarantined: 0,
      excluded: 0,
      linesProcessed: 0,
      consumedBytes: 0,
      offset: 0,
      partialTrailing: false,
      ...(initial ?? {}),
    };
    for (const line of lines) {
      stats.linesProcessed += 1;
      const r = this.processLine(line, source);
      if (r === 'inserted') stats.inserted += 1;
      else if (r === 'duplicate') stats.duplicates += 1;
      else if (r === 'quarantined') stats.quarantined += 1;
      else if (r === 'excluded') stats.excluded += 1;
      else stats.badLines += 1;
    }
    return stats;
  }

  getSyncState(sourcePath: string): SyncStateRow | null {
    const row = this.db
      .prepare('SELECT * FROM sync_state WHERE source_path = ?')
      .get(sourcePath) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      source_path: String(row.source_path),
      inode: row.inode === null ? null : Number(row.inode),
      size: Number(row.size),
      offset: Number(row.offset),
      updated_at: String(row.updated_at),
      lines_total: Number(row.lines_total),
      lines_inserted: Number(row.lines_inserted),
      lines_duplicate: Number(row.lines_duplicate),
      lines_bad: Number(row.lines_bad),
      lines_quarantined: Number(row.lines_quarantined),
    };
  }

  saveSyncState(state: SyncStateRow): void {
    this.db
      .prepare(
        `INSERT INTO sync_state (
          source_path, inode, size, offset, updated_at,
          lines_total, lines_inserted, lines_duplicate, lines_bad, lines_quarantined
        ) VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(source_path) DO UPDATE SET
          inode=excluded.inode, size=excluded.size, offset=excluded.offset, updated_at=excluded.updated_at,
          lines_total=excluded.lines_total, lines_inserted=excluded.lines_inserted,
          lines_duplicate=excluded.lines_duplicate, lines_bad=excluded.lines_bad,
          lines_quarantined=excluded.lines_quarantined`,
      )
      .run(
        state.source_path,
        state.inode,
        state.size,
        state.offset,
        state.updated_at,
        state.lines_total,
        state.lines_inserted,
        state.lines_duplicate,
        state.lines_bad,
        state.lines_quarantined,
      );
  }

  listEvents(opts: { sessionId?: string; all?: boolean } = {}): SessionEvent[] {
    let rows: Record<string, unknown>[];
    if (opts.sessionId) {
      rows = this.db
        .prepare('SELECT * FROM events WHERE session_id = ? ORDER BY ts ASC, event_id ASC')
        .all(opts.sessionId) as Record<string, unknown>[];
    } else {
      rows = this.db.prepare('SELECT * FROM events ORDER BY ts ASC, event_id ASC').all() as Record<
        string,
        unknown
      >[];
    }
    return rows.map((r) => eventFromRow(r));
  }

  listSessions(): Array<{ sessionId: string; count: number; firstTs: string; lastTs: string }> {
    const rows = this.db
      .prepare(
        `SELECT session_id, COUNT(*) AS count, MIN(ts) AS first_ts, MAX(ts) AS last_ts
         FROM events GROUP BY session_id ORDER BY last_ts DESC, session_id ASC`,
      )
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      sessionId: String(r.session_id),
      count: Number(r.count),
      firstTs: String(r.first_ts),
      lastTs: String(r.last_ts),
    }));
  }

  latestSessionId(): string | null {
    const row = this.db
      .prepare('SELECT session_id FROM events ORDER BY ts DESC, event_id DESC LIMIT 1')
      .get() as Record<string, unknown> | undefined;
    return row ? String(row.session_id) : null;
  }

  private scrubFreedPages(): void {
    // secure_delete overwrites deleted cells; VACUUM + TRUNCATE checkpoint remove
    // deleted content from the main file and WAL so purge does not leave markers behind.
    try {
      this.db.exec('VACUUM;');
    } catch {
      // If VACUUM is unavailable, secure_delete + checkpoint below still scrubs active pages.
    }
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Best effort; never make purge fail because of checkpoint.
    }
  }

  purge(opts: { all?: boolean; before?: string; sessionId?: string }): number {
    if (opts.all) {
      const res = this.db.prepare('DELETE FROM events').run();
      this.db.prepare('DELETE FROM quarantine').run();
      this.db.prepare('DELETE FROM sync_state').run();
      this.scrubFreedPages();
      return Number(res.changes);
    }
    const clauses: string[] = [];
    const params: string[] = [];
    if (opts.before) {
      clauses.push('ts < ?');
      params.push(opts.before);
    }
    if (opts.sessionId) {
      clauses.push('session_id = ?');
      params.push(opts.sessionId);
    }
    if (clauses.length === 0) return 0;
    const res = this.db.prepare(`DELETE FROM events WHERE ${clauses.join(' AND ')}`).run(...params);
    if (Number(res.changes) > 0) this.scrubFreedPages();
    return Number(res.changes);
  }

  exportJsonl(): { lines: string[]; count: number } {
    const events = this.listEvents();
    return { lines: events.map(eventToJsonLine), count: events.length };
  }

  counts(): {
    events: number;
    sessions: number;
    quarantine: number;
    syncSources: number;
    firstTs: string | null;
    lastTs: string | null;
  } {
    const ev = this.db
      .prepare('SELECT COUNT(*) AS c, COUNT(DISTINCT session_id) AS s, MIN(ts) AS f, MAX(ts) AS l FROM events')
      .get() as Record<string, unknown>;
    const q = this.db.prepare('SELECT COUNT(*) AS c FROM quarantine').get() as Record<string, unknown>;
    const sy = this.db.prepare('SELECT COUNT(*) AS c FROM sync_state').get() as Record<string, unknown>;
    return {
      events: Number(ev.c),
      sessions: Number(ev.s),
      quarantine: Number(q.c),
      syncSources: Number(sy.c),
      firstTs: ev.f ? String(ev.f) : null,
      lastTs: ev.l ? String(ev.l) : null,
    };
  }

  quarantineRows(limit = 20): Array<{ id: number; received_at: string; source: string; reason: string; schema_version: string | null }> {
    const rows = this.db
      .prepare('SELECT id, received_at, source, reason, schema_version FROM quarantine ORDER BY id DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: Number(r.id),
      received_at: String(r.received_at),
      source: String(r.source),
      reason: String(r.reason),
      schema_version: r.schema_version === null ? null : String(r.schema_version),
    }));
  }

  syncStates(): SyncStateRow[] {
    const rows = this.db.prepare('SELECT * FROM sync_state ORDER BY updated_at DESC').all() as Record<
      string,
      unknown
    >[];
    return rows.map((r) => ({
      source_path: String(r.source_path),
      inode: r.inode === null ? null : Number(r.inode),
      size: Number(r.size),
      offset: Number(r.offset),
      updated_at: String(r.updated_at),
      lines_total: Number(r.lines_total),
      lines_inserted: Number(r.lines_inserted),
      lines_duplicate: Number(r.lines_duplicate),
      lines_bad: Number(r.lines_bad),
      lines_quarantined: Number(r.lines_quarantined),
    }));
  }
}

/**
 * Ingest a complete JSONL text (stdin / spool). Last line without newline is still parsed.
 * Blank lines are counted as badLines, consistent with file ingest (a trailing final
 * newline terminates the last line and does not itself create an extra blank line).
 */
export function ingestText(store: Store, text: string, source: string): IngestStats {
  const parts = text.split('\n');
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  return store.ingestLines(parts, source);
}

/**
 * Incremental file ingest with offset persistence.
 * A trailing incomplete line (no newline at EOF) is skipped and counted, and the
 * stored offset stays before it so a later ingest picks up the completed line.
 */
export function ingestFile(store: Store, filePath: string, sourceLabel?: string): IngestStats {
  const abs = path.resolve(filePath);
  const stat = fs.statSync(abs);
  const source = sourceLabel ?? abs;
  const prev = store.getSyncState(abs);
  const inode = Number(stat.ino);
  let startOffset = 0;
  let base = { total: 0, inserted: 0, duplicate: 0, bad: 0, quarantined: 0 };
  if (prev && prev.inode === inode && stat.size >= prev.offset) {
    startOffset = prev.offset;
    base = {
      total: prev.lines_total,
      inserted: prev.lines_inserted,
      duplicate: prev.lines_duplicate,
      bad: prev.lines_bad,
      quarantined: prev.lines_quarantined,
    };
  }
  const remaining = stat.size - startOffset;
  let consumedBytes = 0;
  const stats: IngestStats = {
    inserted: 0,
    duplicates: 0,
    badLines: 0,
    quarantined: 0,
    excluded: 0,
    linesProcessed: 0,
    consumedBytes: 0,
    offset: startOffset,
    partialTrailing: false,
  };
  if (remaining > 0) {
    const fd = fs.openSync(abs, 'r');
    try {
      const buf = Buffer.alloc(remaining);
      let read = 0;
      while (read < remaining) {
        const n = fs.readSync(fd, buf, read, remaining - read, startOffset + read);
        if (n <= 0) break;
        read += n;
      }
      const slice = buf.subarray(0, read);
      const lastNl = slice.lastIndexOf(0x0a);
      const completeLen = lastNl + 1;
      if (completeLen > 0) {
        const text = slice.subarray(0, completeLen).toString('utf8');
        const lines = text.split('\n').slice(0, -1);
        for (const line of lines) {
          stats.linesProcessed += 1;
          const r = store.processLine(line, source);
          if (r === 'inserted') stats.inserted += 1;
          else if (r === 'duplicate') stats.duplicates += 1;
          else if (r === 'quarantined') stats.quarantined += 1;
          else if (r === 'excluded') stats.excluded += 1;
          else stats.badLines += 1;
        }
        consumedBytes = completeLen;
      }
      if (read > completeLen) {
        // Partial trailing line: count it as bad but keep offset before it.
        stats.partialTrailing = true;
        stats.badLines += 1;
        stats.linesProcessed += 1;
      }
      stats.consumedBytes = consumedBytes;
      stats.offset = startOffset + consumedBytes;
    } finally {
      fs.closeSync(fd);
    }
  }
  const now = new Date().toISOString();
  // A trailing partial line is transient: it is counted in this run's stats but not
  // added to cumulative sync_state counters, because it will be retried after resume.
  const transientPartial = stats.partialTrailing ? 1 : 0;
  store.saveSyncState({
    source_path: abs,
    inode,
    size: stat.size,
    offset: stats.offset,
    updated_at: now,
    lines_total: base.total + stats.linesProcessed - transientPartial,
    lines_inserted: base.inserted + stats.inserted,
    lines_duplicate: base.duplicate + stats.duplicates,
    lines_bad: base.bad + stats.badLines - transientPartial,
    lines_quarantined: base.quarantined + stats.quarantined,
  });
  return stats;
}

export function exportJsonlText(store: Store): string {
  const { lines } = store.exportJsonl();
  return lines.length > 0 ? lines.join('\n') + '\n' : '';
}
