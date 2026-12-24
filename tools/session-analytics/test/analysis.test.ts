import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mergeIntervals, unionMs, buildReport, renderMarkdown, reportToJson, type ReportModel } from '../src/report.ts';
import { validateEvent, type SessionEvent } from '../src/contract.ts';
import { FIXTURE_EVENTS, readFixtureEvents } from './helpers.ts';

function fixtureEvents(): SessionEvent[] {
  return readFixtureEvents().map((raw) => {
    const res = validateEvent(raw);
    assert.equal(res.ok, true, JSON.stringify(raw));
    if (!res.ok) throw new Error(res.reason);
    return res.event;
  });
}

function ev(partial: Record<string, unknown>): SessionEvent {
  const raw = {
    schemaVersion: 1,
    cli: 'claude-code',
    cliVersion: '0.0.0-fictional',
    confidence: 'measured',
    ...partial,
  };
  const res = validateEvent(raw);
  if (!res.ok) throw new Error(`invalid test event: ${res.reason}`);
  return res.event;
}

test('union of intervals merges overlapping and parallel intervals without double counting', () => {
  const intervals = [
    { startMs: 0, endMs: 10 },
    { startMs: 5, endMs: 15 },
    { startMs: 15, endMs: 20 },
    { startMs: 100, endMs: 110 },
    { startMs: 105, endMs: 120 },
  ];
  assert.equal(unionMs(intervals), 20 + 20);
  assert.notEqual(unionMs(intervals), 10 * 3 + 15);
  const merged = mergeIntervals(intervals);
  assert.deepEqual(merged, [
    { startMs: 0, endMs: 20 },
    { startMs: 100, endMs: 120 },
  ]);
  // identical parallel intervals count once
  assert.equal(unionMs([{ startMs: 5, endMs: 9 }, { startMs: 5, endMs: 9 }]), 4);
  assert.equal(unionMs([]), 0);
});

test('parallel subagents do not double count elapsed; agent busy and tool time are separate', () => {
  const events: SessionEvent[] = [
    ev({ eventId: 'e1', ts: '2030-02-01T00:00:00.000Z', sessionId: 'S', type: 'session.start' }),
    ev({ eventId: 'e2', ts: '2030-02-01T00:00:00.000Z', sessionId: 'S', type: 'user.prompt', turnId: 't1' }),
    ev({ eventId: 'e3', ts: '2030-02-01T00:00:00.000Z', sessionId: 'S', type: 'turn.start', turnId: 't1' }),
    ev({ eventId: 'e4', ts: '2030-02-01T00:01:00.000Z', sessionId: 'S', type: 'agent.start', agentId: 'agent-1' }),
    ev({ eventId: 'e5', ts: '2030-02-01T00:01:00.000Z', sessionId: 'S', type: 'tool.start', tool: 'Read', agentId: 'agent-1', evidenceRef: 'r1' }),
    ev({ eventId: 'e6', ts: '2030-02-01T00:03:00.000Z', sessionId: 'S', type: 'agent.start', agentId: 'agent-2' }),
    ev({ eventId: 'e7', ts: '2030-02-01T00:03:00.000Z', sessionId: 'S', type: 'tool.start', tool: 'Edit', agentId: 'agent-2', evidenceRef: 'r2' }),
    ev({ eventId: 'e8', ts: '2030-02-01T00:05:00.000Z', sessionId: 'S', type: 'tool.end', tool: 'Read', agentId: 'agent-1', evidenceRef: 'r1', durationMs: 240000 }),
    ev({ eventId: 'e9', ts: '2030-02-01T00:05:00.000Z', sessionId: 'S', type: 'agent.end', agentId: 'agent-1' }),
    ev({ eventId: 'e10', ts: '2030-02-01T00:07:00.000Z', sessionId: 'S', type: 'tool.end', tool: 'Edit', agentId: 'agent-2', evidenceRef: 'r2', durationMs: 240000 }),
    ev({ eventId: 'e11', ts: '2030-02-01T00:07:00.000Z', sessionId: 'S', type: 'agent.end', agentId: 'agent-2' }),
    ev({ eventId: 'e12', ts: '2030-02-01T00:10:00.000Z', sessionId: 'S', type: 'turn.end', turnId: 't1', result: 'completed' }),
    ev({ eventId: 'e13', ts: '2030-02-01T00:10:00.000Z', sessionId: 'S', type: 'session.end' }),
  ];
  const r = buildReport(events, { scope: 'session', sessionId: 'S' });
  // Turn span 00:00..00:10 = 600s; agent/tool overlaps must NOT add to elapsed.
  assert.equal(r.elapsed.unionMs, 600000);
  const cat = Object.fromEntries(r.categories.map((c) => [c.category, c.ms]));
  assert.equal(cat.investigation, 120000); // 00:01..00:03
  assert.equal(cat.implementation, 240000); // 00:03..00:07 priority over investigation overlap
  assert.equal(cat.other, 240000); // 00:00..00:01 + 00:07..00:10
  assert.equal(r.categories.reduce((a, c) => a + c.ms, 0), r.elapsed.unionMs);

  const main = r.agentBusy.find((a) => a.agent === 'main');
  const a1 = r.agentBusy.find((a) => a.agent === 'agent-1');
  const a2 = r.agentBusy.find((a) => a.agent === 'agent-2');
  assert.equal(main?.busyMs, 600000);
  assert.equal(a1?.busyMs, 240000);
  assert.equal(a2?.busyMs, 240000);
  // agent busy sum counts parallel agents separately (labelled), unlike elapsed union.
  assert.equal(r.agentBusyTotalMs, 1080000);
  assert.ok(r.agentBusyTotalMs > r.elapsed.unionMs);
  // tool union: Read 00:01..00:05 + Edit 00:03..00:07 = 00:01..00:07 = 360s (not 480s)
  assert.equal(r.toolTime.unionMs, 360000);
});

