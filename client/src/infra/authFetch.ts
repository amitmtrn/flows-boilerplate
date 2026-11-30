/**
 * Authenticated `fetch` against the API: the ONE place a request to the server is built.
 * Shared by `infra/apiClient` (TanStack Query reads, the notes feature) and by the server port
 * (`unsafe.server`, UI flows), so the auth rules exist once:
 *
 *   • attach a fresh Firebase ID token
 *   • wait for Firebase to finish restoring a persisted session before the first call
 *   • retry once with a force-refreshed token on 401
 */
import { auth } from '@/config/firebase';
import type { User } from 'firebase/auth';
import { STORAGE_KEYS } from '@/lib/storageKeys';
import { readStorage } from './appStorage';
import { getApiBaseUrl, isMobile } from './env';

export interface AuthFetchInit {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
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

async function buildHeaders(init: AuthFetchInit, forceRefresh: boolean): Promise<HeadersInit> {
  const headers: Record<string, string> = { Accept: 'application/json', Locale: currentLocale(), ...init.headers };

  if (init.body !== undefined) headers['Content-Type'] = 'application/json';

  const token = await getIdToken(forceRefresh);
  if (token) headers.Authorization = `Bearer ${token}`;

  return headers;
}

function buildUrl(path: string, query?: AuthFetchInit['query']): string {
  const url = new URL(`${getApiBaseUrl()}/${path.replace(/^\//, '')}`, window.location.origin);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }

  return url.toString();
}

async function send(path: string, init: AuthFetchInit, forceRefresh: boolean): Promise<Response> {
  return fetch(buildUrl(path, init.query), {
    method: init.method ?? 'GET',
    headers: await buildHeaders(init, forceRefresh),
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init.signal,
  });
}

/** Sends the request with the current token. `path` is relative to the API base (`notes/123`). */
export async function authFetch(path: string, init: AuthFetchInit = {}): Promise<Response> {
  const response = await send(path, init, false);

  // A 401 usually means the cached token expired mid-session — retry once with a fresh one.
  return response.status === 401 ? send(path, init, true) : response;
}

/** The parsed JSON body, the raw text when it is not JSON, null when empty. */
export async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
