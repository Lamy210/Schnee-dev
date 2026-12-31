import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const DEFAULT_TIMEOUT_MS = 5_000;
export const DEFAULT_MAX_OUTPUT_BYTES = 65_536;
export const DEFAULT_MAX_MEMORY_MB = 64;
export const DEFAULT_MAX_SOURCE_BYTES = 65_536;
export const NETWORK_DENY_PROFILE = '(version 1)(allow default)(deny network*)';

export type IsolatedTraceStatus =
  | 'completed'
  | 'failed'
  | 'timeout'
  | 'output-limit'
  | 'approval-required'
  | 'unavailable'
  | 'invalid-input';

export interface IsolatedTraceOptions {
  sourcePath: string;
  allowedRoot: string;
  approveExecution: boolean;
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxMemoryMb?: number;
  sandboxExecPath?: string;
}

export interface IsolatedTracePermissions {
  fsRead: 'isolated-temp-only' | null;
  fsWrite: false;
  childProcess: false;
  workerThreads: false;
  network: 'denied-by-sandbox-exec' | null;
}

export interface IsolatedTraceResult {
  status: IsolatedTraceStatus;
  executed: boolean;
  reason: string | null;
  exitCode: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  stdoutBytes: number;
  stderrBytes: number;
  durationMs: number;
  timeoutMs: number;
  maxOutputBytes: number;
  maxMemoryMb: number;
  subjectName: string | null;
  subjectSha256: string | null;
  subjectBytes: number | null;
  tempRemoved: boolean;
  permissions: IsolatedTracePermissions;
}

export interface IsolatedCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
  profile: string;
}

export interface BuildIsolatedCommandOptions {
  nodePath?: string;
  sandboxExecPath: string;
  workDir: string;
  subjectPath: string;
  maxMemoryMb?: number;
}

function basePermissions(): IsolatedTracePermissions {
  return {
    fsRead: null,
    fsWrite: false,
    childProcess: false,
    workerThreads: false,
    network: null,
  };
}

function baseResult(options: IsolatedTraceOptions, overrides: Partial<IsolatedTraceResult>): IsolatedTraceResult {
  return {
    status: 'invalid-input',
    executed: false,
    reason: null,
    exitCode: null,
    signal: null,
    stdout: '',
    stderr: '',
    stdoutBytes: 0,
    stderrBytes: 0,
    durationMs: 0,
    timeoutMs: typeof options.timeoutMs === 'number' ? options.timeoutMs : DEFAULT_TIMEOUT_MS,
    maxOutputBytes: typeof options.maxOutputBytes === 'number' ? options.maxOutputBytes : DEFAULT_MAX_OUTPUT_BYTES,
    maxMemoryMb: typeof options.maxMemoryMb === 'number' ? options.maxMemoryMb : DEFAULT_MAX_MEMORY_MB,
    subjectName: null,
    subjectSha256: null,
    subjectBytes: null,
    tempRemoved: true,
    permissions: basePermissions(),
    ...overrides,
  };
}

function parseBoundedInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) return null;
  return value;
}

function truncateUtf8(text: string, maxBytes: number): string {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length <= maxBytes) return text;
  let end = maxBytes;
  while (end > 0) {
    const candidate = bytes.subarray(0, end).toString('utf8');
    if (Buffer.byteLength(candidate, 'utf8') <= maxBytes) return candidate;
    end -= 1;
  }
  return '';
}

function resolveSandboxExecutable(explicit?: string): string | null {
  const candidate = explicit !== undefined
    ? explicit
    : process.platform === 'darwin'
      ? '/usr/bin/sandbox-exec'
      : null;
  if (!candidate) return null;
  try {
    const real = fs.realpathSync(candidate);
    fs.accessSync(real, fs.constants.X_OK);
    return real;
  } catch {
    return null;
  }
}

export function buildIsolatedCommand(options: BuildIsolatedCommandOptions): IsolatedCommand {
  const nodePath = options.nodePath ?? process.execPath;
  const maxMemoryMb = options.maxMemoryMb ?? DEFAULT_MAX_MEMORY_MB;
  return {
    command: options.sandboxExecPath,
    args: [
      '-p',
      NETWORK_DENY_PROFILE,
      nodePath,
      '--permission',
      `--allow-fs-read=${options.workDir}`,
      `--max-old-space-size=${maxMemoryMb}`,
      options.subjectPath,
    ],
    env: {
      HOME: options.workDir,
      TMPDIR: options.workDir,
      PATH: '/usr/bin:/bin',
      NODE_NO_WARNINGS: '1',
    },
    profile: NETWORK_DENY_PROFILE,
  };
}

/**
 * Run a single approved source file in an isolated temporary directory.
 * Without explicit approval, this function does not read or execute the source.
 * The target gets Node's permission model (read-only temp only, no child process/worker/addons)
 * and network access denied by macOS sandbox-exec. Other platforms are unavailable.
 */