test('unknown is never converted to 0: missing end event yields unclosed span, missing end and null estimate/tokens', () => {
  const events = fixtureEvents().filter((e) => e.sessionId === 'FICTIONAL-B');
  const r = buildReport(events, { scope: 'session', sessionId: 'FICTIONAL-B' });
  assert.equal(r.elapsed.unionMs, 60000); // only the closed Read span is measured
  assert.equal(r.unobserved.missingEndSessions.length, 1);
  assert.equal(r.unobserved.missingEndSessions[0].sessionId, 'FICTIONAL-B');
  assert.ok(r.unobserved.unclosedSpans.some((u) => u.kind === 'turn.start' && u.startEventId === 'fict-b-turn-start'));
  assert.ok(r.unobserved.unknownGapsMs > 0);
  assert.equal(r.estimate.available, false);
  assert.equal(r.estimate.ms, null);
  assert.equal(r.estimateVsActual.differenceMs, null);
  assert.equal(r.tokens.available, false);
  assert.equal(r.tokens.total, null);
  assert.equal(r.cost.available, false);
  assert.equal(r.cost.totalUsd, null);
  const md = renderMarkdown(r);
  assert.match(md, /見積もり: 不明/);
  assert.match(md, /tokens: 不明/);
  assert.match(md, /コスト: 不明/);
  assert.match(md, /session\.end なし/);
  assert.match(md, /0 分として扱わない/);
});

