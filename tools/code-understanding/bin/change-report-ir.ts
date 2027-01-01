#!/usr/bin/env node
// Read-only CLI that converts a change_report branch report to P1 IR JSON.
import fs from 'node:fs';
import { changeReportToP1Ir } from '../src/change-report-ir.ts';
import { validateIr } from '../src/ir-validator.ts';

const USAGE = `使い方:
  change-report-ir.ts <report.txt> [--snapshot-id <id>] [--captured-at <iso>] [--environment-id <id>]
  change-report-ir.ts --help

change_report.sh --mode branch の出力を P1 IR (schemaVersion=1) のJSONへ変換し、validateIr で検証する。
読み取り専用。git実行・書込み・外部送信はしない。`;

interface Args {
  file: string;
  snapshotId?: string;
  capturedAt?: string;
  environmentId?: string;
}

function parseArgs(argv: string[]): Args | null {
  if (argv.includes('--help') || argv.includes('-h')) return null;
  if (argv.length === 0 || argv[0].startsWith('-')) throw new Error('report.txt が必要です');
  const valueFlags = new Set(['--snapshot-id', '--captured-at', '--environment-id']);
  const knownFlags = new Set([...valueFlags, '--help', '-h']);
  const seen = new Set<string>();
  const args: Args = { file: argv[0] };
  let index = 1;
  while (index < argv.length) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!valueFlags.has(flag)) {
      throw new Error(`不明なオプションです: ${flag}`);
    }
    if (seen.has(flag)) {
      throw new Error(`オプションが重複しています: ${flag}`);
    }
    seen.add(flag);
    if (value === undefined || knownFlags.has(value)) {
      throw new Error(`${flag} の値がありません`);
    }
    if (flag === '--snapshot-id') args.snapshotId = value;
    else if (flag === '--captured-at') args.capturedAt = value;
    else args.environmentId = value;
    index += 2;
  }
  return args;
}

function main(argv: string[]): number {
  let args: Args | null;
  try {
    args = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`エラー: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  if (args === null) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  let text: string;
  try {
    text = fs.readFileSync(args.file, 'utf8');
  } catch {
    process.stderr.write(`エラー: ファイルを読めません: ${args.file}\n`);
    return 1;
  }
  try {
    const ir = changeReportToP1Ir(text, {
      snapshotId: args.snapshotId,
      capturedAt: args.capturedAt,
      environmentId: args.environmentId,
    });
    const validation = validateIr(ir, { profile: 'p1' });
    if (!validation.valid) {
      for (const issue of validation.issues) {
        process.stderr.write(`${issue.code}: ${issue.path}: ${issue.message}\n`);
      }
      return 1;
    }
    process.stdout.write(`${JSON.stringify(ir, null, 2)}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`エラー: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

process.exitCode = main(process.argv.slice(2));
