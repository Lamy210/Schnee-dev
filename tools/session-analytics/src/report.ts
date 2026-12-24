import type { SessionEvent } from './contract.ts';

export type Category =
  | 'investigation'
  | 'implementation'
  | 'review'
  | 'test'
  | 'wait'
  | 'hook-failure'
  | 'other';

export const CATEGORIES: Category[] = [
  'investigation',
  'implementation',
  'review',
  'test',
  'wait',
  'hook-failure',
  'other',
];

export const CATEGORY_LABELS: Record<Category, string> = {
  investigation: '調査 (investigation)',
  implementation: '実装 (implementation)',
  review: 'レビュー (review)',
  test: 'テスト (test)',
  wait: '待ち (wait)',
  'hook-failure': 'hook 失敗 (hook-failure)',
  other: 'その他 (other)',
};

const CATEGORY_PRIORITY: Record<Category, number> = {
  test: 70,
  wait: 60,
  'hook-failure': 55,
  review: 50,
  implementation: 40,
  investigation: 30,
  other: 10,
};

const TIMELINE_CHAR: Record<Category, string> = {
  test: 'T',
  investigation: 'I',
  implementation: 'M',
  review: 'R',
  wait: 'W',
  'hook-failure': 'H',
  other: 'O',
};

export interface EvidenceRef {
  eventId: string;
  ts: string;
  type: string;
  label: string;
}

export interface AnalysisInterval {
  id: string;
  sessionId: string;
  kind: 'turn' | 'agent' | 'tool' | 'skill' | 'test' | 'hook-failure';
  startMs: number;
  endMs: number;
  startTs: string;
  endTs: string;
  startEventId: string;
  endEventId?: string;
  startType: string;
  endType?: string;
  eventIds: string[];
  category: Category;
  owner: string;
  agentLabel: string;
  tool?: string;
  skill?: string;
  label: string;
  evidenceRef?: string;
}

export interface MergedInterval {
  startMs: number;
  endMs: number;
}

export function mergeIntervals(intervals: MergedInterval[]): MergedInterval[] {
  const valid = intervals.filter((i) => i.endMs > i.startMs).sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const out: MergedInterval[] = [];
  for (const iv of valid) {
    const last = out[out.length - 1];
    if (last && iv.startMs <= last.endMs) {
      if (iv.endMs > last.endMs) last.endMs = iv.endMs;
    } else {
      out.push({ startMs: iv.startMs, endMs: iv.endMs });
    }
  }
  return out;
}

/** Union length: overlapping/parallel intervals counted once. */
export function unionMs(intervals: MergedInterval[]): number {
  return mergeIntervals(intervals).reduce((acc, iv) => acc + (iv.endMs - iv.startMs), 0);
}

export function sumMs(intervals: MergedInterval[]): number {
  return intervals.reduce((acc, iv) => acc + Math.max(0, iv.endMs - iv.startMs), 0);
}

function eventLabel(ev: SessionEvent): string {
  const parts = [ev.type];
  if (ev.tool) parts.push(`tool=${ev.tool}`);
  if (ev.skill) parts.push(`skill=${ev.skill}`);
  if (ev.result) parts.push(`result=${ev.result}`);
  return parts.join(' ');
}

function refOf(ev: SessionEvent): EvidenceRef {
  return { eventId: ev.eventId, ts: ev.ts, type: ev.type, label: eventLabel(ev) };
}

function intervalRefs(iv: AnalysisInterval): EvidenceRef[] {
  const out: EvidenceRef[] = [
    { eventId: iv.startEventId, ts: iv.startTs, type: iv.startType, label: iv.label },
  ];
  if (iv.endEventId) {
    out.push({ eventId: iv.endEventId, ts: iv.endTs, type: iv.endType ?? iv.startType, label: iv.label });
  }
  return out;
}

function categoryForTool(tool: string | undefined): Category {
  switch (tool) {
    case 'Read':
    case 'Grep':
    case 'Glob':
    case 'WebSearch':
    case 'WebFetch':
    case 'TaskList':
    case 'TaskGet':
    case 'ToolSearch':
    case 'ListMcpResourcesTool':
      return 'investigation';
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return 'implementation';
    case 'AskUserQuestion':
      return 'wait';
    default:
      return 'other';
  }
}

function categoryForSkill(skill: string | undefined): Category {
  if (!skill) return 'other';
  const s = skill.toLowerCase();
  if (s.includes('review') || s.includes('consistency') || s.includes('finish')) return 'review';
  if (s.includes('test') || s.includes('eval')) return 'test';
  if (
    s.includes('debug') ||
    s.includes('learn') ||
    s.includes('code-map') ||
    s.includes('visual-spec') ||
    s.includes('question') ||
    s.includes('research')
  ) {
    return 'investigation';
  }
  if (s.includes('commit') || s.includes('creator')) return 'implementation';
  return 'other';
}

function intervalCategory(I: AnalysisInterval, testResultRefs: Set<string>): Category {
  switch (I.kind) {
    case 'turn':
    case 'agent':
      return 'other';
    case 'hook-failure':
      return 'hook-failure';
    case 'test':
      return 'test';
    case 'skill':
      return categoryForSkill(I.skill);
    case 'tool': {
      if (I.evidenceRef && testResultRefs.has(`${I.sessionId}|${I.evidenceRef}`)) return 'test';
      return categoryForTool(I.tool);
    }
  }
}

export interface UnclosedSpan {
  kind: string;
  startEventId: string;
  startTs: string;
  detail: string;
}

export interface GapInfo {
  startTs: string;
  endTs: string;
  ms: number;
  kind: 'user-wait' | 'unknown';
  reason: string;
  prevEventId: string | null;
  prevEventType: string | null;
  nextEventId: string | null;
  nextEventType: string | null;
}

export interface CategoryBreakdownItem {
  category: Category;
  label: string;
  ms: number;
  ratioOfElapsed: number | null;
  status: 'measured';
}

export interface Bottleneck {
  rank: number;
  kind: string;
  title: string;
  ms: number | null;
  count: number | null;
  confidence: 'measured';
  summary: string;
  evidence: EvidenceRef[];
}

export interface Hypothesis {
  kind: 'measured' | 'inferred';
  claim: string;
  evidence: EvidenceRef[];
  verification?: string;
}

export interface Experiment {
  trigger: string;
  action: string;
  successCriterion: string;
  basedOn: EvidenceRef[];
}

export interface Counterfactual {
  available: boolean;
  target?: string;
  at?: string;
  statement?: string;
  currentElapsedMs?: number;
  counterfactualElapsedMs?: number;
  deltaMs?: number;
  confidence?: 'estimated';
  assumptions?: string[];
  evidence?: EvidenceRef[];
  note?: string;
}

export interface SessionSummary {
  sessionId: string;
  firstTs: string | null;
  lastTs: string | null;
  events: number;
  elapsedMs: number;
  estimateMs: number | null;
  testsPassed: number;
  testsFailed: number;
  hookFailures: number;
  missingEnd: boolean;
  unobservedMs: number;
  taskId: string | null;
}

export interface ReportModel {
  reportVersion: 1;
  target: { scope: 'session' | 'all'; sessionId: string | null; sessionIds: string[]; label: string };
  dataPeriod: { firstTs: string | null; lastTs: string | null; wallSpanMs: number };
  counts: {
    events: number;
    byType: Record<string, number>;
    sessions: number;
    turns: number;
    agents: number;
    tools: number;
    skillsInvoked: number;
    skillsExecuted: number;
    proposals: number;
    testResults: number;
  };
  elapsed: {
    unionMs: number;
    wallSpanMs: number;
    gapMs: number;
    confidence: 'measured';
    note: string;
    spanWarning?: string;
  };
  estimate: {
    available: boolean;
    ms: number | null;
    eventIds: string[];
    label: string;
  };
  estimateVsActual: {
    differenceMs: number | null;
    percentOfEstimate: number | null;
    label: string;
  };
  unobserved: {
    gaps: GapInfo[];
    unknownGapsMs: number;
    userWaitGapsMs: number;
    unclosedSpans: UnclosedSpan[];
    missingEndSessions: Array<{ sessionId: string; lastTs: string; lastEventId: string; lastEventType: string; note: string }>;
  };
  categories: CategoryBreakdownItem[];
  agentBusy: Array<{
    sessionId: string;
    agent: string;
    busyMs: number;
    intervalCount: number;
    label: string;
  }>;
  agentBusyTotalMs: number;
  toolTime: {
    unionMs: number;
    byTool: Array<{ tool: string; unionMs: number; count: number; label: string }>;
    label: string;
  };
  overlap: {
    executionSumMs: number;
    executionUnionMs: number;
    executionOverlapMs: number;
    parallelAgentSumMs: number;
    parallelAgentUnionMs: number;
    parallelAgentOverlapMs: number;
    allIntervalOverlapMs: number;
    note: string;
  };
  waiting: {
    questionLatency: { count: number; totalMs: number; maxMs: number; intervals: EvidenceRef[]; label: string };
    userWaitMs: number;
    userWaitLabel: string;
  };
  revisions: {
    repeatedSkillExtras: number;
    repeatedSkillEvents: EvidenceRef[];
    testRerunsAfterFailure: number;
    testRerunEvents: EvidenceRef[];
    testFailures: number;
    testFailureEvents: EvidenceRef[];
    testPassed: number;
    label: string;
  };
  skills: Array<{
    skill: string;
    invoked: number;
    executed: number;
    completed: number;
    failed: number;
    durationMs: number;
    eventIds: string[];
  }>;
  proposals: Array<{ skill: string | null; result: string | null; eventId: string; ts: string }>;
  hookFailures: { count: number; totalMs: number; events: EvidenceRef[] };
  tokens: { available: boolean; total: number | null; eventsWithTokens: number; label: string };
  cost: { available: boolean; totalUsd: number | null; eventsWithCost: number; label: string };
  bottlenecks: Bottleneck[];
  bottleneckNote: string;
  hypotheses: Hypothesis[];
  counterfactual: Counterfactual;
  wentWell: string[];
  experiments: Experiment[];
  timeline: {
    startTs: string | null;
    endTs: string | null;
    width: number;
    categoryRow: string;
    agentRows: Array<{ agent: string; row: string }>;
    legend: string;
  };
  comparisons: {
    available: boolean;
    weeks: Array<{
      week: string;
      sessions: number;
      elapsedMs: number;
      estimateMs: number | null;
      estimatePartial: boolean;
      estimateKnownMs: number;
      missingEstimateSessions: number;
      testsPassed: number;
      testsFailed: number;
      hookFailures: number;
      missingEndSessions: number;
    }>;
    tasks: Array<{
      taskId: string;
      sessions: number;
      elapsedMs: number;
      estimateMs: number | null;
      estimatePartial: boolean;
      estimateKnownMs: number;
      missingEstimateSessions: number;
      testsPassed: number;
      testsFailed: number;
      hookFailures: number;
    }>;
    note: string;
  };
  notes: string[];
}

