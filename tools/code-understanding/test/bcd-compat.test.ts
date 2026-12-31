import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  compareBrowserVersions,
  lookupBcdSupport,
  migrateBcdDataset,
  parseBrowserVersion,
  validateBcdDataset,
} from '../src/bcd-compat.ts';

const fixturePath = (name: string): string =>
  fileURLToPath(new URL(`../fixtures/bcd/${name}`, import.meta.url));
const schemaPath = fileURLToPath(new URL('../schema/bcd-dataset-v2.schema.json', import.meta.url));
const cliPath = fileURLToPath(new URL('../bin/bcd-compat.ts', import.meta.url));

function readJson(path: string): any {
  return JSON.parse(readFileSync(path, 'utf8'));
}

test('fixture v1 migrates to canonical v2 and validates', () => {
  const v1 = readJson(fixturePath('dataset-v1.json'));
  const v2 = readJson(fixturePath('dataset-v2.json'));
  const migrated = migrateBcdDataset(v1);
  assert.deepEqual(migrated, v2);
  assert.equal(migrated.schemaVersion, 2);
  assert.equal(migrated.datasetVersion, '2026.12-fixture');
  assert.deepEqual(validateBcdDataset(migrated).issues, []);

  const storage = migrated.entries['Fixture.storage']['fixture-browser'];
  assert.equal(storage.length, 3);
  assert.equal(storage[0].notes, 'stable since 2');
  assert.deepEqual(storage[2].range, { start: '4', end: '5' });
  assert.deepEqual(storage[2].flags, []);
  assert.equal(storage[2].partial, true);
  assert.equal(storage[2].derivedFrom, 'fixture-browser-parent');

  assert.equal(validateBcdDataset(v1).valid, false);
  assert.throws(() => migrateBcdDataset({ ...v1, schema_version: 99 }));
  assert.throws(() => migrateBcdDataset({ ...v1, entries: { api: { browser: [{ version_added: 12 }] } } }));
});

test('schema v2 fixes required fields and rejects unknown properties', () => {
  const schema = readJson(schemaPath);
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.properties.schemaVersion.const, 2);
  const statement = schema.$defs.statement;
  assert.equal(statement.additionalProperties, false);
  assert.deepEqual([...statement.required].sort(), [
    'derivedFrom',
    'flags',
    'notes',
    'partial',
    'range',
    'versionAdded',
    'versionRemoved',
  ]);
  assert.equal(statement.properties.partial.type, 'boolean');

  const v2 = readJson(fixturePath('dataset-v2.json'));
  const broken = structuredClone(v2);
  broken.entries['Fixture.storage']['fixture-browser'][0].extra = true;
  broken.entries['Fixture.storage']['fixture-browser'][0].range = { start: '5', end: '4' };
  const result = validateBcdDataset(broken);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((issue) => issue.code === 'unknown-property'));
  assert.ok(result.issues.some((issue) => issue.code === 'invalid-range'));
});

test('browser versions use numeric segment order and reject invalid values', () => {
  assert.deepEqual(parseBrowserVersion('2.10.0.1'), [2, 10, 0, 1]);
  assert.equal(parseBrowserVersion('1.x'), null);
  assert.equal(parseBrowserVersion('1.2.3.4.5'), null);
  assert.equal(compareBrowserVersions('2.10', '2.2'), 1);
  assert.equal(compareBrowserVersions('1.0', '1'), 0);
  assert.equal(compareBrowserVersions('1.2', '1.2.1'), -1);
  assert.equal(compareBrowserVersions('1.x', '1'), null);
});

