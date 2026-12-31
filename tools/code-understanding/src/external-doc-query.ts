// Structured external documentation query gate for Context7 (P2, task 4.1).
// This module validates and builds sanitized requests. It never performs I/O or
// network requests by itself; callers must pass an explicit transport and approval.
import { createHash } from 'node:crypto';

export const EXTERNAL_DOC_FALLBACK =
  '送信せずローカル分析に戻り、公開されている公式資料をユーザーが確認してください。';

export interface ExternalDocAllowlistEntry {
  libraryId: string;
  versions: string[];
  apiNames: string[];
}

export interface ExternalDocQuery {
  provider: 'context7';
  libraryId: string;
  version: string;
  apiName: string;
}

export interface ExternalDocIssue {
  path: string;
  code: string;
  message: string;
}

export interface ExternalDocValidationResult {
  valid: boolean;
  status: 'valid' | 'rejected' | 'unavailable';
  reason: string | null;
  issues: ExternalDocIssue[];
  query: ExternalDocQuery | null;
  fallback: string;
}

export interface ExternalDocRequest {
  template: 'external-doc-query/v1';
  body: ExternalDocQuery;
}

export interface ExternalDocBuildResult {
  status: 'ready' | 'rejected' | 'unavailable';
  reason: string | null;
  issues: ExternalDocIssue[];
  request: ExternalDocRequest | null;
  fallback: string;
}

export interface ExternalDocSendOptions {
  allowlist: ExternalDocAllowlistEntry[];
  approval: boolean;
  transport: (request: ExternalDocRequest) => Promise<unknown>;
}

export interface ExternalDocSendResult {
  sent: boolean;
  status: 'sent' | 'rejected' | 'unavailable' | 'failed';
  reason: string | null;
  issues: ExternalDocIssue[];
  request: ExternalDocRequest | null;
  response?: unknown;
  fallback: string;
}

export interface ExternalDocAuditEntry {
  loggedAt: string;
  requestHash: string;
  libraryId: string;
  version: string;
}

const QUERY_KEYS = ['provider', 'libraryId', 'version', 'apiName'] as const;
const LIBRARY_ID_PATTERN = /^\/[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)+$/;
const VERSION_PATTERN = /^[0-9]+(\.[0-9]+){0,3}([-+][0-9A-Za-z.-]+)?$/;
const API_NAME_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function issue(issues: ExternalDocIssue[], path: string, code: string, message: string): void {
  issues.push({ path, code, message });
}

function validAllowlistEntry(entry: unknown): entry is ExternalDocAllowlistEntry {
  if (!isObject(entry)) return false;
  if (typeof entry.libraryId !== 'string' || !LIBRARY_ID_PATTERN.test(entry.libraryId)) return false;
  if (!Array.isArray(entry.versions) || !entry.versions.every((v) => typeof v === 'string')) return false;
  if (!Array.isArray(entry.apiNames) || !entry.apiNames.every((a) => typeof a === 'string')) return false;
  return true;
}

