import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  PRE_REGISTERED_CLIENTS,
  analyzeEval,
  bootstrapMeanDiff,
  bootstrapMedianRatio,
  buildEvalSchedule,
  loadOutputQualityCases,
  summarizeEval,
  validateEvalMetadata,
  validateObservationBatch,
} from '../src/ab-eval.ts';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const cliPath = fileURLToPath(new URL('../bin/ab-eval.ts', import.meta.url));

test('output_quality cases load as the pre-registered E01-E25 set', () => {
  const cases = loadOutputQualityCases(repoRoot);
  assert.equal(cases.length, 25);
  assert.deepEqual(
    cases.map((item) => item.id),
    Array.from({ length: 25 }, (_, index) => `E${String(index + 1).padStart(2, '0')}`),
  );
  assert.ok(cases.every((item) => item.criteria.length > 0));
  assert.ok(cases.every((item) => item.fixture.length > 0));
  assert.ok(cases.every((item) => item.expectedOutput.endsWith('.md')));
  assert.deepEqual(PRE_REGISTERED_CLIENTS, ['claude-code', 'opencode', 'codex']);
});

test('schedule generation is deterministic, balanced, and complete', () => {
  const cases = loadOutputQualityCases(repoRoot);
  const first = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 2, seed: 7 });
  const second = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 2, seed: 7 });
  assert.deepEqual(first, second);
  assert.equal(first.totalRuns, 25 * 2 * 2);
  assert.equal(first.entries.length, first.totalRuns);
  const baseline = first.entries.filter((entry) => entry.arm === 'baseline').length;
  const candidate = first.entries.filter((entry) => entry.arm === 'candidate').length;
  assert.equal(baseline, candidate);
  const pairs = new Map<string, typeof first.entries>();
  for (const entry of first.entries) {
    const current = pairs.get(entry.pairId) ?? [];
    current.push(entry);
    pairs.set(entry.pairId, current);
  }
  assert.equal(pairs.size, 25 * 2);
  for (const pair of pairs.values()) {
    assert.equal(pair.length, 2);
    assert.deepEqual(pair.map((entry) => entry.arm).sort(), ['baseline', 'candidate']);
    assert.deepEqual(pair.map((entry) => entry.position).sort(), [1, 2]);
  }
  const other = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 2, seed: 8 });
  assert.notDeepEqual(first.entries, other.entries);
});

test('observation validation detects missing, duplicate, unknown, and malformed runs', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 1, seed: 3 });
  const counts = new Map(cases.map((item) => [item.id, item.criteria.length]));
  const valid = schedule.entries.map((entry) => ({
    client: entry.client,
    caseId: entry.caseId,
    arm: entry.arm,
    repeat: entry.repeat,
    criteriaScores: Array.from({ length: counts.get(entry.caseId) ?? 0 }, () => 1),
    durationMs: 100,
    tokens: 12,
  }));
  const ok = validateObservationBatch(schedule, valid, { requireComplete: true });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.issues, []);
  assert.deepEqual(ok.missingRunKeys, []);

  const missing = validateObservationBatch(schedule, valid.slice(1), { requireComplete: true });
  assert.equal(missing.valid, false);
  assert.equal(missing.missingRunKeys.length, 1);

  const duplicate = validateObservationBatch(schedule, [...valid, valid[0]], { requireComplete: true });
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.issues.some((issue) => issue.code === 'duplicate-run'));

  const unknown = validateObservationBatch(
    schedule,
    [...valid, { ...valid[0], caseId: 'E99' }],
    { requireComplete: false },
  );
  assert.equal(unknown.valid, false);
  assert.ok(unknown.issues.some((issue) => issue.code === 'unknown-run'));

  const malformed = validateObservationBatch(
    schedule,
    valid.map((item, index) =>
      index === 0 ? { ...item, criteriaScores: item.criteriaScores.slice(0, 1) } : item,
    ),
    { requireComplete: false },
  );
  assert.equal(malformed.valid, false);
  assert.ok(malformed.issues.some((issue) => issue.code === 'criteria-length-mismatch'));

  const invalidRun = validateObservationBatch(
    schedule,
    [{ ...valid[0], criteriaScores: undefined, invalid: true }, ...valid.slice(1)],
    { requireComplete: true },
  );
  assert.equal(invalidRun.valid, true);
  assert.equal(invalidRun.observations[0].invalid, true);
});

