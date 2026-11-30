/**
 * The `server` port: how UI flows call server flows.
 *
 *   call(flowId, { input, idempotencyKey?, signal?, runId? })
 *     maps the flow id to its HTTP method + path through the generated contract, sends
 *     `Idempotency-Key` and `X-Flow-Trace`, unwraps `{ result, success }`, and throws
 *     `ServerFlowError { status, code, message, retriable }`.
 *
 *   watch(jobId, { signal, onProgress? })
 *     follows a long-running job. SSE first: read with fetch + a stream parser, because the
 *     browser's EventSource cannot send the Authorization header. It reconnects with
 *     `Last-Event-ID`; when streaming is unsupported or keeps failing it polls GET /api/jobs/:id
 *     with backoff. Resolves on `done`, rejects on `failed` and on abort.
 *
 * The request function is injected (`infra/authFetch` in the app, a fake in tests), so this file
 * has no import of Firebase and runs in Node.
 */
import { isAbortError } from '@/lib/flowErrors';
import { ServerFlowError, serverFlowErrorFrom } from '@/lib/serverFlowError';
import { createSseParser } from '@/lib/sseParser';
import type { JobOutcome, JobProgress } from '@/types/booking';
import type { Ports, WatchOptions } from './unsafe';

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
  clock: Ports['clock'];
  /** Tuning, mostly for tests. */
  watch?: { maxReconnects?: number; reconnectMs?: number; pollMs?: number; maxPollMs?: number; maxPollFailures?: number };
}

const FINAL_STREAM_STATUS = [401, 403, 404];

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? Object.assign(new Error('aborted'), { name: 'AbortError', code: 'ABORT_ERR' });
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortReason(signal);
}

/** `bookings/:id/confirm` + `{ id: 'b1', x: 1 }` → `bookings/b1/confirm` and the rest `{ x: 1 }`. */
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

function jobFailed(message?: unknown): ServerFlowError {
  return new ServerFlowError({ status: 200, code: 'JOB_FAILED', message: typeof message === 'string' && message ? message : 'the job failed', retriable: false });
}

export function createServerPort(deps: ServerPortDeps): Ports['server'] {
  const tuning = { maxReconnects: 2, reconnectMs: 1000, pollMs: 1000, maxPollMs: 5000, maxPollFailures: 5, ...deps.watch };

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

  /**
   * One SSE connection. Returns the outcome when the job finished, `'reconnect'` when the stream
   * ended or broke before that, `'poll'` when streaming is not possible here.
   */
  async function stream(jobId: string, cursor: { lastEventId: string | null; progressed: boolean }, options: WatchOptions): Promise<JobOutcome | 'reconnect' | 'poll'> {
    let response: Response;
    try {
      response = await send(`jobs/${encodeURIComponent(jobId)}/events`, {
        headers: { Accept: 'text/event-stream', ...(cursor.lastEventId ? { 'Last-Event-ID': cursor.lastEventId } : {}) },
        signal: options.signal,
      });
    } catch (error) {
      if (error instanceof ServerFlowError) return 'poll';
      throw error;
    }

    if (!response.ok) {
      // Not signed in, not allowed, or no such job: polling would get the same answer.
      if (FINAL_STREAM_STATUS.includes(response.status)) throw serverFlowErrorFrom(response.status, await parseBody(response), response.statusText);
      return 'poll';
    }

    const reader = response.body?.getReader?.();
    if (!reader || !(response.headers.get('content-type') ?? '').includes('text/event-stream')) return 'poll';

    // Written from the parser callback, so kept on an object (TypeScript cannot follow a closure's assignments).
    const end: { outcome: JobOutcome | null; failure: ServerFlowError | null } = { outcome: null, failure: null };
    const parser = createSseParser((event) => {
      let data: Partial<JobOutcome> & { error?: string };
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      cursor.lastEventId = event.id;
      cursor.progressed = true;
      const progress: JobProgress = { status: data.status ?? 'running', progress: data.progress ?? 0 };
      if (event.event === 'done') end.outcome = { ...progress, status: 'done', result: data.result ?? null };
      else if (event.event === 'failed') end.failure = jobFailed(data.error);
      else options.onProgress?.(progress);
    });

    // fetch errors the body when its signal aborts, but do not depend on it: cancelling the
    // reader ends a pending read() at once, whatever produced the stream.
    const onAbort = () => { reader.cancel().catch(() => undefined); };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const decoder = new TextDecoder();
    try {
      while (!end.outcome && !end.failure) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.feed(decoder.decode(value, { stream: true }));
      }
    } catch (error) {
      if (options.signal?.aborted) throw abortReason(options.signal);
      if (isAbortError(error)) throw error;
      return 'reconnect';
    } finally {
      options.signal?.removeEventListener('abort', onAbort);
      reader.cancel().catch(() => undefined);
    }

    throwIfAborted(options.signal);
    if (end.failure) throw end.failure;
    return end.outcome ?? 'reconnect';
  }

  /** Polls GET /api/jobs/:id until the job ends, waiting a little longer after every answer. */
  async function poll(jobId: string, options: WatchOptions): Promise<JobOutcome> {
    let delay = tuning.pollMs;
    let failures = 0;

    for (;;) {
      throwIfAborted(options.signal);
      try {
        const job = await call('jobs/get_job', { input: { id: jobId }, signal: options.signal });
        failures = 0;
        if (job.status === 'done') return { status: 'done', progress: job.progress, result: job.result ?? null };
        if (job.status === 'failed') throw jobFailed(job.error);
        options.onProgress?.({ status: job.status, progress: job.progress });
      } catch (error) {
        const retriable = error instanceof ServerFlowError && error.retriable;
        failures += 1;
        if (!retriable || failures >= tuning.maxPollFailures) throw error;
      }
      await deps.clock.sleep(delay, options.signal);
      delay = Math.min(tuning.maxPollMs, Math.round(delay * 1.5));
    }
  }

  const watch: Ports['server']['watch'] = async (jobId, options = {}) => {
    const cursor = { lastEventId: null as string | null, progressed: false };
    let reconnects = 0;

    for (;;) {
      cursor.progressed = false;
      const result = await stream(jobId, cursor, options);
      if (result === 'poll') break;
      if (result !== 'reconnect') return result;

      // A connection that delivered events was healthy: only count the ones that gave nothing.
      reconnects = cursor.progressed ? 0 : reconnects + 1;
      if (reconnects > tuning.maxReconnects) break;
      await deps.clock.sleep(tuning.reconnectMs * Math.max(1, reconnects), options.signal);
    }

    return poll(jobId, options);
  };

  return { call, watch };
}