export function runIsolatedTrace(options: IsolatedTraceOptions): IsolatedTraceResult {
  if (!options || typeof options !== 'object' || typeof options.sourcePath !== 'string' || !options.sourcePath
    || typeof options.allowedRoot !== 'string' || !options.allowedRoot) {
    return baseResult(options ?? ({} as IsolatedTraceOptions), { reason: 'invalid-source-options' });
  }

  const timeoutMs = parseBoundedInteger(options.timeoutMs, DEFAULT_TIMEOUT_MS, 1, 60_000);
  const maxOutputBytes = parseBoundedInteger(options.maxOutputBytes, DEFAULT_MAX_OUTPUT_BYTES, 1, 1_048_576);
  const maxMemoryMb = parseBoundedInteger(options.maxMemoryMb, DEFAULT_MAX_MEMORY_MB, 16, 512);
  if (timeoutMs === null || maxOutputBytes === null || maxMemoryMb === null) {
    return baseResult(options, { reason: 'invalid-limit-options' });
  }
  const normalizedOptions: IsolatedTraceOptions = { ...options, timeoutMs, maxOutputBytes, maxMemoryMb };

  if (options.approveExecution !== true) {
    return baseResult(normalizedOptions, { status: 'approval-required', reason: 'approval-required' });
  }

  let rootReal: string;
  let sourceReal: string;
  try {
    rootReal = fs.realpathSync(options.allowedRoot);
    if (!fs.statSync(rootReal).isDirectory()) {
      return baseResult(normalizedOptions, { reason: 'root-is-not-directory' });
    }
  } catch {
    return baseResult(normalizedOptions, { reason: 'root-not-found' });
  }
  try {
    sourceReal = fs.realpathSync(options.sourcePath);
  } catch {
    return baseResult(normalizedOptions, { reason: 'source-not-found' });
  }
  const relative = path.relative(rootReal, sourceReal);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return baseResult(normalizedOptions, {
      reason: relative ? 'source-outside-root' : 'source-is-root',
    });
  }

  let sourceBytes: Buffer;
  try {
    const stat = fs.statSync(sourceReal);
    if (!stat.isFile()) {
      return baseResult(normalizedOptions, { reason: 'source-not-regular-file' });
    }
    if (stat.size > DEFAULT_MAX_SOURCE_BYTES) {
      return baseResult(normalizedOptions, { reason: 'source-too-large' });
    }
    sourceBytes = fs.readFileSync(sourceReal);
  } catch {
    return baseResult(normalizedOptions, { reason: 'source-read-failed' });
  }
  if (sourceBytes.length > DEFAULT_MAX_SOURCE_BYTES) {
    return baseResult(normalizedOptions, { reason: 'source-too-large' });
  }

  const subjectName = path.basename(sourceReal);
  const subjectSha256 = crypto.createHash('sha256').update(sourceBytes).digest('hex');
  const subjectBytes = sourceBytes.length;

  const sandboxExecPath = resolveSandboxExecutable(options.sandboxExecPath);
  if (!sandboxExecPath) {
    return baseResult(normalizedOptions, {
      status: 'unavailable',
      reason: 'network-sandbox-unavailable',
      subjectName,
      subjectSha256,
      subjectBytes,
    });
  }

  let workDir = '';
  let finalResult: IsolatedTraceResult;
  try {
    workDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'schnee-isolated-trace-')));
    const subjectPath = path.join(workDir, subjectName);
    fs.writeFileSync(subjectPath, sourceBytes, { flag: 'wx', mode: 0o444 });
    fs.chmodSync(subjectPath, 0o444);
    fs.chmodSync(workDir, 0o555);

    const command = buildIsolatedCommand({
      sandboxExecPath,
      workDir,
      subjectPath,
      maxMemoryMb,
    });
    const startedAt = process.hrtime.bigint();
    const child = spawnSync(command.command, command.args, {
      cwd: workDir,
      env: command.env,
      encoding: 'utf8',
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
      maxBuffer: maxOutputBytes,
      windowsHide: true,
    });
    const durationMs = Math.round(Number(process.hrtime.bigint() - startedAt) / 1_000_000);
    const rawStdout = typeof child.stdout === 'string' ? child.stdout : '';
    const rawStderr = typeof child.stderr === 'string' ? child.stderr : '';
    const stdout = truncateUtf8(rawStdout, maxOutputBytes);
    const stderr = truncateUtf8(rawStderr, maxOutputBytes);

    let status: IsolatedTraceStatus = 'completed';
    let reason: string | null = null;
    if (child.error) {
      const code = (child.error as NodeJS.ErrnoException).code ?? 'spawn-error';
      if (code === 'ETIMEDOUT') {
        status = 'timeout';
        reason = 'timeout';
      } else if (code === 'ENOBUFS') {
        status = 'output-limit';
        reason = 'output-limit';
      } else {
        status = 'failed';
        reason = code;
      }
    } else if (child.status !== 0) {
      status = 'failed';
      reason = child.signal ? `signal:${child.signal}` : `exit:${child.status}`;
    }

    finalResult = baseResult(normalizedOptions, {
      status,
      executed: true,
      reason,
      exitCode: typeof child.status === 'number' ? child.status : null,
      signal: child.signal ?? null,
      stdout,
      stderr,
      stdoutBytes: Buffer.byteLength(stdout, 'utf8'),
      stderrBytes: Buffer.byteLength(stderr, 'utf8'),
      durationMs,
      subjectName,
      subjectSha256,
      subjectBytes,
      tempRemoved: false,
      permissions: {
        fsRead: 'isolated-temp-only',
        fsWrite: false,
        childProcess: false,
        workerThreads: false,
        network: 'denied-by-sandbox-exec',
      },
    });
  } catch {
    finalResult = baseResult(normalizedOptions, {
      status: 'failed',
      reason: 'isolation-setup-failed',
      subjectName,
      subjectSha256,
      subjectBytes,
      tempRemoved: false,
    });
  } finally {
    if (workDir) {
      try {
        fs.chmodSync(workDir, 0o700);
      } catch {
        // ignore cleanup chmod failure
      }
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
  }
  finalResult.tempRemoved = !workDir || !fs.existsSync(workDir);
  return finalResult;
}
