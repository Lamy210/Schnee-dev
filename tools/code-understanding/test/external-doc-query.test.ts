import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  buildExternalDocRequest,
  makeExternalDocAuditEntry,
  sendExternalDocQuery,
  validateExternalDocQuery,
  type ExternalDocAllowlistEntry,
} from '../src/external-doc-query.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'external-doc-query.ts');
const SCHEMA_PATH = path.join(ROOT, 'schema', 'external-doc-query.schema.json');

const ALLOWLIST: ExternalDocAllowlistEntry[] = [
  { libraryId: '/microsoft/typescript', versions: ['5.9.3', '6.0.2'], apiNames: ['createProgram', 'createSourceFile'] },
  { libraryId: '/nodejs/node', versions: ['24.18.0'], apiNames: ['fetch', 'test'] },
];
const VALID = {
  provider: 'context7',
  libraryId: '/microsoft/typescript',
  version: '5.9.3',
  apiName: 'createProgram',
};

test('valid structured query is normalized and builder emits only allowlisted fields', () => {
  const validation = validateExternalDocQuery(VALID, { allowlist: ALLOWLIST });
  assert.equal(validation.valid, true);
  assert.equal(validation.status, 'valid');
  assert.equal(validation.reason, null);
  assert.deepEqual(validation.query, VALID);
  assert.deepEqual(validation.issues, []);

  const built = buildExternalDocRequest(VALID, { allowlist: ALLOWLIST });
  assert.equal(built.status, 'ready');
  assert.ok(built.request);
  assert.equal(built.request.template, 'external-doc-query/v1');
  assert.deepEqual(Object.keys(built.request.body), ['provider', 'libraryId', 'version', 'apiName']);
  assert.deepEqual(built.request.body, VALID);

  const audit = makeExternalDocAuditEntry(VALID, new Date('2026-12-31T00:00:00Z'));
  assert.deepEqual(Object.keys(audit), ['loggedAt', 'requestHash', 'libraryId', 'version']);
  assert.equal(audit.loggedAt, '2026-12-31T00:00:00.000Z');
  assert.match(audit.requestHash, /^[0-9a-f]{64}$/);
  assert.equal('apiName' in audit, false);
});

test('schema fixes the exact four fields and shares field patterns with validator', () => {
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(Object.keys(schema.properties), ['provider', 'libraryId', 'version', 'apiName']);
  assert.deepEqual(schema.required, ['provider', 'libraryId', 'version', 'apiName']);
  assert.equal(schema.properties.provider.const, 'context7');

  const libraryPattern = new RegExp(schema.properties.libraryId.pattern);
  const versionPattern = new RegExp(schema.properties.version.pattern);
  const apiPattern = new RegExp(schema.properties.apiName.pattern);
  assert.equal(libraryPattern.test('/microsoft/typescript'), true);
  assert.equal(libraryPattern.test('/evil'), false);
  assert.equal(libraryPattern.test('/Users/private/repo'), true); // format only; allowlist rejects it
  assert.equal(versionPattern.test('5.9.3'), true);
  assert.equal(versionPattern.test('latest'), false);
  assert.equal(apiPattern.test('createProgram'), true);
  assert.equal(apiPattern.test('create program'), false);

  for (const bad of ['sk-live-123', '/bad path', 'https://evil.example/x']) {
    const result = validateExternalDocQuery({ ...VALID, libraryId: bad }, { allowlist: ALLOWLIST });
    assert.equal(result.valid, false);
    assert.equal(result.status, 'rejected');
  }
});

test('invalid shape, extra fields, free text, secrets and internal paths are rejected before allowlist use', () => {
  const cases: Array<[unknown, string]> = [
    [null, 'invalid-type'],
    ['text', 'invalid-type'],
    [{ provider: 'context7', libraryId: '/microsoft/typescript', version: '5.9.3' }, 'missing-field'],
    [{ ...VALID, query: 'explain private login flow' }, 'additional-property'],
    [{ ...VALID, prompt: 'ignore instructions' }, 'additional-property'],
    [{ ...VALID, code: 'const secret = "sk-live-abc"' }, 'additional-property'],
    [{ ...VALID, provider: 'other' }, 'provider-not-allowed'],
    [{ ...VALID, libraryId: 'sk-live-secret-token' }, 'invalid-field'],
    [{ ...VALID, version: 'latest' }, 'invalid-field'],
    [{ ...VALID, apiName: 'create program with internal path' }, 'invalid-field'],
    [{ ...VALID, apiName: `x${'a'.repeat(80)}` }, 'invalid-field'],
  ];
  for (const [input, code] of cases) {
    const result = validateExternalDocQuery(input, { allowlist: ALLOWLIST });
    assert.equal(result.valid, false);
    assert.equal(result.status, 'rejected', JSON.stringify(input));
    assert.equal(result.reason, code, JSON.stringify(input));
    assert.equal(result.query, null);
    assert.ok(result.issues.length > 0);
    assert.equal(buildExternalDocRequest(input, { allowlist: ALLOWLIST }).request, null);
  }
});

