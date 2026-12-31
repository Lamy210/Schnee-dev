#!/usr/bin/env node
// Local, deterministic LSP/Tree-sitter comparison CLI (task 4.3).
// Reads local JSON only; never spawns a language server, loads native grammars,
// executes target code, writes files, or accesses the network.
import fs from 'node:fs';
import { normalizeLspCapabilities } from '../src/lsp-adapter.ts';
import { isLspPositionEncoding } from '../src/position-encoding.ts';
import { compareParsers } from '../src/parser-benchmark.ts';

const USAGE = `使い方:
  parser-compat.ts compare <fixture.json> [--client-encoding <utf-8|utf-16|utf-32>]...
  parser-compat.ts capabilities <initialize-result.json> [--client-encoding <utf-8|utf-16|utf-32>]...
  parser-compat.ts --help

compare: LSP / Tree-sitter / combined の精度・負荷をfixtureから比較してJSONを出す（invalidならexit1）
capabilities: LSP initialize結果のcapabilitiesとposition encodingを正規化する（unavailableならexit1）
すべて読み取り専用。実サーバー起動・ネイティブgrammar読込・外部送信・ファイル書込みはしない。出力は常にJSON。`;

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

interface ParsedArgs {
  file: string;
  clientEncodings: string[] | null;
}

function parseArgs(args: string[]): ParsedArgs {
  let file = '';
  const encodings: string[] = [];
  let index = 0;
  while (index < args.length) {
    const arg = args[index];
    if (arg === '--client-encoding') {
      if (index + 1 >= args.length) throw new Error('--client-encoding の引数がありません');
      const value = args[index + 1];
      if (!isLspPositionEncoding(value)) throw new Error(`不明な position encoding です: ${value}`);
      encodings.push(value);
      index += 2;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`不明なオプションです: ${arg}`);
    if (file) throw new Error(`ファイルは1つだけ指定してください: ${arg}`);
    file = arg;
    index += 1;
  }
  if (!file) throw new Error('JSON ファイルが必要です');
  return { file, clientEncodings: encodings.length > 0 ? encodings : null };
}

function main(argv: string[]): number {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const command = argv[0];
  const args = argv.slice(1);
  if (command === 'compare' || command === 'capabilities') {
    if (args.includes('--help') || args.includes('-h')) {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    }
  }
  if (command === 'compare') {
    const parsed = parseArgs(args);
    const result = compareParsers(readJson(parsed.file), {
      clientPositionEncodings: parsed.clientEncodings ?? undefined,
    });
    printJson(result);
    return result.status === 'invalid' ? 1 : 0;
  }
  if (command === 'capabilities') {
    const parsed = parseArgs(args);
    const result = normalizeLspCapabilities(readJson(parsed.file), {
      clientPositionEncodings: parsed.clientEncodings ?? undefined,
    });
    printJson(result);
    return result.status === 'available' ? 0 : 1;
  }
  throw new Error(`不明なコマンドです: ${command}`);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
