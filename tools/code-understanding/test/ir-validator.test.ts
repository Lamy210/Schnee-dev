import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateIr } from '../src/ir-validator.ts';
import { renderIr, validateMermaidDiagram } from '../src/ir-render.ts';

const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(TOOL_ROOT, 'bin', 'ir.ts');

function span(overrides: Record<string, unknown> = {}) {
  return {
    path: 'src/a.ts',
    startOffset: 0,
    endOffset: 5,
    startLine: 0,
    startCharacter: 0,
    endLine: 0,
    endCharacter: 5,
    ...overrides,
  };
}

function p0Doc() {
  return {
    snapshots: [
      {
        id: 'S1',
        baseRef: 'main',
        headRef: 'HEAD',
        SHA: 'abc123',
        mergeBase: ['abc123'],
        comparisonMode: 'branch',
        completeness: 'complete',
      },
    ],
    evidences: [
      {
        id: 'EV1',
        kind: 'static',
        locator: 'src/a.ts:1',
        snapshotId: 'S1',
        confidence: 'high',
        limitation: '',
      },
    ],
    claims: [
      { id: 'C1', assertion: 'value is one', evidenceIds: ['EV1'], status: 'confirmed' },
    ],
    coverages: [
      { requestedUnits: 1, coveredUnits: 1, excludedUnits: [], pendingIds: [], complete: true },
    ],
    steps: [
      {
        id: 'ST1',
        sourceSpan: span(),
        operation: 'read value',
        before: { x: 0 },
        after: { x: 1 },
        outcome: 'observed',
        evidenceIds: ['EV1'],
      },
    ],
    scenarios: [
      { id: 'SC1', title: 'normal path', input: { x: 1 }, assumptions: ['clean tree'] },
    ],
    docEvidences: [
      {
        id: 'D1',
        provider: 'MDN',
        officialUrl: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
        title: 'Array',
        section: 'map',
        product: 'JavaScript',
        requestedVersion: '2024',
        actualDocVersion: '2024',
        matching: 'exact',
        retrievedAt: '2026-12-31',
        applicability: 'exact',
        claimIds: ['C1'],
      },
    ],
  };
}

function p1Doc() {
  const doc: any = structuredClone(p0Doc());
  doc.schemaVersion = 1;
  doc.snapshots[0] = {
    ...doc.snapshots[0],
    capturedAt: '2026-12-31T00:00:00Z',
    fileHashes: [{ path: 'src/a.ts', hash: 'sha256:abc' }],
    environmentId: 'env-1',
  };
  doc.evidences[0].verification = 'static source read';
  doc.claims[0] = { ...doc.claims[0], scope: 'src/a.ts', applicability: 'exact' };
  doc.scenarios[0] = {
    ...doc.scenarios[0],
    initialState: { x: 0 },
    branchRef: 'main',
    environmentId: 'env-1',
  };
  doc.steps[0] = {
    ...doc.steps[0],
    scenarioId: 'SC1',
    predecessorIds: [],
    index: 0,
    iterationPath: [],
    frameId: 'F1',
    input: { x: 1 },
    output: { x: 1 },
    condition: 'x === 1',
    result: 'pass',
    effects: [],
  };
  doc.docEvidences[0].sourceRevision = 'abc123';
  doc.changes = [
    {
      id: 'CH1',
      status: 'modify',
      oldPath: 'src/a.ts',
      newPath: 'src/a.ts',
      oldSpan: span(),
      newSpan: span(),
      exactLines: [{ oldLine: 1, newLine: 1 }],
      reasonEvidenceIds: ['EV1'],
      impactIds: ['CU1'],
    },
  ];
  doc.codeUnits = [
    { id: 'CU1', span: span(), exactText: 'const x = 1;', kind: 'statement', parentId: null, evidenceIds: ['EV1'] },
    { id: 'CU2', span: span(), exactText: 'x;', kind: 'expression', parentId: null, evidenceIds: ['EV1'] },
  ];
  doc.edges = [
    { from: 'CU1', to: 'CU2', relation: 'read', evidenceIds: ['EV1'], resolution: 'confirmed' },
  ];
  doc.values = [
    {
      logicalId: 'V1',
      type: { kind: 'runtime', text: 'number' },
      preview: '1',
      origin: 'ST1',
      refId: null,
      mutation: false,
      truncated: false,
    },
  ];
  doc.issues = [
    {
      id: 'ISS1',
      symptom: 'wrong value',
      firstDivergenceStep: 'ST1',
      directCause: 'off by one',
      rootCauseHypotheses: ['boundary condition'],
      contributors: ['missing test'],
      trigger: 'x = 1',
      impact: 'wrong output',
      severity: 'high',
      confidence: 'medium',
      regressionTestIds: ['T1'],
    },
  ];
  return doc;
}

