#!/usr/bin/env node
// Local validator/builder for the structured external documentation query.
// This CLI never sends requests over the network.
import fs from 'node:fs';
import {
  buildExternalDocRequest,
  validateExternalDocQuery,
  type ExternalDocAllowlistEntry,
} from '../src/external-doc-query.ts';

const USAGE = `使い方:
  external-doc-query.ts validate <query.json> --allowlist <allowlist.json> [--json]
  external-doc-query.ts build <query.json> --allowlist <allowlist.json> [--json]

validate: 構造化 ExternalDocQuery を許可フィールドと allowlist で検査する（送信しない）。
build:    検証済みの許可フィールドだけから送信リクエストを構築する（送信しない）。
--help:   この使い方を表示する。
`;

function fail(message: string): never {
  process.stderr.write(`エラー: ${message}\n`);
  process.exit(1);
}

function readJson(file: string, label: string): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    fail(`${label} を読めません: ${file}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    fail(`${label} の JSON が不正です: ${file}`);
  }
}

function main(argv: string[]): number {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE);
    return 0;
  }
  const args = [...argv];
  const command = args.shift();
  if (command !== 'validate' && command !== 'build') fail('コマンドは validate または build が必要です');
  let queryFile: string | undefined;
  let allowlistFile: string | undefined;
  let json = false;
  while (args.length > 0) {
    const arg = args.shift() as string;
    if (arg === '--json') {
      json = true;
    } else if (arg === '--allowlist') {
      allowlistFile = args.shift();
      if (!allowlistFile) fail('--allowlist の引数がありません');
    } else if (arg.startsWith('-')) {
      fail(`不明なオプションです: ${arg}`);
    } else if (queryFile) {
      fail('query ファイルは1つだけ指定してください');
    } else {
      queryFile = arg;
    }
  }
  if (!queryFile) fail('query ファイルが必要です');
  if (!allowlistFile) fail('--allowlist が必要です');
  const queryInput = readJson(queryFile, 'query');
  const allowlistInput = readJson(allowlistFile, 'allowlist');
  if (!Array.isArray(allowlistInput)) fail('allowlist は配列が必要です');
  const allowlist = allowlistInput as ExternalDocAllowlistEntry[];

  if (command === 'validate') {
    const result = validateExternalDocQuery(queryInput, { allowlist });
    if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else {
      process.stdout.write(`status: ${result.status}\n`);
      process.stdout.write(`reason: ${result.reason ?? '-'}\n`);
      for (const item of result.issues) process.stdout.write(`issue: ${item.path} [${item.code}] ${item.message}\n`);
    }
    return result.valid ? 0 : 1;
  }

  const result = buildExternalDocRequest(queryInput, { allowlist });
  if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    process.stdout.write(`status: ${result.status}\n`);
    process.stdout.write(`reason: ${result.reason ?? '-'}\n`);
    if (result.request) process.stdout.write(`${JSON.stringify(result.request, null, 2)}\n`);
  }
  return result.status === 'ready' ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