export function validateExternalDocQuery(
  input: unknown,
  options: { allowlist?: ExternalDocAllowlistEntry[] } = {},
): ExternalDocValidationResult {
  const issues: ExternalDocIssue[] = [];
  const reject = (): ExternalDocValidationResult => ({
    valid: false,
    status: 'rejected',
    reason: issues[0]?.code ?? 'invalid-query',
    issues,
    query: null,
    fallback: EXTERNAL_DOC_FALLBACK,
  });

  if (!isObject(input)) {
    issue(issues, '$', 'invalid-type', 'ExternalDocQuery は JSON オブジェクトが必要です');
    return reject();
  }

  for (const key of Object.keys(input)) {
    if (!(QUERY_KEYS as readonly string[]).includes(key)) {
      issue(issues, key, 'additional-property', `許可されていないフィールドです: ${key}`);
    }
  }
  for (const key of QUERY_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) {
      issue(issues, key, 'missing-field', `${key} が必要です`);
    }
  }
  if (issues.length > 0) return reject();

  if (input.provider !== 'context7') {
    issue(issues, 'provider', 'provider-not-allowed', 'provider は context7 のみ許可されます');
  }
  if (typeof input.libraryId !== 'string' || input.libraryId.length > 128 || !LIBRARY_ID_PATTERN.test(input.libraryId)) {
    issue(issues, 'libraryId', 'invalid-field', 'libraryId は許可された形式の公開IDが必要です');
  }
  if (typeof input.version !== 'string' || input.version.length > 32 || !VERSION_PATTERN.test(input.version)) {
    issue(issues, 'version', 'invalid-field', 'version は公開済みの版番号形式が必要です');
  }
  if (typeof input.apiName !== 'string' || input.apiName.length > 64 || !API_NAME_PATTERN.test(input.apiName)) {
    issue(issues, 'apiName', 'invalid-field', 'apiName は公開API識別子の形式が必要です');
  }
  if (issues.length > 0) return reject();

  const query = {
    provider: input.provider as 'context7',
    libraryId: input.libraryId as string,
    version: input.version as string,
    apiName: input.apiName as string,
  };
  const allowlist = options.allowlist;
  if (!Array.isArray(allowlist) || allowlist.length === 0 || !allowlist.every(validAllowlistEntry)) {
    issue(issues, 'allowlist', 'allowlist-unavailable', '公開allowlistが利用できないため送信できません');
    return {
      valid: false,
      status: 'unavailable',
      reason: 'allowlist-unavailable',
      issues,
      query: null,
      fallback: EXTERNAL_DOC_FALLBACK,
    };
  }
  const entry = allowlist.find((item) => item.libraryId === query.libraryId);
  if (!entry) {
    issue(issues, 'libraryId', 'library-not-in-allowlist', 'libraryId が公開allowlistにありません');
    return {
      valid: false,
      status: 'unavailable',
      reason: 'library-not-in-allowlist',
      issues,
      query: null,
      fallback: EXTERNAL_DOC_FALLBACK,
    };
  }
  if (!entry.versions.includes(query.version)) {
    issue(issues, 'version', 'version-not-in-allowlist', 'version が公開allowlistにありません');
    return {
      valid: false,
      status: 'unavailable',
      reason: 'version-not-in-allowlist',
      issues,
      query: null,
      fallback: EXTERNAL_DOC_FALLBACK,
    };
  }
  if (!entry.apiNames.includes(query.apiName)) {
    issue(issues, 'apiName', 'api-not-in-allowlist', 'apiName が公開allowlistにありません');
    return {
      valid: false,
      status: 'unavailable',
      reason: 'api-not-in-allowlist',
      issues,
      query: null,
      fallback: EXTERNAL_DOC_FALLBACK,
    };
  }
  return { valid: true, status: 'valid', reason: null, issues: [], query, fallback: EXTERNAL_DOC_FALLBACK };
}

export function buildExternalDocRequest(
  input: unknown,
  options: { allowlist?: ExternalDocAllowlistEntry[] } = {},
): ExternalDocBuildResult {
  const validation = validateExternalDocQuery(input, options);
  if (!validation.valid || !validation.query) {
    return {
      status: validation.status === 'unavailable' ? 'unavailable' : 'rejected',
      reason: validation.reason,
      issues: validation.issues,
      request: null,
      fallback: validation.fallback,
    };
  }
  const q = validation.query;
  return {
    status: 'ready',
    reason: null,
    issues: [],
    request: {
      template: 'external-doc-query/v1',
      body: {
        provider: q.provider,
        libraryId: q.libraryId,
        version: q.version,
        apiName: q.apiName,
      },
    },
    fallback: validation.fallback,
  };
}

export function makeExternalDocAuditEntry(query: ExternalDocQuery, now: Date = new Date()): ExternalDocAuditEntry {
  const canonical = JSON.stringify({
    provider: query.provider,
    libraryId: query.libraryId,
    version: query.version,
    apiName: query.apiName,
  });
  const requestHash = createHash('sha256').update(canonical).digest('hex');
  return {
    loggedAt: now.toISOString(),
    requestHash,
    libraryId: query.libraryId,
    version: query.version,
  };
}

export async function sendExternalDocQuery(
  input: unknown,
  options: ExternalDocSendOptions,
): Promise<ExternalDocSendResult> {
  const build = buildExternalDocRequest(input, { allowlist: options.allowlist });
  if (build.status !== 'ready' || !build.request) {
    return {
      sent: false,
      status: build.status === 'unavailable' ? 'unavailable' : 'rejected',
      reason: build.reason,
      issues: build.issues,
      request: null,
      fallback: build.fallback,
    };
  }
  if (options.approval !== true) {
    return {
      sent: false,
      status: 'unavailable',
      reason: 'approval-required',
      issues: [{ path: 'approval', code: 'approval-required', message: '実送信には明示承認が必要です' }],
      request: build.request,
      fallback: build.fallback,
    };
  }
  if (typeof options.transport !== 'function') {
    return {
      sent: false,
      status: 'unavailable',
      reason: 'transport-unavailable',
      issues: [{ path: 'transport', code: 'transport-unavailable', message: '送信先がありません' }],
      request: build.request,
      fallback: build.fallback,
    };
  }
  try {
    const response = await options.transport(build.request);
    return {
      sent: true,
      status: 'sent',
      reason: null,
      issues: [],
      request: build.request,
      response,
      fallback: build.fallback,
    };
  } catch {
    return {
      sent: true,
      status: 'failed',
      reason: 'transport-failed',
      issues: [{ path: 'transport', code: 'transport-failed', message: '送信に失敗しました' }],
      request: build.request,
      fallback: build.fallback,
    };
  }
}
