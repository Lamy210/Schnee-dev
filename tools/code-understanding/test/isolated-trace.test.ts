import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  NETWORK_DENY_PROFILE,
  buildIsolatedCommand,
  runIsolatedTrace,
} from '../src/isolated-trace.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(ROOT, '..', '..');
const TRACE_FIXTURES = path.join(ROOT, 'fixtures', 'isolated-trace');
const CHAIN_FIXTURES = path.join(REPO_ROOT, 'evals', 'schnee-learn', 'fixtures');
const BIN = path.join(ROOT, 'bin', 'isolated-trace.ts');
const CAN_RUN_SANDBOX = process.platform === 'darwin' && fs.existsSync('/usr/bin/sandbox-exec');

test('isolated command uses permission model and network deny profile', () => {
  const built = buildIsolatedCommand({
    nodePath: '/test/node',
    sandboxExecPath: '/usr/bin/sandbox-exec',
    workDir: '/tmp/work',
    subjectPath: '/tmp/work/chain.ts',
    maxMemoryMb: 48,
  });
  assert.equal(built.command, '/usr/bin/sandbox-exec');
  assert.deepEqual(built.args, [
    '-p',
    NETWORK_DENY_PROFILE,
    '/test/node',
    '--permission',
    '--allow-fs-read=/tmp/work',
    '--max-old-space-size=48',
    '/tmp/work/chain.ts',
  ]);
  assert.equal(built.args.some((arg) => arg.includes('allow-fs-write')), false);
  assert.equal(built.args.some((arg) => arg.includes('allow-child-process')), false);
  assert.deepEqual(built.env, {
    HOME: '/tmp/work',
    TMPDIR: '/tmp/work',
    PATH: '/usr/bin:/bin',
    NODE_NO_WARNINGS: '1',
  });
  assert.equal(built.profile, '(version 1)(allow default)(deny network*)');
});