function multiStepDoc(count: number) {
  const doc: any = p0Doc();
  doc.steps = Array.from({ length: count }, (_, index) => ({
    id: `ST${index + 1}`,
    sourceSpan: span(),
    operation: `op ${index + 1}`,
    before: index,
    after: index + 1,
    outcome: 'observed',
    evidenceIds: ['EV1'],
    scenarioId: 'SC1',
  }));
  return doc;
}

test('P0 IR-lite is accepted without schemaVersion', () => {
  const result = validateIr(p0Doc());
  assert.equal(result.valid, true);
  assert.equal(result.level, 'p0');
  assert.equal(result.schemaVersion, null);
  assert.deepEqual(result.issues, []);
});

test('P1 complete IR requires schemaVersion=1 and all collections', () => {
  const ok = validateIr(p1Doc());
  assert.equal(ok.valid, true, JSON.stringify(ok.issues));
  assert.equal(ok.level, 'p1');
  assert.equal(ok.schemaVersion, 1);

  const missingVersion = p1Doc();
  delete missingVersion.schemaVersion;
  const r1 = validateIr(missingVersion, { profile: 'p1' });
  assert.equal(r1.valid, false);
  assert.ok(r1.issues.some((issue) => issue.code === 'schema-version'));

  const incomplete = p1Doc();
  delete incomplete.changes;
  const r2 = validateIr(incomplete);
  assert.equal(r2.valid, false);
  assert.ok(r2.issues.some((issue) => issue.path === 'changes' && issue.code === 'missing-collection'));
});

test('P0 profile rejects schemaVersion and P1 profile accepts P0 only after validation', () => {
  const withVersion = p0Doc() as any;
  withVersion.schemaVersion = 1;
  const p0Profile = validateIr(withVersion, { profile: 'p0' });
  assert.equal(p0Profile.valid, false);
  assert.ok(p0Profile.issues.some((issue) => issue.code === 'profile-p0'));

  const p1Profile = validateIr(p0Doc(), { profile: 'p1' });
  assert.equal(p1Profile.valid, false);
  assert.ok(p1Profile.issues.some((issue) => issue.code === 'schema-version'));
});

test('duplicate ids, dangling references, coverage, spans, URLs, and dates are rejected', () => {
  const duplicate = p1Doc();
  duplicate.changes[0].id = 'S1';
  assert.ok(validateIr(duplicate).issues.some((issue) => issue.code === 'duplicate-id'));

  const dangling = p1Doc();
  dangling.claims[0].evidenceIds = ['EV999'];
  assert.ok(validateIr(dangling).issues.some((issue) => issue.code === 'ref-evidence'));

  const danglingEdge = p1Doc();
  danglingEdge.edges[0].to = 'CU999';
  assert.ok(validateIr(danglingEdge).issues.some((issue) => issue.code === 'ref-code-unit'));

  const coverage = p0Doc();
  coverage.coverages[0].coveredUnits = 0;
  assert.ok(validateIr(coverage).issues.some((issue) => issue.code === 'coverage'));

  const spanDoc = p0Doc();
  spanDoc.steps[0].sourceSpan = span({ path: '../outside.ts' });
  assert.ok(validateIr(spanDoc).issues.some((issue) => issue.code === 'span'));

  const urlDoc = p0Doc();
  urlDoc.docEvidences[0].officialUrl = 'javascript:alert(1)';
  urlDoc.docEvidences[0].retrievedAt = 'not-a-date';
  const urlResult = validateIr(urlDoc);
  assert.ok(urlResult.issues.some((issue) => issue.code === 'url'));
  assert.ok(urlResult.issues.some((issue) => issue.code === 'date'));
});