test('fixture FICTIONAL-A metrics: union elapsed, categories, parallel dedupe, proposal vs invocation', () => {
  const events = fixtureEvents().filter((e) => e.sessionId === 'FICTIONAL-A');
  const r = buildReport(events, { scope: 'session', sessionId: 'FICTIONAL-A' });
  assert.equal(r.elapsed.unionMs, 1915000); // 31m55s
  assert.equal(r.elapsed.wallSpanMs, 2520000); // 42m
  assert.equal(r.elapsed.gapMs, 605000); // 10m5s unobserved
  assert.equal(r.unobserved.unknownGapsMs, 605000);
  assert.equal(r.unobserved.gaps.length, 3);
  assert.ok(r.unobserved.gaps.some((g) => g.ms === 480000)); // 8m gap 10:12..10:20
  assert.equal(r.estimate.available, true);
  assert.equal(r.estimate.ms, 1800000);
  assert.equal(r.estimateVsActual.differenceMs, 115000); // +1m55s
  const cat = Object.fromEntries(r.categories.map((c) => [c.category, c.ms]));
  assert.equal(cat.test, 270000);
  assert.equal(cat.wait, 40000);
  assert.equal(cat['hook-failure'], 60000);
  assert.equal(cat.review, 340000);
  assert.equal(cat.implementation, 180000);
  assert.equal(cat.investigation, 380000);
  assert.equal(cat.other, 645000);
  assert.equal(r.categories.reduce((a, c) => a + c.ms, 0), 1915000);
  // agent busy main == elapsed for turn-covered session; subagents parallel
  assert.equal(r.agentBusy.find((a) => a.agent === 'main')?.busyMs, 1915000);
  assert.equal(r.agentBusy.find((a) => a.agent === 'agent-explore-1')?.busyMs, 540000);
  assert.equal(r.agentBusy.find((a) => a.agent === 'agent-general-1')?.busyMs, 360000);
  // proposals are NOT invocations
  assert.equal(r.counts.proposals, 1);
  assert.equal(r.proposals[0].skill, 'schnee-debug');
  assert.equal(r.proposals[0].result, 'rejected');
  assert.equal(r.counts.skillsInvoked, 3);
  const debug = r.skills.find((s) => s.skill === 'schnee-debug');
  assert.equal(debug?.invoked, 1);
  assert.equal(debug?.executed, 1);
  // rechecks / revisions
  assert.equal(r.revisions.testFailures, 1);
  assert.equal(r.revisions.testPassed, 1);
  assert.equal(r.revisions.testRerunsAfterFailure, 1);
  assert.equal(r.revisions.repeatedSkillExtras, 1);
  // wait/question latency and hook failure
  assert.equal(r.waiting.questionLatency.count, 1);
  assert.equal(r.waiting.questionLatency.totalMs, 40000);
  assert.equal(r.hookFailures.count, 1);
  assert.equal(r.hookFailures.totalMs, 60000);
  // bottlenecks top 3 with evidence ids and timestamps
  assert.equal(r.bottlenecks.length, 3);
  for (const b of r.bottlenecks) {
    assert.ok(b.evidence.length > 0, `bottleneck ${b.rank} has evidence`);
    assert.ok(b.evidence.every((e) => e.eventId && e.ts));
  }
  // counterfactual is explicitly estimated
  assert.equal(r.counterfactual.available, true);
  assert.equal(r.counterfactual.confidence, 'estimated');
  assert.ok((r.counterfactual.assumptions ?? []).length >= 3);
  assert.match(r.counterfactual.statement ?? '', /推定/);
  // hypotheses labelled measured vs inferred
  assert.ok(r.hypotheses.some((h) => h.kind === 'measured'));
  assert.ok(r.hypotheses.some((h) => h.kind === 'inferred'));
  // experiments: 1..3 each with trigger/action/success
  assert.ok(r.experiments.length >= 1 && r.experiments.length <= 3);
  for (const x of r.experiments) {
    assert.ok(x.trigger && x.action && x.successCriterion);
  }
  // tokens/cost unknown
  assert.equal(r.tokens.available, false);
  assert.equal(r.tokens.total, null);
  assert.equal(r.cost.totalUsd, null);
  // overlap metrics exclude turn containment
  assert.equal(r.overlap.executionOverlapMs, 420000);
  assert.equal(r.overlap.parallelAgentOverlapMs, 360000);
  assert.ok(r.wentWell.some((w) => w.includes('ツール実行の重複')));
  assert.ok(r.wentWell.some((w) => w.includes('サブエージェント並列の重複')));
  assert.equal(r.wentWell.some((w) => w.includes('47分40秒')), false);
});

