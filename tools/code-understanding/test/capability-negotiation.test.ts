import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { negotiateCapabilities } from '../src/capability-negotiation.ts';

const baseManifests = [
  {
    id: 'lsp-a',
    kind: 'lsp',
    version: '3.17',
    available: true,
    features: ['definition', 'references', 'documentSymbol'],
    limitations: ['実サーバー未起動'],
  },
  {
    id: 'lsp-b',
    kind: 'lsp',
    version: '3.17',
    available: true,
    features: ['definition', 'references', 'callHierarchy'],
  },
  {
    id: 'ts-checker',
    kind: 'ts-checker',
    version: '5.9.3',
    available: true,
    features: ['definition', 'symbols'],
  },
];

test('selects the eligible adapter with the most matched optional features', () => {
  const manifests = baseManifests.map((manifest) =>
    manifest.id === 'lsp-b'
      ? { ...manifest, features: [...manifest.features, 'documentSymbol'] }
      : manifest,
  );
  const result = negotiateCapabilities(
    {
      requiredFeatures: ['definition', 'references'],
      optionalFeatures: ['callHierarchy', 'documentSymbol'],
    },
    manifests,
  );
  assert.equal(result.status, 'selected');
  assert.equal(result.selected?.id, 'lsp-b');
  assert.deepEqual(result.reasons, []);
  assert.equal(result.candidates.length, 3);
  const lspA = result.candidates.find((item) => item.adapterId === 'lsp-a');
  const lspB = result.candidates.find((item) => item.adapterId === 'lsp-b');
  assert.equal(lspA?.eligible, true);
  assert.equal(lspA?.selected, false);
  assert.deepEqual(lspA?.matchedOptional, ['documentSymbol']);
  assert.deepEqual(lspA?.missingOptional, ['callHierarchy']);
  assert.equal(lspB?.selected, true);
  assert.deepEqual(lspB?.matchedOptional, ['callHierarchy', 'documentSymbol']);
  assert.deepEqual(lspB?.missingOptional, []);
  assert.equal(lspA?.rejectedReason, null);
  assert.equal(result.selected?.limitations?.[0], undefined);
  assert.equal(result.candidates.find((item) => item.adapterId === 'lsp-a')?.eligible, true);
});

test('filters by adapter kind and reports unavailability or missing required features', () => {
  const result = negotiateCapabilities(
    { requiredFeatures: ['definition'], optionalFeatures: ['symbols'], adapterKind: 'ts-checker' },
    [
      { ...baseManifests[0], available: false },
      { ...baseManifests[1], kind: 'lsp', available: true },
      { ...baseManifests[2], available: true },
    ],
  );
  assert.equal(result.status, 'selected');
  assert.equal(result.selected?.id, 'ts-checker');
  assert.equal(result.candidates.find((item) => item.adapterId === 'lsp-a')?.rejectedReason, 'adapter-kind-mismatch');

  const unavailable = negotiateCapabilities(
    { requiredFeatures: ['definition', 'references'], adapterKind: 'ts-checker' },
    baseManifests,
  );
  assert.equal(unavailable.status, 'unavailable');
  assert.equal(unavailable.selected, null);
  assert.deepEqual(unavailable.reasons, [
    'no-eligible-adapter',
    'adapter-kind-mismatch',
    'missing-required-features',
  ]);
  const checker = unavailable.candidates.find((item) => item.adapterId === 'ts-checker');
  assert.deepEqual(checker?.missingRequired, ['references']);
  assert.equal(checker?.eligible, false);
});

test('handles no adapters, unavailable adapters, and tie-breaking by input order', () => {
  const empty = negotiateCapabilities({ requiredFeatures: ['definition'] }, []);
  assert.equal(empty.status, 'unavailable');
  assert.equal(empty.selected, null);
  assert.deepEqual(empty.reasons, ['no-eligible-adapter']);

  const unavailable = negotiateCapabilities(
    { requiredFeatures: ['definition'] },
    [{ ...baseManifests[0], available: false }],
  );
  assert.equal(unavailable.status, 'unavailable');
  assert.equal(unavailable.reasons.includes('adapter-unavailable'), true);

  const tie = negotiateCapabilities(
    { requiredFeatures: ['definition'], optionalFeatures: ['references'] },
    baseManifests.slice(0, 2),
  );
  assert.equal(tie.status, 'selected');
  assert.equal(tie.selected?.id, 'lsp-a');
});

test('rejects invalid requests and manifests', () => {
  assert.throws(() => negotiateCapabilities({ requiredFeatures: [] }, baseManifests), /requiredFeatures/);
  assert.throws(
    () => negotiateCapabilities({ requiredFeatures: ['definition'], optionalFeatures: ['definition'] }, baseManifests),
    /重複/,
  );
  assert.throws(
    () => negotiateCapabilities({ requiredFeatures: ['definition'], adapterKind: 'LSP' }, baseManifests),
    /adapterKind/,
  );
  assert.throws(
    () => negotiateCapabilities({ requiredFeatures: ['bad feature!'] }, baseManifests),
    /不正な機能名/,
  );
  assert.throws(
    () => negotiateCapabilities({ requiredFeatures: ['definition'] }, [
      baseManifests[0],
      { ...baseManifests[0] },
    ]),
    /重複/,
  );
  assert.throws(
    () => negotiateCapabilities({ requiredFeatures: ['definition'] }, [
      { ...baseManifests[0], available: 'yes' },
    ]),
    /available/,
  );
});

test('CLI outputs JSON, help, unavailable result, and errors', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capability-negotiation-'));
  const file = path.join(dir, 'input.json');
  const cli = fileURLToPath(new URL('../bin/capability-negotiation.ts', import.meta.url));
  try {
    fs.writeFileSync(
      file,
      JSON.stringify({
        request: { requiredFeatures: ['definition'], optionalFeatures: ['symbols'] },
        adapters: baseManifests,
      }),
    );
    const selected = spawnSync(process.execPath, [cli, file], { encoding: 'utf8' });
    assert.equal(selected.status, 0);
    const json = JSON.parse(selected.stdout) as { status: string; selected: { id: string } };
    assert.equal(json.status, 'selected');
    assert.equal(json.selected.id, 'ts-checker');

    const unavailableFile = path.join(dir, 'unavailable.json');
    fs.writeFileSync(
      unavailableFile,
      JSON.stringify({ request: { requiredFeatures: ['unsupported'], adapterKind: 'tree-sitter' }, adapters: baseManifests }),
    );
    const unavailable = spawnSync(process.execPath, [cli, unavailableFile], { encoding: 'utf8' });
    assert.equal(unavailable.status, 1);
    assert.equal(JSON.parse(unavailable.stdout).status, 'unavailable');

    const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /capability-negotiation/);

    const missing = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
    assert.equal(missing.status, 1);
    const missingFile = spawnSync(process.execPath, [cli, path.join(dir, 'missing.json')], { encoding: 'utf8' });
    assert.equal(missingFile.status, 1);
    fs.writeFileSync(file, '{not-json');
    const badJson = spawnSync(process.execPath, [cli, file], { encoding: 'utf8' });
    assert.equal(badJson.status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
