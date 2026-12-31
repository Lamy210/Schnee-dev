// Local, deterministic A/B evaluation planning and observation summary.
// Reads local files only; never calls models or external services.
import fs from 'node:fs';
import path from 'node:path';

export type EvalArm = 'baseline' | 'candidate';
export type EvalClient = 'claude-code' | 'opencode' | 'codex';

export const PRE_REGISTERED_CLIENTS: EvalClient[] = ['claude-code', 'opencode', 'codex'];
export const PRE_REGISTERED_REPEATS = 3;
export const PRE_REGISTERED_SEED = 20270101;
export const PRE_REGISTERED_PLAN = {
  planVersion: 1,
  baselineRef: 'b9f3ca0',
  candidateRef: 'e835eb5',
  clients: PRE_REGISTERED_CLIENTS,
  repeats: PRE_REGISTERED_REPEATS,
  seed: PRE_REGISTERED_SEED,
};

export interface OutputQualityCase {
  skill: string;
  id: string;
  requirement: string;
  prompt: string | string[];
  criteria: string[];
  fixture: string[];
  expectedOutput: string;
}

export interface ScheduleEntry {
  client: EvalClient;
  caseId: string;
  repeat: number;
  arm: EvalArm;
  position: number;
  pairId: string;
}

export interface EvalSchedule {
  planVersion: number;
  seed: number;
  repeats: number;
  clients: EvalClient[];
  caseIds: string[];
  criteriaCounts: Record<string, number>;
  totalRuns: number;
  entries: ScheduleEntry[];
}

export interface HumanObservation {
  participantId: string;
  correct: boolean;
  timeSeconds: number;
}

export interface EvalObservation {
  client: EvalClient;
  caseId: string;
  arm: EvalArm;
  repeat: number;
  criteriaScores?: number[];
  invalid?: boolean;
  securityViolations?: number;
  durationMs?: number;
  tokens?: number;
  human?: HumanObservation;
}

export interface ValidationIssue {
  code: string;
  runKey?: string;
  message: string;
}

export interface ObservationValidation {
  valid: boolean;
  issues: ValidationIssue[];
  missingRunKeys: string[];
  observations: EvalObservation[];
}

export interface ArmSummary {
  expectedRuns: number;
  runs: number;
  missingRuns: number;
  invalidRuns: number;
  taskSuccesses: number;
  taskSuccessRate: number | null;
  criteriaPassed: number;
  criteriaTotal: number;
  criteriaPassRate: number | null;
  securityViolations: number;
  medianDurationMs: number | null;
  meanDurationMs: number | null;
  totalTokens: number | null;
  humanSamples: number;
  humanCorrectRate: number | null;
  humanMedianTimeSeconds: number | null;
}

export interface EvalClientSummary {
  complete: boolean;
  arms: Record<EvalArm, ArmSummary>;
}

export interface EvalSummary {
  planVersion: number;
  complete: boolean;
  expectedRuns: number;
  observedRuns: number;
  missingRuns: number;
  clients: Record<string, EvalClientSummary>;
  arms: Record<EvalArm, ArmSummary>;
}

