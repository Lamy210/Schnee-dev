#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dataDirFor,
  isDisabled,
  loadConfig,
  resolveDbPath,
} from '../src/config.ts';
import { Store, exportJsonlText, ingestFile, ingestText } from '../src/storage.ts';
import { SPOOL_FILE, ERROR_LOG_FILE } from '../src/recorder.ts';
import { buildReport, renderMarkdown, reportToJson } from '../src/report.ts';
import {
  INSTALLED_EVENTS,
  HOOK_TAG,
  applySettingsFile,
  buildHookCommand,
  installHooksIntoSettings,
  readSettingsFile,
  recorderScriptPath,
  resolveSettingsPath,
  uninstallHooksFromSettings,
} from '../src/hooks.ts';

const HELP = `schnee session-analytics — ローカル優先のセッション時間分析

使い方:
  session_analytics.sh help
  session_analytics.sh ingest <file|-> [--db <path>]
  session_analytics.sh report [--session [<id>] | --all] [--format md|json] [--db <path>]
  session_analytics.sh doctor [--db <path>] [--settings <path>]
  session_analytics.sh install-hooks [--settings <path>] [--apply]
  session_analytics.sh uninstall-hooks [--settings <path>] [--apply]
  session_analytics.sh purge [--before <ISO8601>] [--session <id>] [--all] [--db <path>]
  session_analytics.sh export [--db <path>] [--out <file>]

方針:
  - 既定 DB: $HOME/.local/share/schnee-dev/session-analytics/events.sqlite
    上書き: --db / 環境変数 SCHNEE_ANALYTICS_DB
  - 保存するのは契約 v1 のメタデータのみ。プロンプト本文・ツール入力引数・ファイル内容は保存しない。
  - ネットワーク送信はしない。install-hooks は既定で dry-run（差分表示のみ）。--apply でバックアップ後に適用。
  - 収集の無効化: 環境変数 SCHNEE_ANALYTICS_DISABLED=1 または data dir の config.json の disabled:true。
  - リポジトリ除外: config.json の excludedRepos にパスまたはリポジトリ名を列挙。

終了コード: 0 成功 / 1 エラー（不正引数、ファイル不在、設定 JSON 不正、対象セッションなし等）
`;

interface ParsedArgs {
  positional: string[];
  flags: Map<string, string | true>;
}

const VALUE_FLAGS = new Set([
  'db',
  'format',
  'settings',
  'before',
  'session',
  'out',
]);