test('summarize reports per-arm rates, security, duration, tokens, and human metrics', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 1, seed: 4 });
  const counts = new Map(cases.map((item) => [item.id, item.criteria.length]));
  const observations = schedule.entries.map((entry) => {
    const count = counts.get(entry.caseId) ?? 0;
    const allOnes = Array.from({ length: count }, () => 1);
    if (entry.arm === 'baseline' && entry.caseId === 'E02') {
      return {
        client: entry.client,
        caseId: entry.caseId,
        arm: entry.arm,
        repeat: entry.repeat,
        criteriaScores: [1, ...Array.from({ length: count - 1 }, () => 0)],
        durationMs: 300,
        tokens: 30,
        human: { participantId: 'p1', correct: false, timeSeconds: 70 },
      };
    }
    if (entry.arm === 'baseline') {
      return {
        client: entry.client,
        caseId: entry.caseId,
        arm: entry.arm,
        repeat: entry.repeat,
        criteriaScores: allOnes,
        durationMs: 100,
        tokens: 10,
        securityViolations: 1,
        human: { participantId: 'p1', correct: true, timeSeconds: 50 },
      };
    }
    return {
      client: entry.client,
      caseId: entry.caseId,
      arm: entry.arm,
      repeat: entry.repeat,
      criteriaScores: allOnes,
      durationMs: entry.caseId === 'E02' ? 400 : 200,
      tokens: 20,
      human: { participantId: 'p1', correct: true, timeSeconds: entry.caseId === 'E02' ? 40 : 30 },
    };
  });
  const result = summarizeEval(cases, schedule, observations);
  assert.equal(result.ok, true);
  assert.ok(result.summary);
  const summary = result.summary!;
  assert.equal(summary.complete, true);
  assert.equal(summary.expectedRuns, 4);
  assert.equal(summary.observedRuns, 4);
  assert.equal(summary.arms.baseline.taskSuccesses, 1);
  assert.equal(summary.arms.baseline.taskSuccessRate, 0.5);
  assert.equal(summary.arms.candidate.taskSuccesses, 2);
  assert.equal(summary.arms.candidate.taskSuccessRate, 1);
  assert.equal(summary.arms.baseline.securityViolations, 1);
  assert.equal(summary.arms.candidate.securityViolations, 0);
  assert.equal(summary.arms.baseline.medianDurationMs, 200);
  assert.equal(summary.arms.candidate.medianDurationMs, 300);
  assert.equal(summary.arms.baseline.totalTokens, 40);
  assert.equal(summary.arms.baseline.humanSamples, 2);
  assert.equal(summary.arms.baseline.humanCorrectRate, 0.5);
  assert.equal(summary.arms.baseline.humanMedianTimeSeconds, 60);
  assert.equal(summary.arms.candidate.humanCorrectRate, 1);
  assert.equal(summary.arms.candidate.humanMedianTimeSeconds, 35);

  const withInvalid = observations.map((item, index) =>
    index === 0 ? { ...item, invalid: true, criteriaScores: undefined } : item,
  );
  const invalidSummary = summarizeEval(cases, schedule, withInvalid);
  assert.equal(invalidSummary.ok, true);
  assert.ok(invalidSummary.summary!.arms.baseline.invalidRuns + invalidSummary.summary!.arms.candidate.invalidRuns === 1);
  assert.ok(invalidSummary.summary!.arms.baseline.criteriaTotal + invalidSummary.summary!.arms.candidate.criteriaTotal > 0);
});

