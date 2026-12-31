#!/usr/bin/env node
// CLI wrapper for the optional TypeScript Compiler API checker adapter.
// Output is JSON. Exit 0 when a report is produced (including partial/unavailable);
// exit 1 for command-line usage errors. The target project is never executed.
import { runTsChecker } from '../src/ts-checker-adapter.ts';

function usage(): void {
  process.stdout.write(`使い方:
  node tools/code-understanding/bin/ts-checker.ts --root <dir> --file <path> [--file <path> ...] [options]

必須:
  --file <path>                解析するプロジェクト内のファイル（複数指定可）

任意:
  --root <dir>                 プロジェクトルート（既定: 現在のディレクトリ）
  --tsconfig <path>            tsconfig のパス（既定: tsconfig.json、root 相対）
  --allow-dependency <name>    依存を明示許可する（現状は typescript のみ）
  --compiler-module <path>     typescript モジュールの明示パス（root 相対または絶対）
  --timeout-ms <ms>            処理時間の上限（既定 30000、0 は即時タイムアウト）
  --help                       この使い方を表示する

注意:
  --allow-dependency typescript がない限り TypeScript は読み込みません。
  対象コードの実行、依存インストール、ファイル書き込み、外部送信は行いません。
  status が unavailable/partial でもレポートを stdout に出し終了コードは 0 です。
`);
}

interface ParsedArgs {
  root: string;
  tsconfig?: string;
  files: string[];
  allowDependencies: string[];
  compilerModule?: string;
  timeoutMs?: number;
  help: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const args: ParsedArgs = {
    root: process.cwd(),
    files: [],
    allowDependencies: [],
    help: false,
  };
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    index += 1;
    if (arg === '--help' || arg === '-h') {
      args.help = true;
      continue;
    }
    if (arg === '--root' || arg === '--tsconfig' || arg === '--file' || arg === '--allow-dependency' || arg === '--compiler-module' || arg === '--timeout-ms') {
      if (index >= argv.length) throw new Error(`${arg} の引数がありません`);
      const value = argv[index];
      index += 1;
      if (!value || value.startsWith('--')) throw new Error(`${arg} の引数が不正です`);
      if (arg === '--root') args.root = value;
      else if (arg === '--tsconfig') args.tsconfig = value;
      else if (arg === '--file') args.files.push(value);
      else if (arg === '--allow-dependency') {
        if (value !== 'typescript') throw new Error(`未対応の依存です: ${value}`);
        args.allowDependencies.push(value);
      } else if (arg === '--compiler-module') args.compilerModule = value;
      else if (arg === '--timeout-ms') {
        if (!/^\d+$/.test(value)) throw new Error('--timeout-ms には 0 以上の整数が必要です');
        args.timeoutMs = Number(value);
      }
      continue;
    }
    throw new Error(`不明なオプションです: ${arg}`);
  }
  return args;
}

async function main(): Promise<number> {
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`エラー: ${message}\n`);
    return 1;
  }
  if (parsed.help) {
    usage();
    return 0;
  }
  if (parsed.files.length === 0) {
    process.stderr.write('エラー: --file を1つ以上指定してください\n');
    return 1;
  }
  const files = [...new Set(parsed.files)];
  const allowDependencies = [...new Set(parsed.allowDependencies)];
  const result = await runTsChecker({
    root: parsed.root,
    tsconfig: parsed.tsconfig,
    files,
    allowDependencies,
    compilerModule: parsed.compilerModule,
    timeoutMs: parsed.timeoutMs,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch(() => {
    process.stderr.write('エラー: 予期しない失敗が発生しました\n');
    process.exitCode = 1;
  });
