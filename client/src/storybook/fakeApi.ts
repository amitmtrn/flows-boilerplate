/**
 * In-memory stand-in for `@/infra/apiClient`, for Storybook and the story tests. No network, no
 * Firebase: `.storybook/main.ts` aliases the real module to this file, and tests/stories mocks
 * it the same way. It exports the same names, checked by the `satisfies` at the bottom.
 *
 * A story declares the "server" it talks to:
 *
 *   parameters: { app: { api: { 'GET bookings': [booking()], 'PUT notes/*': (req) => ({ ...note, ...req.body }) } } }
 *
 * A handler is a value, a function of the request, `PENDING` (never answers: loading states) or
 * an `ApiError` (rejects). `*` at the end of a path matches the rest. A request without a handler
 * rejects with a 501, so a story can never be quietly wrong about what it loads.
 */
import type * as RealApi from '@/infra/apiClient';

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface Pagination { page: number; limit: number; total: number; pages: number }

export interface FakeRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
}

/** A handler that never answers: the query stays in its loading state. */
export const PENDING = Symbol('pending');

export type FakeHandler = unknown | typeof PENDING | ApiError | ((request: FakeRequest) => unknown);
export type FakeRoutes = Record<string, FakeHandler>;

let routes: FakeRoutes = {};
const calls: FakeRequest[] = [];

/** Replaces the routes (the provider decorator calls it once per story). */
export function setFakeApi(next: FakeRoutes = {}): void {
  routes = next;
  calls.length = 0;
}

/** Every request since the last `setFakeApi`, for play functions. */
export function fakeApiCalls(): readonly FakeRequest[] {
  return calls;
}

function findHandler(request: FakeRequest): { found: boolean; handler?: FakeHandler } {
  const exact = `${request.method} ${request.path}`;
  if (exact in routes) return { found: true, handler: routes[exact] };
  for (const [key, handler] of Object.entries(routes)) {
    if (key.endsWith('*') && exact.startsWith(key.slice(0, -1))) return { found: true, handler };
  }
  return { found: false };
}

async function respond<T>(request: FakeRequest): Promise<T> {
  calls.push(request);
  const { found, handler } = findHandler(request);

  if (!found) throw new ApiError(501, `fakeApi: no handler for "${request.method} ${request.path}"`);
  if (handler === PENDING) return new Promise<T>(() => undefined);
  if (handler instanceof ApiError) throw handler;
  return (typeof handler === 'function' ? await (handler as (r: FakeRequest) => unknown)(request) : handler) as T;
}

type RequestOptions = Pick<FakeRequest, 'body' | 'query'> & { method?: FakeRequest['method']; signal?: AbortSignal };

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return respond<T>({ method: options.method ?? 'GET', path, body: options.body, query: options.query });
}

export async function apiRequestPaged<T>(path: string, options: RequestOptions = {}): Promise<{ result: T; pagination?: Pagination }> {
  return { result: await apiRequest<T>(path, options) };
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query']) => apiRequest<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};

// Compile-time check: the fake offers everything the real module exports.
({ ApiError, api, apiRequest, apiRequestPaged }) satisfies { [K in keyof typeof RealApi]: unknown };
