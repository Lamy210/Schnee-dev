#!/usr/bin/env node
// Read-only CLI: extract snapshot metadata from change_report branch output.
import fs from 'node:fs';
import { snapshotFromChangeReport } from '../src/snapshot.ts';

const USAGE = `使い方:
  snapshot.ts <report.txt> [--id <snapshot-id>]
  snapshot.ts --help

change_report.sh --mode branch の出力（report.txt）を読み取り専用で解析し、
base/head/merge-base の ref・SHA、scope、完全性をJSONで出力する。
git実行・書込み・外部送信はしない。`;

function main(argv: string[]): number {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  let file: string | undefined;
  let id: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--id') {
      if (i + 1 >= argv.length) throw new Error('--id の値がありません');
      id = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`不明なオプションです: ${arg}`);
    } else if (file === undefined) {
      file = arg;
    } else {
      throw new Error(`引数が多すぎます: ${arg}`);
    }
  }
  if (!file) throw new Error('report.txt が必要です');
  const text = fs.readFileSync(file, 'utf8');
  const snapshot = snapshotFromChangeReport(text, id === undefined ? {} : { id });
  process.stdout.write(`${JSON.stringify(snapshot, null, 2)}\n`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
