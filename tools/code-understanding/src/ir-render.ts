// Deterministic ASCII/Markdown/Mermaid renderer for IR-lite and complete IR.
// No external dependencies, no network, no file writes, no execution of target code.
import { validateIr, type IrLevel, type IrProfile, type ValidationIssue, type ValidationResult } from './ir-validator.ts';

export type RenderFormat = 'ascii' | 'markdown' | 'mermaid';

export interface RenderOptions {
  format?: RenderFormat;
  chunkSize?: number;
  chunk?: number;
  maxBytes?: number;
  maxNodes?: number;
  maxSteps?: number;
  maxDepth?: number;
  timeoutMs?: number;
  now?: () => number;
}

export interface RenderManifest {
  format: RenderFormat;
  level: IrLevel | null;
  schemaVersion: 1 | null;
  chunk: number;
  chunkSize: number;
  chunkCount: number;
  totalSteps: number;
  chunkStepIds: string[];
  coveredStepIds: string[];
  coveredSteps: number;
  remainingStepIds: string[];
  truncated: boolean;
  bytes: number;
  maxBytes: number;
  maxNodes: number;
  nextChunk: number | null;
  fallback: 'ascii' | null;
  recordCounts: Record<string, number>;
  coverage: Array<{ requestedUnits: number; coveredUnits: number; complete: boolean }>;
}

export interface RenderResult {
  status: 'complete' | 'partial' | 'invalid';
  format: RenderFormat;
  output: string;
  manifest: RenderManifest;
  issues: ValidationIssue[];
}

type JsonObject = Record<string, unknown>;
type Block = { text: string; stepIds?: string[] };
type TimeoutCheck = () => void;
const RENDER_TIMEOUT = Symbol('render-timeout');

const COLLECTION_NAMES = [
  'snapshots',
  'evidences',
  'claims',
  'coverages',
  'steps',
  'scenarios',
  'docEvidences',
  'changes',
  'codeUnits',
  'edges',
  'values',
  'issues',
] as const;

const DEFAULT_MAX_BYTES = 200_000;
const DEFAULT_CHUNK_SIZE = 50;
const DEFAULT_MAX_NODES = 7;

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asRecords(doc: JsonObject, name: string): JsonObject[] {
  return Array.isArray(doc[name]) ? (doc[name] as unknown[]).filter(isObject) : [];
}

function byteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

function sanitize(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function plain(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'string') return sanitize(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return sanitize(JSON.stringify(value));
  } catch {
    return '[unserializable]';
  }
}

