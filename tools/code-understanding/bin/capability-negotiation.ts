#!/usr/bin/env node
// Read-only capability negotiation CLI. Reads local JSON only; no execution/network/writes.
import fs from 'node:fs';
import {
  negotiateCapabilities,
  parseNegotiationInput,
} from '../src/capability-negotiation.ts';

const USAGE = `使い方:
  capability-negotiation.ts <input.json> [--help]

input.json:
  {"request": {"requiredFeatures": ["..."], "optionalFeatures": ["..."], "adapterKind": "lsp"}, "adapters": [{"id": "...", "kind": "lsp", "version": "1.0", "available": true, "features": ["..."], "limitations": ["..."]}]}

requiredFeatures を満たし利用可能なアダプタを optionalFeatures の一致数→入力順で選ぶ。
該当なしは status=unavailable のJSONを出力して終了コード1。読み取り専用。`;

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function main(argv: string[]): number {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (argv.length !== 1 || argv[0].startsWith('-')) {
    process.stderr.write('エラー: input.json を1つ指定してください\n');
    return 1;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(argv[0], 'utf8')) as unknown;
  } catch (error) {
    process.stderr.write(`エラー: 入力ファイルを読めません: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    return 1;
  }
  try {
    const input = parseNegotiationInput(parsed);
    const result = negotiateCapabilities(input.request, input.adapters);
    printJson(result);
    return result.status === 'selected' ? 0 : 1;
  } catch (error) {
    process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    return 1;
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