test('isolated trace requires explicit approval and rejects invalid inputs', () => {
  const unapproved = runIsolatedTrace({
    sourcePath: '/nonexistent/source.ts',
    allowedRoot: '/nonexistent',
    approveExecution: false,
  });
  assert.equal(unapproved.status, 'approval-required');
  assert.equal(unapproved.executed, false);

  const invalidLimit = runIsolatedTrace({
    sourcePath: '/nonexistent/source.ts',
    allowedRoot: '/nonexistent',
    approveExecution: true,
    timeoutMs: 0,
  });
  assert.equal(invalidLimit.status, 'invalid-input');
  assert.equal(invalidLimit.reason, 'invalid-limit-options');

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ct45-root-'));
  try {
    const root = path.join(base, 'allowed');
    const outside = path.join(base, 'outside.ts');
    const inside = path.join(root, 'inside.ts');
    fs.mkdirSync(root);
    fs.writeFileSync(inside, 'console.log(1);\n');
    fs.writeFileSync(outside, 'console.log(2);\n');

    const outsideResult = runIsolatedTrace({
      sourcePath: outside,
      allowedRoot: root,
      approveExecution: true,
    });
    assert.equal(outsideResult.status, 'invalid-input');
    assert.equal(outsideResult.reason, 'source-outside-root');

    const directoryResult = runIsolatedTrace({
      sourcePath: root,
      allowedRoot: root,
      approveExecution: true,
    });
    assert.equal(directoryResult.status, 'invalid-input');
    assert.equal(directoryResult.reason, 'source-is-root');

    const link = path.join(root, 'link.ts');
    fs.symlinkSync(outside, link);
    const symlinkResult = runIsolatedTrace({
      sourcePath: link,
      allowedRoot: root,
      approveExecution: true,
    });
    assert.equal(symlinkResult.status, 'invalid-input');
    assert.equal(symlinkResult.reason, 'source-outside-root');

    const unavailable = runIsolatedTrace({
      sourcePath: inside,
      allowedRoot: root,
      approveExecution: true,
      sandboxExecPath: path.join(base, 'missing-sandbox-exec'),
    });
    assert.equal(unavailable.status, 'unavailable');
    assert.equal(unavailable.reason, 'network-sandbox-unavailable');
    assert.equal(unavailable.executed, false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('isolated trace matches static and hand calculation on chain fixture', { skip: !CAN_RUN_SANDBOX }, () => {
  const plain = runIsolatedTrace({
    sourcePath: path.join(CHAIN_FIXTURES, 'chain.ts'),
    allowedRoot: CHAIN_FIXTURES,
    approveExecution: true,
  });
  assert.equal(plain.status, 'completed');
  assert.equal(plain.executed, true);
  assert.equal(plain.exitCode, 0);
  assert.equal(plain.stderr, '');
  assert.equal(plain.stdout.trim(), '[ 4, 14 ]');
  assert.deepEqual(JSON.parse(plain.stdout), [4, 14]);
  assert.equal(plain.tempRemoved, true);
  assert.equal(plain.subjectName, 'chain.ts');
  assert.match(plain.subjectSha256 ?? '', /^[0-9a-f]{64}$/);
  assert.deepEqual(plain.permissions, {
    fsRead: 'isolated-temp-only',
    fsWrite: false,
    childProcess: false,
    workerThreads: false,
    network: 'denied-by-sandbox-exec',
  });

  const instrumented = runIsolatedTrace({
    sourcePath: path.join(TRACE_FIXTURES, 'chain-instrumented.mjs'),
    allowedRoot: TRACE_FIXTURES,
    approveExecution: true,
  });
  assert.equal(instrumented.status, 'completed');
  const cases = JSON.parse(instrumented.stdout);
  assert.equal(cases.length, 3);

  assert.deepEqual(cases[0], {
    input: [4, 0, 7],
    events: [
      { op: 'filter', index: 0, value: 4, keep: true },
      { op: 'filter', index: 1, value: 0, keep: false },
      { op: 'filter', index: 2, value: 7, keep: true },
      { op: 'map', index: 0, value: 4, result: 4 },
      { op: 'map', index: 1, value: 7, result: 14 },
    ],
    filtered: [4, 7],
    scaled: [4, 14],
    readingsAfter: [4, 0, 7],
  });
  assert.deepEqual(cases[1], {
    input: [],
    events: [],
    filtered: [],
    scaled: [],
    readingsAfter: [],
  });
  assert.deepEqual(cases[2], {
    input: [0, -1],
    events: [
      { op: 'filter', index: 0, value: 0, keep: false },
      { op: 'filter', index: 1, value: -1, keep: false },
    ],
    filtered: [],
    scaled: [],
    readingsAfter: [0, -1],
  });
});

test('isolated trace denies file, process, and network access and enforces limits', { skip: !CAN_RUN_SANDBOX }, () => {
  const probe = runIsolatedTrace({
    sourcePath: path.join(TRACE_FIXTURES, 'isolation-probe.mjs'),
    allowedRoot: TRACE_FIXTURES,
    approveExecution: true,
  });
  assert.equal(probe.status, 'completed');
  assert.deepEqual(JSON.parse(probe.stdout), {
    write: 'ERR_ACCESS_DENIED',
    readOutside: 'ERR_ACCESS_DENIED',
    child: 'ERR_ACCESS_DENIED',
    network: 'EPERM',
  });

  const timeout = runIsolatedTrace({
    sourcePath: path.join(TRACE_FIXTURES, 'slow-loop.mjs'),
    allowedRoot: TRACE_FIXTURES,
    approveExecution: true,
    timeoutMs: 150,
  });
  assert.equal(timeout.status, 'timeout');
  assert.equal(timeout.executed, true);
  assert.ok(timeout.durationMs < 2500);
  assert.equal(timeout.tempRemoved, true);

  const oversized = runIsolatedTrace({
    sourcePath: path.join(TRACE_FIXTURES, 'large-output.mjs'),
    allowedRoot: TRACE_FIXTURES,
    approveExecution: true,
    maxOutputBytes: 1024,
  });
  assert.equal(oversized.status, 'output-limit');
  assert.equal(oversized.executed, true);
  assert.equal(oversized.stdoutBytes <= 1024, true);
  assert.equal(oversized.tempRemoved, true);
});

test('isolated trace CLI requires approval and prints usage', () => {
  const help = spawnSync(process.execPath, [BIN, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--approve-execution/);

  const unapproved = spawnSync(process.execPath, [
    BIN,
    '--source',
    path.join(CHAIN_FIXTURES, 'chain.ts'),
    '--root',
    CHAIN_FIXTURES,
  ], { encoding: 'utf8' });
  assert.equal(unapproved.status, 1);
  const result = JSON.parse(unapproved.stdout);
  assert.equal(result.status, 'approval-required');
  assert.equal(result.executed, false);

  const badArgs = spawnSync(process.execPath, [BIN, '--root', CHAIN_FIXTURES], { encoding: 'utf8' });
  assert.equal(badArgs.status, 1);
  assert.match(badArgs.stderr, /--source/);
});