test('P1 coverage excludedUnits requires a reason', () => {
  const doc = p1Doc();
  doc.coverages[0].excludedUnits = [{ unit: 'secret.ts' }];
  const result = validateIr(doc);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((issue) => issue.path.endsWith('excludedUnits[0].reason')));
});

test('limits enforce maxBytes, maxSteps, and maxDepth', () => {
  assert.ok(validateIr(p0Doc(), { maxBytes: 10 }).issues.some((issue) => issue.code === 'limit-bytes'));
  assert.ok(validateIr(p0Doc(), { maxSteps: 0 }).issues.some((issue) => issue.code === 'limit-steps'));
  assert.ok(validateIr(p0Doc(), { maxDepth: 1 }).issues.some((issue) => issue.code === 'limit-depth'));
});

test('render produces ASCII/Markdown and escapes HTML in Markdown', () => {
  const ascii = renderIr(p0Doc(), { format: 'ascii' });
  assert.equal(ascii.status, 'complete');
  assert.match(ascii.output, /profile: p0 IR-lite/);
  assert.ok(!ascii.output.includes('schemaVersion=1'));
  assert.equal(ascii.manifest.schemaVersion, null);
  assert.equal(ascii.manifest.recordCounts.steps, 1);
  assert.ok(ascii.output.includes('[Step ST1]'));

  const markdown = renderIr(p1Doc(), { format: 'markdown' });
  assert.equal(markdown.status, 'complete');
  assert.match(markdown.output, /profile: p1 schemaVersion=1/);
  assert.equal(markdown.manifest.schemaVersion, 1);
  assert.equal(markdown.manifest.level, 'p1');

  const evil = p0Doc();
  evil.claims[0].assertion = '<img src=x onerror=alert(1)>';
  const escaped = renderIr(evil, { format: 'markdown' });
  assert.ok(!escaped.output.includes('<img'));
  assert.ok(escaped.output.includes('&lt;img'));
});

test('render rejects invalid IR and invalid options', () => {
  const invalid = renderIr({ schemaVersion: 1 }, { format: 'ascii' });
  assert.equal(invalid.status, 'invalid');
  assert.equal(invalid.output, '');
  assert.ok(invalid.issues.length > 0);

  const badChunk = renderIr(p0Doc(), { format: 'ascii', chunk: 9 });
  assert.equal(badChunk.status, 'invalid');
  assert.ok(badChunk.issues.some((issue) => issue.code === 'invalid-option'));
});

test('chunking paginates steps and reports nextChunk', () => {
  const doc = multiStepDoc(5);
  const first = renderIr(doc, { format: 'ascii', chunk: 1, chunkSize: 2 });
  assert.equal(first.status, 'partial');
  assert.equal(first.manifest.chunkCount, 3);
  assert.deepEqual(first.manifest.chunkStepIds, ['ST1', 'ST2']);
  assert.equal(first.manifest.nextChunk, 2);
  assert.ok(first.output.includes('[Step ST1]'));
  assert.ok(!first.output.includes('[Step ST3]'));

  const last = renderIr(doc, { format: 'ascii', chunk: 3, chunkSize: 2 });
  assert.equal(last.status, 'complete');
  assert.deepEqual(last.manifest.chunkStepIds, ['ST5']);
  assert.equal(last.manifest.nextChunk, null);
});