function parseArgs(argv: string[], command: string): ParsedArgs {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 2) {
        const name = a.slice(2, eq);
        const val = a.slice(eq + 1);
        if (VALUE_FLAGS.has(name)) {
          if (val.trim() === '') {
            throw new Error(`--${name} には空でない値が必要です`);
          }
          flags.set(name, val);
        } else {
          flags.set(name, val);
        }
        continue;
      }
      const name = a.slice(2);
      if (VALUE_FLAGS.has(name)) {
        const next = argv[i + 1];
        const hasValue = next !== undefined && !next.startsWith('--');
        if (!hasValue) {
          // Only the documented `report --session` (no value = latest) exception is allowed.
          if (name === 'session' && command === 'report') {
            flags.set(name, true);
            continue;
          }
          throw new Error(`--${name} には値が必要です`);
        }
        if (next.trim() === '') {
          throw new Error(`--${name} には空でない値が必要です`);
        }
        flags.set(name, next);
        i += 1;
      } else {
        flags.set(name, true);
      }
    } else if (a === '-h') {
      flags.set('help', true);
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function getStr(p: ParsedArgs, name: string): string | undefined {
  const v = p.flags.get(name);
  return typeof v === 'string' ? v : undefined;
}

function die(msg: string): never {
  const err = new Error(msg);
  (err as Error & { exitCode?: number }).exitCode = 1;
  throw err;
}

function cmdHelp(): number {
  process.stdout.write(HELP);
  return 0;
}

function cmdIngest(p: ParsedArgs): number {
  const input = p.positional[0];
  if (!input) die('ingest: <file|-> を指定してください');
  const dbPath = resolveDbPath(getStr(p, 'db'));
  if (isDisabled(dbPath)) {
    process.stdout.write('収集は無効化されています（SCHNEE_ANALYTICS_DISABLED / config.json）。ingest をスキップしました。\n');
    return 0;
  }
  let stats;
  if (input === '-') {
    const text = fs.readFileSync(0, 'utf8');
    const store = new Store(dbPath);
    try {
      stats = ingestText(store, text, 'stdin');
    } finally {
      store.close();
    }
  } else {
    if (!fs.existsSync(input)) die(`ingest: ファイルが存在しません: ${input}`);
    const store = new Store(dbPath);
    try {
      stats = ingestFile(store, input);
    } finally {
      store.close();
    }
  }
  process.stdout.write(
    `ingest: inserted=${stats.inserted} duplicates=${stats.duplicates} badLines=${stats.badLines} quarantined=${stats.quarantined} excluded=${stats.excluded} lines=${stats.linesProcessed} offset=${stats.offset}${stats.partialTrailing ? ' partialTrailing=skipped' : ''}\n`,
  );
  return 0;
}

function cmdReport(p: ParsedArgs): number {
  const dbPath = resolveDbPath(getStr(p, 'db'));
  const format = getStr(p, 'format') ?? 'md';
  if (format !== 'md' && format !== 'json') die('report: --format は md または json を指定してください');
  if (!fs.existsSync(dbPath)) die(`report: データベースが存在しません: ${dbPath}`);
  const store = new Store(dbPath);
  try {
    const all = p.flags.has('all');
    const sessionFlag = p.flags.get('session');
    let scope: 'session' | 'all' = all ? 'all' : 'session';
    let sessionId: string | null = null;
    if (!all) {
      if (typeof sessionFlag === 'string' && sessionFlag.trim()) {
        sessionId = sessionFlag.trim();
      } else {
        sessionId = store.latestSessionId();
        if (!sessionId) die('report: イベントがありません');
      }
      const sessions = store.listSessions().map((s) => s.sessionId);
      if (!sessions.includes(sessionId)) {
        die(`report: セッションが見つかりません: ${sessionId}（既存: ${sessions.join(', ') || 'なし'}）`);
      }
    }
    const events = all ? store.listEvents() : store.listEvents({ sessionId: sessionId as string });
    if (events.length === 0) die('report: 対象イベントがありません');
    const report = buildReport(events, { scope, sessionId: scope === 'session' ? sessionId : null });
    if (format === 'json') process.stdout.write(reportToJson(report));
    else process.stdout.write(renderMarkdown(report));
  } finally {
    store.close();
  }
  return 0;
}

function countLinesIfExists(filePath: string): number {
  try {
    if (!fs.existsSync(filePath)) return 0;
    const text = fs.readFileSync(filePath, 'utf8');
    if (!text) return 0;
    return text.split('\n').filter((l) => l.length > 0).length;
  } catch {
    return 0;
  }
}

function cmdDoctor(p: ParsedArgs): number {
  const dbPath = resolveDbPath(getStr(p, 'db'));
  const dataDir = dataDirFor(dbPath);
  const cfg = loadConfig(dbPath);
  const disabledEnv = isDisabled(dbPath) && !cfg.disabled;
  const envDb = p.flags.has('db') ? '--db' : process.env.SCHNEE_ANALYTICS_DB ? 'SCHNEE_ANALYTICS_DB' : '既定';
  const lines: string[] = [];
  lines.push('session-analytics doctor');
  lines.push(`- node: ${process.version}`);
  lines.push(`- db: ${dbPath}（解決元: ${envDb}）`);
  lines.push(`- db exists: ${fs.existsSync(dbPath) ? 'yes' : 'no'}`);
  lines.push(`- disabled: ${isDisabled(dbPath) ? 'yes' : 'no'}${cfg.disabled ? '（config.json disabled=true）' : ''}${disabledEnv ? '（環境変数 SCHNEE_ANALYTICS_DISABLED）' : ''}`);
  lines.push(`- excludedRepos: ${cfg.excludedRepos.length > 0 ? cfg.excludedRepos.join(', ') : 'なし'}`);
  lines.push(`- recorder script: ${recorderScriptPath()}（${fs.existsSync(recorderScriptPath()) ? 'あり' : 'なし'}）`);
  lines.push(`- errors.log: ${countLinesIfExists(path.join(dataDir, ERROR_LOG_FILE))} 行`);
  lines.push(`- spool (${SPOOL_FILE}): ${fs.existsSync(path.join(dataDir, SPOOL_FILE)) ? `${fs.statSync(path.join(dataDir, SPOOL_FILE)).size} bytes` : 'なし'}`);

  const settingsPath = resolveSettingsPath(getStr(p, 'settings'));
  const st = readSettingsFile(settingsPath);
  lines.push(`- settings: ${settingsPath}（${st.exists ? 'あり' : 'なし'}）`);
  if (st.exists) {
    lines.push(`- settings valid JSON: ${st.validJson ? 'yes' : `no (${st.error})`}`);
    if (st.validJson) {
      lines.push(`- hooks 導入済みイベント（${st.installedEvents.length}）: ${st.installedEvents.length > 0 ? st.installedEvents.join(', ') : 'なし'}`);
      const missing = INSTALLED_EVENTS.filter((e) => !st.installedEvents.includes(e));
      lines.push(`- hooks 未導入イベント: ${missing.length > 0 ? missing.join(', ') : 'なし'}`);
      if (st.ownHandlerCount > 0) {
        const desired = buildHookCommand();
        const stale = st.commands.filter((c) => c !== desired);
        if (stale.length > 0 || st.ownHandlerCount !== INSTALLED_EVENTS.length) {
          lines.push(`- hooks 状態: 要確認（own handlers=${st.ownHandlerCount}, 期待=${INSTALLED_EVENTS.length}${stale.length > 0 ? ', コマンド差異あり' : ''}）。install-hooks --apply で更新できます。`);
        } else {
          lines.push('- hooks 状態: 導入済み（コマンド一致）');
        }
      }
      if (disabledEnv || cfg.disabled) {
        lines.push('- 警告: 収集が無効化されています。hooks を導入しても recorder は記録しません。');
      }
    }
  }

  if (fs.existsSync(dbPath)) {
    const store = new Store(dbPath);
    try {
      const c = store.counts();
      lines.push(`- events: ${c.events}（sessions=${c.sessions}, first=${c.firstTs ?? 'なし'}, last=${c.lastTs ?? 'なし'}）`);
      lines.push(`- quarantine: ${c.quarantine} 件`);
      for (const q of store.quarantineRows(5)) {
        lines.push(`  - #${q.id} ${q.received_at} reason=${q.reason} schema=${q.schema_version ?? '不明'}`);
      }
      lines.push(`- sync_state: ${c.syncSources} 件`);
      for (const s of store.syncStates().slice(0, 5)) {
        lines.push(`  - ${s.source_path}: offset=${s.offset}/${s.size} inserted=${s.lines_inserted} duplicate=${s.lines_duplicate} bad=${s.lines_bad} quarantined=${s.lines_quarantined}`);
      }
    } finally {
      store.close();
    }
  } else {
    lines.push('- events: 0（DB 未作成）');
  }
  lines.push(`- hook tag: ${HOOK_TAG}`);
  process.stdout.write(lines.join('\n') + '\n');
  return 0;
}

function loadSettingsForEdit(settingsPath: string): { raw: string | null; settings: Record<string, unknown> } {
  if (!fs.existsSync(settingsPath)) return { raw: null, settings: {} };
  const raw = fs.readFileSync(settingsPath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    die(`設定ファイルが不正な JSON です: ${settingsPath}（${err instanceof Error ? err.message : String(err)}）`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    die(`設定ファイルは JSON オブジェクトである必要があります: ${settingsPath}`);
  }
  return { raw, settings: parsed as Record<string, unknown> };
}

function cmdInstallHooks(p: ParsedArgs): number {
  const settingsPath = resolveSettingsPath(getStr(p, 'settings'));
  const apply = p.flags.has('apply');
  const { raw, settings } = loadSettingsForEdit(settingsPath);
  let result;
  try {
    result = installHooksIntoSettings(settings, recorderScriptPath());
  } catch (err) {
    die(`install-hooks: ${err instanceof Error ? err.message : String(err)}`);
  }
  const semanticallySame = raw !== null && JSON.stringify(settings) === JSON.stringify(result.next);
  if (semanticallySame) {
    process.stdout.write(`settings: ${path.resolve(settingsPath)}\n`);
    process.stdout.write('install-hooks: 変更なし（既に導入済み・冪等）\n');
    return 0;
  }
  const out = applySettingsFile(settingsPath, result.next, raw, { apply });
  process.stdout.write(`settings: ${out.settingsPath}\n`);
  if (!out.changed) {
    process.stdout.write('install-hooks: 変更なし（既に導入済み・冪等）\n');
    return 0;
  }
  process.stdout.write(`install-hooks: 追加=${result.addedEvents.length} 更新=${result.updatedEvents.length}（${result.changedEvents.join(', ')}）\n`);
  process.stdout.write(out.diff);
  if (out.applied) {
    process.stdout.write(`適用しました（--apply）。\n`);
    if (out.backupPath) process.stdout.write(`バックアップ: ${out.backupPath}\n`);
  } else {
    process.stdout.write('dry-run（ファイルは変更していません）。適用するには --apply を付けてください。\n');
  }
  return 0;
}

function cmdUninstallHooks(p: ParsedArgs): number {
  const settingsPath = resolveSettingsPath(getStr(p, 'settings'));
  const apply = p.flags.has('apply');
  if (!fs.existsSync(settingsPath)) {
    process.stdout.write(`settings: ${path.resolve(settingsPath)}\n`);
    process.stdout.write('uninstall-hooks: 変更なし（設定ファイルがありません。このツールの hooks は未導入）\n');
    return 0;
  }
  const { raw, settings } = loadSettingsForEdit(settingsPath);
  let result;
  try {
    result = uninstallHooksFromSettings(settings);
  } catch (err) {
    die(`uninstall-hooks: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (result.removedHandlers === 0) {
    process.stdout.write(`settings: ${path.resolve(settingsPath)}\n`);
    process.stdout.write('uninstall-hooks: 変更なし（このツールの hooks は未導入）\n');
    return 0;
  }
  const semanticallySame = raw !== null && JSON.stringify(settings) === JSON.stringify(result.next);
  if (semanticallySame) {
    process.stdout.write(`settings: ${path.resolve(settingsPath)}\n`);
    process.stdout.write('uninstall-hooks: 変更なし（このツールの hooks は未導入）\n');
    return 0;
  }
  const out = applySettingsFile(settingsPath, result.next, raw, { apply });
  process.stdout.write(`settings: ${out.settingsPath}\n`);
  if (!out.changed) {
    process.stdout.write('uninstall-hooks: 変更なし（このツールの hooks は未導入）\n');
    return 0;
  }
  process.stdout.write(`uninstall-hooks: 削除 handler=${result.removedHandlers} イベント=${result.changedEvents.join(', ')}\n`);
  process.stdout.write(out.diff);
  if (out.applied) {
    process.stdout.write('適用しました（--apply）。\n');
    if (out.backupPath) process.stdout.write(`バックアップ: ${out.backupPath}\n`);
  } else {
    process.stdout.write('dry-run（ファイルは変更していません）。適用するには --apply を付けてください。\n');
  }
  return 0;
}

function cmdPurge(p: ParsedArgs): number {
  const dbPath = resolveDbPath(getStr(p, 'db'));
  const all = p.flags.has('all');
  const beforeRaw = getStr(p, 'before');
  const session = getStr(p, 'session');
  if (!all && !beforeRaw && !session) {
    die('purge: --before <ISO8601> / --session <id> / --all のいずれかを指定してください');
  }
  let before: string | undefined;
  if (beforeRaw) {
    const d = new Date(beforeRaw);
    if (Number.isNaN(d.getTime())) die(`purge: --before が ISO8601 として解釈できません: ${beforeRaw}`);
    before = d.toISOString();
  }
  if (!fs.existsSync(dbPath)) {
    process.stdout.write('purge: 対象 DB がありません（削除 0 件）\n');
    return 0;
  }
  const store = new Store(dbPath);
  try {
    const n = store.purge({ all, before, sessionId: session });
    process.stdout.write(`purge: deleted=${n}${all ? '（events/quarantine/sync_state を全削除）' : ''}\n`);
  } finally {
    store.close();
  }
  return 0;
}

function cmdExport(p: ParsedArgs): number {
  const dbPath = resolveDbPath(getStr(p, 'db'));
  if (!fs.existsSync(dbPath)) die(`export: データベースが存在しません: ${dbPath}`);
  const store = new Store(dbPath);
  try {
    const text = exportJsonlText(store);
    const count = store.exportJsonl().count;
    const outPath = getStr(p, 'out');
    if (outPath) {
      const abs = path.resolve(outPath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, text, 'utf8');
      process.stdout.write(`exported ${count} events to ${abs}\n`);
    } else {
      process.stdout.write(text);
    }
  } finally {
    store.close();
  }
  return 0;
}

function main(argv: string[]): number {
  if (argv.length === 0) {
    process.stderr.write('コマンドを指定してください（help を参照）。\n');
    return 1;
  }
  const command = argv[0];
  if (command === 'help' || command === '--help' || command === '-h') return cmdHelp();
  const p = parseArgs(argv.slice(1), command);
  if (p.flags.has('help')) return cmdHelp();
  switch (command) {
    case 'ingest':
      return cmdIngest(p);
    case 'report':
      return cmdReport(p);
    case 'doctor':
      return cmdDoctor(p);
    case 'install-hooks':
      return cmdInstallHooks(p);
    case 'uninstall-hooks':
      return cmdUninstallHooks(p);
    case 'purge':
      return cmdPurge(p);
    case 'export':
      return cmdExport(p);
    default:
      process.stderr.write(`エラー: 不明なコマンド: ${command}\nhelp を参照してください。\n`);
      return 1;
  }
}

try {
  const code = main(process.argv.slice(2));
  process.exitCode = code;
} catch (err) {
  const e = err as Error & { exitCode?: number };
  process.stderr.write(`エラー: ${e instanceof Error ? e.message : String(err)}\n`);
  process.exitCode = e.exitCode ?? 1;
}

// Keep unused import reference for type-only tooling clarity.
void fileURLToPath;
