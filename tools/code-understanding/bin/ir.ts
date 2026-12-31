#!/usr/bin/env node
// CLI for the deterministic IR validator and renderer. Reads one JSON file; writes stdout/stderr only.
import fs from 'node:fs';
import { validateIr, type IrProfile, type ValidateIrOptions } from '../src/ir-validator.ts';
import { renderIr, type RenderFormat, type RenderOptions } from '../src/ir-render.ts';

const USAGE = `使い方:
  ir.ts validate <file.json> [--profile auto|p0|p1] [--json] [--max-bytes N] [--max-steps N] [--max-depth N] [--timeout-ms N]
  ir.ts render <file.json> [--format ascii|markdown|mermaid] [--chunk N] [--chunk-size N]
                 [--max-bytes N] [--max-nodes N] [--max-steps N] [--max-depth N] [--timeout-ms N] [--json] [--manifest]

validate: P0 IR-lite または P1 complete IR (schemaVersion=1) を検証する。
render:   検証済みIRを ASCII / Markdown / Mermaid で表示する。出力は読み取り専用でファイルへ書かない。
終了コード: 0=成功（renderのpartialを含む）、1=引数・ファイル・JSON・検証エラー`;

function fail(message: string): never {
  console.error('エラー: ' + message);
  process.exit(1);
}

function parsePositiveInt(flag: string, value: string | undefined): number {
  if (value === undefined || !/^\d+$/.test(value) || Number(value) <= 0) {
    fail(`${flag} には 1 以上の整数が必要です`);
  }
  return Number(value);
}

function parseNonNegativeInt(flag: string, value: string | undefined): number {
  if (value === undefined || !/^\d+$/.test(value)) {
    fail(`${flag} には 0 以上の整数が必要です`);
  }
  return Number(value);
}

function takeValue(args: string[], flag: string): string {
  const value = args.shift();
  if (value === undefined) fail(`${flag} の引数がありません`);
  return value;
}

function main(argv: string[]): number {
  if (argv.length === 0) fail(USAGE);
  if (argv[0] === '--help' || argv[0] === '-h') {
    console.log(USAGE);
    return 0;
  }
  const command = argv.shift();
  if (command !== 'validate' && command !== 'render') fail(`不明なコマンドです: ${command}`);

  const args = argv.slice();
  let file = '';
  let jsonOutput = false;
  let manifestOnly = false;
  let profile: IrProfile = 'auto';
  let format: RenderFormat = 'ascii';
  let chunk: number | undefined;
  let chunkSize: number | undefined;
  let maxBytes: number | undefined;
  let maxNodes: number | undefined;
  let maxSteps: number | undefined;
  let maxDepth: number | undefined;
  let timeoutMs: number | undefined;

  while (args.length > 0) {
    const arg = args.shift() as string;
    if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      return 0;
    }
    if (arg === '--json') {
      jsonOutput = true;
      continue;
    }
    if (arg === '--manifest') {
      if (command !== 'render') fail('--manifest は render でのみ使えます');
      manifestOnly = true;
      continue;
    }
    if (arg === '--profile') {
      if (command !== 'validate') fail('--profile は validate でのみ使えます');
      const value = takeValue(args, arg);
      if (value !== 'auto' && value !== 'p0' && value !== 'p1') fail('--profile は auto|p0|p1 が必要です');
      profile = value;
      continue;
    }
    if (arg === '--format') {
      if (command !== 'render') fail('--format は render でのみ使えます');
      const value = takeValue(args, arg);
      if (value !== 'ascii' && value !== 'markdown' && value !== 'mermaid') fail('--format は ascii|markdown|mermaid が必要です');
      format = value;
      continue;
    }
    if (arg === '--chunk') {
      if (command !== 'render') fail('--chunk は render でのみ使えます');
      chunk = parsePositiveInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg === '--chunk-size') {
      if (command !== 'render') fail('--chunk-size は render でのみ使えます');
      chunkSize = parsePositiveInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg === '--max-bytes') {
      maxBytes = parsePositiveInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg === '--max-nodes') {
      if (command !== 'render') fail('--max-nodes は render でのみ使えます');
      maxNodes = parsePositiveInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg === '--max-steps') {
      maxSteps = parsePositiveInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg === '--max-depth') {
      maxDepth = parsePositiveInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg === '--timeout-ms') {
      timeoutMs = parseNonNegativeInt(arg, takeValue(args, arg));
      continue;
    }
    if (arg.startsWith('-')) fail(`不明なオプションです: ${arg}`);
    if (file) fail(`ファイルは1つだけ指定してください: ${arg}`);
    file = arg;
  }
  if (!file) fail('入力 JSON ファイルを指定してください');

  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    fail(`ファイルを読み込めません: ${file}`);
  }
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    fail('入力が JSON として解析できません');
  }

  if (command === 'validate') {
    const options: ValidateIrOptions = { profile, maxBytes, maxSteps, maxDepth, timeoutMs };
    const result = validateIr(input, options);
    if (jsonOutput) {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else {
      console.log(`valid: ${result.valid}`);
      console.log(`profile: ${result.profile}`);
      console.log(`level: ${result.level ?? 'none'}`);
      console.log(`schemaVersion: ${result.schemaVersion ?? 'none'}`);
      console.log(`issues: ${result.issues.length}`);
      for (const issue of result.issues) {
        console.log(`  - ${issue.path} [${issue.code}]: ${issue.message}`);
      }
    }
    return result.valid ? 0 : 1;
  }

  const options: RenderOptions = {
    format,
    chunk,
    chunkSize,
    maxBytes,
    maxNodes,
    maxSteps,
    maxDepth,
    timeoutMs,
  };
  const result = renderIr(input, options);
  if (result.status === 'invalid') {
    if (jsonOutput) {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else {
      console.error(`描画できません: ${result.issues.length} 件の問題`);
      for (const issue of result.issues) {
        console.error(`  - ${issue.path} [${issue.code}]: ${issue.message}`);
      }
    }
    return 1;
  }
  if (manifestOnly) {
    process.stdout.write(JSON.stringify(result.manifest, null, 2) + '\n');
  } else if (jsonOutput) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    process.stdout.write(result.output);
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : 'unknown error';
  console.error('エラー: ' + message);
  process.exitCode = 1;
}