function isoWeekKey(ts: string): string {
  const d = new Date(ts);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function analyzeCore(eventsInput: SessionEvent[], scope: 'session' | 'all', sessionIdFilter: string | null): ReportModel {
  const events = [...eventsInput].sort((a, b) => {
    const d = new Date(a.ts).getTime() - new Date(b.ts).getTime();
    return d !== 0 ? d : a.eventId.localeCompare(b.eventId);
  });
  const ms = (e: SessionEvent): number => new Date(e.ts).getTime();
  const sessionIds = Array.from(new Set(events.map((e) => e.sessionId)));
  // Producers that emit turn.start are paired strictly by turn.start/turn.end.
  // user.prompt fallback is only for producers that never emit turn.start.
  const hasTurnStartBySession = new Set<string>();
  for (const e of events) {
    if (e.type === 'turn.start') hasTurnStartBySession.add(e.sessionId);
  }

  const intervals: AnalysisInterval[] = [];
  const unclosedSpans: UnclosedSpan[] = [];
  const testResultRefs = new Set<string>();
  const testResultEvents: SessionEvent[] = [];

  interface OpenSpan {
    ev: SessionEvent;
    key: string;
  }
  const openTurns = new Map<string, OpenSpan[]>();
  const openPrompts = new Map<string, OpenSpan[]>();
  const openAgents = new Map<string, OpenSpan[]>();
  let openTools: OpenSpan[] = [];
  let openSkills: OpenSpan[] = [];
  const sessionHasEnd = new Set<string>();
  const lastEventBySession = new Map<string, SessionEvent>();
  const firstEventBySession = new Map<string, SessionEvent>();
  const eventsBySession = new Map<string, SessionEvent[]>();

  const pushInterval = (
    partial: Omit<AnalysisInterval, 'id' | 'category' | 'startMs' | 'endMs'> & {
      startMs: number;
      endMs: number;
      evidenceRef?: string;
    },
  ): void => {
    if (!(partial.endMs > partial.startMs)) {
      if (partial.endMs < partial.startMs) {
        unclosedSpans.push({
          kind: 'invalid-order',
          startEventId: partial.startEventId,
          startTs: partial.startTs,
          detail: `${partial.label}: 終了時刻が開始時刻より前のため区間から除外`,
        });
      }
      return;
    }
    const iv: AnalysisInterval = {
      ...partial,
      id: `${partial.kind}:${partial.startEventId}:${partial.endEventId ?? 'end'}:${intervals.length}`,
      category: 'other',
    };
    iv.category = intervalCategory(iv, testResultRefs);
    intervals.push(iv);
  };

  for (const e of events) {
    if (!firstEventBySession.has(e.sessionId)) firstEventBySession.set(e.sessionId, e);
    lastEventBySession.set(e.sessionId, e);
    const arr = eventsBySession.get(e.sessionId) ?? [];
    arr.push(e);
    eventsBySession.set(e.sessionId, arr);

    switch (e.type) {
      case 'session.start':
        // start marker only; end tracked below
        break;
      case 'session.end':
        sessionHasEnd.add(e.sessionId);
        break;
      case 'user.prompt': {
        if (hasTurnStartBySession.has(e.sessionId)) {
          // This producer emits turn.start; user.prompt must never become a stale turn fallback.
          break;
        }
        const q = openPrompts.get(e.sessionId) ?? [];
        q.push({ ev: e, key: e.eventId });
        openPrompts.set(e.sessionId, q);
        break;
      }
      case 'turn.start': {
        // Clear a matching user.prompt so it cannot be reused by a later unmatched turn.end.
        const pq = openPrompts.get(e.sessionId);
        if (pq && pq.length > 0) {
          let pidx = -1;
          if (e.turnId) pidx = pq.findIndex((p) => p.ev.turnId === e.turnId);
          if (pidx < 0) pidx = pq.findIndex((p) => p.ev.ts === e.ts);
          if (pidx >= 0) pq.splice(pidx, 1);
        }
        const q = openTurns.get(e.sessionId) ?? [];
        q.push({ ev: e, key: e.eventId });
        openTurns.set(e.sessionId, q);
        break;
      }
      case 'turn.end': {
        const q = openTurns.get(e.sessionId) ?? [];
        let start: SessionEvent | undefined;
        if (e.turnId) {
          // Never pair a mismatched turnId by position.
          const idx = q.findIndex((x) => x.ev.turnId === e.turnId);
          if (idx >= 0) start = q.splice(idx, 1)[0].ev;
        } else if (q.length > 0) {
          start = q.shift()!.ev;
        }
        if (!start && !hasTurnStartBySession.has(e.sessionId)) {
          // Fallback ONLY for producers that never emit turn.start.
          const pq = openPrompts.get(e.sessionId) ?? [];
          let pidx = -1;
          if (e.turnId) pidx = pq.findIndex((p) => p.ev.turnId === e.turnId);
          else pidx = pq.length > 0 ? 0 : -1;
          if (pidx >= 0) start = pq.splice(pidx, 1)[0].ev;
        }
        if (!start) {
          unclosedSpans.push({
            kind: 'turn.end-without-start',
            startEventId: e.eventId,
            startTs: e.ts,
            detail: e.turnId
              ? `turn.end (turnId=${e.turnId}) に対応する turn.start / user.prompt がないため区間を算出できない`
              : 'turn.end に対応する turn.start / user.prompt がないため区間を算出できない（重複 Stop 等）',
          });
          break;
        }
        const agentLabel = e.agentId ?? 'main';
        pushInterval({
          sessionId: e.sessionId,
          kind: 'turn',
          startMs: ms(start),
          endMs: ms(e),
          startTs: start.ts,
          endTs: e.ts,
          startEventId: start.eventId,
          endEventId: e.eventId,
          startType: start.type,
          endType: e.type,
          eventIds: [start.eventId, e.eventId],
          owner: `${e.sessionId}|${agentLabel}`,
          agentLabel,
          label: `turn ${start.turnId ?? ''} (${e.result ?? 'end'})`.trim(),
        });
        break;
      }
      case 'agent.start': {
        const agent = e.agentId ?? `subagent-${e.eventId}`;
        const key = `${e.sessionId}|${agent}`;
        const q = openAgents.get(key) ?? [];
        q.push({ ev: e, key });
        openAgents.set(key, q);
        break;
      }
      case 'agent.end': {
        const agent = e.agentId ?? '';
        const key = `${e.sessionId}|${agent}`;
        const q = openAgents.get(key);
        let start: SessionEvent | undefined;
        if (q && q.length > 0) {
          start = q.shift()!.ev;
          if (q.length === 0) openAgents.delete(key);
        } else {
          // Try any open agent in this session if ids differ/absent.
          for (const [k, list] of openAgents.entries()) {
            if (k.startsWith(`${e.sessionId}|`) && list.length > 0) {
              start = list.shift()!.ev;
              if (list.length === 0) openAgents.delete(k);
              break;
            }
          }
        }
        if (!start) {
          unclosedSpans.push({
            kind: 'agent.end-without-start',
            startEventId: e.eventId,
            startTs: e.ts,
            detail: 'agent.end に対応する agent.start がない',
          });
          break;
        }
        const label = start.agentId ?? 'subagent';
        pushInterval({
          sessionId: e.sessionId,
          kind: 'agent',
          startMs: ms(start),
          endMs: ms(e),
          startTs: start.ts,
          endTs: e.ts,
          startEventId: start.eventId,
          endEventId: e.eventId,
          startType: start.type,
          endType: e.type,
          eventIds: [start.eventId, e.eventId],
          owner: `${e.sessionId}|${label}`,
          agentLabel: label,
          label: `agent ${label}${start.agentType ? ` (${start.agentType})` : ''}`,
        });
        break;
      }
      case 'tool.start': {
        openTools.push({ ev: e, key: `${e.sessionId}|${e.evidenceRef ?? e.eventId}` });
        break;
      }
      case 'tool.end':
      case 'tool.failure': {
        let idx = -1;
        if (e.evidenceRef) {
          idx = openTools.findIndex(
            (x) => x.ev.sessionId === e.sessionId && x.ev.evidenceRef === e.evidenceRef,
          );
        }
        if (idx < 0) {
          idx = openTools.findIndex(
            (x) =>
              x.ev.sessionId === e.sessionId &&
              (!e.tool || x.ev.tool === e.tool) &&
              (e.evidenceRef === undefined || x.ev.evidenceRef === undefined),
          );
        }
        let start: SessionEvent | undefined;
        if (idx >= 0) start = openTools.splice(idx, 1)[0].ev;
        const tool = e.tool ?? start?.tool ?? 'unknown';
        if (!start) {
          if (typeof e.durationMs === 'number' && e.durationMs > 0) {
            pushInterval({
              sessionId: e.sessionId,
              kind: 'tool',
              startMs: ms(e) - e.durationMs,
              endMs: ms(e),
              startTs: new Date(ms(e) - e.durationMs).toISOString(),
              endTs: e.ts,
              startEventId: e.eventId,
              endEventId: e.eventId,
              startType: e.type,
              endType: e.type,
              eventIds: [e.eventId],
              owner: `${e.sessionId}|${e.agentId ?? 'main'}`,
              agentLabel: e.agentId ?? 'main',
              tool,
              label: `${tool} (${e.type}, duration_ms)`,
              evidenceRef: e.evidenceRef,
            });
          } else {
            unclosedSpans.push({
              kind: `${e.type}-without-start`,
              startEventId: e.eventId,
              startTs: e.ts,
              detail: `${tool}: 対応する tool.start も durationMs もなく時間不明`,
            });
          }
          break;
        }
        pushInterval({
          sessionId: e.sessionId,
          kind: 'tool',
          startMs: ms(start),
          endMs: ms(e),
          startTs: start.ts,
          endTs: e.ts,
          startEventId: start.eventId,
          endEventId: e.eventId,
          startType: start.type,
          endType: e.type,
          eventIds: [start.eventId, e.eventId],
          owner: `${e.sessionId}|${start.agentId ?? e.agentId ?? 'main'}`,
          agentLabel: start.agentId ?? e.agentId ?? 'main',
          tool,
          label: `${tool}${e.type === 'tool.failure' ? ' (failed)' : ''}`,
          evidenceRef: start.evidenceRef ?? e.evidenceRef,
        });
        break;
      }
      case 'skill.invoke': {
        openSkills.push({ ev: e, key: `${e.sessionId}|${e.evidenceRef ?? e.eventId}` });
        break;
      }
      case 'skill.executed': {
        let idx = -1;
        if (e.evidenceRef) {
          idx = openSkills.findIndex((x) => x.ev.sessionId === e.sessionId && x.ev.evidenceRef === e.evidenceRef);
        }
        if (idx < 0) {
          idx = openSkills.findIndex(
            (x) => x.ev.sessionId === e.sessionId && (e.skill === undefined || x.ev.skill === e.skill),
          );
        }
        let start: SessionEvent | undefined;
        if (idx >= 0) start = openSkills.splice(idx, 1)[0].ev;
        const skill = e.skill ?? start?.skill ?? 'unknown';
        if (!start) {
          if (typeof e.durationMs === 'number' && e.durationMs > 0) {
            pushInterval({
              sessionId: e.sessionId,
              kind: 'skill',
              startMs: ms(e) - e.durationMs,
              endMs: ms(e),
              startTs: new Date(ms(e) - e.durationMs).toISOString(),
              endTs: e.ts,
              startEventId: e.eventId,
              endEventId: e.eventId,
              startType: e.type,
              endType: e.type,
              eventIds: [e.eventId],
              owner: `${e.sessionId}|${e.agentId ?? 'main'}`,
              agentLabel: e.agentId ?? 'main',
              skill,
              tool: 'Skill',
              label: `skill ${skill}`,
              evidenceRef: e.evidenceRef,
            });
          } else {
            unclosedSpans.push({
              kind: 'skill.executed-duration-unknown',
              startEventId: e.eventId,
              startTs: e.ts,
              detail: `skill ${skill}: skill.invoke も durationMs もなく実行時間不明`,
            });
          }
          break;
        }
        pushInterval({
          sessionId: e.sessionId,
          kind: 'skill',
          startMs: ms(start),
          endMs: ms(e),
          startTs: start.ts,
          endTs: e.ts,
          startEventId: start.eventId,
          endEventId: e.eventId,
          startType: start.type,
          endType: e.type,
          eventIds: [start.eventId, e.eventId],
          owner: `${e.sessionId}|${start.agentId ?? e.agentId ?? 'main'}`,
          agentLabel: start.agentId ?? e.agentId ?? 'main',
          skill,
          tool: 'Skill',
          label: `skill ${skill}${e.result === 'failed' ? ' (failed)' : ''}`,
          evidenceRef: start.evidenceRef ?? e.evidenceRef,
        });
        break;
      }
      case 'test.result': {
        testResultEvents.push(e);
        if (e.evidenceRef) testResultRefs.add(`${e.sessionId}|${e.evidenceRef}`);
        if (typeof e.durationMs === 'number' && e.durationMs > 0) {
          pushInterval({
            sessionId: e.sessionId,
            kind: 'test',
            startMs: ms(e) - e.durationMs,
            endMs: ms(e),
            startTs: new Date(ms(e) - e.durationMs).toISOString(),
            endTs: e.ts,
            startEventId: e.eventId,
            endEventId: e.eventId,
            startType: e.type,
            endType: e.type,
            eventIds: [e.eventId],
            owner: `${e.sessionId}|${e.agentId ?? 'main'}`,
            agentLabel: e.agentId ?? 'main',
            tool: e.tool ?? 'Bash',
            label: `test (${e.result ?? 'result'})`,
            evidenceRef: e.evidenceRef,
          });
        }
        break;
      }
      case 'hook.failure': {
        if (typeof e.durationMs === 'number' && e.durationMs > 0) {
          pushInterval({
            sessionId: e.sessionId,
            kind: 'hook-failure',
            startMs: ms(e) - e.durationMs,
            endMs: ms(e),
            startTs: new Date(ms(e) - e.durationMs).toISOString(),
            endTs: e.ts,
            startEventId: e.eventId,
            endEventId: e.eventId,
            startType: e.type,
            endType: e.type,
            eventIds: [e.eventId],
            owner: `${e.sessionId}|${e.agentId ?? 'main'}`,
            agentLabel: e.agentId ?? 'main',
            label: `hook.failure${e.errorClass ? ` (${e.errorClass})` : ''}`,
          });
        }
        break;
      }
      default:
        break;
    }
  }

  // Attach related test.result event IDs to tool intervals sharing evidenceRef (for evidence & recheck matching).
  for (const iv of intervals) {
    if (iv.kind !== 'tool' || !iv.evidenceRef) continue;
    for (const tr of testResultEvents) {
      if (tr.sessionId === iv.sessionId && tr.evidenceRef === iv.evidenceRef) {
        if (!iv.eventIds.includes(tr.eventId)) iv.eventIds.push(tr.eventId);
      }
    }
    iv.category = intervalCategory(iv, testResultRefs);
  }

  // Unclosed open spans.
  for (const [, list] of openTurns) {
    for (const s of list) {
      unclosedSpans.push({
        kind: 'turn.start',
        startEventId: s.ev.eventId,
        startTs: s.ev.ts,
        detail: 'turn.start に対応する turn.end がなく、開始以降の終了時刻は不明',
      });
    }
  }
  for (const [, list] of openAgents) {
    for (const s of list) {
      unclosedSpans.push({
        kind: 'agent.start',
        startEventId: s.ev.eventId,
        startTs: s.ev.ts,
        detail: `agent ${s.ev.agentId ?? ''}: 対応する agent.end がなく終了時刻は不明`.trim(),
      });
    }
  }
  for (const s of openTools) {
    if (s.ev.tool === 'Skill') continue;
    unclosedSpans.push({
      kind: 'tool.start',
      startEventId: s.ev.eventId,
      startTs: s.ev.ts,
      detail: `${s.ev.tool ?? 'tool'}: 対応する tool.end / tool.failure がなく終了時刻は不明`,
    });
  }
  for (const s of openSkills) {
    unclosedSpans.push({
      kind: 'skill.invoke',
      startEventId: s.ev.eventId,
      startTs: s.ev.ts,
      detail: `skill ${s.ev.skill ?? ''}: 対応する skill.executed がなく終了時刻は不明`.trim(),
    });
  }
  unclosedSpans.sort((a, b) => a.startTs.localeCompare(b.startTs) || a.startEventId.localeCompare(b.startEventId));

  const missingEndSessions: ReportModel['unobserved']['missingEndSessions'] = [];
  for (const sid of sessionIds) {
    if (sessionHasEnd.has(sid)) continue;
    const last = lastEventBySession.get(sid)!;
    missingEndSessions.push({
      sessionId: sid,
      lastTs: last.ts,
      lastEventId: last.eventId,
      lastEventType: last.type,
      note: 'session.end イベントなし。最終イベント以降の経過時間は不明（0 分として扱わない）',
    });
  }
  missingEndSessions.sort((a, b) => a.sessionId.localeCompare(b.sessionId));

  // Data-period domain includes both event timestamps and derived interval bounds
  // (e.g. tool.end with durationMs but no tool.start). Gaps are computed over the
  // same domain so elapsed UNION <= wall span and gap lists stay consistent.
  const eventFirstMs = events.length > 0 ? ms(events[0]) : 0;
  const eventLastMs = events.length > 0 ? ms(events[events.length - 1]) : 0;
  let domainFirstMs = eventFirstMs;
  let domainLastMs = eventLastMs;
  for (const iv of intervals) {
    if (iv.startMs < domainFirstMs) domainFirstMs = iv.startMs;
    if (iv.endMs > domainLastMs) domainLastMs = iv.endMs;
  }
  const firstTs = events.length > 0 ? new Date(domainFirstMs).toISOString() : null;
  const lastTs = events.length > 0 ? new Date(domainLastMs).toISOString() : null;
  const firstMs = domainFirstMs;
  const lastMs = domainLastMs;
  const wallSpanMs = events.length > 0 ? Math.max(0, domainLastMs - domainFirstMs) : 0;
  const elapsedUnionMs = unionMs(intervals);
  const merged = mergeIntervals(intervals);

  // Unobserved gaps inside [domainFirstMs, domainLastMs].
  const gaps: GapInfo[] = [];
  let cursor = domainFirstMs;
  for (const m of merged) {
    if (m.startMs > cursor) gaps.push(makeGap(cursor, m.startMs, events, ms));
    if (m.endMs > cursor) cursor = m.endMs;
  }
  if (cursor < domainLastMs) gaps.push(makeGap(cursor, domainLastMs, events, ms));

  function makeGap(s: number, e: number, evs: SessionEvent[], toMs: (x: SessionEvent) => number): GapInfo {
    let prevMax = -Infinity;
    let prevGroup: SessionEvent[] = [];
    let nextMin = Infinity;
    let nextGroup: SessionEvent[] = [];
    for (const ev of evs) {
      const t = toMs(ev);
      if (t <= s) {
        if (t > prevMax) {
          prevMax = t;
          prevGroup = [ev];
        } else if (t === prevMax) prevGroup.push(ev);
      }
      if (t >= e) {
        if (t < nextMin) {
          nextMin = t;
          nextGroup = [ev];
        } else if (t === nextMin) nextGroup.push(ev);
      }
    }
    const prevTurnEnd = prevGroup.find((x) => x.type === 'turn.end') ?? null;
    const nextPrompt = nextGroup.find((x) => x.type === 'user.prompt') ?? null;
    if (prevTurnEnd && nextPrompt) {
      return {
        startTs: new Date(s).toISOString(),
        endTs: new Date(e).toISOString(),
        ms: e - s,
        kind: 'user-wait',
        reason: 'ターン終了から次のユーザー入力まで（推定: イベント境界から算出）',
        prevEventId: prevTurnEnd.eventId,
        prevEventType: prevTurnEnd.type,
        nextEventId: nextPrompt.eventId,
        nextEventType: nextPrompt.type,
      };
    }
    const prev = prevGroup[0] ?? null;
    const next = nextGroup[0] ?? null;
    return {
      startTs: new Date(s).toISOString(),
      endTs: new Date(e).toISOString(),
      ms: e - s,
      kind: 'unknown',
      reason: 'イベントがなく観測できていない区間（不明）',
      prevEventId: prev?.eventId ?? null,
      prevEventType: prev?.type ?? null,
      nextEventId: next?.eventId ?? null,
      nextEventType: next?.type ?? null,
    };
  }
  const unknownGapsMs = gaps.filter((g) => g.kind === 'unknown').reduce((a, g) => a + g.ms, 0);
  const userWaitGapsMs = gaps.filter((g) => g.kind === 'user-wait').reduce((a, g) => a + g.ms, 0);

  // Category partition of the union (no double counting; sum equals elapsed union).
  const points = Array.from(new Set(intervals.flatMap((i) => [i.startMs, i.endMs]))).sort((a, b) => a - b);
  const catMs: Record<Category, number> = {
    investigation: 0,
    implementation: 0,
    review: 0,
    test: 0,
    wait: 0,
    'hook-failure': 0,
    other: 0,
  };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (b <= a) continue;
    const mid = (a + b) / 2;
    let best: Category | null = null;
    let bestP = -1;
    for (const iv of intervals) {
      if (iv.startMs <= mid && iv.endMs >= mid) {
        const p = CATEGORY_PRIORITY[iv.category];
        if (p > bestP) {
          bestP = p;
          best = iv.category;
        }
      }
    }
    if (best) catMs[best] += b - a;
  }
  const categories: CategoryBreakdownItem[] = CATEGORIES.map((c) => ({
    category: c,
    label: CATEGORY_LABELS[c],
    ms: catMs[c],
    ratioOfElapsed: elapsedUnionMs > 0 ? catMs[c] / elapsedUnionMs : null,
    status: 'measured',
  }));

  // Per-agent busy (union per agent; sum across agents can exceed elapsed due to parallel work).
  const ownerMap = new Map<string, { sessionId: string; agent: string; intervals: AnalysisInterval[] }>();
  for (const iv of intervals) {
    const entry = ownerMap.get(iv.owner) ?? { sessionId: iv.sessionId, agent: iv.agentLabel, intervals: [] };
    entry.intervals.push(iv);
    ownerMap.set(iv.owner, entry);
  }
  const agentBusy = Array.from(ownerMap.values())
    .map((o) => ({
      sessionId: o.sessionId,
      agent: o.agent,
      busyMs: unionMs(o.intervals),
      intervalCount: o.intervals.length,
      label: 'エージェント稼働時間（agent busy: そのエージェントの区間の UNION）',
    }))
    .sort((a, b) => {
      if (scope === 'all' && a.sessionId !== b.sessionId) return a.sessionId.localeCompare(b.sessionId);
      if (a.agent === 'main' && b.agent !== 'main') return -1;
      if (b.agent === 'main' && a.agent !== 'main') return 1;
      return a.agent.localeCompare(b.agent);
    });
  const agentBusyTotalMs = agentBusy.reduce((a, x) => a + x.busyMs, 0);

  // Tool time (tool + skill + test intervals), union and per-tool union.
  const executionIntervals = intervals.filter((i) => i.kind === 'tool' || i.kind === 'skill' || i.kind === 'test');
  const toolTimeUnion = unionMs(executionIntervals);
  // Parallel/sibling overlap excluding containment by turn spans:
  // tool/skill intervals plus test intervals that do not merely annotate a tool interval.
  const overlapExecutionIntervals = intervals.filter((iv) => {
    if (iv.kind === 'tool' || iv.kind === 'skill') return true;
    if (iv.kind === 'test') {
      return !intervals.some(
        (t) =>
          t.kind === 'tool' &&
          t.sessionId === iv.sessionId &&
          !!t.evidenceRef &&
          t.evidenceRef === iv.evidenceRef,
      );
    }
    return false;
  });
  const executionSumMs = sumMs(overlapExecutionIntervals);
  const executionUnionMs = unionMs(overlapExecutionIntervals);
  const executionOverlapMs = Math.max(0, executionSumMs - executionUnionMs);
  const parallelAgentIntervals = intervals.filter((iv) => iv.kind === 'agent' && iv.agentLabel !== 'main');
  const parallelAgentSumMs = sumMs(parallelAgentIntervals);
  const parallelAgentUnionMs = unionMs(parallelAgentIntervals);
  const parallelAgentOverlapMs = Math.max(0, parallelAgentSumMs - parallelAgentUnionMs);
  const allIntervalOverlapMs = Math.max(0, sumMs(intervals) - elapsedUnionMs);
  const overlap = {
    executionSumMs,
    executionUnionMs,
    executionOverlapMs,
    parallelAgentSumMs,
    parallelAgentUnionMs,
    parallelAgentOverlapMs,
    allIntervalOverlapMs,
    note: 'ツール実行とサブエージェント並列の重複（turn による包含は除外）。allIntervalOverlapMs は包含も含む全 interval の単純和−UNION（参考値）。',
  };
  const byToolMap = new Map<string, AnalysisInterval[]>();
  for (const iv of executionIntervals) {
    const name = iv.skill ? `Skill:${iv.skill}` : (iv.tool ?? 'unknown');
    const arr = byToolMap.get(name) ?? [];
    arr.push(iv);
    byToolMap.set(name, arr);
  }
  const byTool = Array.from(byToolMap.entries())
    .map(([tool, list]) => ({
      tool,
      unionMs: unionMs(list),
      count: list.length,
      label: 'ツール別 UNION（異なるツール間の並列は各ツールで計上）',
    }))
    .sort((a, b) => b.unionMs - a.unionMs || a.tool.localeCompare(b.tool));

  // Waiting / question latency.
  const questionIntervals = intervals.filter((i) => i.kind === 'tool' && i.tool === 'AskUserQuestion');
  const questionLatency = {
    count: questionIntervals.length,
    totalMs: unionMs(questionIntervals),
    maxMs: questionIntervals.reduce((a, i) => Math.max(a, i.endMs - i.startMs), 0),
    intervals: questionIntervals.flatMap(intervalRefs).slice(0, 6),
    label: '質問待ち（AskUserQuestion の観測区間）',
  };

  // Tests and rechecks / revisions.
  const testResults = testResultEvents;
  const passedEvents = testResults.filter((e) => e.result === 'passed');
  const failedEvents = testResults.filter((e) => e.result === 'failed');
  const failureSeen = new Map<string, boolean>();
  const testRerunEvents: EvidenceRef[] = [];
  for (const e of testResults) {
    if (failureSeen.get(e.sessionId)) testRerunEvents.push(refOf(e));
    if (e.result === 'failed') failureSeen.set(e.sessionId, true);
  }
  const skillsInvokeEvents = events.filter((e) => e.type === 'skill.invoke');
  const repeatedSkillEvents: EvidenceRef[] = [];
  const invokeGroups = new Map<string, SessionEvent[]>();
  for (const e of skillsInvokeEvents) {
    const key = `${e.sessionId}|${e.skill ?? 'unknown'}`;
    const arr = invokeGroups.get(key) ?? [];
    arr.push(e);
    invokeGroups.set(key, arr);
  }
  for (const arr of invokeGroups.values()) {
    for (const extra of arr.slice(1)) repeatedSkillEvents.push(refOf(extra));
  }
  const revisions = {
    repeatedSkillExtras: repeatedSkillEvents.length,
    repeatedSkillEvents,
    testRerunsAfterFailure: testRerunEvents.length,
    testRerunEvents,
    testFailures: failedEvents.length,
    testFailureEvents: failedEvents.map(refOf),
    testPassed: passedEvents.length,
    label: '再実行・再確認（同一スキルの2回目以降の実行と、テスト失敗後のテスト再実行）',
  };
  const rerunEventIdSet = new Set([
    ...repeatedSkillEvents.map((r) => r.eventId),
    ...testRerunEvents.map((r) => r.eventId),
  ]);
  const extraIntervals = intervals.filter((iv) => iv.eventIds.some((id) => rerunEventIdSet.has(id)));
  const extraIntervalMs = unionMs(extraIntervals);

  // Skills (proposal vs invoke vs executed are kept strictly separate).
  const skillNames = new Set<string>();
  for (const e of events) {
    if ((e.type === 'skill.invoke' || e.type === 'skill.executed' || e.type === 'proposal.shown') && e.skill) {
      skillNames.add(e.skill);
    }
  }
  const skills = Array.from(skillNames)
    .map((skill) => {
      const inv = events.filter((e) => e.type === 'skill.invoke' && e.skill === skill);
      const exec = events.filter((e) => e.type === 'skill.executed' && e.skill === skill);
      const completed = exec.filter((e) => e.result !== 'failed');
      const failed = exec.filter((e) => e.result === 'failed');
      const skillIntervals = intervals.filter((iv) => iv.kind === 'skill' && iv.skill === skill);
      return {
        skill,
        invoked: inv.length,
        executed: exec.length,
        completed: completed.length,
        failed: failed.length,
        durationMs: unionMs(skillIntervals),
        eventIds: [...inv.map((e) => e.eventId), ...exec.map((e) => e.eventId)],
      };
    })
    .sort((a, b) => a.skill.localeCompare(b.skill));
  const proposals = events
    .filter((e) => e.type === 'proposal.shown')
    .map((e) => ({ skill: e.skill ?? null, result: e.result ?? null, eventId: e.eventId, ts: e.ts }));

  // Estimate (latest estimate.set per session+task, summed).
  const estimateByKey = new Map<string, SessionEvent>();
  for (const e of events) {
    if (e.type === 'estimate.set' && typeof e.durationMs === 'number') {
      const key = `${e.sessionId}|${e.taskId ?? ''}`;
      const prev = estimateByKey.get(key);
      if (!prev || prev.ts <= e.ts) estimateByKey.set(key, e);
    }
  }
  const estimateEvents = Array.from(estimateByKey.values()).sort((a, b) => a.ts.localeCompare(b.ts));
  const estimateAvailable = estimateEvents.length > 0;
  const estimateMs = estimateAvailable
    ? estimateEvents.reduce((a, e) => a + (e.durationMs ?? 0), 0)
    : null;
  const diffMs = estimateMs !== null ? elapsedUnionMs - estimateMs : null;
  const pct = estimateMs !== null && estimateMs > 0 && diffMs !== null ? (diffMs / estimateMs) * 100 : null;

  // Hook failures.
  const hookFailureEvents = events.filter((e) => e.type === 'hook.failure');
  const hookFailureMs = unionMs(
    hookFailureEvents
      .filter((e) => typeof e.durationMs === 'number' && e.durationMs > 0)
      .map((e) => ({ startMs: ms(e) - (e.durationMs as number), endMs: ms(e) })),
  );

  // Tokens / cost only if present.
  const tokenEvents = events.filter((e) => typeof e.tokens === 'number');
  const costEvents = events.filter((e) => typeof e.costUsd === 'number');

  // Baseline counts.
  const byType: Record<string, number> = {};
  for (const e of events) byType[e.type] = (byType[e.type] ?? 0) + 1;

  // Exclusive contribution of each interval to the union.
  const exclusiveById = new Map<string, number>();
  for (const iv of intervals) {
    const without = intervals.filter((x) => x.id !== iv.id);
    exclusiveById.set(iv.id, elapsedUnionMs - unionMs(without));
  }

  // Bottleneck candidates.
  interface Candidate {
    kind: string;
    title: string;
    ms: number | null;
    count: number | null;
    sortMs: number;
    summary: string;
    evidence: EvidenceRef[];
    category?: Category;
    removeCategory?: Category;
    removeIntervalIds?: string[];
    claimKey?: string;
  }
  const candidates: Candidate[] = [];
  for (const c of CATEGORIES) {
    const cMs = catMs[c];
    if (cMs <= 0) continue;
    const catIv = intervals
      .filter((iv) => iv.category === c)
      .sort(
        (a, b) =>
          (exclusiveById.get(b.id) ?? 0) - (exclusiveById.get(a.id) ?? 0) ||
          b.endMs - b.startMs - (a.endMs - a.startMs) ||
          a.startMs - b.startMs ||
          a.id.localeCompare(b.id),
      );
    const evidence = catIv.slice(0, 3).flatMap(intervalRefs).slice(0, 4);
    candidates.push({
      kind: 'category',
      title: `${CATEGORY_LABELS[c]} カテゴリ`,
      ms: cMs,
      count: catIv.length,
      sortMs: cMs,
      summary: `UNION 時間の ${elapsedUnionMs > 0 ? ((cMs / elapsedUnionMs) * 100).toFixed(1) : '0.0'}% を占める（実測）。区間数 ${catIv.length}。`,
      evidence,
      category: c,
      removeCategory: c,
      claimKey: `cat:${c}`,
    });
  }
  const intervalCandidates = intervals
    .filter((iv) => (iv.kind === 'tool' || iv.kind === 'skill' || iv.kind === 'test' || iv.kind === 'hook-failure') && iv.tool !== 'AskUserQuestion')
    .sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs) || a.startMs - b.startMs || a.id.localeCompare(b.id))
    .slice(0, 6);
  for (const iv of intervalCandidates) {
    const dur = iv.endMs - iv.startMs;
    const excl = exclusiveById.get(iv.id) ?? 0;
    if (dur <= 0) continue;
    candidates.push({
      kind: 'interval',
      title: `単一実行: ${iv.label}`,
      ms: dur,
      count: 1,
      sortMs: dur,
      summary: `開始 ${iv.startTs} の単一実行で ${fmtDurationJa(dur)}（実測）。並列を除いた UNION への実質寄与は ${fmtDurationJa(excl)}。`,
      evidence: intervalRefs(iv),
      category: iv.category,
      removeIntervalIds: [iv.id],
      claimKey: `cat:${iv.category}`,
    });
  }
  const totalRechecks = revisions.repeatedSkillExtras + revisions.testRerunsAfterFailure;
  if (totalRechecks > 0) {
    const revEvidence = [...revisions.testRerunEvents, ...revisions.repeatedSkillEvents].slice(0, 4);
    candidates.push({
      kind: 'recheck',
      title: '再実行・再確認（recheck）',
      ms: extraIntervalMs,
      count: totalRechecks,
      sortMs: extraIntervalMs > 0 ? extraIntervalMs : totalRechecks,
      summary: `テスト失敗後の再実行 ${revisions.testRerunsAfterFailure} 件、同一スキルの追加実行 ${revisions.repeatedSkillExtras} 件（実測カウント）。該当区間の UNION は ${fmtDurationJa(extraIntervalMs)}。`,
      evidence: revEvidence,
      removeIntervalIds: extraIntervals.map((iv) => iv.id),
      claimKey: 'recheck',
    });
  }
  if (userWaitGapsMs > 0) {
    const waitGap = gaps.filter((g) => g.kind === 'user-wait').sort((a, b) => b.ms - a.ms)[0];
    const evById = new Map(events.map((e) => [e.eventId, e]));
    const evRefs: EvidenceRef[] = [];
    if (waitGap.prevEventId && evById.get(waitGap.prevEventId)) evRefs.push(refOf(evById.get(waitGap.prevEventId)!));
    if (waitGap.nextEventId && evById.get(waitGap.nextEventId)) evRefs.push(refOf(evById.get(waitGap.nextEventId)!));
    candidates.push({
      kind: 'wait-gap',
      title: 'ユーザー待ち（ターン終了→次の入力）',
      ms: userWaitGapsMs,
      count: gaps.filter((g) => g.kind === 'user-wait').length,
      sortMs: userWaitGapsMs,
      summary: `ターン終了から次のユーザー入力までの待ち（推定・elapsed には含めない）の合計。`,
      evidence: evRefs,
      claimKey: 'wait-gap',
    });
  }

  candidates.sort(
    (a, b) =>
      b.sortMs - a.sortMs ||
      ['category', 'interval', 'recheck', 'wait-gap'].indexOf(a.kind) -
        ['category', 'interval', 'recheck', 'wait-gap'].indexOf(b.kind) ||
      a.title.localeCompare(b.title),
  );
  const claimed = new Set<string>();
  const chosen: Candidate[] = [];
  for (const c of candidates) {
    if (c.claimKey && claimed.has(c.claimKey)) continue;
    chosen.push(c);
    if (c.claimKey) claimed.add(c.claimKey);
    if (chosen.length === 3) break;
  }
  const bottlenecks: Bottleneck[] = chosen.map((c, i) => ({
    rank: i + 1,
    kind: c.kind,
    title: c.title,
    ms: c.ms,
    count: c.count,
    confidence: 'measured',
    summary: c.summary,
    evidence: c.evidence.length > 0 ? c.evidence : [],
  }));
  const bottleneckNote =
    bottlenecks.length < 3
      ? `データ不足のため ${bottlenecks.length} 件のみ（上位3件には足りない）`
      : '上位3件は実測値（UNION・区間・カウント）に基づく。個人の責任追及には使わない。';

  // Counterfactual from the top bottleneck that can be removed from the interval set.
  let counterfactual: Counterfactual = {
    available: false,
    note: '反実仮想を算出できる区間・カテゴリがない（不明）',
  };
  for (const c of chosen) {
    if (!c.removeCategory && !c.removeIntervalIds) continue;
    const removed = intervals.filter((iv) =>
      c.removeCategory ? iv.category === c.removeCategory : (c.removeIntervalIds ?? []).includes(iv.id),
    );
    if (removed.length === 0) continue;
    const remaining = intervals.filter((iv) => !removed.includes(iv));
    const cfElapsed = unionMs(remaining);
    const delta = elapsedUnionMs - cfElapsed;
    const earliest = [...removed].sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id))[0];
    const evIds = Array.from(new Set(removed.flatMap((iv) => iv.eventIds)));
    const evidence = removed.slice(0, 2).flatMap(intervalRefs).slice(0, 4);
    counterfactual = {
      available: true,
      target: c.title,
      at: earliest.startTs,
      statement:
        delta > 0
          ? `もし ${earliest.startTs} に開始した「${c.title}」が観測区間から除去できていたら、elapsed は約 ${fmtDurationJa(delta)} 短くなり ${fmtDurationJa(cfElapsed)} になると推定（単純計算・実測ではない）。`
          : `もし ${earliest.startTs} に開始した「${c.title}」を除去できても、他の並列実行が区間を覆うため elapsed の短縮は 0 と推定（単純計算・実測ではない）。`,
      currentElapsedMs: elapsedUnionMs,
      counterfactualElapsedMs: cfElapsed,
      deltaMs: delta,
      confidence: 'estimated',
      assumptions: [
        '他のイベントの時刻・区間・並列関係は変わらない',
        '除去で空いた時間を別の作業が埋めない',
        'イベントの開始・終了境界は記録どおり（confidence の区別に従う）',
        'これは因果効果の実測ではなく、観測区間を除いた場合の UNION の単純計算',
      ],
      evidence,
      note: `除去対象イベント: ${evIds.slice(0, 8).join(', ')}${evIds.length > 8 ? ` 他 ${evIds.length - 8} 件` : ''}`,
    };
    break;
  }

  // Hypotheses: measured vs inferred.
  const hypotheses: Hypothesis[] = [];
  const topCat = [...categories].filter((c) => c.ms > 0).sort((a, b) => b.ms - a.ms)[0];
  if (topCat) {
    hypotheses.push({
      kind: 'measured',
      claim: `最大の観測カテゴリは ${topCat.label} で ${fmtDurationJa(topCat.ms)}（elapsed の ${topCat.ratioOfElapsed !== null ? (topCat.ratioOfElapsed * 100).toFixed(1) : '不明'}%）。`,
      evidence: bottlenecks[0]?.evidence ?? [],
    });
  }
  if (revisions.testFailures > 0 || revisions.testRerunsAfterFailure > 0) {
    hypotheses.push({
      kind: 'measured',
      claim: `テスト結果: 成功 ${revisions.testPassed} 件 / 失敗 ${revisions.testFailures} 件、失敗後の再実行 ${revisions.testRerunsAfterFailure} 件。`,
      evidence: [...revisions.testFailureEvents, ...revisions.testRerunEvents].slice(0, 4),
    });
  }
  if (hookFailureEvents.length > 0) {
    hypotheses.push({
      kind: 'measured',
      claim: `hook.failure イベント ${hookFailureEvents.length} 件（区間 UNION ${fmtDurationJa(hookFailureMs)}）。`,
      evidence: hookFailureEvents.slice(0, 3).map(refOf),
    });
  }
  if (revisions.repeatedSkillExtras > 0) {
    hypotheses.push({
      kind: 'measured',
      claim: `同一スキルの追加実行（2回目以降）が ${revisions.repeatedSkillExtras} 件。`,
      evidence: revisions.repeatedSkillEvents.slice(0, 4),
    });
  }
  if (unknownGapsMs > 0 || missingEndSessions.length > 0 || unclosedSpans.length > 0) {
    hypotheses.push({
      kind: 'measured',
      claim: `未観測の不明区間 ${fmtDurationJa(unknownGapsMs)}、終了イベント欠落 ${missingEndSessions.length} セッション、未完了スパン ${unclosedSpans.length} 件。`,
      evidence: unclosedSpans.slice(0, 2).map((u) => ({
        eventId: u.startEventId,
        ts: u.startTs,
        type: u.kind,
        label: u.detail,
      })),
    });
  }
  if (revisions.testRerunsAfterFailure > 0) {
    hypotheses.push({
      kind: 'inferred',
      claim: 'テスト失敗後の再実行が test カテゴリの時間を押し上げた可能性がある（因果は未検証）。',
      evidence: revisions.testRerunEvents.slice(0, 3),
      verification: '失敗ログと再実行コマンドの対応を確認し、原因修正なしの再実行だったかを1件ずつ照合する。',
    });
  }
  if (hookFailureEvents.length > 0) {
    hypotheses.push({
      kind: 'inferred',
      claim: 'hook 失敗による待機・リトライが elapsed に含まれた可能性がある（因果は未検証）。',
      evidence: hookFailureEvents.slice(0, 3).map(refOf),
      verification: 'errors.log と hook の timeout 設定を確認する。',
    });
  }
  if (revisions.repeatedSkillExtras > 0) {
    hypotheses.push({
      kind: 'inferred',
      claim: '同じスキルの再実行（確認漏れや差分の再確認）が発生し、review/test 時間を増やした可能性がある。',
      evidence: revisions.repeatedSkillEvents.slice(0, 3),
      verification: '2回目の実行理由（新事実・差分・再検証依頼）を記録と照合する。',
    });
  }
  if (unknownGapsMs > 0 || missingEndSessions.length > 0) {
    hypotheses.push({
      kind: 'inferred',
      claim: '記録欠落（フック未発火・終了イベントなし）により、実際の作業時間が elapsed より大きい可能性がある（未観測は 0 ではない）。',
      evidence: missingEndSessions.map((s) => ({
        eventId: s.lastEventId,
        ts: s.lastTs,
        type: s.lastEventType,
        label: `session ${s.sessionId}: session.end なし`,
      })),
      verification: 'Claude Code の hooks 設定と recorder の errors.log を確認し、次回セッションで終了イベントが記録されるか見る。',
    });
  }
  if (topCat && (topCat.category === 'investigation' || topCat.category === 'implementation')) {
    hypotheses.push({
      kind: 'inferred',
      claim: `${topCat.label} が最大時間のため、情報収集または変更作業そのものが律速だった可能性がある。`,
      evidence: bottlenecks[0]?.evidence ?? [],
      verification: '同一作業を分割・並列化した場合の elapsed を次回比較する。',
    });
  }
  if (!hypotheses.some((h) => h.kind === 'inferred')) {
    hypotheses.push({
      kind: 'inferred',
      claim: '推定できる追加原因はない（データ不足）。',
      evidence: [],
      verification: 'イベント種別を増やして再分析する。',
    });
  }

  // What went well (max 3).
  const wentWell: string[] = [];
  if (executionOverlapMs > 0) {
    wentWell.push(
      `ツール実行の重複を UNION で除外できた（単純和 ${fmtDurationJa(executionSumMs)} → UNION ${fmtDurationJa(executionUnionMs)}、重複 ${fmtDurationJa(executionOverlapMs)}。ターンの内側の包含は含めない）。`,
    );
  }
  if (parallelAgentOverlapMs > 0 && wentWell.length < 3) {
    wentWell.push(
      `サブエージェント並列の重複を二重計上しなかった（単純和 ${fmtDurationJa(parallelAgentSumMs)} → UNION ${fmtDurationJa(parallelAgentUnionMs)}、重複 ${fmtDurationJa(parallelAgentOverlapMs)}）。`,
    );
  }
  if (revisions.testPassed > 0) {
    wentWell.push(`テスト成功を ${revisions.testPassed} 件記録した。`);
  }
  if (hookFailureEvents.length === 0 && events.length > 0) {
    wentWell.push('hook.failure イベントは 0 件だった。');
  }
  if (missingEndSessions.length === 0 && unclosedSpans.length === 0 && unknownGapsMs === 0 && events.length > 0) {
    wentWell.push('終了イベントと主要スパンが揃っており、データ期間全体を観測できた。');
  }
  const completedSkills = skills.reduce((a, s) => a + s.completed, 0);
  if (completedSkills > 0 && wentWell.length < 3) {
    wentWell.push(`スキル実行完了を ${completedSkills} 件確認した（提案 ${proposals.length} 件は発動に算入していない）。`);
  }
  if (questionLatency.count > 0 && questionLatency.maxMs <= 120000 && wentWell.length < 3) {
    wentWell.push(`質問待ち（AskUserQuestion）が最大 ${fmtDurationJa(questionLatency.maxMs)} と短かった。`);
  }
  const wentWellOut = wentWell.slice(0, 3);
  if (wentWellOut.length === 0) wentWellOut.push('データから確認できる良かった点は限定的（記録イベント不足）。');

  // Next-time experiments (1-3, each with trigger/action/success criterion).
  const experiments: Experiment[] = [];
  if (revisions.testFailures > 0 || revisions.testRerunsAfterFailure > 0) {
    experiments.push({
      trigger: 'テスト失敗のあと、同じテストを再実行する前',
      action: '失敗ログから原因を1つ特定してから再実行する（原因未特定の再実行を避ける）',
      successCriterion: `テスト失敗後の再実行回数を ${Math.max(0, revisions.testRerunsAfterFailure - 1)} 回以下にする`,
      basedOn: [...revisions.testFailureEvents, ...revisions.testRerunEvents].slice(0, 3),
    });
  }
  if (hookFailureEvents.length > 0) {
    experiments.push({
      trigger: 'hook.failure イベントを検知したとき（または recorder の errors.log が増えたとき）',
      action: 'hook 設定と errors.log を確認し、記録できない状態のまま作業を続けない',
      successCriterion: 'hook.failure イベント 0 件・errors.log の新規エラー 0 件',
      basedOn: hookFailureEvents.slice(0, 3).map(refOf),
    });
  }
  if (revisions.repeatedSkillExtras > 0) {
    experiments.push({
      trigger: '同じセッションで同じスキルを2回目に呼ぶ前',
      action: '前回の確認結果と差分を先に確認し、再実行が必須かを判断する',
      successCriterion: `同一スキルの追加実行（2回目以降）を ${Math.max(0, revisions.repeatedSkillExtras - 1)} 回以下にする`,
      basedOn: revisions.repeatedSkillEvents.slice(0, 3),
    });
  }
  if (missingEndSessions.length > 0 || unclosedSpans.length > 0) {
    const ev: EvidenceRef[] = [
      ...missingEndSessions.map((s) => ({
        eventId: s.lastEventId,
        ts: s.lastTs,
        type: s.lastEventType,
        label: `session ${s.sessionId}: session.end なし`,
      })),
      ...unclosedSpans.slice(0, 2).map((u) => ({
        eventId: u.startEventId,
        ts: u.startTs,
        type: u.kind,
        label: u.detail,
      })),
    ].slice(0, 3);
    experiments.push({
      trigger: 'セッション終了時・ターン終了時に未完了イベントが残ったとき',
      action: 'SessionEnd / Stop フックの設定と recorder の errors.log を確認する',
      successCriterion: '終了イベント欠落・未完了スパンが 0 件',
      basedOn: ev,
    });
  }
  const longestExecution = [...executionIntervals].sort(
    (a, b) => b.endMs - b.startMs - (a.endMs - a.startMs) || a.id.localeCompare(b.id),
  )[0];
  if (longestExecution && longestExecution.endMs - longestExecution.startMs >= 300000 && experiments.length < 3) {
    const dur = longestExecution.endMs - longestExecution.startMs;
    experiments.push({
      trigger: `「${longestExecution.label}」が ${fmtDurationJa(dur)} を超えたとき`,
      action: '作業を分割するか、並列化できるかを確認する',
      successCriterion: `同種の最長実行時間を ${fmtDurationJa(Math.round(dur / 2))} 未満にする`,
      basedOn: intervalRefs(longestExecution),
    });
  }
  if (userWaitGapsMs > 0 && experiments.length < 3) {
    experiments.push({
      trigger: 'ターン終了後、次の入力まで待ちが発生したとき',
      action: '確認事項を1問にまとめて先に聞く',
      successCriterion: `ユーザー待ち合計を ${fmtDurationJa(Math.max(0, userWaitGapsMs - 60000))} 未満にする`,
      basedOn: bottlenecks.find((b) => b.kind === 'wait-gap')?.evidence ?? [],
    });
  }
  if (!estimateAvailable && experiments.length < 3) {
    experiments.push({
      trigger: 'タスク開始時',
      action: 'estimate.set イベントを見積もり付きで1件記録する',
      successCriterion: 'レポートで見積もりと実測 elapsed の差を算出できる',
      basedOn: [],
    });
  }
  if (experiments.length === 0) {
    experiments.push({
      trigger: '次回の同種作業の開始時',
      action: '調査・実装・テストの区切りでイベントを記録し、終了時にレポートを見る',
      successCriterion: 'elapsed とカテゴリ内訳を前回と比較できる',
      basedOn: [],
    });
  }
  const experimentsOut = experiments.slice(0, 3);

  // Timeline (ASCII, 60 columns).
  const width = 60;
  let categoryRow = '';
  const agentRows: Array<{ agent: string; row: string }> = [];
  const suppressAggregateTimeline = scope === 'all' && sessionIds.length > 1;
  if (!suppressAggregateTimeline && events.length > 0 && wallSpanMs > 0) {
    for (let c = 0; c < width; c++) {
      const t = firstMs + ((c + 0.5) / width) * wallSpanMs;
      let best: Category | null = null;
      let bestP = -1;
      for (const iv of intervals) {
        if (iv.startMs <= t && iv.endMs >= t) {
          const p = CATEGORY_PRIORITY[iv.category];
          if (p > bestP) {
            bestP = p;
            best = iv.category;
          }
        }
      }
      categoryRow += best ? TIMELINE_CHAR[best] : '.';
    }
    for (const ab of agentBusy) {
      let row = '';
      const own = intervals.filter((iv) => iv.sessionId === ab.sessionId && iv.agentLabel === ab.agent);
      for (let c = 0; c < width; c++) {
        const t = firstMs + ((c + 0.5) / width) * wallSpanMs;
        row += own.some((iv) => iv.startMs <= t && iv.endMs >= t) ? '=' : '.';
      }
      const label = scope === 'all' ? `${ab.sessionId}:${ab.agent}` : ab.agent;
      agentRows.push({ agent: label, row });
    }
  }

  const notes = [
    '個人の責任追及を目的としない。作業プロセス・ツール・データ記録の改善に使う。',
    'elapsed は観測区間の UNION（重複除去）。未観測区間は不明として列挙し 0 分として扱わない。',
    '見積もり・反実仮想・推定原因は実測ではなく推定。tokens/cost はイベントに含まれる場合のみ集計する。',
  ];

  return {
    reportVersion: 1,
    target: {
      scope,
      sessionId: scope === 'session' ? sessionIdFilter : null,
      sessionIds,
      label: scope === 'session' ? `セッション ${sessionIdFilter ?? sessionIds[0] ?? '不明'}` : `全セッション (${sessionIds.length} 件)`,
    },
    dataPeriod: { firstTs, lastTs, wallSpanMs },
    counts: {
      events: events.length,
      byType,
      sessions: sessionIds.length,
      turns: events.filter((e) => e.type === 'turn.end').length,
      agents: events.filter((e) => e.type === 'agent.start').length,
      tools: events.filter((e) => e.type === 'tool.start').length,
      skillsInvoked: skillsInvokeEvents.length,
      skillsExecuted: events.filter((e) => e.type === 'skill.executed').length,
      proposals: proposals.length,
      testResults: testResults.length,
    },
    elapsed: {
      unionMs: elapsedUnionMs,
      wallSpanMs,
      gapMs: gaps.reduce((a, g) => a + g.ms, 0),
      confidence: 'measured',
      note: '観測された区間（turn / agent / tool / skill / test / hook-failure）の UNION。並列実行は重複計上しない。データ期間は導出区間の端点も含む。',
      ...(elapsedUnionMs > wallSpanMs
        ? {
            spanWarning: `警告: elapsed UNION (${elapsedUnionMs}ms) がデータ期間の壁時計幅 (${wallSpanMs}ms) を超えている`,
          }
        : {}),
    },
    estimate: {
      available: estimateAvailable,
      ms: estimateMs,
      eventIds: estimateEvents.map((e) => e.eventId),
      label: estimateAvailable ? '見積もり（推定: estimate.set イベント）' : '見積もり: 不明（estimate.set イベントなし。0 分として扱わない）',
    },
    estimateVsActual: {
      differenceMs: diffMs,
      percentOfEstimate: pct,
      label: estimateAvailable ? '実測 elapsed − 見積もり（推定）' : '差: 不明（見積もりイベントなし）',
    },
    unobserved: {
      gaps,
      unknownGapsMs,
      userWaitGapsMs,
      unclosedSpans,
      missingEndSessions,
    },
    categories,
    agentBusy,
    agentBusyTotalMs,
    toolTime: {
      unionMs: toolTimeUnion,
      byTool,
      label: 'ツール実行時間（tool / skill / test 区間の UNION。agent busy とは別集計）',
    },
    overlap,
    waiting: {
      questionLatency,
      userWaitMs: userWaitGapsMs,
      userWaitLabel: 'ユーザー待ち（ターン終了→次のユーザー入力、推定・elapsed 外）',
    },
    revisions,
    skills,
    proposals,
    hookFailures: { count: hookFailureEvents.length, totalMs: hookFailureMs, events: hookFailureEvents.map(refOf) },
    tokens: {
      available: tokenEvents.length > 0,
      total: tokenEvents.length > 0 ? tokenEvents.reduce((a, e) => a + (e.tokens ?? 0), 0) : null,
      eventsWithTokens: tokenEvents.length,
      label: tokenEvents.length > 0 ? 'イベントに含まれる tokens の合計' : 'tokens: 不明（イベントに tokens なし）',
    },
    cost: {
      available: costEvents.length > 0,
      totalUsd: costEvents.length > 0 ? costEvents.reduce((a, e) => a + (e.costUsd ?? 0), 0) : null,
      eventsWithCost: costEvents.length,
      label: costEvents.length > 0 ? 'イベントに含まれる costUsd の合計' : 'コスト: 不明（イベントに costUsd なし）',
    },
    bottlenecks,
    bottleneckNote,
    hypotheses,
    counterfactual,
    wentWell: wentWellOut,
    experiments: experimentsOut,
    timeline: {
      startTs: firstTs,
      endTs: lastTs,
      width,
      categoryRow,
      agentRows,
      legend: 'T=test I=investigation M=implementation R=review W=wait H=hook-failure O=other .=未観測',
    },
    comparisons: { available: false, weeks: [], tasks: [], note: '' },
    notes,
  };
}