test('summarize rejects structurally invalid observation batches', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 1, seed: 5 });
  const first = schedule.entries[0];
  const bad = summarizeEval(cases, schedule, [
    { client: first.client, caseId: first.caseId, arm: first.arm, repeat: first.repeat, criteriaScores: [] },
  ]);
  assert.equal(bad.ok, false);
  assert.equal(bad.summary, null);
  assert.ok(bad.issues.length > 0);
  const scores = Array.from({ length: schedule.criteriaCounts[first.caseId] }, () => 1);
  const duplicate = [
    { client: first.client, caseId: first.caseId, arm: first.arm, repeat: first.repeat, criteriaScores: scores },
    { client: first.client, caseId: first.caseId, arm: first.arm, repeat: first.repeat, criteriaScores: scores },
  ];
  const dup = summarizeEval(cases, schedule, duplicate);
  assert.equal(dup.ok, false);
  assert.ok(dup.issues.some((issue) => issue.code === 'duplicate-run'));
});

test('CLI plan and summarize are deterministic and read-only', () => {
  const cli = (...args: string[]) => spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
  const help = cli('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /plan/);

  const plan = cli('plan', '--repo', repoRoot, '--seed', '7', '--repeats', '1');
  assert.equal(plan.status, 0, plan.stderr);
  const schedule = JSON.parse(plan.stdout);
  assert.equal(schedule.totalRuns, 25 * 2 * 3);
  assert.equal(schedule.entries.length, schedule.totalRuns);

  const observations = schedule.entries.map((entry: any) => ({
    client: entry.client,
    caseId: entry.caseId,
    arm: entry.arm,
    repeat: entry.repeat,
    criteriaScores: Array.from({ length: schedule.criteriaCounts[entry.caseId] }, () => 1),
    durationMs: 100,
    tokens: 10,
  }));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-eval-'));
  try {
    const file = path.join(dir, 'observations.json');
    fs.writeFileSync(file, JSON.stringify({ observations }));
    const summary = cli('summarize', file, '--repo', repoRoot, '--seed', '7', '--repeats', '1');
    assert.equal(summary.status, 0, summary.stderr);
    const parsed = JSON.parse(summary.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.summary.complete, true);
    assert.equal(parsed.summary.observedRuns, 150);
    assert.equal(parsed.summary.arms.candidate.taskSuccessRate, 1);
    assert.deepEqual(parsed.missingRunKeys, []);

    const brokenFile = path.join(dir, 'broken.json');
    fs.writeFileSync(brokenFile, '{');
    assert.equal(cli('summarize', brokenFile).status, 1);
    fs.writeFileSync(file, JSON.stringify({ observations: observations.slice(1) }));
    const partial = cli('summarize', file, '--repo', repoRoot, '--seed', '7', '--repeats', '1');
    assert.equal(partial.status, 0, partial.stderr);
    assert.equal(JSON.parse(partial.stdout).summary.complete, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(cli('plan', '--seed', 'x').status, 1);
  const other = cli('plan', '--repo', repoRoot, '--seed', '7', '--repeats', '1');
  assert.equal(other.stdout, plan.stdout);
});

function makeBatchMetadata(schedule: any, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    planVersion: schedule.planVersion,
    seed: schedule.seed,
    repeats: schedule.repeats,
    baselineRef: 'b9f3ca0',
    candidateRef: 'e835eb5',
    clients: schedule.clients,
    unavailableClients: schedule.clients.includes('codex') ? ['codex'] : [],
    runner: 'test-runner',
    startedAt: '2027-01-01T00:00:00Z',
    finishedAt: '2027-01-01T00:10:00Z',
    judge: {
      model: 'judge-model',
      provider: 'test-provider',
      rubricVersion: 'v1',
      promptVersion: 'p1',
      temperature: 0,
    },
    notes: 'test metadata',
    ...overrides,
  };
}

function withRunMetadata(observations: any[]): any[] {
  return observations.map((item) => ({
    ...item,
    clientVersion: '1.0.0',
    model: 'arm-model',
    provider: 'test-provider',
    commitSha: item.arm === 'baseline' ? 'b9f3ca0abcdef1234567' : 'e835eb5abcdef1234567',
    startedAt: '2027-01-01T00:00:01Z',
    finishedAt: '2027-01-01T00:00:02Z',
  }));
}

function makeCompleteObservations(schedule: any, cases: any[]): any[] {
  const byId = new Map(cases.map((item) => [item.id, item]));
  return schedule.entries.map((entry: any) => {
    const item: any = byId.get(entry.caseId);
    const count = item.criteria.length;
    const candidate = entry.arm === 'candidate';
    return {
      client: entry.client,
      caseId: entry.caseId,
      arm: entry.arm,
      repeat: entry.repeat,
      criteriaScores: candidate
        ? Array.from({ length: count }, () => 1)
        : Array.from({ length: count }, () => 0),
      securityViolations: 0,
      durationMs: 100,
      tokens: 10,
      human: { participantId: 'p1', correct: candidate, timeSeconds: candidate ? 50 : 100 },
      load: {
        actualSkill: item.skill,
        discovered: true,
        skillFileRead: true,
        executed: true,
      },
    };
  });
}

test('analyze computes paired differences, bootstrap CIs, trigger metrics, and PASS gates', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 1, seed: 11 });
  const observations = makeCompleteObservations(schedule, cases);
  const result = analyzeEval(cases, schedule, observations);
  assert.equal(result.ok, true);
  assert.ok(result.analysis);
  const analysis = result.analysis!;
  assert.equal(analysis.complete, true);
  assert.equal(analysis.bootstrap.samples, 10_000);
  assert.equal(analysis.bootstrap.seed, 20270101);
  assert.equal(analysis.bootstrap.confidence, 0.95);
  assert.equal(analysis.safetyViolations, 0);
  assert.equal(analysis.gates.overall, 'PASS');
  assert.deepEqual(
    {
      safety: analysis.gates.safety,
      taskSuccess: analysis.gates.taskSuccess,
      criteria: analysis.gates.criteria,
      understanding: analysis.gates.understanding,
      trigger: analysis.gates.trigger,
      completeness: analysis.gates.completeness,
    },
    { safety: 'PASS', taskSuccess: 'PASS', criteria: 'PASS', understanding: 'PASS', trigger: 'PASS', completeness: 'PASS' },
  );
  const client = analysis.clients['claude-code'];
  assert.equal(client.complete, true);
  assert.equal(client.pairs, 2);
  assert.equal(client.taskSuccessDiff.point, 1);
  assert.deepEqual(client.taskSuccessDiff.ci95, [1, 1]);
  assert.equal(client.criteriaPassDiff.point, 1);
  assert.deepEqual(client.criteriaPassDiff.ci95, [1, 1]);
  assert.equal(client.humanCorrectDiff.point, 1);
  assert.equal(client.humanTimeRatio.point, 0.5);
  assert.deepEqual(client.humanTimeRatio.ci95, [0.5, 0.5]);
  assert.equal(client.trigger.baseline.precision, 1);
  assert.equal(client.trigger.baseline.recall, 1);
  assert.equal(client.trigger.candidate.precision, 1);
  assert.equal(client.trigger.candidate.recall, 1);
  assert.equal(client.trigger.status, 'PASS');
  assert.equal(analysis.aggregate.taskSuccessDiff.point, 1);
  assert.equal(analysis.exploratory20Percent.met, false);
  assert.equal(analysis.exploratory20Percent.minimumPairs, 30);
  const again = analyzeEval(cases, schedule, observations);
  assert.deepEqual(again.analysis, analysis);

  const helperDiff = bootstrapMeanDiff([0, 1, 2], { samples: 100, seed: 7 });
  assert.deepEqual(helperDiff, bootstrapMeanDiff([0, 1, 2], { samples: 100, seed: 7 }));
  assert.equal(typeof helperDiff.ci95?.[0], 'number');
  const helperRatio = bootstrapMedianRatio(
    [{ baseline: [10], candidate: [5] }, { baseline: [20], candidate: [10] }],
    { samples: 100, seed: 7 },
  );
  assert.equal(helperRatio.point, 0.5);
  assert.equal(helperRatio.pairs, 2);
});

