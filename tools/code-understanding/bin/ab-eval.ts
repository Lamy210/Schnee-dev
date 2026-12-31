#!/usr/bin/env node
// Local, deterministic A/B evaluation planning and observation summary CLI.
// Reads local JSON only; no model calls, network, or writes.
import fs from 'node:fs';
import {
  PRE_REGISTERED_REPEATS,
  PRE_REGISTERED_SEED,
  analyzeEval,
  buildEvalSchedule,
  loadOutputQualityCases,
  summarizeEval,
} from '../src/ab-eval.ts';

const USAGE = `使い方:
  ab-eval.ts plan [--repo <dir>] [--seed <n>] [--repeats <n>]
  ab-eval.ts summarize <observations.json> [--repo <dir>] [--seed <n>] [--repeats <n>] [--require-metadata]
  ab-eval.ts analyze <observations.json> [--repo <dir>] [--seed <n>] [--repeats <n>] [--require-metadata]
  ab-eval.ts --help

plan: E01–E25のA/B実行順序（baseline/candidate）を決定論的に生成してJSON出力
summarize: 観測JSONを検証し、クライアント別・arm別の記述統計をJSON出力
analyze: ケース単位のpair差・95%信頼区間（10,000回・seed固定bootstrap）・判定ゲートとper-case分析をJSON出力
既定値: seed=${PRE_REGISTERED_SEED}, repeats=${PRE_REGISTERED_REPEATS}, clients=claude-code/opencode/codex
--require-metadata: トップレベルmetadataとper-runの実行情報（clientVersion/model/provider/commitSha/startedAt、invalid時はinvalidReason）を必須にする
読み取り専用。モデル呼出し・外部送信・ファイル書込みはしない。`;

interface CommonOptions {
  repo: string;
  seed: number;
  repeats: number;
  requireMetadata: boolean;
}

function parseInteger(value: string, name: string): number {
  if (!/^\d+$/.test(value)) throw new Error(`${name} は0以上の整数が必要です`);
  return Number.parseInt(value, 10);
}

function parseCommon(args: string[]): CommonOptions {
  let repo = process.cwd();
  let seed = PRE_REGISTERED_SEED;
  let repeats = PRE_REGISTERED_REPEATS;
  let requireMetadata = false;
  let index = 0;
  while (index < args.length) {
    const arg = args[index];
    if (arg === '--require-metadata') {
      requireMetadata = true;
      index += 1;
      continue;
    }
    if (arg === '--repo' || arg === '--seed' || arg === '--repeats') {
      if (index + 1 >= args.length) throw new Error(`${arg} の引数がありません`);
      const value = args[index + 1];
      if (arg === '--repo') repo = value;
      else if (arg === '--seed') seed = parseInteger(value, '--seed');
      else repeats = parseInteger(value, '--repeats');
      index += 2;
      continue;
    }
    throw new Error(`不明なオプションです: ${arg}`);
  }
  if (repeats < 1) throw new Error('--repeats は1以上が必要です');
  return { repo, seed, repeats, requireMetadata };
}

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function readJson(file: string): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new Error(`ファイルを読めません: ${file}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`JSON を解釈できません: ${file}`);
  }
}

function main(argv: string[]): number {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const command = argv[0];
  if (command === 'plan') {
    const options = parseCommon(argv.slice(1));
    const cases = loadOutputQualityCases(options.repo);
    const schedule = buildEvalSchedule(cases, { repeats: options.repeats, seed: options.seed });
    printJson(schedule);
    return 0;
  }
  if (command === 'summarize' || command === 'analyze') {
    const file = argv[1];
    if (!file || file.startsWith('-')) throw new Error(`${command} には observations.json が必要です`);
    const options = parseCommon(argv.slice(2));
    const parsed = readJson(file);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('observations JSON はオブジェクトが必要です');
    }
    const parsedObject = parsed as Record<string, unknown>;
    const observations = parsedObject.observations;
    if (!Array.isArray(observations)) throw new Error('observations 配列が必要です');
    const cases = loadOutputQualityCases(options.repo);
    const schedule = buildEvalSchedule(cases, { repeats: options.repeats, seed: options.seed });
    const analysisOptions = {
      metadata: parsedObject.metadata,
      requireMetadata: options.requireMetadata,
    };
    const result = command === 'summarize'
      ? summarizeEval(cases, schedule, observations, analysisOptions)
      : analyzeEval(cases, schedule, observations, analysisOptions);
    printJson(result);
    return result.ok ? 0 : 1;
  }
  throw new Error(`不明なコマンドです: ${command}`);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`エラー: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
}