test('stale user.prompt never invents a turn interval; unmatched turn.end becomes unclosed span', () => {
  const baseTs = '2030-02-02T00:00:00.000Z';
  const t = (min: number, sec = 0) =>
    new Date(new Date(baseTs).getTime() + min * 60000 + sec * 1000).toISOString();
  const events: SessionEvent[] = [
    ev({ eventId: 'p1', ts: t(0), sessionId: 'S', type: 'user.prompt', turnId: 't1' }),
    ev({ eventId: 's1', ts: t(0), sessionId: 'S', type: 'turn.start', turnId: 't1' }),
    ev({ eventId: 'e1', ts: t(1), sessionId: 'S', type: 'turn.end', turnId: 't1', result: 'completed' }),
    ev({ eventId: 'p2', ts: t(10), sessionId: 'S', type: 'user.prompt', turnId: 't2' }),
    ev({ eventId: 's2', ts: t(10), sessionId: 'S', type: 'turn.start', turnId: 't2' }),
    ev({ eventId: 'e2', ts: t(11), sessionId: 'S', type: 'turn.end', turnId: 't2', result: 'completed' }),
    // Stray/duplicate Stop at 00:20 with no matching turn.start.
    ev({ eventId: 'e3', ts: t(20), sessionId: 'S', type: 'turn.end', turnId: 't1', result: 'completed' }),
    ev({ eventId: 'se', ts: t(20), sessionId: 'S', type: 'session.end' }),
  ];
  const r = buildReport(events, { scope: 'session', sessionId: 'S' });
  assert.equal(r.elapsed.unionMs, 120000); // 2 minutes, NOT 20 minutes
  assert.equal(r.elapsed.wallSpanMs, 1200000); // 20 minutes
  assert.equal(r.elapsed.gapMs, 1080000); // 18 minutes outside elapsed
  assert.equal(r.unobserved.userWaitGapsMs, 540000); // 9m turn end -> next prompt (derived wait)
  assert.equal(r.unobserved.unknownGapsMs, 540000); // 9m tail after stray turn.end (unknown)
  const stray = r.unobserved.unclosedSpans.filter((u) => u.kind === 'turn.end-without-start');
  assert.equal(stray.length, 1);
  assert.equal(stray[0].startEventId, 'e3');
  assert.equal(r.unobserved.gaps.some((g) => g.ms === 540000), true); // 9m between turns or tail
  assert.equal(r.categories.reduce((a, c) => a + c.ms, 0), r.elapsed.unionMs);
});

test('turnId mismatch is never paired by position; fallback works only without turn.start', () => {
  const events: SessionEvent[] = [
    ev({ eventId: 's1', ts: '2030-02-03T00:00:00.000Z', sessionId: 'S', type: 'turn.start', turnId: 't1' }),
    ev({ eventId: 'e2', ts: '2030-02-03T00:05:00.000Z', sessionId: 'S', type: 'turn.end', turnId: 't2' }),
  ];
  const r = buildReport(events, { scope: 'session', sessionId: 'S' });
  assert.equal(r.elapsed.unionMs, 0);
  assert.ok(r.unobserved.unclosedSpans.some((u) => u.kind === 'turn.end-without-start' && u.startEventId === 'e2'));
  assert.ok(r.unobserved.unclosedSpans.some((u) => u.kind === 'turn.start' && u.startEventId === 's1'));

  // Producer that never emits turn.start: user.prompt fallback still works and is consumed.
  const events2: SessionEvent[] = [
    ev({ eventId: 'p1', ts: '2030-02-03T00:00:00.000Z', sessionId: 'P', type: 'user.prompt', turnId: 'a' }),
    ev({ eventId: 'e1', ts: '2030-02-03T00:01:00.000Z', sessionId: 'P', type: 'turn.end', turnId: 'a' }),
    ev({ eventId: 'e2', ts: '2030-02-03T00:02:00.000Z', sessionId: 'P', type: 'turn.end', turnId: 'a' }),
  ];
  const r2 = buildReport(events2, { scope: 'session', sessionId: 'P' });
  assert.equal(r2.elapsed.unionMs, 60000);
  assert.equal(r2.unobserved.unclosedSpans.filter((u) => u.kind === 'turn.end-without-start').length, 1);
});

test('duration-derived interval extends data-period domain and keeps elapsed <= wallSpan', () => {
  const sameTs = '2030-02-04T12:00:00.000Z';
  const events: SessionEvent[] = [
    ev({ eventId: 'a', ts: sameTs, sessionId: 'D', type: 'session.start' }),
    ev({ eventId: 'b', ts: sameTs, sessionId: 'D', type: 'tool.end', tool: 'Bash', evidenceRef: 'toolu_derived', durationMs: 60000 }),
    ev({ eventId: 'c', ts: sameTs, sessionId: 'D', type: 'session.end' }),
  ];
  const r = buildReport(events, { scope: 'session', sessionId: 'D' });
  assert.equal(r.elapsed.unionMs, 60000);
  assert.equal(r.elapsed.wallSpanMs, 60000);
  assert.equal(r.elapsed.gapMs, 0);
  assert.equal(r.unobserved.gaps.length, 0);
  assert.equal(r.dataPeriod.firstTs, '2030-02-04T11:59:00.000Z');
  assert.equal(r.dataPeriod.lastTs, sameTs);
  assert.equal(r.elapsed.spanWarning, undefined);
});