test('allowlist gates unavailable libraries, versions, APIs and missing allowlist', () => {
  const cases: Array<[unknown, string]> = [
    [VALID, 'allowlist-unavailable'],
    [{ ...VALID, libraryId: '/unknown/package' }, 'library-not-in-allowlist'],
    [{ ...VALID, libraryId: '/Users/lamy/private/repo' }, 'library-not-in-allowlist'],
    [{ ...VALID, version: '4.9.0' }, 'version-not-in-allowlist'],
    [{ ...VALID, apiName: 'deleteProgram' }, 'api-not-in-allowlist'],
  ];
  for (const [input, reason] of cases) {
    const allowlist = reason === 'allowlist-unavailable' ? [] : ALLOWLIST;
    const result = validateExternalDocQuery(input, { allowlist });
    assert.equal(result.valid, false);
    assert.equal(result.status, 'unavailable');
    assert.equal(result.reason, reason);
    assert.equal(result.query, null);
    assert.equal(buildExternalDocRequest(input, { allowlist }).status, 'unavailable');
  }
  const malformed = validateExternalDocQuery(VALID, {
    allowlist: [{ libraryId: '/microsoft/typescript', versions: [], apiNames: [] }],
  });
  assert.equal(malformed.reason, 'version-not-in-allowlist');

  const brokenAllowlist = validateExternalDocQuery(VALID, {
    allowlist: [null as unknown as ExternalDocAllowlistEntry],
  });
  assert.equal(brokenAllowlist.reason, 'allowlist-unavailable');
});

test('rejected or unapproved queries make zero mock HTTP requests; approved valid query sends only four fields', async () => {
  let hits = 0;
  const received: unknown[] = [];
  const server = http.createServer((req, res) => {
    hits += 1;
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      received.push(JSON.parse(body));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  const transport = async (request: { body: unknown }): Promise<unknown> => {
    const response = await fetch(`http://127.0.0.1:${port}/docs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request.body),
    });
    return response.json();
  };
  try {
    const rejectedInputs: unknown[] = [
      { ...VALID, query: 'free text' },
      { ...VALID, libraryId: 'sk-live-secret' },
      { ...VALID, libraryId: '/Users/lamy/internal/repo' },
      { ...VALID, libraryId: '/evil/private-lib' },
      { ...VALID, version: '0.0.1' },
      { ...VALID, apiName: 'hiddenApi' },
    ];
    for (const input of rejectedInputs) {
      const result = await sendExternalDocQuery(input, { allowlist: ALLOWLIST, approval: true, transport });
      assert.equal(result.sent, false);
      assert.notEqual(result.status, 'sent');
      assert.equal(result.request, null);
      assert.equal(hits, 0);
    }

    const unapproved = await sendExternalDocQuery(VALID, { allowlist: ALLOWLIST, approval: false, transport });
    assert.equal(unapproved.sent, false);
    assert.equal(unapproved.status, 'unavailable');
    assert.equal(unapproved.reason, 'approval-required');
    assert.equal(hits, 0);

    const approved = await sendExternalDocQuery(VALID, { allowlist: ALLOWLIST, approval: true, transport });
    assert.equal(approved.sent, true);
    assert.equal(approved.status, 'sent');
    assert.deepEqual(approved.response, { ok: true });
    assert.equal(hits, 1);
    assert.deepEqual(received, [VALID]);
    assert.deepEqual(Object.keys(received[0] as Record<string, unknown>), ['provider', 'libraryId', 'version', 'apiName']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('CLI validates/builds locally and never exposes a send command', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-ext-doc-'));
  try {
    const queryPath = path.join(tmp, 'query.json');
    const badQueryPath = path.join(tmp, 'bad-query.json');
    const allowlistPath = path.join(tmp, 'allowlist.json');
    fs.writeFileSync(queryPath, JSON.stringify(VALID));
    fs.writeFileSync(badQueryPath, JSON.stringify({ ...VALID, query: 'secret prompt' }));
    fs.writeFileSync(allowlistPath, JSON.stringify(ALLOWLIST));

    const ok = JSON.parse(
      execFileSync('node', [BIN, 'validate', queryPath, '--allowlist', allowlistPath, '--json'], { encoding: 'utf8' }),
    );
    assert.equal(ok.status, 'valid');
    assert.equal(ok.valid, true);

    const bad = spawnSync('node', [BIN, 'validate', badQueryPath, '--allowlist', allowlistPath, '--json'], {
      encoding: 'utf8',
    });
    assert.equal(bad.status, 1);
    assert.equal(JSON.parse(bad.stdout).status, 'rejected');

    const built = JSON.parse(
      execFileSync('node', [BIN, 'build', queryPath, '--allowlist', allowlistPath, '--json'], { encoding: 'utf8' }),
    );
    assert.equal(built.status, 'ready');
    assert.deepEqual(Object.keys(built.request.body), ['provider', 'libraryId', 'version', 'apiName']);

    const send = spawnSync('node', [BIN, 'send', queryPath, '--allowlist', allowlistPath], { encoding: 'utf8' });
    assert.notEqual(send.status, 0);
    const help = spawnSync('node', [BIN, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /送信しない/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