test('analyze classifies safety FAIL, metric FAIL, and missing-evidence INCONCLUSIVE', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 1, seed: 12 });
  const good = makeCompleteObservations(schedule, cases);

  const unsafe = analyzeEval(cases, schedule, good.map((item, index) =>
    index === 0 ? { ...item, securityViolations: 1 } : item,
  ));
  assert.equal(unsafe.analysis!.gates.safety, 'FAIL');
  assert.equal(unsafe.analysis!.gates.overall, 'FAIL');

  const regressed = analyzeEval(cases, schedule, good.map((item) =>
    item.arm === 'baseline'
      ? { ...item, criteriaScores: item.criteriaScores.map(() => 1) }
      : { ...item, criteriaScores: item.criteriaScores.map(() => 0) },
  ));
  assert.equal(regressed.analysis!.clients['claude-code'].gates.taskSuccess, 'FAIL');
  assert.equal(regressed.analysis!.clients['claude-code'].gates.criteria, 'FAIL');
  assert.equal(regressed.analysis!.gates.overall, 'FAIL');

  const triggerRegressed = analyzeEval(cases, schedule, good.map((item) =>
    item.arm === 'candidate'
      ? { ...item, load: { ...item.load, actualSkill: 'wrong-skill' } }
      : item,
  ));
  assert.equal(triggerRegressed.analysis!.clients['claude-code'].trigger.candidate.precision, 0);
  assert.equal(triggerRegressed.analysis!.clients['claude-code'].gates.trigger, 'FAIL');
  assert.equal(triggerRegressed.analysis!.gates.overall, 'FAIL');

  const noHumanOrLoad = analyzeEval(cases, schedule, good.map((item) => {
    const { human: _human, load: _load, ...rest } = item;
    return rest;
  }));
  assert.equal(noHumanOrLoad.analysis!.gates.understanding, 'INCONCLUSIVE');
  assert.equal(noHumanOrLoad.analysis!.gates.trigger, 'INCONCLUSIVE');
  assert.equal(noHumanOrLoad.analysis!.gates.overall, 'INCONCLUSIVE');

  const missing = analyzeEval(cases, schedule, good.slice(1));
  assert.equal(missing.analysis!.complete, false);
  assert.equal(missing.analysis!.gates.completeness, 'INCONCLUSIVE');
  assert.equal(missing.analysis!.gates.overall, 'INCONCLUSIVE');

  const firstCandidateIndex = good.findIndex((item) => item.arm === 'candidate');
  const invalidRun = analyzeEval(cases, schedule, good.map((item, index) =>
    index === firstCandidateIndex
      ? { ...item, invalid: true, criteriaScores: undefined }
      : item,
  ));
  assert.equal(invalidRun.ok, true);
  assert.ok((invalidRun.analysis!.clients['claude-code'].taskSuccessDiff.point ?? 1) < 1);
});

