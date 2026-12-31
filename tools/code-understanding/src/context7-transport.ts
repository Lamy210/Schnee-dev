// Approved Context7 transport for the structured external documentation query.
// Only called after ExternalDocQuery validation and explicit approval.
import type { ExternalDocRequest } from './external-doc-query.ts';

export const CONTEXT7_ENDPOINT = 'https://context7.com/api/v2/context';
export const CONTEXT7_DEFAULT_TIMEOUT_MS = 20_000;

export interface Context7FetchResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

export interface Context7TransportOptions {
  fetchImpl?: (url: string, init: Record<string, unknown>) => Promise<Context7FetchResponse>;
  apiKey?: string;
  timeoutMs?: number;
}

export interface Context7TransportResponse {
  httpStatus: number;
  libraryId: string | null;
  version: unknown;
  codeSnippetCount: number;
  infoSnippetCount: number;
  codeIds: string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function buildContext7Url(request: ExternalDocRequest): string {
  if (request.template !== 'external-doc-query/v1' || request.body.provider !== 'context7') {
    throw new Error('Context7 の構造化リクエストではありません');
  }
  const url = new URL(CONTEXT7_ENDPOINT);
  // ExternalDocQuery の許可フィールドだけを Context7 の固定パラメータへ写す。
  // apiName は Context7 の query パラメータへそのまま渡し、自由文は追加しない。
  url.searchParams.set('libraryId', request.body.libraryId);
  url.searchParams.set('query', request.body.apiName);
  url.searchParams.set('version', request.body.version);
  url.searchParams.set('type', 'json');
  return url.toString();
}

export function createContext7Transport(
  options: Context7TransportOptions = {},
): (request: ExternalDocRequest) => Promise<Context7TransportResponse> {
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as Context7TransportOptions['fetchImpl']);
  if (typeof fetchImpl !== 'function') throw new Error('fetch が利用できません');
  const timeoutMs = options.timeoutMs ?? CONTEXT7_DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error('timeoutMs は1以上の整数が必要です');
  const apiKey = options.apiKey && options.apiKey.length > 0 ? options.apiKey : null;

  return async (request: ExternalDocRequest): Promise<Context7TransportResponse> => {
    const url = buildContext7Url(request);
    const headers: Record<string, string> = {
      accept: 'application/json',
      // Data Privacy の GET /api/v2/context 向けオプトアウト（ベンチマーク用の匿名保存を避ける）。
      'X-Context7-Benchmark': 'skip',
    };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const response = await fetchImpl!(url, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Context7 request failed (HTTP ${response.status})`);
    const body = await response.json();
    if (!isObject(body)) throw new Error('Context7 response is not a JSON object');
    const codeSnippets = Array.isArray(body.codeSnippets) ? body.codeSnippets : [];
    const infoSnippets = Array.isArray(body.infoSnippets) ? body.infoSnippets : [];
    const codeIds = codeSnippets
      .map((snippet) => (isObject(snippet) && typeof snippet.codeId === 'string' ? snippet.codeId : null))
      .filter((value): value is string => value !== null)
      .slice(0, 20);
    return {
      httpStatus: response.status,
      libraryId: typeof body.libraryId === 'string' ? body.libraryId : null,
      version: body.version ?? null,
      codeSnippetCount: codeSnippets.length,
      infoSnippetCount: infoSnippets.length,
      codeIds,
    };
  };
}