export function buildReport(
  events: SessionEvent[],
  opts: { scope: 'session' | 'all'; sessionId: string | null },
): ReportModel {
  const main = analyzeCore(events, opts.scope, opts.sessionId);

  // Per-session summaries for weekly / per-task comparisons.
  const sessionIds = Array.from(new Set(events.map((e) => e.sessionId))).sort();
  const summaries: SessionSummary[] = [];
  for (const sid of sessionIds) {
    const se = events.filter((e) => e.sessionId === sid);
    const sub = analyzeCore(se, 'session', sid);
    const taskCounts = new Map<string, number>();
    for (const e of se) {
      if (e.taskId) taskCounts.set(e.taskId, (taskCounts.get(e.taskId) ?? 0) + 1);
    }
    const taskId =
      Array.from(taskCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
    summaries.push({
      sessionId: sid,
      firstTs: sub.dataPeriod.firstTs,
      lastTs: sub.dataPeriod.lastTs,
      events: se.length,
      elapsedMs: sub.elapsed.unionMs,
      estimateMs: sub.estimate.available ? sub.estimate.ms : null,
      testsPassed: sub.revisions.testPassed,
      testsFailed: sub.revisions.testFailures,
      hookFailures: sub.hookFailures.count,
      missingEnd: sub.unobserved.missingEndSessions.length > 0,
      unobservedMs: sub.elapsed.gapMs,
      taskId,
    });
  }

  interface WeekAcc {
    week: string;
    sessions: number;
    elapsedMs: number;
    estimateKnownMs: number;
    missingEstimateSessions: number;
    testsPassed: number;
    testsFailed: number;
    hookFailures: number;
    missingEndSessions: number;
  }
  const weeksMap = new Map<string, WeekAcc>();
  for (const s of summaries) {
    const week = s.firstTs ? isoWeekKey(s.firstTs) : '不明';
    const w = weeksMap.get(week) ?? {
      week,
      sessions: 0,
      elapsedMs: 0,
      estimateKnownMs: 0,
      missingEstimateSessions: 0,
      testsPassed: 0,
      testsFailed: 0,
      hookFailures: 0,
      missingEndSessions: 0,
    };
    w.sessions += 1;
    w.elapsedMs += s.elapsedMs;
    if (s.estimateMs !== null) w.estimateKnownMs += s.estimateMs;
    else w.missingEstimateSessions += 1;
    w.testsPassed += s.testsPassed;
    w.testsFailed += s.testsFailed;
    w.hookFailures += s.hookFailures;
    if (s.missingEnd) w.missingEndSessions += 1;
    weeksMap.set(week, w);
  }
  const weeks = Array.from(weeksMap.values())
    .map((w) => ({
      ...w,
      estimateMs: w.missingEstimateSessions === 0 && w.estimateKnownMs > 0 ? w.estimateKnownMs : null,
      estimatePartial: w.missingEstimateSessions > 0 && w.estimateKnownMs > 0,
    }))
    .sort((a, b) => a.week.localeCompare(b.week));

  interface TaskAcc {
    taskId: string;
    sessions: number;
    elapsedMs: number;
    estimateKnownMs: number;
    missingEstimateSessions: number;
    testsPassed: number;
    testsFailed: number;
    hookFailures: number;
  }
  const tasksMap = new Map<string, TaskAcc>();
  for (const s of summaries) {
    const taskId = s.taskId ?? '未設定';
    const t = tasksMap.get(taskId) ?? {
      taskId,
      sessions: 0,
      elapsedMs: 0,
      estimateKnownMs: 0,
      missingEstimateSessions: 0,
      testsPassed: 0,
      testsFailed: 0,
      hookFailures: 0,
    };
    t.sessions += 1;
    t.elapsedMs += s.elapsedMs;
    if (s.estimateMs !== null) t.estimateKnownMs += s.estimateMs;
    else t.missingEstimateSessions += 1;
    t.testsPassed += s.testsPassed;
    t.testsFailed += s.testsFailed;
    t.hookFailures += s.hookFailures;
    tasksMap.set(taskId, t);
  }
  const tasks = Array.from(tasksMap.values())
    .map((t) => ({
      ...t,
      estimateMs: t.missingEstimateSessions === 0 && t.estimateKnownMs > 0 ? t.estimateKnownMs : null,
      estimatePartial: t.missingEstimateSessions > 0 && t.estimateKnownMs > 0,
    }))
    .sort((a, b) => a.taskId.localeCompare(b.taskId));

  const comparisonAvailable = weeks.length >= 2 || tasks.length >= 2;
  main.comparisons = {
    available: comparisonAvailable,
    weeks,
    tasks,
    note: comparisonAvailable
      ? '週別・タスク別の集計は参考値。タスクの難易度は異なるため、時間の長短で優劣を順位付けしない。'
      : `比較データなし（対象: ${weeks.length} 週 / ${tasks.length} タスク）。2週以上または2タスク以上で比較表を表示する。`,
  };
  return main;
}

export function fmtDurationJa(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '不明';
  const neg = ms < 0;
  const a = Math.abs(ms);
  let sec = Math.round(a / 1000);
  if (sec === 0) return a > 0 ? '1秒未満' : '0秒';
  const h = Math.floor(sec / 3600);
  sec %= 3600;
  const m = Math.floor(sec / 60);
  sec %= 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}時間`);
  if (m > 0) parts.push(`${m}分`);
  if (sec > 0) parts.push(`${sec}秒`);
  return `${neg ? '-' : ''}${parts.join('') || '0秒'}`;
}

function fmtPct(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return '不明';
  return `${(ratio * 100).toFixed(1)}%`;
}

function evidenceLine(refs: EvidenceRef[]): string {
  if (refs.length === 0) return '（証拠イベントなし）';
  return refs.map((r) => `\`${r.eventId}\` (${r.ts}, ${r.label})`).join(' / ');
}

