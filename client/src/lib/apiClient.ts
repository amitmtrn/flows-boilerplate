/**
 * The single place the app talks to the API.
 *
 * Responsibilities:
 *   • attach a fresh Firebase ID token to every request
 *   • wait for Firebase to finish restoring a persisted session before the first call
 *   • retry once with a force-refreshed token on 401
 *   • unwrap the server's `{ result, success }` envelope and turn errors into ApiError
 *
 * Nothing else in the app should call `fetch` against the API directly.
 */
import { auth } from '@/config/firebase';
import type { User } from 'firebase/auth';
import { getApiBaseUrl, isMobile } from './config';
import { STORAGE_KEYS, readStorage } from './storageKeys';

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Envelope every flow's terminal action returns. */
interface ApiEnvelope<T> {
  result: T;
  success: boolean;
  pagination?: { page: number; limit: number; total: number; pages: number };
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

const AUTH_INIT_TIMEOUT_MS = 8000;

/**
 * Firebase restores a persisted session asynchronously on load. `authStateReady()` resolves once
 * that has settled — racing a fixed timeout instead would let the first request go out
 * unauthenticated (or with a stale token) while restoration is still in flight.
 */
function waitForAuthInit(): Promise<User | null> {
  return new Promise((resolve) => {
    if (auth.currentUser) {
      resolve(auth.currentUser);
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(auth.currentUser);
    };

    auth.authStateReady().then(finish).catch(finish);

    // Last-resort guard so a hung restoration never blocks the app forever.
    setTimeout(finish, AUTH_INIT_TIMEOUT_MS);
  });
}

/**
 * On native, the token lives in the Capacitor plugin's own Firebase instance, so ask it directly
 * rather than the web SDK.
 */
async function getIdToken(forceRefresh = false): Promise<string | null> {
  if (isMobile()) {
    try {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      const result = await FirebaseAuthentication.getIdToken({ forceRefresh });
      return result.token ?? null;
    } catch {
      return null;
    }
  }

  const user = await waitForAuthInit();
  if (!user) return null;

  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

function currentLocale(): string {
  return (readStorage(STORAGE_KEYS.appLanguage) ?? 'en').split('-')[0].toLowerCase();
}

async function buildHeaders(forceRefresh: boolean, hasBody: boolean): Promise<HeadersInit> {
  const headers: Record<string, string> = { Accept: 'application/json', Locale: currentLocale() };

  if (hasBody) headers['Content-Type'] = 'application/json';

  const token = await getIdToken(forceRefresh);
  if (token) headers.Authorization = `Bearer ${token}`;

  return headers;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(`${getApiBaseUrl()}/${path.replace(/^\//, '')}`, window.location.origin);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }

  return url.toString();
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function send(path: string, options: RequestOptions, forceRefresh: boolean): Promise<Response> {
  const hasBody = options.body !== undefined;

  return fetch(buildUrl(path, options.query), {
    method: options.method ?? 'GET',
    headers: await buildHeaders(forceRefresh, hasBody),
    body: hasBody ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
}

/** Issues a request and returns the unwrapped `result`. Throws ApiError on any non-2xx. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options, false);

  // A 401 usually means the cached token expired mid-session — retry once with a fresh one.
  if (response.status === 401) {
    response = await send(path, options, true);
  }

  const body = await parseBody(response);

  if (!response.ok) {
    const message = typeof body === 'string'
      ? body
      : (body as { description?: string; result?: string })?.description
      ?? (body as { result?: string })?.result
      ?? response.statusText;

    throw new ApiError(response.status, message, body);
  }

  return (body as ApiEnvelope<T>)?.result as T;
}

/** Same as `apiRequest`, but also returns the pagination block for list endpoints. */
export async function apiRequestPaged<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ result: T; pagination?: Pagination }> {
  let response = await send(path, options, false);

  if (response.status === 401) {
    response = await send(path, options, true);
  }

  const body = await parseBody(response);

  if (!response.ok) {
    const message = typeof body === 'string'
      ? body
      : (body as { description?: string })?.description ?? response.statusText;

    throw new ApiError(response.status, message, body);
  }

  const envelope = body as ApiEnvelope<T>;

  return { result: envelope?.result, pagination: envelope?.pagination };
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query']) => apiRequest<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};
