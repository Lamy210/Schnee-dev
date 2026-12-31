import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildExternalDocRequest, type ExternalDocAllowlistEntry } from '../src/external-doc-query.ts';
import {
  buildContext7Url,
  createContext7Transport,
  type Context7FetchResponse,
} from '../src/context7-transport.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'context7-poc.ts');
const QUERY_FIXTURE = path.join(ROOT, 'fixtures', 'external-doc', 'query.json');
const ALLOWLIST_FIXTURE = path.join(ROOT, 'fixtures', 'external-doc', 'allowlist.json');

const ALLOWLIST: ExternalDocAllowlistEntry[] = [
  { libraryId: '/react/react', versions: ['18.2.0'], apiNames: ['useState'] },
];
const QUERY = {
  provider: 'context7',
  libraryId: '/react/react',
  version: '18.2.0',
  apiName: 'useState',
} as const;

test('Context7 URL maps only the four allowlisted fields', () => {
  const built = buildExternalDocRequest(QUERY, { allowlist: ALLOWLIST });
  assert.equal(built.status, 'ready');
  assert.ok(built.request);
  const url = new URL(buildContext7Url(built.request!));
  assert.equal(url.origin + url.pathname, 'https://context7.com/api/v2/context');
  assert.deepEqual([...url.searchParams.keys()], ['libraryId', 'query', 'version', 'type']);
  assert.equal(url.searchParams.get('libraryId'), '/react/react');
  assert.equal(url.searchParams.get('query'), 'useState');
  assert.equal(url.searchParams.get('version'), '18.2.0');
  assert.equal(url.searchParams.get('type'), 'json');
  assert.throws(() =>
    buildContext7Url({ template: 'external-doc-query/v1', body: { ...QUERY, provider: 'other' } } as never),
  );
});

test('Context7 transport sends GET without redirects and summarizes response metadata', async () => {
  const calls: Array<{ url: string; init: Record<string, unknown> }> = [];
  const fakeFetch = async (url: string, init: Record<string, unknown>): Promise<Context7FetchResponse> => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        libraryId: '/react/react@18.2.0',
        version: { requested: '18.2.0', served: 'v18.2.0', status: 'verified' },
        codeSnippets: [
          { codeId: 'https://github.com/react/react/blob/v18.2.0/packages/react/README.md' },
          { codeId: 123 },
        ],
        infoSnippets: [],
      }),
    };
  };
  const transport = createContext7Transport({ fetchImpl: fakeFetch });
  const built = buildExternalDocRequest(QUERY, { allowlist: ALLOWLIST });
  const result = await transport(built.request!);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.redirect, 'error');
  assert.deepEqual(calls[0].init.headers, {
    accept: 'application/json',
    'X-Context7-Benchmark': 'skip',
  });
  assert.equal(result.httpStatus, 200);
  assert.equal(result.libraryId, '/react/react@18.2.0');
  assert.deepEqual(result.version, { requested: '18.2.0', served: 'v18.2.0', status: 'verified' });
  assert.equal(result.codeSnippetCount, 2);
  assert.equal(result.infoSnippetCount, 0);
  assert.deepEqual(result.codeIds, ['https://github.com/react/react/blob/v18.2.0/packages/react/README.md']);
});

test('Context7 transport uses optional API key and fails closed on HTTP or JSON errors', async () => {
  let seenHeaders: Record<string, string> = {};
  const fakeFetch = async (_url: string, init: Record<string, unknown>): Promise<Context7FetchResponse> => {
    seenHeaders = init.headers as Record<string, string>;
    return { ok: true, status: 200, json: async () => ({ libraryId: '/react/react', codeSnippets: [], infoSnippets: [] }) };
  };
  const transport = createContext7Transport({ fetchImpl: fakeFetch, apiKey: 'test-key' });
  const built = buildExternalDocRequest(QUERY, { allowlist: ALLOWLIST });
  await transport(built.request!);
  assert.equal(seenHeaders.authorization, 'Bearer test-key');

  const failing = createContext7Transport({
    fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }),
  });
  await assert.rejects(() => failing(built.request!), /HTTP 429/);
  const badBody = createContext7Transport({
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => [] }),
  });
  await assert.rejects(() => badBody(built.request!), /not a JSON object/);
  assert.throws(() => createContext7Transport({ fetchImpl: async () => ({}) as never, timeoutMs: 0 }));
});

test('Context7 PoC CLI requires explicit approval and never sends on rejection', () => {
  const help = spawnSync(process.execPath, [BIN, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /approve-external/);

  const noApproval = spawnSync(
    process.execPath,
    [BIN, '--query', QUERY_FIXTURE, '--allowlist', ALLOWLIST_FIXTURE],
    { encoding: 'utf8' },
  );
  assert.equal(noApproval.status, 1);
  const noApprovalResult = JSON.parse(noApproval.stdout);
  assert.equal(noApprovalResult.result.sent, false);
  assert.equal(noApprovalResult.result.reason, 'approval-required');
  assert.equal(noApprovalResult.audit, null);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'context7-poc-'));
  try {
    const badQuery = path.join(tmp, 'bad.json');
    fs.writeFileSync(badQuery, JSON.stringify({ ...QUERY, query: 'free text' }));
    const rejected = spawnSync(
      process.execPath,
      [BIN, '--query', badQuery, '--allowlist', ALLOWLIST_FIXTURE, '--approve-external'],
      { encoding: 'utf8' },
    );
    assert.equal(rejected.status, 1);
    const rejectedResult = JSON.parse(rejected.stdout);
    assert.equal(rejectedResult.result.sent, false);
    assert.equal(rejectedResult.result.reason, 'additional-property');
    assert.equal(rejectedResult.audit, null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  assert.equal(
    spawnSync(process.execPath, [BIN, '--query', QUERY_FIXTURE, '--allowlist', ALLOWLIST_FIXTURE, '--timeout-ms', '0'], {
      encoding: 'utf8',
    }).status,
    1,
  );
});
