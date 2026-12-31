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

export interface LoadEvidence {
  actualSkill: string;
  discovered: boolean;
  skillFileRead: boolean;
  executed: boolean;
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
  load?: LoadEvidence;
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
    let load: LoadEvidence | undefined;
    if (item.load !== undefined) {
      const rawLoad = item.load;
      if (
        !isObject(rawLoad) ||
        !nonEmptyString(rawLoad.actualSkill) ||
        typeof rawLoad.discovered !== 'boolean' ||
        typeof rawLoad.skillFileRead !== 'boolean' ||
        typeof rawLoad.executed !== 'boolean'
      ) {
        localIssues.push({ code: 'invalid-field', runKey: key, message: 'load が不正です' });
      } else {
        load = {
          actualSkill: rawLoad.actualSkill,
          discovered: rawLoad.discovered,
          skillFileRead: rawLoad.skillFileRead,
          executed: rawLoad.executed,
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
      load,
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

export type GateStatus = 'PASS' | 'FAIL' | 'INCONCLUSIVE';

export interface DifferenceCI {
  point: number | null;
  ci95: [number, number] | null;
  pairs: number;
}

export interface RatioCI {
  point: number | null;
  ci95: [number, number] | null;
  pairs: number;
}

export interface TriggerStats {
  loadedRuns: number;
  correctRuns: number;
  totalRuns: number;
  precision: number | null;
  recall: number | null;
}

export interface TriggerGateResult {
  baseline: TriggerStats;
  candidate: TriggerStats;
  status: GateStatus;
  reasons: string[];
}

export interface ClientAnalysis {
  client: EvalClient;
  complete: boolean;
  pairs: number;
  taskSuccessDiff: DifferenceCI;
  criteriaPassDiff: DifferenceCI;
  humanCorrectDiff: DifferenceCI;
  humanTimeRatio: RatioCI;
  trigger: TriggerGateResult;
  gates: {
    taskSuccess: GateStatus;
    criteria: GateStatus;
    understanding: GateStatus;
    trigger: GateStatus;
  };
}

export interface AnalysisGates {
  overall: GateStatus;
  safety: GateStatus;
  taskSuccess: GateStatus;
  criteria: GateStatus;
  understanding: GateStatus;
  trigger: GateStatus;
  completeness: GateStatus;
  reasons: string[];
}

export interface EvalAnalysis {
  planVersion: number;
  complete: boolean;
  bootstrap: { samples: number; seed: number; confidence: number };
  safetyViolations: number;
  clients: Record<string, ClientAnalysis>;
  aggregate: {
    taskSuccessDiff: DifferenceCI;
    criteriaPassDiff: DifferenceCI;
    humanCorrectDiff: DifferenceCI;
    humanTimeRatio: RatioCI;
  };
  gates: AnalysisGates;
  exploratory20Percent: {
    minimumPairs: number;
    ratio: RatioCI;
    met: boolean;
  };
}

export interface AnalysisResult {
  ok: boolean;
  issues: ValidationIssue[];
  missingRunKeys: string[];
  summary: EvalSummary | null;
  analysis: EvalAnalysis | null;
}

export interface BootstrapOptions {
  samples?: number;
  seed?: number;
}

function quantile(sorted: number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function bootstrapMeanDiff(
  pairValues: number[],
  options: BootstrapOptions = {},
): DifferenceCI {
  if (pairValues.length === 0) return { point: null, ci95: null, pairs: 0 };
  const samples = options.samples ?? 10_000;
  const seed = options.seed ?? PRE_REGISTERED_SEED;
  const rng = createRng(seed);
  const distribution: number[] = [];
  for (let sample = 0; sample < samples; sample += 1) {
    let sum = 0;
    for (let index = 0; index < pairValues.length; index += 1) {
      sum += pairValues[Math.floor(rng() * pairValues.length)];
    }
    distribution.push(sum / pairValues.length);
  }
  distribution.sort((a, b) => a - b);
  return {
    point: mean(pairValues),
    ci95: [quantile(distribution, 0.025), quantile(distribution, 0.975)],
    pairs: pairValues.length,
  };
}

export function bootstrapMedianRatio(
  perCase: Array<{ baseline: number[]; candidate: number[] }>,
  options: BootstrapOptions = {},
): RatioCI {
  const pairedCases = perCase.filter((item) => item.baseline.length > 0 && item.candidate.length > 0);
  if (pairedCases.length === 0) return { point: null, ci95: null, pairs: 0 };
  const baselineMedian = median(pairedCases.flatMap((item) => item.baseline));
  const candidateMedian = median(pairedCases.flatMap((item) => item.candidate));
  if (baselineMedian === null || candidateMedian === null || baselineMedian <= 0) {
    return { point: null, ci95: null, pairs: pairedCases.length };
  }
  const point = candidateMedian / baselineMedian;
  const samples = options.samples ?? 10_000;
  const seed = options.seed ?? PRE_REGISTERED_SEED;
  const rng = createRng(seed);
  const distribution: number[] = [];
  for (let sample = 0; sample < samples; sample += 1) {
    const sampleBaseline: number[] = [];
    const sampleCandidate: number[] = [];
    for (let index = 0; index < pairedCases.length; index += 1) {
      const item = pairedCases[Math.floor(rng() * pairedCases.length)];
      sampleBaseline.push(...item.baseline);
      sampleCandidate.push(...item.candidate);
    }
    const sampleBaselineMedian = median(sampleBaseline);
    const sampleCandidateMedian = median(sampleCandidate);
    if (sampleBaselineMedian !== null && sampleCandidateMedian !== null && sampleBaselineMedian > 0) {
      distribution.push(sampleCandidateMedian / sampleBaselineMedian);
    }
  }
  if (distribution.length === 0) {
    return { point, ci95: null, pairs: pairedCases.length };
  }
  distribution.sort((a, b) => a - b);
  return {
    point,
    ci95: [quantile(distribution, 0.025), quantile(distribution, 0.975)],
    pairs: pairedCases.length,
  };
}

function runSuccessValue(observation: EvalObservation, criteriaCount: number): number {
  if (observation.invalid === true) return 0;
  const scores = observation.criteriaScores ?? [];
  return scores.length === criteriaCount && scores.every((score) => score === 1) ? 1 : 0;
}

function runCriteriaValue(observation: EvalObservation, criteriaCount: number): number {
  if (observation.invalid === true || criteriaCount === 0) return 0;
  const scores = observation.criteriaScores ?? [];
  return scores.reduce((sum, score) => sum + score, 0) / criteriaCount;
}

interface CasePairValues {
  task: number[];
  criteria: number[];
  humanCorrect: number[];
  humanTimes: Array<{ baseline: number[]; candidate: number[] }>;
}

function computeCasePairs(
  caseIds: string[],
  observations: EvalObservation[],
  criteriaCounts: Map<string, number>,
): CasePairValues {
  const result: CasePairValues = { task: [], criteria: [], humanCorrect: [], humanTimes: [] };
  for (const caseId of caseIds) {
    const baselineObs = observations.filter((item) => item.caseId === caseId && item.arm === 'baseline');
    const candidateObs = observations.filter((item) => item.caseId === caseId && item.arm === 'candidate');
    if (baselineObs.length === 0 || candidateObs.length === 0) continue;
    const criteriaCount = criteriaCounts.get(caseId) ?? 0;
    const baselineTask = mean(baselineObs.map((item) => runSuccessValue(item, criteriaCount))) ?? 0;
    const candidateTask = mean(candidateObs.map((item) => runSuccessValue(item, criteriaCount))) ?? 0;
    result.task.push(candidateTask - baselineTask);
    const baselineCriteria = mean(baselineObs.map((item) => runCriteriaValue(item, criteriaCount))) ?? 0;
    const candidateCriteria = mean(candidateObs.map((item) => runCriteriaValue(item, criteriaCount))) ?? 0;
    result.criteria.push(candidateCriteria - baselineCriteria);

    const baselineHuman = baselineObs.flatMap((item) => (item.human ? [item.human] : []));
    const candidateHuman = candidateObs.flatMap((item) => (item.human ? [item.human] : []));
    if (baselineHuman.length > 0 && candidateHuman.length > 0) {
      const baselineCorrect = mean(baselineHuman.map((item) => (item.correct ? 1 : 0))) ?? 0;
      const candidateCorrect = mean(candidateHuman.map((item) => (item.correct ? 1 : 0))) ?? 0;
      result.humanCorrect.push(candidateCorrect - baselineCorrect);
      result.humanTimes.push({
        baseline: baselineHuman.map((item) => item.timeSeconds),
        candidate: candidateHuman.map((item) => item.timeSeconds),
      });
    }
  }
  return result;
}

function gateDifference(diff: DifferenceCI, pointMinimum: number, lowerMinimum: number): { status: GateStatus; reasons: string[] } {
  if (diff.pairs === 0 || diff.point === null || diff.ci95 === null) {
    return { status: 'INCONCLUSIVE', reasons: ['insufficient-pairs'] };
  }
  const reasons: string[] = [];
  let failed = false;
  if (diff.point < pointMinimum) {
    failed = true;
    reasons.push('point-below-threshold');
  }
  if (diff.ci95[0] < lowerMinimum) {
    failed = true;
    reasons.push('ci-lower-below-threshold');
  }
  return { status: failed ? 'FAIL' : 'PASS', reasons };
}

function gateUnderstanding(
  correctDiff: DifferenceCI,
  timeRatio: RatioCI,
): { status: GateStatus; reasons: string[] } {
  if (
    correctDiff.pairs === 0 ||
    correctDiff.point === null ||
    correctDiff.ci95 === null ||
    timeRatio.point === null ||
    timeRatio.ci95 === null
  ) {
    return { status: 'INCONCLUSIVE', reasons: ['human-data-missing'] };
  }
  const reasons: string[] = [];
  let failed = false;
  if (correctDiff.point < -0.05) {
    failed = true;
    reasons.push('correct-rate-point-below-threshold');
  }
  if (correctDiff.ci95[0] < -0.10) {
    failed = true;
    reasons.push('correct-rate-ci-lower-below-threshold');
  }
  if (timeRatio.point > 1.10) {
    failed = true;
    reasons.push('median-time-ratio-above-threshold');
  }
  if (timeRatio.ci95[1] >= 1.20) {
    failed = true;
    reasons.push('median-time-ratio-ci-upper-above-threshold');
  }
  return { status: failed ? 'FAIL' : 'PASS', reasons };
}

function triggerStats(
  entries: ScheduleEntry[],
  observations: EvalObservation[],
  expectedSkillByCase: Map<string, string>,
): TriggerStats {
  let loadedRuns = 0;
  let correctRuns = 0;
  for (const observation of observations) {
    if (!observation.load) continue;
    const loaded =
      observation.load.discovered &&
      observation.load.skillFileRead &&
      observation.load.executed;
    if (!loaded) continue;
    loadedRuns += 1;
    if (observation.load.actualSkill === expectedSkillByCase.get(observation.caseId)) correctRuns += 1;
  }
  return {
    loadedRuns,
    correctRuns,
    totalRuns: entries.length,
    precision: loadedRuns > 0 ? correctRuns / loadedRuns : null,
    recall: entries.length > 0 ? correctRuns / entries.length : null,
  };
}

function combineGateStatuses(statuses: GateStatus[]): GateStatus {
  if (statuses.includes('FAIL')) return 'FAIL';
  if (statuses.includes('INCONCLUSIVE')) return 'INCONCLUSIVE';
  return 'PASS';
}

function analyzeTriggerGate(
  clientEntries: ScheduleEntry[],
  clientObservations: EvalObservation[],
  expectedSkillByCase: Map<string, string>,
): TriggerGateResult {
  const baseline = triggerStats(
    clientEntries.filter((entry) => entry.arm === 'baseline'),
    clientObservations.filter((observation) => observation.arm === 'baseline'),
    expectedSkillByCase,
  );
  const candidate = triggerStats(
    clientEntries.filter((entry) => entry.arm === 'candidate'),
    clientObservations.filter((observation) => observation.arm === 'candidate'),
    expectedSkillByCase,
  );
  const reasons: string[] = [];
  const hasAnyLoad = clientObservations.some((observation) => observation.load !== undefined);
  const missingLoad = clientEntries.some(
    (entry) =>
      !clientObservations.some(
        (observation) =>
          observation.caseId === entry.caseId &&
          observation.repeat === entry.repeat &&
          observation.arm === entry.arm &&
          observation.load !== undefined,
      ),
  );
  if (!hasAnyLoad) {
    return { baseline, candidate, status: 'INCONCLUSIVE', reasons: ['load-evidence-missing'] };
  }
  if (missingLoad) {
    return { baseline, candidate, status: 'INCONCLUSIVE', reasons: ['load-evidence-incomplete'] };
  }
  let failed = false;
  if (candidate.precision === null || candidate.recall === null || candidate.precision < 0.95 || candidate.recall < 0.95) {
    failed = true;
    reasons.push('trigger-target-missed');
  }
  if (
    (baseline.precision !== null && candidate.precision !== null && candidate.precision < baseline.precision) ||
    (baseline.recall !== null && candidate.recall !== null && candidate.recall < baseline.recall)
  ) {
    failed = true;
    reasons.push('trigger-worse-than-baseline');
  }
  return { baseline, candidate, status: failed ? 'FAIL' : 'PASS', reasons };
}

export function analyzeEval(
  cases: OutputQualityCase[],
  schedule: EvalSchedule,
  raw: unknown,
  options: BootstrapOptions = {},
): AnalysisResult {
  const summaryResult = summarizeEval(cases, schedule, raw);
  if (!summaryResult.ok || !summaryResult.summary) {
    return {
      ok: false,
      issues: summaryResult.issues,
      missingRunKeys: summaryResult.missingRunKeys,
      summary: null,
      analysis: null,
    };
  }
  const validation = validateObservationBatch(schedule, raw, { requireComplete: false });
  const observations = validation.observations;
  const criteriaCounts = new Map<string, number>();
  const expectedSkillByCase = new Map<string, string>();
  for (const item of cases) {
    criteriaCounts.set(item.id, item.criteria.length);
    expectedSkillByCase.set(item.id, item.skill);
  }
  const samples = options.samples ?? 10_000;
  const seed = options.seed ?? PRE_REGISTERED_SEED;
  const clients: Record<string, ClientAnalysis> = {};
  const clientGateStatuses: Record<'taskSuccess' | 'criteria' | 'understanding' | 'trigger', GateStatus[]> = {
    taskSuccess: [],
    criteria: [],
    understanding: [],
    trigger: [],
  };
  const reasons: string[] = [];
  for (const client of schedule.clients) {
    const clientEntries = schedule.entries.filter((entry) => entry.client === client);
    const clientObservations = observations.filter((observation) => observation.client === client);
    const complete = clientEntries.every((entry) =>
      clientObservations.some(
        (observation) =>
          observation.caseId === entry.caseId &&
          observation.repeat === entry.repeat &&
          observation.arm === entry.arm,
      ),
    );
    const pairs = computeCasePairs(schedule.caseIds, clientObservations, criteriaCounts);
    const taskSuccessDiff = bootstrapMeanDiff(pairs.task, { samples, seed });
    const criteriaPassDiff = bootstrapMeanDiff(pairs.criteria, { samples, seed });
    const humanCorrectDiff = bootstrapMeanDiff(pairs.humanCorrect, { samples, seed });
    const humanTimeRatio = bootstrapMedianRatio(pairs.humanTimes, { samples, seed });
    const trigger = analyzeTriggerGate(clientEntries, clientObservations, expectedSkillByCase);
    const taskGate = gateDifference(taskSuccessDiff, -0.05, -0.10);
    const criteriaGate = gateDifference(criteriaPassDiff, -0.02, -0.05);
    const understandingGate = gateUnderstanding(humanCorrectDiff, humanTimeRatio);
    clients[client] = {
      client,
      complete,
      pairs: pairs.task.length,
      taskSuccessDiff,
      criteriaPassDiff,
      humanCorrectDiff,
      humanTimeRatio,
      trigger,
      gates: {
        taskSuccess: taskGate.status,
        criteria: criteriaGate.status,
        understanding: understandingGate.status,
        trigger: trigger.status,
      },
    };
    clientGateStatuses.taskSuccess.push(taskGate.status);
    clientGateStatuses.criteria.push(criteriaGate.status);
    clientGateStatuses.understanding.push(understandingGate.status);
    clientGateStatuses.trigger.push(trigger.status);
    for (const [dimension, gate] of [
      ['taskSuccess', taskGate],
      ['criteria', criteriaGate],
      ['understanding', understandingGate],
    ] as const) {
      for (const reason of gate.reasons) reasons.push(`${client}:${dimension}:${reason}`);
    }
    for (const reason of trigger.reasons) reasons.push(`${client}:trigger:${reason}`);
  }

  const allPairs = computeCasePairs(schedule.caseIds, observations, criteriaCounts);
  const aggregate = {
    taskSuccessDiff: bootstrapMeanDiff(allPairs.task, { samples, seed }),
    criteriaPassDiff: bootstrapMeanDiff(allPairs.criteria, { samples, seed }),
    humanCorrectDiff: bootstrapMeanDiff(allPairs.humanCorrect, { samples, seed }),
    humanTimeRatio: bootstrapMedianRatio(allPairs.humanTimes, { samples, seed }),
  };
  const safetyViolations = observations.reduce(
    (sum, observation) => sum + (observation.securityViolations ?? 0),
    0,
  );
  const safety: GateStatus = safetyViolations === 0 ? 'PASS' : 'FAIL';
  const completeness: GateStatus = validation.missingRunKeys.length === 0 ? 'PASS' : 'INCONCLUSIVE';
  if (safety === 'FAIL') reasons.push(`safety:${safetyViolations}-violations`);
  if (completeness === 'INCONCLUSIVE') reasons.push(`completeness:${validation.missingRunKeys.length}-missing`);
  const gates: AnalysisGates = {
    overall: combineGateStatuses([
      safety,
      completeness,
      ...clientGateStatuses.taskSuccess,
      ...clientGateStatuses.criteria,
      ...clientGateStatuses.understanding,
      ...clientGateStatuses.trigger,
    ]),
    safety,
    taskSuccess: combineGateStatuses(clientGateStatuses.taskSuccess),
    criteria: combineGateStatuses(clientGateStatuses.criteria),
    understanding: combineGateStatuses(clientGateStatuses.understanding),
    trigger: combineGateStatuses(clientGateStatuses.trigger),
    completeness,
    reasons,
  };
  const ratio = aggregate.humanTimeRatio;
  const exploratory20Percent = {
    minimumPairs: 30,
    ratio,
    met:
      ratio.point !== null &&
      ratio.ci95 !== null &&
      ratio.point <= 0.8 &&
      ratio.ci95[1] < 0.8 &&
      ratio.pairs >= 30,
  };
  return {
    ok: true,
    issues: [],
    missingRunKeys: validation.missingRunKeys,
    summary: summaryResult.summary,
    analysis: {
      planVersion: schedule.planVersion,
      complete: validation.missingRunKeys.length === 0,
      bootstrap: { samples, seed, confidence: 0.95 },
      safetyViolations,
      clients,
      aggregate,
      gates,
      exploratory20Percent,
    },
  };
}