test('maxBytes truncates at a boundary and reports remaining step ids', () => {
  const doc = multiStepDoc(8);
  const result = renderIr(doc, { format: 'ascii', maxBytes: 700 });
  assert.equal(result.status, 'partial');
  assert.equal(result.manifest.truncated, true);
  assert.ok(result.manifest.remainingStepIds.length > 0);
  assert.ok(Buffer.byteLength(result.output, 'utf8') <= 700);
  assert.match(result.output, /\[partial\] coveredSteps=\d+\/8 remainingStepIds=/);
});

test('Mermaid rendering validates diagrams, splits nodes, and sanitizes labels', () => {
  assert.equal(validateMermaidDiagram('flowchart TB\n  N1["ok"]\n  N1 --> N2').valid, true);
  assert.equal(validateMermaidDiagram('flowchart LR\n  N1["bad direction"]').valid, false);
  assert.equal(validateMermaidDiagram('flowchart TB\n  N1["unclosed]').valid, false);
  assert.equal(validateMermaidDiagram('').valid, false);

  const doc = multiStepDoc(10);
  const result = renderIr(doc, { format: 'mermaid', maxNodes: 3 });
  assert.equal(result.status, 'complete');
  assert.equal((result.output.match(/flowchart TB/g) ?? []).length, 4);
  const diagrams = result.output.split(/(?=%% profile:)/).filter((part) => part.trim().length > 0);
  assert.equal(diagrams.length, 4);
  for (const diagram of diagrams) assert.equal(validateMermaidDiagram(diagram).valid, true, diagram);

  const evil = p0Doc();
  evil.steps[0].operation = 'evil"]\nclick X "http://bad.example"';
  const safe = renderIr(evil, { format: 'mermaid' });
  assert.equal(safe.status, 'complete', JSON.stringify(safe.issues));
  assert.equal(validateMermaidDiagram(safe.output).valid, true, safe.output);
  assert.ok(!safe.output.includes('\nclick X'));
  assert.ok(safe.output.split('\n').some((line) => line.includes('evil') && line.includes('\\nclick X')));
});

test('JSON schema file is valid JSON and fixes schemaVersion and collections', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(TOOL_ROOT, 'schema', 'ir-v1.schema.json'), 'utf8'));
  assert.equal(schema.properties.schemaVersion.const, 1);
  for (const name of [
    'snapshots', 'evidences', 'changes', 'codeUnits', 'edges', 'scenarios',
    'steps', 'values', 'claims', 'coverages', 'issues', 'docEvidences',
  ]) {
    assert.ok(schema.required.includes(name), name);
    assert.ok(schema.properties[name], name);
  }
});

test('CLI validate/render reports JSON, manifest, and exit codes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-ir-'));
  try {
    const validFile = path.join(dir, 'valid.json');
    const invalidFile = path.join(dir, 'invalid.json');
    fs.writeFileSync(validFile, JSON.stringify(p1Doc()));
    fs.writeFileSync(invalidFile, JSON.stringify({ schemaVersion: 1 }));

    const validate = spawnSync(process.execPath, [CLI, 'validate', validFile, '--json'], { encoding: 'utf8' });
    assert.equal(validate.status, 0, validate.stderr);
    const validated = JSON.parse(validate.stdout);
    assert.equal(validated.valid, true);
    assert.equal(validated.schemaVersion, 1);

    const invalid = spawnSync(process.execPath, [CLI, 'validate', invalidFile], { encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stdout, /valid: false/);

    const render = spawnSync(process.execPath, [CLI, 'render', validFile, '--format', 'ascii'], { encoding: 'utf8' });
    assert.equal(render.status, 0, render.stderr);
    assert.match(render.stdout, /profile: p1 schemaVersion=1/);

    const manifest = spawnSync(process.execPath, [CLI, 'render', validFile, '--manifest'], { encoding: 'utf8' });
    assert.equal(manifest.status, 0, manifest.stderr);
    const parsedManifest = JSON.parse(manifest.stdout);
    assert.equal(parsedManifest.schemaVersion, 1);

    const missing = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
    assert.equal(missing.status, 1);
    const badArg = spawnSync(process.execPath, [CLI, 'validate', validFile, '--bogus'], { encoding: 'utf8' });
    assert.equal(badArg.status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