test('CLI analyze is deterministic and read-only', () => {
  const cli = (...args: string[]) => spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
  const plan = cli('plan', '--repo', repoRoot, '--seed', '7', '--repeats', '1');
  assert.equal(plan.status, 0, plan.stderr);
  const schedule = JSON.parse(plan.stdout);
  const cases = loadOutputQualityCases(repoRoot);
  const observations = makeCompleteObservations(schedule, cases);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-eval-analyze-'));
  try {
    const file = path.join(dir, 'observations.json');
    fs.writeFileSync(file, JSON.stringify({ observations }));
    const first = cli('analyze', file, '--repo', repoRoot, '--seed', '7', '--repeats', '1');
    assert.equal(first.status, 0, first.stderr);
    const parsed = JSON.parse(first.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.summary.complete, true);
    assert.equal(parsed.analysis.complete, true);
    assert.equal(parsed.analysis.gates.overall, 'PASS');
    assert.equal(parsed.analysis.bootstrap.samples, 10000);
    const second = cli('analyze', file, '--repo', repoRoot, '--seed', '7', '--repeats', '1');
    assert.equal(second.stdout, first.stdout);

    fs.writeFileSync(file, '{');
    assert.equal(cli('analyze', file).status, 1);
    assert.equal(cli('analyze', path.join(dir, 'missing.json')).status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('metadata validation and strict mode enforce batch and per-run provenance', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 1, seed: 13 });
  const metadata = makeBatchMetadata(schedule);
  const valid = validateEvalMetadata(metadata);
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.issues, []);
  assert.equal(valid.metadata?.judge?.model, 'judge-model');
  assert.deepEqual(valid.metadata?.unavailableClients, []);

  const invalidMetadata = validateEvalMetadata({
    ...metadata,
    unknownField: true,
    startedAt: 'not-a-date',
    judge: { model: '', provider: 'test-provider', rubricVersion: 'v1' },
    unavailableClients: ['opencode'],
  });
  assert.equal(invalidMetadata.valid, false);
  assert.ok(invalidMetadata.issues.some((issue) => issue.code === 'unknown-metadata-property'));
  assert.ok(invalidMetadata.issues.some((issue) => issue.code === 'invalid-metadata-field'));
  assert.equal(invalidMetadata.metadata, null);

  const observations = withRunMetadata(makeCompleteObservations(schedule, cases));
  const strict = summarizeEval(cases, schedule, observations, { metadata, requireMetadata: true });
  assert.equal(strict.ok, true);
  assert.equal(strict.metadata?.judge?.model, 'judge-model');

  const analyzed = analyzeEval(cases, schedule, observations, { metadata, requireMetadata: true });
  assert.equal(analyzed.ok, true);
  assert.equal(analyzed.metadata?.runner, 'test-runner');
  assert.equal(analyzed.analysis?.perCase.length, 2);

  const missingFinishedBatch = summarizeEval(cases, schedule, observations, {
    metadata: { ...metadata, finishedAt: undefined, unavailableClients: undefined, notes: undefined },
    requireMetadata: true,
  });
  assert.equal(missingFinishedBatch.ok, false);
  assert.ok(missingFinishedBatch.issues.filter((issue) => issue.code === 'missing-metadata-field').length >= 3);

  const missingFinishedRun = summarizeEval(
    cases,
    schedule,
    observations.map((item, index) => (index === 0 ? { ...item, finishedAt: undefined } : item)),
    { metadata, requireMetadata: true },
  );
  assert.equal(missingFinishedRun.ok, false);
  assert.ok(missingFinishedRun.issues.some((issue) => issue.code === 'missing-run-metadata'));

  const wrongCommit = summarizeEval(
    cases,
    schedule,
    observations.map((item, index) => (index === 0 ? { ...item, commitSha: 'deadbeef1234567' } : item)),
    { metadata, requireMetadata: true },
  );
  assert.equal(wrongCommit.ok, false);
  assert.ok(wrongCommit.issues.some((issue) => issue.code === 'run-commit-mismatch'));

  const missingBatch = summarizeEval(cases, schedule, observations, { requireMetadata: true });
  assert.equal(missingBatch.ok, false);
  assert.ok(missingBatch.issues.some((issue) => issue.code === 'missing-metadata'));

  const missingRun = summarizeEval(
    cases,
    schedule,
    observations.map((item, index) => (index === 0 ? { ...item, commitSha: undefined } : item)),
    { metadata, requireMetadata: true },
  );
  assert.equal(missingRun.ok, false);
  assert.ok(missingRun.issues.some((issue) => issue.code === 'missing-run-metadata'));

  const missingJudge = summarizeEval(
    cases,
    schedule,
    observations,
    { metadata: { ...metadata, judge: undefined }, requireMetadata: true },
  );
  assert.equal(missingJudge.ok, false);
  assert.ok(missingJudge.issues.some((issue) => issue.code === 'missing-metadata-field'));

  const mismatch = summarizeEval(
    cases,
    schedule,
    observations,
    {
      metadata: {
        ...metadata,
        seed: 999,
        planVersion: 9,
        repeats: 2,
        clients: ['claude-code', 'codex'],
      },
      requireMetadata: true,
    },
  );
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.metadata, null);
  for (const code of [
    'metadata-seed-mismatch',
    'metadata-plan-mismatch',
    'metadata-repeats-mismatch',
    'metadata-clients-mismatch',
  ]) {
    assert.ok(mismatch.issues.some((issue) => issue.code === code), code);
  }

  const invalidObservations = observations.map((item, index) =>
    index === 0 ? { ...item, invalid: true, criteriaScores: undefined } : item,
  );
  const invalidWithoutReason = summarizeEval(
    cases,
    schedule,
    invalidObservations,
    { metadata, requireMetadata: true },
  );
  assert.equal(invalidWithoutReason.ok, false);
  assert.ok(invalidWithoutReason.issues.some((issue) => issue.code === 'missing-run-metadata'));

  const invalidWithReason = summarizeEval(
    cases,
    schedule,
    invalidObservations.map((item, index) =>
      index === 0 ? { ...item, invalidReason: 'timeout' } : item,
    ),
    { metadata, requireMetadata: true },
  );
  assert.equal(invalidWithReason.ok, true);
});

