#!/usr/bin/env node
// Explicitly approved, isolated trace execution for a single source file.
// Requires --approve-execution; otherwise does not read or execute the source.
import { runIsolatedTrace } from '../src/isolated-trace.ts';

const USAGE = `使い方:
  isolated-trace.ts --source <file> --root <dir> --approve-execution [options]
  isolated-trace.ts --help

options:
  --timeout-ms <ms>         wall-clock上限（1–60000、既定5000）
  --max-output-bytes <n>   stdout/stderrの上限（1–1048576、既定65536）
  --max-memory-mb <n>      V8 heap上限（16–512、既定64）

隔離実行: 一時ディレクトリへ読み取り専用コピーし、Node permission model
（tempのみ読み取り、書き込み・子プロセス・worker・addonなし）と
macOS sandbox-exec（ネットワーク拒否）で実行する。
--approve-execution が無い場合は読み取り・実行しない（approval-required）。
結果は常にJSONでstdoutへ出力する。completedのみexit 0、それ以外はexit 1。`;

function parseInteger(value: string, name: string): number {
  if (!/^\d+$/.test(value)) throw new Error(`${name} は0以上の整数が必要です`);
  return Number.parseInt(value, 10);
}

interface CliOptions {
  source?: string;
  root?: string;
  approve: boolean;
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxMemoryMb?: number;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = { approve: false };
  let index = 0;
  while (index < args.length) {
    const arg = args[index];
    if (arg === '--approve-execution') {
      options.approve = true;
      index += 1;
      continue;
    }
    if (arg === '--source' || arg === '--root' || arg === '--timeout-ms' || arg === '--max-output-bytes' || arg === '--max-memory-mb') {
      if (index + 1 >= args.length) throw new Error(`${arg} の引数がありません`);
      const value = args[index + 1];
      if (arg === '--source') options.source = value;
      else if (arg === '--root') options.root = value;
      else if (arg === '--timeout-ms') options.timeoutMs = parseInteger(value, '--timeout-ms');
      else if (arg === '--max-output-bytes') options.maxOutputBytes = parseInteger(value, '--max-output-bytes');
      else options.maxMemoryMb = parseInteger(value, '--max-memory-mb');
      index += 2;
      continue;
    }
    throw new Error(`不明なオプションです: ${arg}`);
  }
  if (!options.source) throw new Error('--source が必要です');
  if (!options.root) throw new Error('--root が必要です');
  return options;
}

function main(argv: string[]): number {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const options = parseArgs(argv);
  const result = runIsolatedTrace({
    sourcePath: options.source,
    allowedRoot: options.root,
    approveExecution: options.approve,
    timeoutMs: options.timeoutMs,
    maxOutputBytes: options.maxOutputBytes,
    maxMemoryMb: options.maxMemoryMb,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result.status === 'completed' ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