test('report markdown contains all required sections; JSON round-trips', () => {
  const all = fixtureEvents();
  const rAll = buildReport(all, { scope: 'all', sessionId: null });
  const md = renderMarkdown(rAll);
  for (const heading of [
    '## 1. 対象とデータ期間（未観測区間）',
    '## 2. 見積もり vs 実測 elapsed（タイムラインと内訳）',
    '## 3. ボトルネック上位3件（実測・証拠付き）',
    '## 4. 原因仮説（実測 / 推定）',
    '## 5. 反実仮想（推定・実測ではない）',
    '## 6. うまくいった点と次回の実験',
    '## 7. 週別・タスク別の比較（データがある場合）',
  ]) {
    assert.ok(md.includes(heading), `missing heading: ${heading}`);
  }
  assert.match(md, /個人の評価・責任追及には使わない/);
  assert.match(md, /【実測】/);
  assert.match(md, /【推定】/);
  assert.match(md, /トリガー/);
  assert.match(md, /アクション/);
  assert.match(md, /成功条件/);
  // weekly/per-task comparison exists and does not rank by duration
  assert.equal(rAll.comparisons.available, true);
  assert.equal(rAll.comparisons.weeks.length, 2);
  assert.deepEqual(rAll.comparisons.weeks.map((w) => w.week), ['2030-W02', '2030-W03']);
  assert.deepEqual(rAll.comparisons.tasks.map((t) => t.taskId), ['task-fictional-a', 'task-fictional-b', 'task-fictional-c']);
  // Aggregate estimate totals are partial/unknown when a constituent session lacks an estimate.
  const w02 = rAll.comparisons.weeks.find((w) => w.week === '2030-W02');
  const w03 = rAll.comparisons.weeks.find((w) => w.week === '2030-W03');
  assert.equal(w02?.estimateMs, null);
  assert.equal(w02?.estimatePartial, true);
  assert.equal(w02?.estimateKnownMs, 1800000);
  assert.equal(w02?.missingEstimateSessions, 1);
  assert.equal(w03?.estimateMs, 600000);
  assert.equal(w03?.estimatePartial, false);
  const taskB = rAll.comparisons.tasks.find((t) => t.taskId === 'task-fictional-b');
  assert.equal(taskB?.estimateMs, null);
  assert.equal(taskB?.estimatePartial, false);
  assert.match(rAll.comparisons.note, /優劣を順位付けしない/);
  assert.match(md, /難易度は異なるため、時間の長短で優劣を順位付けしない/);
  assert.match(md, /一部不明（既知分 30分）/);
  assert.match(md, /全セッション横断では省略/);
  // tokens/cost unknown in --all too
  assert.match(md, /tokens: 不明/);
  assert.match(md, /コスト: 不明/);
  const json = JSON.parse(reportToJson(rAll)) as ReportModel;
  assert.equal(json.elapsed.unionMs, rAll.elapsed.unionMs);
  assert.equal(json.reportVersion, 1);
  // --all does not double count overlapping sessions: sum of session unions equals global union here
  assert.equal(json.elapsed.unionMs, 1915000 + 60000 + 655000);
});

test('expected report fixture matches generated markdown exactly (fictional data)', () => {
  const all = fixtureEvents();
  const cases: Array<[string, 'FICTIONAL-A' | 'FICTIONAL-B', 'session' | 'all']> = [
    ['expected-report.md', 'FICTIONAL-A', 'session'],
    ['expected-report-missing-end.md', 'FICTIONAL-B', 'session'],
    ['expected-report-all.md', 'FICTIONAL-A', 'all'],
  ];
  for (const [file, sid, scope] of cases) {
    const events = scope === 'all' ? all : all.filter((e) => e.sessionId === sid);
    const md = renderMarkdown(buildReport(events, { scope, sessionId: scope === 'session' ? sid : null }));
    const expected = fs.readFileSync(path.join(path.dirname(FIXTURE_EVENTS), file), 'utf8');
    assert.equal(md, expected, `report differs from ${file}`);
    assert.equal(expected.includes('FICTIONAL'), true);
    // Real host paths / raw prompts / secrets must never appear in expected reports.
    for (const forbidden of ['/Users/', '/home/', 'FICTIONSECRET', 'hunter2', 'FILE CONTENT', 'FICTIONAL PROMPT']) {
      assert.equal(expected.includes(forbidden), false, `${file} leaked ${forbidden}`);
    }
  }
});
