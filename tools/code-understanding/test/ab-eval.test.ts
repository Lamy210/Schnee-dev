import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  PRE_REGISTERED_CLIENTS,
  buildEvalSchedule,
  loadOutputQualityCases,
  summarizeEval,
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