export function renderMarkdown(r: ReportModel): string {
  const lines: string[] = [];
  lines.push('# セッション時間分析レポート');
  lines.push('');
  lines.push('> このレポートは作業プロセス・ツール・記録の改善用であり、個人の評価・責任追及には使わない。実測・推定・不明を区別して表示する。');
  lines.push('');
  lines.push('## 1. 対象とデータ期間（未観測区間）');
  lines.push('');
  const sessionsLabel = r.target.scope === 'all' ? r.target.label : r.target.label;
  lines.push(`- 対象: ${sessionsLabel}（${r.dataPeriod.firstTs ?? 'なし'} 〜 ${r.dataPeriod.lastTs ?? 'なし'}、イベント ${r.counts.events} 件）`);
  lines.push(`- データ期間の壁時計幅: ${fmtDurationJa(r.elapsed.wallSpanMs)}（${r.dataPeriod.firstTs ?? 'なし'} 〜 ${r.dataPeriod.lastTs ?? 'なし'}）`);
  lines.push(`- 実測 elapsed（観測区間の UNION・並列は重複計上しない）: ${fmtDurationJa(r.elapsed.unionMs)}`);
  lines.push(
    `- 未観測の合計: ${fmtDurationJa(r.elapsed.gapMs)}（うちユーザー待ち（推定）: ${fmtDurationJa(r.unobserved.userWaitGapsMs)} / 不明: ${fmtDurationJa(r.unobserved.unknownGapsMs)}）`,
  );
  lines.push('- 未観測区間は 0 分として扱わず、下に「不明」として明示する。');
  if (r.elapsed.spanWarning) lines.push(`- ${r.elapsed.spanWarning}`);
  lines.push('');
  lines.push('### 未観測区間（不明・0扱いしない）');
  lines.push('');
  if (r.unobserved.gaps.length === 0) {
    lines.push('- データ期間内に未観測区間はない。');
  } else {
    lines.push('| # | 開始 | 終了 | 長さ | 種別 | 直前イベント | 直後イベント | 説明 |');
    lines.push('|---|---|---|---|---|---|---|---|');
    r.unobserved.gaps.forEach((g, i) => {
      const kindLabel = g.kind === 'user-wait' ? 'ユーザー待ち（推定）' : '不明（未観測）';
      lines.push(
        `| ${i + 1} | ${g.startTs} | ${g.endTs} | ${fmtDurationJa(g.ms)} | ${kindLabel} | ${g.prevEventId ? `\`${g.prevEventId}\` (${g.prevEventType})` : 'なし'} | ${g.nextEventId ? `\`${g.nextEventId}\` (${g.nextEventType})` : 'なし'} | ${g.reason} |`,
      );
    });
  }
  lines.push('');
  if (r.unobserved.missingEndSessions.length > 0) {
    lines.push('### 終了イベント欠落（末尾は不明）');
    lines.push('');
    for (const s of r.unobserved.missingEndSessions) {
      lines.push(`- セッション \`${s.sessionId}\`: session.end なし。最終イベント \`${s.lastEventId}\` (${s.lastTs}, ${s.lastEventType}) 以降の時間は不明（0 分として扱わない）。`);
    }
    lines.push('');
  }
  if (r.unobserved.unclosedSpans.length > 0) {
    lines.push('### 未完了スパン（終了イベントなし・時間不明）');
    lines.push('');
    for (const u of r.unobserved.unclosedSpans) {
      lines.push(`- \`${u.startEventId}\` (${u.startTs}, ${u.kind}): ${u.detail}`);
    }
    lines.push('');
  }

  lines.push('## 2. 見積もり vs 実測 elapsed（タイムラインと内訳）');
  lines.push('');
  if (r.estimate.available) {
    const d = r.estimateVsActual.differenceMs ?? 0;
    const sign = d > 0 ? '+' : d < 0 ? '-' : '±';
    const pctLabel = r.estimateVsActual.percentOfEstimate !== null ? `（${r.estimateVsActual.percentOfEstimate >= 0 ? '+' : ''}${r.estimateVsActual.percentOfEstimate.toFixed(1)}%）` : '';
    lines.push(`- 見積もり（推定・estimate.set）: ${fmtDurationJa(r.estimate.ms)}（イベント: ${r.estimate.eventIds.map((id) => `\`${id}\``).join(', ')}）`);
    lines.push(`- 実測 elapsed（UNION）: ${fmtDurationJa(r.elapsed.unionMs)}`);
    lines.push(`- 差（実測 − 見積もり）: ${sign}${fmtDurationJa(Math.abs(d))}${pctLabel}`);
  } else {
    lines.push('- 見積もり: 不明（estimate.set イベントなし。0 分として扱わない）');
    lines.push(`- 実測 elapsed（UNION）: ${fmtDurationJa(r.elapsed.unionMs)}`);
    lines.push('- 差（実測 − 見積もり）: 不明');
  }
  lines.push('');
  lines.push('### タイムライン（ASCII）');
  lines.push('');
  if (r.timeline.categoryRow) {
    const labelWidth = Math.max(13, 'category'.length, ...r.timeline.agentRows.map((a) => a.agent.length));
    lines.push('```text');
    lines.push(`期間: ${r.timeline.startTs} .. ${r.timeline.endTs} (${fmtDurationJa(r.elapsed.wallSpanMs)}, ${r.timeline.width} columns)`);
    lines.push(`${'category'.padEnd(labelWidth)} |${r.timeline.categoryRow}|`);
    for (const ar of r.timeline.agentRows) {
      lines.push(`${ar.agent.padEnd(labelWidth)} |${ar.row}|`);
    }
    lines.push(`凡例: ${r.timeline.legend}`);
    lines.push('```');
  } else if (r.target.scope === 'all' && r.target.sessionIds.length > 1) {
    lines.push('タイムライン: 全セッション横断では省略（期間が離れていると点だけになるため）。個別セッションは `--session <id>` で表示する。');
  } else {
    lines.push('タイムライン: 不明（イベントがデータ期間を持たない）');
  }
  lines.push('');
  lines.push('### カテゴリ内訳（実測・elapsed の UNION を重複なく分割）');
  lines.push('');
  lines.push('| カテゴリ | 時間 | elapsed 比 | 状態 |');
  lines.push('|---|---|---|---|');
  for (const c of r.categories) {
    lines.push(`| ${c.label} | ${fmtDurationJa(c.ms)} | ${fmtPct(c.ratioOfElapsed)} | 実測 |`);
  }
  lines.push(`| **合計** | **${fmtDurationJa(r.elapsed.unionMs)}** | **100.0%** | 実測 |`);
  lines.push('');
  lines.push('補足: カテゴリは利用可能なイベント種別・ツール名・スキル名から機械的に分類したもの。待ち (wait) カテゴリは AskUserQuestion の観測区間。ユーザー待ち（ターン終了→次の入力）は elapsed 外の推定値として別掲する。');
  lines.push('');
  lines.push('### エージェント稼働時間・ツール時間（別集計）');
  lines.push('');
  lines.push('| エージェント（セッション） | 稼働時間（agent busy・UNION） | 区間数 | ラベル |');
  lines.push('|---|---|---|---|');
  for (const a of r.agentBusy) {
    const name = r.target.scope === 'all' ? `${a.agent} (${a.sessionId})` : a.agent;
    lines.push(`| ${name} | ${fmtDurationJa(a.busyMs)} | ${a.intervalCount} | ${a.label} |`);
  }
  lines.push(`| **合計（並列はエージェントごとに計上）** | **${fmtDurationJa(r.agentBusyTotalMs)}** | - | 参考値 |`);
  lines.push('');
  lines.push(`- ツール実行時間（UNION）: ${fmtDurationJa(r.toolTime.unionMs)}（${r.toolTime.label}）`);
  for (const t of r.toolTime.byTool) {
    lines.push(`  - ${t.tool}: ${fmtDurationJa(t.unionMs)}（${t.count} 区間）`);
  }
  lines.push(
    `- 重複の内訳（ターンによる包含を除く）: ツール実行の重複 ${fmtDurationJa(r.overlap.executionOverlapMs)}（単純和 ${fmtDurationJa(r.overlap.executionSumMs)} → UNION ${fmtDurationJa(r.overlap.executionUnionMs)}） / サブエージェント並列の重複 ${fmtDurationJa(r.overlap.parallelAgentOverlapMs)}（単純和 ${fmtDurationJa(r.overlap.parallelAgentSumMs)} → UNION ${fmtDurationJa(r.overlap.parallelAgentUnionMs)}）`,
  );
  lines.push('');
  lines.push('### その他の指標');
  lines.push('');
  lines.push(`- 質問待ち（質問 latency）: ${r.waiting.questionLatency.count > 0 ? `${r.waiting.questionLatency.count} 件・合計 ${fmtDurationJa(r.waiting.questionLatency.totalMs)}・最大 ${fmtDurationJa(r.waiting.questionLatency.maxMs)}` : '記録なし（不明）'}`);
  lines.push(`- 待ち時間（ユーザー待ち・推定）: ${fmtDurationJa(r.waiting.userWaitMs)}（${r.waiting.userWaitLabel}）`);
  lines.push(`- 再実行・再確認カウント: テスト失敗後再実行 ${r.revisions.testRerunsAfterFailure} 件 / 同一スキル追加実行 ${r.revisions.repeatedSkillExtras} 件（テスト成功 ${r.revisions.testPassed} 件・失敗 ${r.revisions.testFailures} 件）`);
  lines.push(`- スキル: 実際の発動（skill.invoke）${r.counts.skillsInvoked} 件 / 実行完了（skill.executed）${r.counts.skillsExecuted} 件 / 提案（proposal.shown・発動に不算入）${r.counts.proposals} 件`);
  for (const s of r.skills) {
    lines.push(`  - ${s.skill}: 発動 ${s.invoked}・実行 ${s.executed}（完了 ${s.completed} / 失敗 ${s.failed}）・UNION ${fmtDurationJa(s.durationMs)}`);
  }
  lines.push(`- hook 失敗（hook.failure）: ${r.hookFailures.count} 件（区間 UNION ${fmtDurationJa(r.hookFailures.totalMs)}）`);
  lines.push(`- tokens: ${r.tokens.available ? `${r.tokens.total}（${r.tokens.eventsWithTokens} 件のイベント）` : '不明（イベントに tokens なし）'}`);
  lines.push(`- コスト: ${r.cost.available ? `${r.cost.totalUsd} USD（${r.cost.eventsWithCost} 件のイベント）` : '不明（イベントに costUsd なし）'}`);
  lines.push('');

  lines.push('## 3. ボトルネック上位3件（実測・証拠付き）');
  lines.push('');
  if (r.bottlenecks.length === 0) {
    lines.push('- ボトルネックを算出できるデータがない（不明）。');
  } else {
    for (const b of r.bottlenecks) {
      const qty = b.ms !== null ? fmtDurationJa(b.ms) : '不明';
      const cnt = b.count !== null ? `・件数 ${b.count}` : '';
      lines.push(`### ${b.rank}. ${b.title} — 実測 ${qty}${cnt}`);
      lines.push('');
      lines.push(`- 要約: ${b.summary}`);
      lines.push(`- 証拠イベント: ${evidenceLine(b.evidence)}`);
      lines.push('');
    }
  }
  lines.push(`- 注記: ${r.bottleneckNote}`);
  lines.push('');

  lines.push('## 4. 原因仮説（実測 / 推定）');
  lines.push('');
  const measured = r.hypotheses.filter((h) => h.kind === 'measured');
  const inferred = r.hypotheses.filter((h) => h.kind === 'inferred');
  lines.push('### 実測できた事実');
  lines.push('');
  if (measured.length === 0) lines.push('- なし（データ不足）');
  for (const h of measured) {
    lines.push(`- 【実測】${h.claim}${h.evidence.length > 0 ? ` 証拠: ${evidenceLine(h.evidence)}` : ''}`);
  }
  lines.push('');
  lines.push('### 推定した原因（因果は未検証）');
  lines.push('');
  if (inferred.length === 0) lines.push('- なし（データ不足）');
  for (const h of inferred) {
    lines.push(
      `- 【推定】${h.claim}${h.evidence.length > 0 ? ` 証拠: ${evidenceLine(h.evidence)}` : ''}${h.verification ? ` 確認方法: ${h.verification}` : ''}`,
    );
  }
  lines.push('');

  lines.push('## 5. 反実仮想（推定・実測ではない）');
  lines.push('');
  if (r.counterfactual.available) {
    lines.push(`- ${r.counterfactual.statement}`);
    lines.push(`- 対象時刻 T: ${r.counterfactual.at} / 対象: ${r.counterfactual.target}`);
    lines.push(`- 現在の elapsed（実測 UNION）: ${fmtDurationJa(r.counterfactual.currentElapsedMs)} / 反実仮想の elapsed（推定）: ${fmtDurationJa(r.counterfactual.counterfactualElapsedMs)} / 差（推定）: ${fmtDurationJa(r.counterfactual.deltaMs)}`);
    lines.push('- 前提（assumptions）:');
    for (const a of r.counterfactual.assumptions ?? []) lines.push(`  - ${a}`);
    lines.push(`- 証拠: ${evidenceLine(r.counterfactual.evidence ?? [])}`);
    if (r.counterfactual.note) lines.push(`- 注記: ${r.counterfactual.note}`);
  } else {
    lines.push(`- ${r.counterfactual.note ?? '反実仮想: 不明'}`);
  }
  lines.push('');

  lines.push('## 6. うまくいった点と次回の実験');
  lines.push('');
  lines.push('### うまくいった点');
  lines.push('');
  for (const w of r.wentWell) lines.push(`- ${w}`);
  lines.push('');
  lines.push('### 次回の実験（最大3件・トリガー / アクション / 成功条件）');
  lines.push('');
  r.experiments.forEach((e, i) => {
    lines.push(`${i + 1}. **トリガー**: ${e.trigger}`);
    lines.push(`   - **アクション**: ${e.action}`);
    lines.push(`   - **成功条件**: ${e.successCriterion}`);
    if (e.basedOn.length > 0) lines.push(`   - 根拠: ${evidenceLine(e.basedOn)}`);
  });
  lines.push('');

  lines.push('## 7. 週別・タスク別の比較（データがある場合）');
  lines.push('');
  if (r.comparisons.available) {
    lines.push('### 週別');
    lines.push('');
    lines.push('| 週 (ISO) | セッション | elapsed 合計 | 見積もり合計 | テスト成功/失敗 | hook 失敗 | 終了欠落 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const w of r.comparisons.weeks) {
      const est =
        w.estimateMs !== null
          ? fmtDurationJa(w.estimateMs)
          : w.estimatePartial
            ? `一部不明（既知分 ${fmtDurationJa(w.estimateKnownMs)}）`
            : '不明';
      lines.push(
        `| ${w.week} | ${w.sessions} | ${fmtDurationJa(w.elapsedMs)} | ${est} | ${w.testsPassed}/${w.testsFailed} | ${w.hookFailures} | ${w.missingEndSessions} |`,
      );
    }
    lines.push('');
    lines.push('### タスク別');
    lines.push('');
    lines.push('| タスク | セッション | elapsed 合計 | 見積もり合計 | テスト成功/失敗 | hook 失敗 |');
    lines.push('|---|---|---|---|---|---|');
    for (const t of r.comparisons.tasks) {
      const est =
        t.estimateMs !== null
          ? fmtDurationJa(t.estimateMs)
          : t.estimatePartial
            ? `一部不明（既知分 ${fmtDurationJa(t.estimateKnownMs)}）`
            : '不明';
      lines.push(
        `| ${t.taskId} | ${t.sessions} | ${fmtDurationJa(t.elapsedMs)} | ${est} | ${t.testsPassed}/${t.testsFailed} | ${t.hookFailures} |`,
      );
    }
    lines.push('');
  } else {
    lines.push(`- ${r.comparisons.note}`);
    lines.push('');
  }
  lines.push(`- 比較ルール: ${r.comparisons.available ? r.comparisons.note : '難易度が異なるタスクの優劣は順位付けしない（比較データ不足）。'}`);
  lines.push('');

  lines.push('## 8. 制約・未確認');
  lines.push('');
  for (const n of r.notes) lines.push(`- ${n}`);
  lines.push('- Claude Code の hooks だけでは「スキル提案の表示・却下」は観測できない（公式 hooks 一覧に該当イベントなし）。proposal.shown は他ホストのイベント取り込みでのみ扱う。');
  lines.push('- tokens / costUsd は公式 hook 入力に含まれないため、レポートではイベントに存在する場合のみ集計し、なければ不明とする。');
  lines.push('- 実ホスト（Claude Code 本体）でのフック発火・実セッション取り込みは未検証（fictional fixture と hook payload 単体テストのみ）。');
  lines.push('');
  return lines.join('\n');
}

export function reportToJson(r: ReportModel): string {
  return JSON.stringify(r, null, 2) + '\n';
}