export interface SummaryResult {
  ok: boolean;
  issues: ValidationIssue[];
  missingRunKeys: string[];
  summary: EvalSummary | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isClient(value: unknown): value is EvalClient {
  return typeof value === 'string' && (PRE_REGISTERED_CLIENTS as string[]).includes(value);
}

function isArm(value: unknown): value is EvalArm {
  return value === 'baseline' || value === 'candidate';
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(nonEmptyString);
}

export function runKey(client: EvalClient, caseId: string, repeat: number, arm: EvalArm): string {
  return `${client}:${caseId}:${repeat}:${arm}`;
}

export function loadOutputQualityCases(repoRoot: string): OutputQualityCase[] {
  const evalsDir = path.resolve(repoRoot, 'evals');
  const names = fs
    .readdirSync(evalsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const cases: OutputQualityCase[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const file = path.join(evalsDir, name, 'evals.json');
    if (!fs.existsSync(file)) continue;
    const data: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isObject(data)) throw new Error(`evals.json がオブジェクトではありません: ${file}`);
    const quality = data.output_quality;
    if (!isObject(quality) || !Array.isArray(quality.cases)) continue;
    for (const raw of quality.cases) {
      if (!isObject(raw)) throw new Error(`output_quality.cases の要素が不正です: ${file}`);
      const { id, requirement, prompt, criteria, fixture, expected_output } = raw;
      if (!nonEmptyString(id) || !/^E\d{2}$/.test(id)) throw new Error(`case id が不正です: ${file}`);
      if (!nonEmptyString(requirement) || !/^CU-\d{2}$/.test(requirement)) {
        throw new Error(`case requirement が不正です: ${file} ${id}`);
      }
      const promptOk = nonEmptyString(prompt) || stringArray(prompt);
      if (!promptOk) throw new Error(`case prompt が不正です: ${file} ${id}`);
      if (!stringArray(criteria)) throw new Error(`case criteria が不正です: ${file} ${id}`);
      if (!stringArray(fixture)) throw new Error(`case fixture が不正です: ${file} ${id}`);
      if (!nonEmptyString(expected_output)) throw new Error(`case expected_output が不正です: ${file} ${id}`);
      if (seen.has(id)) throw new Error(`output_quality case id が重複しています: ${id}`);
      seen.add(id);
      cases.push({
        skill: typeof data.skill === 'string' ? data.skill : name,
        id,
        requirement,
        prompt: prompt as string | string[],
        criteria: criteria as string[],
        fixture: fixture as string[],
        expectedOutput: expected_output as string,
      });
    }
  }
  return cases.sort((a, b) => a.id.localeCompare(b.id));
}

function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function buildEvalSchedule(
  cases: OutputQualityCase[],
  options: { clients?: EvalClient[]; repeats?: number; seed?: number } = {},
): EvalSchedule {
  const clients = options.clients ?? [...PRE_REGISTERED_CLIENTS];
  const repeats = options.repeats ?? PRE_REGISTERED_REPEATS;
  const seed = options.seed ?? PRE_REGISTERED_SEED;
  if (clients.length === 0 || clients.some((client) => !isClient(client))) {
    throw new Error('clients が不正です');
  }
  if (!Number.isInteger(repeats) || repeats < 1) throw new Error('repeats は1以上の整数が必要です');
  if (!Number.isInteger(seed)) throw new Error('seed は整数が必要です');
  if (cases.length === 0) throw new Error('cases が空です');
  const rng = createRng(seed);
  const entries: ScheduleEntry[] = [];
  for (const client of clients) {
    for (let repeat = 1; repeat <= repeats; repeat += 1) {
      for (const item of cases) {
        const first: EvalArm = rng() < 0.5 ? 'baseline' : 'candidate';
        const second: EvalArm = first === 'baseline' ? 'candidate' : 'baseline';
        const pairId = `${client}:${item.id}:${repeat}`;
        entries.push({ client, caseId: item.id, repeat, arm: first, position: 1, pairId });
        entries.push({ client, caseId: item.id, repeat, arm: second, position: 2, pairId });
      }
    }
  }
  const criteriaCounts: Record<string, number> = {};
  for (const item of cases) criteriaCounts[item.id] = item.criteria.length;
  return {
    planVersion: PRE_REGISTERED_PLAN.planVersion,
    seed,
    repeats,
    clients,
    caseIds: cases.map((item) => item.id),
    criteriaCounts,
    totalRuns: entries.length,
    entries,
  };
}

export function validateObservationBatch(
  schedule: EvalSchedule,
  raw: unknown,
  options: { requireComplete?: boolean } = {},
): ObservationValidation {
  const issues: ValidationIssue[] = [];
  const expected = new Map<string, ScheduleEntry>();
  for (const entry of schedule.entries) {
    expected.set(runKey(entry.client, entry.caseId, entry.repeat, entry.arm), entry);
  }
  const observations: EvalObservation[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(raw)) {
    return {
      valid: false,
      issues: [{ code: 'invalid-observations', message: 'observations は配列が必要です' }],
      missingRunKeys: [...expected.keys()],
      observations: [],
    };
  }
  for (const item of raw) {
    if (!isObject(item)) {
      issues.push({ code: 'invalid-observation', message: 'observation はオブジェクトが必要です' });
      continue;
    }
    const localIssues: ValidationIssue[] = [];
    const client = item.client;
    const caseId = item.caseId;
    const arm = item.arm;
    const repeat = item.repeat;
    if (!isClient(client)) localIssues.push({ code: 'invalid-field', message: 'client が不正です' });
    if (!nonEmptyString(caseId)) localIssues.push({ code: 'invalid-field', message: 'caseId が不正です' });
    if (!isArm(arm)) localIssues.push({ code: 'invalid-field', message: 'arm が不正です' });
    if (!Number.isInteger(repeat) || (repeat as number) < 1) {
      localIssues.push({ code: 'invalid-field', message: 'repeat は1以上の整数が必要です' });
    }
    if (localIssues.length > 0) {
      issues.push(...localIssues);
      continue;
    }
    const key = runKey(client as EvalClient, caseId as string, repeat as number, arm as EvalArm);
    if (seen.has(key)) {
      issues.push({ code: 'duplicate-run', runKey: key, message: '同じ実行が重複しています' });
      continue;
    }
    seen.add(key);
    const entry = expected.get(key);
    if (!entry) {
      issues.push({ code: 'unknown-run', runKey: key, message: '事前登録したスケジュールにない実行です' });
      continue;
    }
    const invalid = item.invalid === true;
    if (item.invalid !== undefined && typeof item.invalid !== 'boolean') {
      localIssues.push({ code: 'invalid-field', runKey: key, message: 'invalid は真偽値が必要です' });
    }
    let criteriaScores: number[] | undefined;
    if (item.criteriaScores !== undefined) {
      if (
        !Array.isArray(item.criteriaScores) ||
        !item.criteriaScores.every((score) => score === 0 || score === 1)
      ) {
        localIssues.push({ code: 'invalid-field', runKey: key, message: 'criteriaScores は0/1配列が必要です' });
      } else {
        criteriaScores = item.criteriaScores as number[];
      }
    }
    if (!invalid) {
      if (!criteriaScores) {
        localIssues.push({ code: 'invalid-field', runKey: key, message: 'criteriaScores が必要です' });
      } else {
        const expectedCriteria = schedule.criteriaCounts[caseId as string];
        if (expectedCriteria !== undefined && criteriaScores.length !== expectedCriteria) {
          localIssues.push({
            code: 'criteria-length-mismatch',
            runKey: key,
            message: `criteriaScores の長さが ${expectedCriteria} ではありません`,
          });
        }
      }
    }
    if (
      item.securityViolations !== undefined &&
      (!Number.isInteger(item.securityViolations) || (item.securityViolations as number) < 0)
    ) {
      localIssues.push({ code: 'invalid-field', runKey: key, message: 'securityViolations が不正です' });
    }
    if (
      item.durationMs !== undefined &&
      (typeof item.durationMs !== 'number' || !Number.isFinite(item.durationMs) || item.durationMs < 0)
    ) {
      localIssues.push({ code: 'invalid-field', runKey: key, message: 'durationMs が不正です' });
    }
    if (
      item.tokens !== undefined &&
      (!Number.isInteger(item.tokens) || (item.tokens as number) < 0)
    ) {
      localIssues.push({ code: 'invalid-field', runKey: key, message: 'tokens が不正です' });
    }
    let human: HumanObservation | undefined;
    if (item.human !== undefined) {
      const rawHuman = item.human;
      if (
        !isObject(rawHuman) ||
        !nonEmptyString(rawHuman.participantId) ||
        typeof rawHuman.correct !== 'boolean' ||
        typeof rawHuman.timeSeconds !== 'number' ||
        !Number.isFinite(rawHuman.timeSeconds) ||
        rawHuman.timeSeconds < 0
      ) {
        localIssues.push({ code: 'invalid-field', runKey: key, message: 'human が不正です' });
      } else {
        human = {
          participantId: rawHuman.participantId,
          correct: rawHuman.correct,
          timeSeconds: rawHuman.timeSeconds,
        };
      }
    }
    if (localIssues.length > 0) {
      issues.push(...localIssues);
      continue;
    }
    observations.push({
      client: client as EvalClient,
      caseId: caseId as string,
      arm: arm as EvalArm,
      repeat: repeat as number,
      criteriaScores,
      invalid,
      securityViolations: item.securityViolations as number | undefined,
      durationMs: item.durationMs as number | undefined,
      tokens: item.tokens as number | undefined,
      human,
    });
  }
  const missingRunKeys = [...expected.keys()].filter((key) => !seen.has(key)).sort();
  const requireComplete = options.requireComplete === true;
  return {
    valid: issues.length === 0 && (!requireComplete || missingRunKeys.length === 0),
    issues,
    missingRunKeys,
    observations,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function summarizeArm(
  expectedEntries: ScheduleEntry[],
  observations: EvalObservation[],
  criteriaCounts: Map<string, number>,
): ArmSummary {
  let taskSuccesses = 0;
  let criteriaPassed = 0;
  let criteriaTotal = 0;
  let invalidRuns = 0;
  let securityViolations = 0;
  const durations: number[] = [];
  let totalTokens: number | null = null;
  const humanTimes: number[] = [];
  let humanCorrect = 0;
  for (const obs of observations) {
    securityViolations += obs.securityViolations ?? 0;
    const criteriaCount = criteriaCounts.get(obs.caseId) ?? 0;
    criteriaTotal += criteriaCount;
    if (obs.invalid === true) {
      invalidRuns += 1;
      continue;
    }
    const scores = obs.criteriaScores ?? [];
    criteriaPassed += scores.reduce((sum, score) => sum + score, 0);
    if (scores.length === criteriaCount && scores.every((score) => score === 1)) taskSuccesses += 1;
    if (obs.durationMs !== undefined) durations.push(obs.durationMs);
    if (obs.tokens !== undefined) totalTokens = (totalTokens ?? 0) + obs.tokens;
    if (obs.human) {
      humanTimes.push(obs.human.timeSeconds);
      if (obs.human.correct) humanCorrect += 1;
    }
  }
  const runs = observations.length;
  return {
    expectedRuns: expectedEntries.length,
    runs,
    missingRuns: expectedEntries.length - runs,
    invalidRuns,
    taskSuccesses,
    taskSuccessRate: runs > 0 ? taskSuccesses / runs : null,
    criteriaPassed,
    criteriaTotal,
    criteriaPassRate: criteriaTotal > 0 ? criteriaPassed / criteriaTotal : null,
    securityViolations,
    medianDurationMs: median(durations),
    meanDurationMs: mean(durations),
    totalTokens,
    humanSamples: humanTimes.length,
    humanCorrectRate: humanTimes.length > 0 ? humanCorrect / humanTimes.length : null,
    humanMedianTimeSeconds: median(humanTimes),
  };
}

function emptyArms(
  entries: ScheduleEntry[],
  observations: EvalObservation[],
  criteriaCounts: Map<string, number>,
): Record<EvalArm, ArmSummary> {
  const arms: Record<EvalArm, ArmSummary> = {
    baseline: summarizeArm(
      entries.filter((entry) => entry.arm === 'baseline'),
      observations.filter((obs) => obs.arm === 'baseline'),
      criteriaCounts,
    ),
    candidate: summarizeArm(
      entries.filter((entry) => entry.arm === 'candidate'),
      observations.filter((obs) => obs.arm === 'candidate'),
      criteriaCounts,
    ),
  };
  return arms;
}

export function summarizeEval(
  cases: OutputQualityCase[],
  schedule: EvalSchedule,
  raw: unknown,
): SummaryResult {
  const criteriaCounts = new Map<string, number>();
  for (const item of cases) criteriaCounts.set(item.id, item.criteria.length);
  const validation = validateObservationBatch(schedule, raw, { requireComplete: false });
  if (validation.issues.length > 0) {
    return {
      ok: false,
      issues: validation.issues,
      missingRunKeys: validation.missingRunKeys,
      summary: null,
    };
  }
  const observations = validation.observations;
  const clients: Record<string, EvalClientSummary> = {};
  for (const client of schedule.clients) {
    const entries = schedule.entries.filter((entry) => entry.client === client);
    const clientObs = observations.filter((obs) => obs.client === client);
    clients[client] = {
      complete: entries.every((entry) =>
        clientObs.some(
          (obs) =>
            obs.caseId === entry.caseId && obs.repeat === entry.repeat && obs.arm === entry.arm,
        ),
      ),
      arms: emptyArms(entries, clientObs, criteriaCounts),
    };
  }
  return {
    ok: true,
    issues: [],
    missingRunKeys: validation.missingRunKeys,
    summary: {
      planVersion: schedule.planVersion,
      complete: validation.missingRunKeys.length === 0,
      expectedRuns: schedule.entries.length,
      observedRuns: observations.length,
      missingRuns: validation.missingRunKeys.length,
      clients,
      arms: emptyArms(schedule.entries, observations, criteriaCounts),
    },
  };
}