test('lookup evaluates supported, flagged, partial, removed, range, future and unknown', () => {
  const dataset = migrateBcdDataset(readJson(fixturePath('dataset-v1.json')));
  const lookup = (api: string, browser: string, version: string) =>
    lookupBcdSupport(dataset, { api, browser, version });

  const storage2 = lookup('Fixture.storage', 'fixture-browser', '2');
  assert.equal(storage2.status, 'supported');
  assert.equal(storage2.basis, 'direct');
  assert.equal(storage2.correctness, 'not-evaluated');

  const storage1 = lookup('Fixture.storage', 'fixture-browser', '1');
  assert.equal(storage1.status, 'flagged');
  assert.equal(storage1.basis, 'direct');

  const storage4 = lookup('Fixture.storage', 'fixture-browser', '4');
  assert.equal(storage4.status, 'partial');
  assert.equal(storage4.basis, 'browser-derived');
  assert.equal(storage4.derivedFrom, 'fixture-browser-parent');

  const contiguous = lookup('Fixture.multi', 'fixture-browser', '5');
  assert.equal(contiguous.status, 'supported');
  assert.equal(contiguous.statements.filter((s) => s.matched).length, 3);

  const partialFlag = lookup('Fixture.multiPartialFlag', 'fixture-browser', '5');
  assert.equal(partialFlag.status, 'partial');

  assert.equal(lookup('Fixture.rangeOnly', 'fixture-browser', '2').status, 'supported');
  assert.equal(lookup('Fixture.rangeOnly', 'fixture-browser', '3').status, 'supported');
  const rangeEnded = lookup('Fixture.rangeOnly', 'fixture-browser', '4');
  assert.equal(rangeEnded.status, 'unsupported');
  assert.equal(rangeEnded.reason, 'range-ended');
  const rangeFuture = lookup('Fixture.rangeOnly', 'fixture-browser', '1');
  assert.equal(rangeFuture.status, 'unsupported');
  assert.equal(rangeFuture.reason, 'not-yet-added');

  const removed = lookup('Fixture.removedOnly', 'fixture-browser', '3');
  assert.equal(removed.status, 'unsupported');
  assert.equal(removed.reason, 'removed');

  const future = lookup('Fixture.future', 'fixture-browser', '5');
  assert.equal(future.status, 'unsupported');
  assert.equal(future.reason, 'not-yet-added');

  const unknown = lookup('Fixture.unknown', 'fixture-browser', '1');
  assert.equal(unknown.status, 'unknown');
  assert.equal(unknown.reason, 'version-unknown');

  assert.equal(lookup('Missing.api', 'fixture-browser', '1').reason, 'api-not-found');
  assert.equal(lookup('Fixture.storage', 'missing-browser', '1').reason, 'browser-not-found');
  assert.equal(lookup('Fixture.storage', 'fixture-browser', '1.x').reason, 'invalid-version');
});

test('range bounds are inclusive and removed version is exclusive', () => {
  const dataset = migrateBcdDataset(readJson(fixturePath('dataset-v1.json')));
  const storage = lookupBcdSupport(dataset, { api: 'Fixture.storage', browser: 'fixture-browser', version: '4' });
  assert.equal(storage.status, 'partial');
  assert.equal(storage.statements.find((s) => s.matched && s.range)?.range?.start, '4');
  const storage5 = lookupBcdSupport(dataset, { api: 'Fixture.storage', browser: 'fixture-browser', version: '5' });
  assert.equal(storage5.status, 'partial');
  const removed = lookupBcdSupport(dataset, { api: 'Fixture.removedOnly', browser: 'fixture-browser', version: '3' });
  assert.equal(removed.status, 'unsupported');
  assert.equal(removed.reason, 'removed');
  const beforeRemoved = lookupBcdSupport(dataset, { api: 'Fixture.removedOnly', browser: 'fixture-browser', version: '2.9' });
  assert.equal(beforeRemoved.status, 'supported');
});

test('CLI migrates, validates and looks up fixtures without writing files', () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
  const migrate = cli('migrate', fixturePath('dataset-v1.json'));
  assert.equal(migrate.status, 0, migrate.stderr);
  assert.deepEqual(JSON.parse(migrate.stdout), readJson(fixturePath('dataset-v2.json')));

  const valid = cli('validate', fixturePath('dataset-v2.json'));
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).valid, true);
  const invalid = cli('validate', fixturePath('dataset-v1.json'));
  assert.equal(invalid.status, 1);

  const lookup = cli(
    'lookup',
    fixturePath('dataset-v1.json'),
    '--api',
    'Fixture.storage',
    '--browser',
    'fixture-browser',
    '--version',
    '4',
  );
  assert.equal(lookup.status, 0, lookup.stderr);
  const result = JSON.parse(lookup.stdout);
  assert.equal(result.status, 'partial');
  assert.equal(result.basis, 'browser-derived');
  assert.equal(result.correctness, 'not-evaluated');

  assert.equal(cli('lookup', fixturePath('dataset-v1.json'), '--api', 'Fixture.storage').status, 1);
  assert.equal(cli('--help').status, 0);
});
