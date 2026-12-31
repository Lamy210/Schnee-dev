#!/usr/bin/env node
// Local, deterministic Browser Compat Data migration/validation/lookup CLI.
// Reads local JSON only; no network, no writes, no code execution.
import fs from 'node:fs';
import {
  lookupBcdSupport,
  migrateBcdDataset,
  validateBcdDataset,
  type BcdDataset,
} from '../src/bcd-compat.ts';

const USAGE = `使い方:
  bcd-compat.ts migrate <dataset.json>
  bcd-compat.ts validate <dataset-v2.json>
  bcd-compat.ts lookup <dataset.json> --api <api> --browser <browser> --version <version>
  bcd-compat.ts --help

migrate: v1(snake_case)/v2 を schemaVersion=2 の正規化JSONへ変換してstdoutへ出す
validate: schemaVersion=2 の厳密検証（validならexit0、invalidならexit1）
lookup: ローカルdatasetから版を数値比較して support/partial/flagged/unsupported/unknown を返す
すべて読み取り専用。外部送信・ファイル書込みはしない。correctness は常に not-evaluated。`;

function fail(message: string): never {
  process.stderr.write(`エラー: ${message}\n`);
  process.exit(1);
}

function readJson(file: string): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    fail(`ファイルを読めません: ${file}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    fail(`JSON を解釈できません: ${file}`);
  }
}

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function parseLookup(args: string[]): { file: string; api: string; browser: string; version: string } {
  let file = '';
  let api = '';
  let browser = '';
  let version = '';
  let index = 0;
  while (index < args.length) {
    const arg = args[index];
    if (arg === '--api' || arg === '--browser' || arg === '--version') {
      if (index + 1 >= args.length) throw new Error(`${arg} の引数がありません`);
      const value = args[index + 1];
      if (arg === '--api') api = value;
      else if (arg === '--browser') browser = value;
      else version = value;
      index += 2;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`不明なオプションです: ${arg}`);
    if (file) throw new Error(`ファイルは1つだけ指定してください: ${arg}`);
    file = arg;
    index += 1;
  }
  if (!file) throw new Error('dataset ファイルが必要です');
  if (!api || !browser || !version) throw new Error('--api / --browser / --version が必要です');
  return { file, api, browser, version };
}

function main(argv: string[]): number {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const command = argv[0];
  const args = argv.slice(1);
  if (command === 'migrate') {
    if (args.length !== 1) throw new Error('migrate には dataset ファイルが1つ必要です');
    const migrated = migrateBcdDataset(readJson(args[0]));
    printJson(migrated);
    return 0;
  }
  if (command === 'validate') {
    if (args.length !== 1) throw new Error('validate には dataset-v2 ファイルが1つ必要です');
    const result = validateBcdDataset(readJson(args[0]));
    printJson(result);
    return result.valid ? 0 : 1;
  }
  if (command === 'lookup') {
    const { file, api, browser, version } = parseLookup(args);
    let dataset: BcdDataset;
    try {
      dataset = migrateBcdDataset(readJson(file));
    } catch (error) {
      throw new Error(`dataset を正規化できません: ${error instanceof Error ? error.message : 'unknown'}`);
    }
    const validation = validateBcdDataset(dataset);
    if (!validation.valid) {
      printJson(validation);
      return 1;
    }
    const result = lookupBcdSupport(dataset, { api, browser, version });
    printJson(result);
    return 0;
  }
  throw new Error(`不明なコマンドです: ${command}`);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
