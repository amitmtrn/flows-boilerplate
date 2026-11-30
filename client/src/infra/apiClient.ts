/**
 * The API client for server-state reads and the notes feature (TanStack Query hooks call it).
 *
 * The request itself (Firebase ID token, waiting for session restore, one refresh on 401) lives
 * in `infra/authFetch`, shared with the UI flows' server port, so that logic exists once. This
 * module adds what the hooks want on top:
 *   • unwrap the server's `{ result, success }` envelope
 *   • turn a non-2xx answer into an ApiError
 *
 * Nothing else in the app should call `fetch` against the API directly. It lives in `infra/`
 * (it does I/O): hooks in `src/hooks/` import it, components never do (UI-004).
 */
import { authFetch, parseBody, type AuthFetchInit } from './authFetch';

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
  pagination?: Pagination;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

type RequestOptions = Pick<AuthFetchInit, 'method' | 'body' | 'query' | 'signal'>;

async function requestEnvelope<T>(path: string, options: RequestOptions): Promise<ApiEnvelope<T>> {
  const response = await authFetch(path, options);
  const body = await parseBody(response);

  if (!response.ok) {
    const message = typeof body === 'string'
      ? body
      : (body as { description?: string; result?: string })?.description
      ?? (body as { result?: string })?.result
      ?? response.statusText;

    throw new ApiError(response.status, message, body);
  }

  return body as ApiEnvelope<T>;
}

/** Issues a request and returns the unwrapped `result`. Throws ApiError on any non-2xx. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await requestEnvelope<T>(path, options))?.result as T;
}

/** Same as `apiRequest`, but also returns the pagination block for list endpoints. */
export async function apiRequestPaged<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ result: T; pagination?: Pagination }> {
  const envelope = await requestEnvelope<T>(path, options);

  return { result: envelope?.result, pagination: envelope?.pagination };
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query']) => apiRequest<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};