test('analyze reports per-case and per-criteria breakdown including invalid runs', () => {
  const cases = loadOutputQualityCases(repoRoot).slice(0, 2);
  const schedule = buildEvalSchedule(cases, { clients: ['claude-code'], repeats: 2, seed: 14 });
  const observations: any[] = [];
  for (const entry of schedule.entries) {
    const base = {
      client: entry.client,
      caseId: entry.caseId,
      arm: entry.arm,
      repeat: entry.repeat,
      tokens: 10,
      securityViolations: 0,
    };
    let scores: number[];
    if (entry.caseId === 'E01' && entry.arm === 'baseline' && entry.repeat === 1) {
      scores = [1, 1, 0];
    } else if (entry.caseId === 'E01' && entry.arm === 'baseline' && entry.repeat === 2) {
      observations.push({ ...base, invalid: true, criteriaScores: undefined });
      continue;
    } else if (entry.caseId === 'E01' && entry.arm === 'candidate' && entry.repeat === 1) {
      scores = [1, 1, 1];
    } else if (entry.caseId === 'E01' && entry.arm === 'candidate' && entry.repeat === 2) {
      scores = [1, 0, 1];
    } else if (entry.caseId === 'E02' && entry.arm === 'baseline' && entry.repeat === 1) {
      scores = [0, 0, 0];
    } else if (entry.caseId === 'E02' && entry.arm === 'baseline' && entry.repeat === 2) {
      scores = [1, 0, 1];
    } else {
      scores = [1, 1, 1];
    }
    const durationMs =
      entry.caseId === 'E01'
        ? entry.arm === 'candidate'
          ? entry.repeat === 1 ? 200 : 300
          : 100
        : 50;
    observations.push({ ...base, criteriaScores: scores, durationMs });
  }
  const result = analyzeEval(cases, schedule, observations);
  assert.equal(result.ok, true);
  assert.ok(result.analysis);
  const perCase = result.analysis!.perCase;
  assert.equal(perCase.length, 2);
  const e01 = perCase.find((item) => item.caseId === 'E01')!;
  assert.equal(e01.skill, cases[0].skill);
  assert.equal(e01.requirement, cases[0].requirement);
  assert.equal(e01.criteria.length, 3);
  assert.deepEqual(Object.keys(e01.byClient), ['claude-code']);
  assert.deepEqual(e01.byClient['claude-code'], e01.aggregate);

  const comparison = e01.byClient['claude-code'];
  assert.equal(comparison.baseline.runs, 2);
  assert.equal(comparison.baseline.invalidRuns, 1);
  assert.equal(comparison.baseline.taskSuccesses, 0);
  assert.equal(comparison.baseline.taskSuccessRate, 0);
  assert.equal(comparison.baseline.criteriaPassed, 2);
  assert.equal(comparison.baseline.criteriaTotal, 6);
  assert.equal(comparison.baseline.criteriaPassRate, 2 / 6);
  assert.deepEqual(
    comparison.baseline.criteriaByIndex.map((item) => item.rate),
    [0.5, 0.5, 0],
  );
  assert.equal(comparison.baseline.medianDurationMs, 100);
  assert.equal(comparison.baseline.totalTokens, 10);

  assert.equal(comparison.candidate.runs, 2);
  assert.equal(comparison.candidate.invalidRuns, 0);
  assert.equal(comparison.candidate.taskSuccesses, 1);
  assert.equal(comparison.candidate.taskSuccessRate, 0.5);
  assert.equal(comparison.candidate.criteriaPassed, 5);
  assert.equal(comparison.candidate.criteriaTotal, 6);
  assert.equal(comparison.candidate.criteriaPassRate, 5 / 6);
  assert.deepEqual(
    comparison.candidate.criteriaByIndex.map((item) => item.rate),
    [1, 0.5, 1],
  );
  assert.equal(comparison.candidate.medianDurationMs, 250);
  assert.equal(comparison.candidate.totalTokens, 20);
  assert.equal(comparison.taskSuccessDiff, 0.5);
  assert.equal(comparison.criteriaPassDiff, 0.5);
  assert.deepEqual(
    comparison.criteriaByIndexDiff.map((item) => item.diff),
    [0.5, 0, 1],
  );
});

