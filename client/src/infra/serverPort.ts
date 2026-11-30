/**
 * The `server` port: how UI flows call server flows.
 *
 *   call(flowId, { input, idempotencyKey?, signal?, runId? })
 *     maps the flow id to its HTTP method + path through the generated contract, sends
 *     `Idempotency-Key` and `X-Flow-Trace`, unwraps `{ result, success }`, and throws
 *     `ServerFlowError { status, code, message, retriable }`.
 *
 * The request function is injected (`infra/authFetch` in the app, a fake in tests), so this file
 * has no import of Firebase and runs in Node.
 */
import { isAbortError } from '@/lib/flowErrors';
import { ServerFlowError, serverFlowErrorFrom } from '@/lib/serverFlowError';
import type { Ports } from './unsafe';

export interface ServerRequestInit {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface ServerPortDeps {
  /** Authenticated request; `path` is relative to the API base. */
  request: (path: string, init: ServerRequestInit) => Promise<Response>;
  routes: Readonly<Record<string, { readonly method: string; readonly path: string }>>;
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? Object.assign(new Error('aborted'), { name: 'AbortError', code: 'ABORT_ERR' });
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortReason(signal);
}

/** `notes/:id` + `{ id: 'n1', title: 'x' }` → `notes/n1` and the rest `{ title: 'x' }`. */
export function fillPath(pattern: string, input: unknown): { path: string; rest: Record<string, unknown> } {
  const rest: Record<string, unknown> = input && typeof input === 'object' ? { ...(input as Record<string, unknown>) } : {};
  const path = pattern.replace(/:([A-Za-z_]\w*)/g, (_match, name: string) => {
    const value = rest[name];
    if (value === undefined || value === null || value === '') {
      throw new ServerFlowError({ status: 0, code: 'MISSING_PARAM', message: `route parameter "${name}" is missing from the input`, retriable: false });
    }
    delete rest[name];
    return encodeURIComponent(String(value));
  });
  return { path, rest };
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

export function createServerPort(deps: ServerPortDeps): Ports['server'] {
  /** The request, with network failures turned into a retriable ServerFlowError. Aborts pass through. */
  async function send(path: string, init: ServerRequestInit): Promise<Response> {
    throwIfAborted(init.signal);
    try {
      return await deps.request(path, init);
    } catch (error) {
      if (init.signal?.aborted) throw abortReason(init.signal);
      if (isAbortError(error)) throw error;
      throw new ServerFlowError({ status: 0, code: 'NETWORK', message: (error as Error)?.message || 'network error', retriable: true });
    }
  }

  const call: Ports['server']['call'] = async (flowId, options) => {
    const route = deps.routes[flowId];
    if (!route) {
      throw new ServerFlowError({ status: 0, code: 'UNKNOWN_FLOW', message: `no server flow "${flowId}" in the contract`, retriable: false });
    }

    const { path, rest } = fillPath(route.path, options?.input);
    const method = route.method as ServerRequestInit['method'];
    const isRead = method === 'GET';
    const hasRest = Object.keys(rest).length > 0;

    const headers: Record<string, string> = {};
    if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
    if (options?.runId) headers['X-Flow-Trace'] = options.runId;

    const response = await send(path, {
      method,
      headers,
      signal: options?.signal,
      query: isRead && hasRest ? (rest as ServerRequestInit['query']) : undefined,
      body: !isRead && hasRest ? rest : undefined,
    });
    const body = await parseBody(response);

    if (!response.ok) throw serverFlowErrorFrom(response.status, body, response.statusText);

    return (body as { result?: unknown } | null)?.result as never;
  };

  return { call };
}
