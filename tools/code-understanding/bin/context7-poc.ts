#!/usr/bin/env node
// Approved Context7 live PoC. Requires --approve-external on every invocation.
// Sends only the four allowlisted ExternalDocQuery fields via the fixed endpoint.
import fs from 'node:fs';
import {
  makeExternalDocAuditEntry,
  sendExternalDocQuery,
  type ExternalDocAllowlistEntry,
} from '../src/external-doc-query.ts';
import { CONTEXT7_DEFAULT_TIMEOUT_MS, createContext7Transport } from '../src/context7-transport.ts';

const USAGE = `使い方:
  context7-poc.ts --query <query.json> --allowlist <allowlist.json> --approve-external [--timeout-ms <ms>]

--approve-external: 外部への実送信をこの実行ごとに明示承認する（省略時は送信しない）
--allowlist: 公開libraryId・version・apiNameを固定したJSON配列
--timeout-ms: 取得の期限（既定 ${CONTEXT7_DEFAULT_TIMEOUT_MS}）
出力: 検証済みの送信結果と監査項目（日時・hash・libraryId・version）をJSONで出す。
送信するのは ExternalDocQuery の4フィールドを固定エンドポイントのパラメータへ写したものだけ。`;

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

function parseArgs(argv: string[]): {
  queryFile: string;
  allowlistFile: string;
  approved: boolean;
  timeoutMs: number;
} {
  let queryFile = '';
  let allowlistFile = '';
  let approved = false;
  let timeoutMs = CONTEXT7_DEFAULT_TIMEOUT_MS;
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    if (arg === '--query' || arg === '--allowlist') {
      if (index + 1 >= argv.length) throw new Error(`${arg} の引数がありません`);
      const value = argv[index + 1];
      if (arg === '--query') queryFile = value;
      else allowlistFile = value;
      index += 2;
      continue;
    }
    if (arg === '--approve-external') {
      approved = true;
      index += 1;
      continue;
    }
    if (arg === '--timeout-ms') {
      if (index + 1 >= argv.length) throw new Error('--timeout-ms の引数がありません');
      if (!/^\d+$/.test(argv[index + 1])) throw new Error('--timeout-ms は1以上の整数が必要です');
      timeoutMs = Number.parseInt(argv[index + 1], 10);
      if (timeoutMs < 1) throw new Error('--timeout-ms は1以上の整数が必要です');
      index += 2;
      continue;
    }
    throw new Error(`不明なオプションです: ${arg}`);
  }
  if (!queryFile) throw new Error('--query が必要です');
  if (!allowlistFile) throw new Error('--allowlist が必要です');
  return { queryFile, allowlistFile, approved, timeoutMs };
}

async function main(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const { queryFile, allowlistFile, approved, timeoutMs } = parseArgs(argv);
  const queryInput = readJson(queryFile, 'query');
  const allowlistInput = readJson(allowlistFile, 'allowlist');
  if (!Array.isArray(allowlistInput)) fail('allowlist は配列が必要です');
  const allowlist = allowlistInput as ExternalDocAllowlistEntry[];
  const transport = createContext7Transport({
    apiKey: process.env.CONTEXT7_API_KEY,
    timeoutMs,
  });
  const result = await sendExternalDocQuery(queryInput, {
    allowlist,
    approval: approved,
    transport,
  });
  const audit = result.sent && result.request ? makeExternalDocAuditEntry(result.request.body) : null;
  process.stdout.write(`${JSON.stringify({ result, audit }, null, 2)}\n`);
  return result.status === 'sent' ? 0 : 1;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    process.exitCode = 1;
  });