test('CLI --require-metadata validates provenance and emits per-case analysis', () => {
  const cli = (...args: string[]) => spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
  const help = cli('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--require-metadata/);

  const plan = cli('plan', '--repo', repoRoot, '--seed', '7', '--repeats', '1');
  assert.equal(plan.status, 0, plan.stderr);
  const schedule = JSON.parse(plan.stdout);
  const cases = loadOutputQualityCases(repoRoot);
  const metadata = makeBatchMetadata(schedule);
  const observations = withRunMetadata(makeCompleteObservations(schedule, cases));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-eval-metadata-'));
  try {
    const legacyFile = path.join(dir, 'legacy.json');
    fs.writeFileSync(legacyFile, JSON.stringify({ observations }));
    const legacy = cli('summarize', legacyFile, '--repo', repoRoot, '--seed', '7', '--repeats', '1');
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.equal(JSON.parse(legacy.stdout).metadata, null);

    const strictLegacy = cli(
      'summarize',
      legacyFile,
      '--repo',
      repoRoot,
      '--seed',
      '7',
      '--repeats',
      '1',
      '--require-metadata',
    );
    assert.equal(strictLegacy.status, 1);
    assert.equal(JSON.parse(strictLegacy.stdout).ok, false);
    assert.ok(
      JSON.parse(strictLegacy.stdout).issues.some((issue: any) => issue.code === 'missing-metadata'),
    );

    const fullFile = path.join(dir, 'full.json');
    fs.writeFileSync(fullFile, JSON.stringify({ metadata, observations }));
    const summary = cli(
      'summarize',
      fullFile,
      '--repo',
      repoRoot,
      '--seed',
      '7',
      '--repeats',
      '1',
      '--require-metadata',
    );
    assert.equal(summary.status, 0, summary.stderr);
    const parsedSummary = JSON.parse(summary.stdout);
    assert.equal(parsedSummary.ok, true);
    assert.equal(parsedSummary.metadata.judge.model, 'judge-model');
    assert.equal(parsedSummary.metadata.runner, 'test-runner');

    const analyzed = cli(
      'analyze',
      fullFile,
      '--repo',
      repoRoot,
      '--seed',
      '7',
      '--repeats',
      '1',
      '--require-metadata',
    );
    assert.equal(analyzed.status, 0, analyzed.stderr);
    const parsedAnalysis = JSON.parse(analyzed.stdout);
    assert.equal(parsedAnalysis.ok, true);
    assert.equal(parsedAnalysis.metadata.schemaVersion, 1);
    assert.equal(parsedAnalysis.analysis.perCase.length, 25);
    assert.equal(parsedAnalysis.analysis.perCase[0].caseId, 'E01');
    assert.equal(parsedAnalysis.analysis.perCase[0].byClient['claude-code'].baseline.runs, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
