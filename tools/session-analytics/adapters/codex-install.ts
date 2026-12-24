#!/usr/bin/env node
// Opt-in installer for the Codex hooks.json adapter.
// Dry-run by default; --apply backs up the existing file before writing.
// Use --hooks <path> to target a temp file; tests never touch ~/.codex.
import fs from 'node:fs';
import path from 'node:path';
import {
  codexRecorderScriptPath,
  installCodexHooks,
  resolveCodexHooksPath,
  uninstallCodexHooks,
} from './codex.ts';
import { applySettingsFile } from '../src/hooks.ts';

function fail(msg: string): never {
  const err = new Error(msg);
  (err as Error & { exitCode?: number }).exitCode = 1;
  throw err;
}

function parse(argv: string[]): { mode: 'install' | 'uninstall'; hooksPath?: string; apply: boolean; help: boolean } {
  if (argv.length === 0) fail('usage: codex-install.ts <install|uninstall> [--hooks <path>] [--apply]');
  if (argv[0] === '-h' || argv[0] === '--help' || argv[0] === 'help') {
    return { mode: 'install', apply: false, help: true };
  }
  const mode = argv[0];
  if (mode !== 'install' && mode !== 'uninstall') fail(`unknown command: ${mode}`);
  let hooksPath: string | undefined;
  let apply = false;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') {
      apply = true;
    } else if (a === '--hooks') {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--') || next.trim() === '') {
        fail('--hooks requires a non-empty value');
      }
      hooksPath = next;
      i += 1;
    } else if (a.startsWith('--hooks=')) {
      const val = a.slice('--hooks='.length);
      if (val.trim() === '') fail('--hooks requires a non-empty value');
      hooksPath = val;
    } else {
      fail(`unknown argument: ${a}`);
    }
  }
  return { mode, hooksPath, apply };
}

function loadHooksFile(hooksPath: string): { raw: string | null; obj: Record<string, unknown> } {
  if (!fs.existsSync(hooksPath)) return { raw: null, obj: {} };
  const raw = fs.readFileSync(hooksPath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    fail(`hooks JSON is invalid: ${hooksPath} (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(`hooks file must be a JSON object: ${hooksPath}`);
  }
  return { raw, obj: parsed as Record<string, unknown> };
}

function main(argv: string[]): number {
  const args = parse(argv);
  if (args.help) {
    process.stdout.write(
      'usage: codex-install.ts <install|uninstall> [--hooks <path>] [--apply]\n' +
        '  default hooks path: $CODEX_HOME/hooks.json or ~/.codex/hooks.json\n' +
        '  dry-run by default; --apply creates a backup before writing\n',
    );
    return 0;
  }
  const hooksPath = resolveCodexHooksPath(args.hooksPath);
  if (args.mode === 'uninstall' && !fs.existsSync(hooksPath)) {
    process.stdout.write(`hooks: ${hooksPath}\n`);
    process.stdout.write('uninstall: 変更なし（hooks ファイルがありません）\n');
    return 0;
  }
  const { raw, obj } = loadHooksFile(hooksPath);
  if (args.mode === 'install') {
    const result = installCodexHooks(obj, codexRecorderScriptPath());
    if (raw !== null && JSON.stringify(obj) === JSON.stringify(result.next)) {
      process.stdout.write(`hooks: ${hooksPath}\ninstall: 変更なし（既に導入済み・冪等）\n`);
      return 0;
    }
    const out = applySettingsFile(hooksPath, result.next, raw, { apply: args.apply });
    process.stdout.write(`hooks: ${out.settingsPath}\n`);
    if (!out.changed) {
      process.stdout.write('install: 変更なし（既に導入済み・冪等）\n');
      return 0;
    }
    process.stdout.write(
      `install: 追加=${result.addedEvents.length} 更新=${result.updatedEvents.length}（${result.changedEvents.join(', ')}）\n`,
    );
    process.stdout.write(out.diff);
    if (out.applied) {
      process.stdout.write('適用しました（--apply）。Codex 側で /hooks を開き、hook を確認・信頼してください。\n');
      if (out.backupPath) process.stdout.write(`バックアップ: ${out.backupPath}\n`);
    } else {
      process.stdout.write('dry-run（ファイルは変更していません）。適用するには --apply を付けてください。\n');
    }
    return 0;
  }
  const result = uninstallCodexHooks(obj);
  if (result.removedHandlers === 0) {
    process.stdout.write(`hooks: ${hooksPath}\nuninstall: 変更なし（このツールの hooks は未導入）\n`);
    return 0;
  }
  const out = applySettingsFile(hooksPath, result.next, raw, { apply: args.apply });
  process.stdout.write(`hooks: ${out.settingsPath}\n`);
  if (!out.changed) {
    process.stdout.write('uninstall: 変更なし（このツールの hooks は未導入）\n');
    return 0;
  }
  process.stdout.write(
    `uninstall: 削除 handler=${result.removedHandlers} イベント=${result.changedEvents.join(', ')}\n`,
  );
  process.stdout.write(out.diff);
  if (out.applied) {
    process.stdout.write('適用しました（--apply）。\n');
    if (out.backupPath) process.stdout.write(`バックアップ: ${out.backupPath}\n`);
  } else {
    process.stdout.write('dry-run（ファイルは変更していません）。適用するには --apply を付けてください。\n');
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  const e = err as Error & { exitCode?: number };
  process.stderr.write(`エラー: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = e.exitCode ?? 1;
}