function escapeMarkdown(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([`*_\[\]()!])/g, '\\$1');
}

function mermaidLabel(value: string): string {
  return sanitize(value)
    .replace(/["<>|{}[\]`&;#]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function stringList(value: unknown, format: RenderFormat): string {
  if (!Array.isArray(value)) return '-';
  if (value.length === 0) return '-';
  const parts = value.map((item) => plain(item));
  return format === 'markdown' ? escapeMarkdown(parts.join(', ')) : parts.join(', ');
}

function spanLabel(span: unknown, format: RenderFormat): string {
  if (!isObject(span)) return '-';
  const path = typeof span.path === 'string' ? span.path : '?';
  return `${format === 'markdown' ? escapeMarkdown(sanitize(path)) : sanitize(path)}:${plain(span.startLine)}:${plain(span.startCharacter)}-${plain(span.endLine)}:${plain(span.endCharacter)}`;
}

function fieldText(value: unknown, format: RenderFormat): string {
  const text = plain(value);
  return format === 'markdown' ? escapeMarkdown(text) : text;
}

export function validateMermaidDiagram(diagram: string): { valid: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (typeof diagram !== 'string' || diagram.trim().length === 0) {
    return { valid: false, issues: [{ path: 'diagram', code: 'mermaid-syntax', message: 'Mermaid 図が空です' }] };
  }
  const lines = diagram.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  let headerSeen = false;
  let lineNumber = 0;
  for (const line of lines) {
    lineNumber += 1;
    if (line.startsWith('%%')) continue;
    if (!headerSeen) {
      if (!/^(flowchart|graph)\s+TB$/.test(line)) {
        issues.push({
          path: `diagram.line[${lineNumber}]`,
          code: 'mermaid-syntax',
          message: '先頭は flowchart TB である必要があります',
        });
      }
      headerSeen = true;
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*\["[^"#;`\n]*"\]$/.test(line)) continue;
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*-->\s*[A-Za-z_][A-Za-z0-9_]*(?:\|"?[^|\n]*"?\|)?$/.test(line)) continue;
    issues.push({
      path: `diagram.line[${lineNumber}]`,
      code: 'mermaid-syntax',
      message: `Mermaid の行を解釈できません: ${line.slice(0, 80)}`,
    });
  }
  if (!headerSeen) {
    issues.push({ path: 'diagram', code: 'mermaid-syntax', message: 'flowchart TB がありません' });
  }
  return { valid: issues.length === 0, issues };
}

function buildDocumentBlocks(
  doc: JsonObject,
  level: IrLevel,
  format: Exclude<RenderFormat, 'mermaid'>,
  chunkInfo: { chunk: number; chunkCount: number; chunkSize: number; totalSteps: number; nextChunk: number | null },
  selectedSteps: JsonObject[],
  checkTimeout: TimeoutCheck,
): Block[] {
  checkTimeout();
  const esc = (value: unknown): string => fieldText(value, format);
  const heading = (title: string): Block => ({
    text: format === 'markdown' ? `## ${title}` : `## ${title}`,
  });
  const blocks: Block[] = [];
  const profileLabel = level === 'p1' ? 'p1 schemaVersion=1' : 'p0 IR-lite';
  blocks.push({
    text:
      format === 'markdown'
        ? `# Code Understanding Report\n\n- profile: ${profileLabel}\n- chunk: ${chunkInfo.chunk}/${chunkInfo.chunkCount} (chunkSize=${chunkInfo.chunkSize}, totalSteps=${chunkInfo.totalSteps}${chunkInfo.nextChunk ? `, nextChunk=${chunkInfo.nextChunk}` : ''})`
        : `# Code Understanding Report\nprofile: ${profileLabel}\nchunk: ${chunkInfo.chunk}/${chunkInfo.chunkCount} chunkSize=${chunkInfo.chunkSize} totalSteps=${chunkInfo.totalSteps}${chunkInfo.nextChunk ? ` nextChunk=${chunkInfo.nextChunk}` : ''}`,
  });

  const snapshots = asRecords(doc, 'snapshots');
  blocks.push(heading('Snapshots'));
  for (const s of snapshots) {
    checkTimeout();
    const line =
      format === 'markdown'
        ? `- **${esc(s.id)}**: base=${esc(s.baseRef)} head=${esc(s.headRef)} SHA=${esc(s.SHA)} mode=${esc(s.comparisonMode)} completeness=${esc(s.completeness)} mergeBase=${stringList(s.mergeBase, format)}`
        : `[Snapshot ${esc(s.id)}] mode=${esc(s.comparisonMode)} base=${esc(s.baseRef)} head=${esc(s.headRef)} SHA=${esc(s.SHA)} completeness=${esc(s.completeness)} mergeBase=${stringList(s.mergeBase, format)}`;
    blocks.push({ text: line });
  }

  const changes = asRecords(doc, 'changes');
  if (changes.length > 0) {
    blocks.push(heading('Changes'));
    for (const change of changes) {
      checkTimeout();
      const oldSpan = spanLabel(change.oldSpan, format);
      const newSpan = spanLabel(change.newSpan, format);
      blocks.push({
        text: `${format === 'markdown' ? '- ' : ''}[Change ${esc(change.id)}] status=${esc(change.status)} old=${esc(change.oldPath)} new=${esc(change.newPath)} oldSpan=${oldSpan} newSpan=${newSpan}`,
      });
    }
  }

  const scenarios = asRecords(doc, 'scenarios');
  blocks.push(heading('Scenarios'));
  for (const scenario of scenarios) {
    checkTimeout();
    const suffix =
      level === 'p1'
        ? ` initialState=${esc(scenario.initialState)} branchRef=${esc(scenario.branchRef)} environmentId=${esc(scenario.environmentId)}`
        : '';
    blocks.push({
      text: `${format === 'markdown' ? '- ' : ''}[Scenario ${esc(scenario.id)}] title=${esc(scenario.title)} input=${esc(scenario.input)} assumptions=${stringList(scenario.assumptions, format)}${suffix}`,
    });
  }

  blocks.push(heading(`Steps (chunk ${chunkInfo.chunk}/${chunkInfo.chunkCount})`));
  if (selectedSteps.length === 0) {
    blocks.push({ text: '  (なし)' });
  }
  for (const step of selectedSteps) {
    checkTimeout();
    const stepId = plain(step.id);
    const lines: string[] = [];
    const prefix = format === 'markdown' ? '- ' : '';
    lines.push(
      `${prefix}[Step ${esc(step.id)}] scenario=${esc(step.scenarioId)} index=${esc(step.index)} outcome=${esc(step.outcome)} operation=${esc(step.operation)} span=${spanLabel(step.sourceSpan, format)}`,
    );
    lines.push(`  before=${esc(step.before)} -> after=${esc(step.after)}`);
    if (level === 'p1') {
      lines.push(
        `  input=${esc(step.input)} output=${esc(step.output)} condition=${esc(step.condition)} result=${esc(step.result)} effects=${esc(step.effects)}`,
      );
      if (step.expressionSpan !== undefined && step.expressionSpan !== null) {
        lines.push(`  expressionSpan=${spanLabel(step.expressionSpan, format)}`);
      }
    }
    lines.push(`  evidence=${stringList(step.evidenceIds, format)}`);
    blocks.push({ text: lines.join('\n'), stepIds: [stepId] });
  }

  const values = asRecords(doc, 'values');
  if (values.length > 0) {
    blocks.push(heading('Values'));
    for (const value of values) {
      checkTimeout();
      const type = isObject(value.type) ? `${plain(value.type.kind)}:${plain(value.type.text)}` : '-';
      blocks.push({
        text: `${format === 'markdown' ? '- ' : ''}[Value ${esc(value.logicalId)}] type=${esc(type)} preview=${esc(value.preview)} origin=${esc(value.origin)} refId=${esc(value.refId)} mutation=${esc(value.mutation)} truncated=${esc(value.truncated)}`,
      });
    }
  }

  const claims = asRecords(doc, 'claims');
  blocks.push(heading('Claims'));
  for (const claim of claims) {
    checkTimeout();
    const extra =
      level === 'p1'
        ? ` scope=${esc(claim.scope)} applicability=${esc(claim.applicability)}`
        : '';
    blocks.push({
      text: `${format === 'markdown' ? '- ' : ''}[Claim ${esc(claim.id)}] status=${esc(claim.status)} assertion=${esc(claim.assertion)} evidence=${stringList(claim.evidenceIds, format)}${extra}`,
    });
  }

  const issues = asRecords(doc, 'issues');
  if (issues.length > 0) {
    blocks.push(heading('Issues'));
    for (const item of issues) {
      checkTimeout();
      const lines = [
        `${format === 'markdown' ? '- ' : ''}[Issue ${esc(item.id)}] severity=${esc(item.severity)} confidence=${esc(item.confidence)} symptom=${esc(item.symptom)}`,
        `  firstDivergenceStep=${esc(item.firstDivergenceStep)} directCause=${esc(item.directCause)}`,
        `  rootCauseHypotheses=${stringList(item.rootCauseHypotheses, format)} contributors=${stringList(item.contributors, format)}`,
        `  trigger=${esc(item.trigger)} impact=${esc(item.impact)} regressionTestIds=${stringList(item.regressionTestIds, format)}`,
      ];
      blocks.push({ text: lines.join('\n') });
    }
  }

  const coverages = asRecords(doc, 'coverages');
  blocks.push(heading('Coverage'));
  if (coverages.length === 0) blocks.push({ text: '  (なし)' });
  for (const coverage of coverages) {
    checkTimeout();
    const excluded = Array.isArray(coverage.excludedUnits)
      ? coverage.excludedUnits.map((unit) => (isObject(unit) ? `${plain(unit.unit)}${unit.reason ? `(${plain(unit.reason)})` : ''}` : plain(unit))).join(', ') || '-'
      : '-';
    blocks.push({
      text: `[Coverage] requestedUnits=${esc(coverage.requestedUnits)} coveredUnits=${esc(coverage.coveredUnits)} complete=${esc(coverage.complete)} pendingIds=${stringList(coverage.pendingIds, format)} excluded=${format === 'markdown' ? escapeMarkdown(excluded) : excluded}`,
    });
  }

  const evidences = asRecords(doc, 'evidences');
  blocks.push(heading('Evidence'));
  for (const evidence of evidences) {
    checkTimeout();
    const verification = level === 'p1' ? ` verification=${esc(evidence.verification)}` : '';
    blocks.push({
      text: `${format === 'markdown' ? '- ' : ''}[Evidence ${esc(evidence.id)}] kind=${esc(evidence.kind)} snapshotId=${esc(evidence.snapshotId)} confidence=${esc(evidence.confidence)} locator=${esc(evidence.locator)} limitation=${esc(evidence.limitation)}${verification}`,
    });
  }

  const docEvidences = asRecords(doc, 'docEvidences');
  blocks.push(heading('DocEvidence'));
  for (const item of docEvidences) {
    checkTimeout();
    blocks.push({
      text: `${format === 'markdown' ? '- ' : ''}[DocEvidence ${esc(item.id)}] provider=${esc(item.provider)} matching=${esc(item.matching)} requestedVersion=${esc(item.requestedVersion)} actualDocVersion=${esc(item.actualDocVersion)} retrievedAt=${esc(item.retrievedAt)} applicability=${esc(item.applicability)} officialUrl=${esc(item.officialUrl)}`,
    });
  }
  return blocks;
}

function buildMermaidBlocks(
  doc: JsonObject,
  level: IrLevel,
  chunkInfo: { chunk: number; chunkCount: number; chunkSize: number; totalSteps: number; nextChunk: number | null },
  selectedSteps: JsonObject[],
  maxNodes: number,
  checkTimeout: TimeoutCheck,
): Block[] {
  checkTimeout();
  const profileLabel = level === 'p1' ? 'p1 schemaVersion=1' : 'p0 IR-lite';
  const groups: JsonObject[][] = [];
  for (let i = 0; i < selectedSteps.length; i += maxNodes) groups.push(selectedSteps.slice(i, i + maxNodes));
  if (groups.length === 0) groups.push([]);
  const blocks: Block[] = [];
  groups.forEach((group, groupIndex) => {
    checkTimeout();
    const nodeByStep = new Map<JsonObject, string>();
    const usedNames = new Set<string>();
    group.forEach((step, index) => {
      checkTimeout();
      const raw = typeof step.id === 'string' ? step.id : `step${index + 1}`;
      let id = `N_${raw.replace(/[^A-Za-z0-9_]/g, '_')}`;
      while (usedNames.has(id)) id = `${id}_`;
      usedNames.add(id);
      nodeByStep.set(step, id);
    });
    const lines: string[] = [];
    lines.push(`%% profile: ${profileLabel}`);
    lines.push(`%% diagram ${groupIndex + 1}/${groups.length} chunk ${chunkInfo.chunk}/${chunkInfo.chunkCount}`);
    lines.push('flowchart TB');
    group.forEach((step, index) => {
      const nodeId = nodeByStep.get(step)!;
      const label = mermaidLabel(`${plain(step.id)}: ${plain(step.operation)} [${plain(step.outcome)}]`);
      lines.push(`  ${nodeId}["${label}"]`);
      const predecessorIds = Array.isArray(step.predecessorIds) ? (step.predecessorIds as unknown[]).filter((v): v is string => typeof v === 'string') : [];
      const targets: JsonObject[] = [];
      if (predecessorIds.length > 0) {
        for (const predId of predecessorIds) {
          const pred = group.find((candidate) => candidate.id === predId);
          if (pred) targets.push(pred);
        }
      } else if (index > 0) {
        const prev = group[index - 1];
        if (prev.scenarioId === step.scenarioId || prev.scenarioId === undefined || step.scenarioId === undefined) {
          targets.push(prev);
        }
      }
      for (const target of targets) {
        const fromId = nodeByStep.get(target)!;
        if (fromId !== nodeId) lines.push(`  ${fromId} --> ${nodeId}`);
      }
    });
    blocks.push({ text: lines.join('\n'), stepIds: group.map((step) => plain(step.id)) });
  });
  return blocks;
}

function assembleWithBudget(
  blocks: Block[],
  chunkStepIds: string[],
  maxBytes: number,
  format: RenderFormat,
  checkTimeout: TimeoutCheck,
): { text: string; covered: Set<string>; truncated: boolean } {
  checkTimeout();
  const full = blocks.map((block) => block.text).join('\n') + '\n';
  const fullCovered = new Set<string>();
  for (const block of blocks) for (const id of block.stepIds ?? []) fullCovered.add(id);
  if (byteLength(full) <= maxBytes) return { text: full, covered: fullCovered, truncated: false };

  const footer = (covered: Set<string>): string => {
    const remaining = chunkStepIds.filter((id) => !covered.has(id));
    const message = `[partial] coveredSteps=${covered.size}/${chunkStepIds.length} remainingStepIds=${remaining.length > 0 ? remaining.join(',') : '-'}`;
    if (format === 'markdown') return `> ${message}`;
    if (format === 'mermaid') return `%% ${message}`;
    return message;
  };
  const maxFooter = '\n\n' + footer(new Set<string>());
  let selected: Block[] = [];
  let used = 0;
  const covered = new Set<string>();
  for (const block of blocks) {
    checkTimeout();
    const addition = (selected.length > 0 ? 1 : 0) + byteLength(block.text);
    if (used + addition + byteLength(maxFooter) > maxBytes) break;
    selected.push(block);
    used += addition;
    for (const id of block.stepIds ?? []) covered.add(id);
  }
  let text = selected.map((block) => block.text).join('\n');
  let actualFooter = '\n\n' + footer(covered);
  while (selected.length > 0 && byteLength(text + actualFooter) > maxBytes) {
    const removed = selected.pop()!;
    for (const id of removed.stepIds ?? []) {
      if (!selected.some((block) => (block.stepIds ?? []).includes(id))) covered.delete(id);
    }
    text = selected.map((block) => block.text).join('\n');
    actualFooter = '\n\n' + footer(covered);
  }
  let output = selected.length > 0 ? text + actualFooter : actualFooter.replace(/^\n\n/, '');
  while (output.length > 0 && byteLength(output) > maxBytes) output = output.slice(0, -1);
  return { text: output, covered, truncated: true };
}

function makeManifestBase(
  format: RenderFormat,
  validation: ValidationResult,
  chunk: number,
  chunkSize: number,
  maxBytes: number,
  maxNodes: number,
): RenderManifest {
  const input = (validation as unknown as { input?: JsonObject }).input;
  const recordCounts: Record<string, number> = {};
  for (const name of COLLECTION_NAMES) recordCounts[name] = 0;
  void input;
  return {
    format,
    level: validation.level,
    schemaVersion: validation.schemaVersion,
    chunk,
    chunkSize,
    chunkCount: 1,
    totalSteps: validation.stats.steps,
    chunkStepIds: [],
    coveredStepIds: [],
    coveredSteps: 0,
    remainingStepIds: [],
    truncated: false,
    bytes: 0,
    maxBytes,
    maxNodes,
    nextChunk: null,
    fallback: null,
    recordCounts,
    coverage: [],
  };
}

export function renderIr(input: unknown, options: RenderOptions = {}): RenderResult {
  const format: RenderFormat = options.format ?? 'ascii';
  const chunk = options.chunk ?? 1;
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const now = options.now ?? Date.now;
  const startedAt = now();
  const deadline = startedAt + timeoutMs;
  const checkRenderTimeout = (): void => {
    if (timeoutMs <= 0 || now() >= deadline) throw RENDER_TIMEOUT;
  };
  const optionIssues: ValidationIssue[] = [];
  if (!['ascii', 'markdown', 'mermaid'].includes(format)) {
    optionIssues.push({ path: 'options.format', code: 'invalid-option', message: 'format は ascii/markdown/mermaid のいずれかが必要です' });
  }
  if (!Number.isInteger(chunk) || chunk < 1) optionIssues.push({ path: 'options.chunk', code: 'invalid-option', message: 'chunk は1以上の整数が必要です' });
  if (!Number.isInteger(chunkSize) || chunkSize < 1) optionIssues.push({ path: 'options.chunkSize', code: 'invalid-option', message: 'chunkSize は1以上の整数が必要です' });
  if (!Number.isInteger(maxBytes) || maxBytes < 1) optionIssues.push({ path: 'options.maxBytes', code: 'invalid-option', message: 'maxBytes は1以上の整数が必要です' });
  if (!Number.isInteger(maxNodes) || maxNodes < 1) optionIssues.push({ path: 'options.maxNodes', code: 'invalid-option', message: 'maxNodes は1以上の整数が必要です' });
  if (!Number.isInteger(timeoutMs) || timeoutMs < 0) optionIssues.push({ path: 'options.timeoutMs', code: 'invalid-option', message: 'timeoutMs は0以上の整数が必要です' });

  const validation = validateIr(input, {
    profile: 'auto',
    maxSteps: options.maxSteps,
    maxDepth: options.maxDepth,
    timeoutMs,
    now,
  });
  const baseManifest = makeManifestBase(format, validation, chunk, chunkSize, maxBytes, maxNodes);
  if (optionIssues.length > 0 || !validation.valid || !isObject(input)) {
    return {
      status: 'invalid',
      format,
      output: '',
      manifest: baseManifest,
      issues: [...optionIssues, ...validation.issues],
    };
  }

  const renderIssues: ValidationIssue[] = [];
  try {
  const doc = input;
  const allSteps = asRecords(doc, 'steps');
  const chunkCount = Math.max(1, Math.ceil(allSteps.length / chunkSize));
  if (chunk > chunkCount) {
    return {
      status: 'invalid',
      format,
      output: '',
      manifest: baseManifest,
      issues: [...optionIssues, { path: 'options.chunk', code: 'invalid-option', message: `chunk ${chunk} は chunkCount ${chunkCount} を超えています` }],
    };
  }
  const start = (chunk - 1) * chunkSize;
  const selectedSteps = allSteps.slice(start, start + chunkSize);
  const chunkStepIds = selectedSteps.map((step) => plain(step.id));
  const chunkInfo = {
    chunk,
    chunkCount,
    chunkSize,
    totalSteps: allSteps.length,
    nextChunk: chunk < chunkCount ? chunk + 1 : null,
  };

  checkRenderTimeout();
  let blocks: Block[];
  let fallback: 'ascii' | null = null;
  if (format === 'mermaid') {
    blocks = buildMermaidBlocks(doc, validation.level!, chunkInfo, selectedSteps, maxNodes, checkRenderTimeout);
    const mermaidFailures: ValidationIssue[] = [];
    blocks.forEach((block, index) => {
      const check = validateMermaidDiagram(block.text);
      if (!check.valid) {
        for (const issue of check.issues) {
          mermaidFailures.push({ path: `diagrams[${index}].${issue.path}`, code: issue.code, message: issue.message });
        }
      }
    });
    if (mermaidFailures.length > 0) {
      fallback = 'ascii';
      blocks = buildDocumentBlocks(doc, validation.level!, 'ascii', chunkInfo, selectedSteps, checkRenderTimeout);
      renderIssues.push(...mermaidFailures);
    }
  } else {
    blocks = buildDocumentBlocks(doc, validation.level!, format, chunkInfo, selectedSteps, checkRenderTimeout);
  }

  const assembled = assembleWithBudget(blocks, chunkStepIds, maxBytes, fallback ?? format, checkRenderTimeout);
  const coveredStepIds = chunkStepIds.filter((id) => assembled.covered.has(id));
  const remainingStepIds = chunkStepIds.filter((id) => !assembled.covered.has(id));
  const recordCounts: Record<string, number> = {};
  for (const name of COLLECTION_NAMES) recordCounts[name] = asRecords(doc, name).length;
  const coverage = asRecords(doc, 'coverages').map((item) => ({
    requestedUnits: Number(item.requestedUnits ?? 0),
    coveredUnits: Number(item.coveredUnits ?? 0),
    complete: Boolean(item.complete),
  }));
  const manifest: RenderManifest = {
    format,
    level: validation.level,
    schemaVersion: validation.schemaVersion,
    chunk,
    chunkSize,
    chunkCount,
    totalSteps: allSteps.length,
    chunkStepIds,
    coveredStepIds,
    coveredSteps: coveredStepIds.length,
    remainingStepIds,
    truncated: assembled.truncated,
    bytes: byteLength(assembled.text),
    maxBytes,
    maxNodes,
    nextChunk: chunkInfo.nextChunk,
    fallback,
    recordCounts,
    coverage,
  };
  const partial = assembled.truncated || remainingStepIds.length > 0 || chunkInfo.nextChunk !== null || fallback !== null;
  return {
    status: partial ? 'partial' : 'complete',
    format,
    output: assembled.text,
    manifest,
    issues: renderIssues,
  };
  } catch (error) {
    if (error !== RENDER_TIMEOUT) throw error;
    return {
      status: 'invalid',
      format,
      output: '',
      manifest: baseManifest,
      issues: [...optionIssues, ...renderIssues, { path: '$', code: 'limit-timeout', message: `描画が ${timeoutMs}ms の上限を超えました` }],
    };
  }
}
