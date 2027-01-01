#!/usr/bin/env node
// 読み取り専用: change_report.sh の branch mode 出力を構造化 JSON に正規化する。
import fs from 'node:fs';
import { normalizeChangeReport } from '../src/change-report-normalizer.ts';

const USAGE = `使い方:
  change-report-normalizer.ts <report.txt> [--snapshot-id <id>]
  change-report-normalizer.ts --help

change_report.sh --mode branch の出力テキストを読み、ヘッダ・変更ファイル・合計をJSONに正規化する。
読み取り専用。ネットワーク・外部送信・ファイル書込みはしない。`;

function main(argv: string[]): number {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const file = argv[0];
  let snapshotId: string | undefined;
  for (let index = 1; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--snapshot-id') {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) throw new Error('--snapshot-id には値が必要です');
      snapshotId = value;
      index += 1;
    } else {
      throw new Error(`不明なオプションです: ${arg}`);
    }
  }
  if (!file || file.startsWith('-')) throw new Error('report.txt のパスが必要です');
  const text = fs.readFileSync(file, 'utf8');
  const report = normalizeChangeReport(text, snapshotId === undefined ? {} : { snapshotId });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
