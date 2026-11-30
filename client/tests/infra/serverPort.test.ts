/** The server port with a fake request function: no network, no Firebase, plain Node. */
import { describe, expect, it, vi } from 'vitest';
import { serverRoutes } from '@/infra/contracts.gen';
import { createServerPort, fillPath, type ServerRequestInit } from '@/infra/serverPort';
import { ServerFlowError } from '@/lib/serverFlowError';
import { abortError } from '../support/fakePorts';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ok = (result: unknown, status = 200) => json(status, { result, success: true });

/** An SSE response whose body delivers `chunks` one by one, then ends (or errors, or stays open). */
function sse(chunks: string[], end: 'close' | 'error' | 'hang' = 'close') {
  const encoder = new TextEncoder();
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) return controller.enqueue(encoder.encode(chunks[i++]));
      if (end === 'close') return controller.close();
      if (end === 'error') return controller.error(new TypeError('network lost'));
      return new Promise<void>(() => undefined);
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}

const frame = (id: number, event: string, data: object) => `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function build(handler: (path: string, init: ServerRequestInit) => Response | Promise<Response>) {
  const request = vi.fn(async (path: string, init: ServerRequestInit) => handler(path, init));
  const clock = { now: () => 0, sleep: vi.fn(async (_ms: number, signal?: AbortSignal) => { if (signal?.aborted) throw signal.reason; }) };
  const server = createServerPort({ request, routes: serverRoutes, clock, watch: { maxReconnects: 2, reconnectMs: 10, pollMs: 10, maxPollMs: 40, maxPollFailures: 3 } });
  return { server, request, clock };
}

describe('server.call', () => {
  it('maps the flow id to method + path through the contract and unwraps the envelope', async () => {
    const { server, request } = build(() => ok({ _id: 'b1' }, 201));
    const input = { date: '2030-01-15', guests: 2 };

    await expect(server.call('booking/create_booking', { input })).resolves.toEqual({ _id: 'b1' });
    expect(request).toHaveBeenCalledWith('bookings', { method: 'POST', headers: {}, signal: undefined, query: undefined, body: input });
  });

  it('sends Idempotency-Key and X-Flow-Trace, and passes the signal on', async () => {
    const { server, request } = build(() => ok({}));
    const { signal } = new AbortController();

    await server.call('booking/create_booking', { input: { date: '2030-01-15', guests: 2 }, idempotencyKey: 'key-1', runId: 'run-9', signal });

    const init = request.mock.calls[0]![1];
    expect(init.headers).toEqual({ 'Idempotency-Key': 'key-1', 'X-Flow-Trace': 'run-9' });
    expect(init.signal).toBe(signal);
  });

  it('fills :params from the input; the rest is the body (writes) or the query (reads)', async () => {
    const { server, request } = build(() => ok({ jobId: 'j1' }));

    await server.call('booking/confirm_booking', { input: { id: 'b 1/x' } });
    expect(request.mock.calls[0]).toEqual(['bookings/b%201%2Fx/confirm', expect.objectContaining({ method: 'POST', body: undefined, query: undefined })]);

    await server.call('jobs/get_job', { input: { id: 'j1' } });
    expect(request.mock.calls[1]![0]).toBe('jobs/j1');

    await server.call('note/list_notes', { input: { page: 2, archived: true } });
    expect(request.mock.calls[2]).toEqual(['notes', expect.objectContaining({ method: 'GET', query: { page: 2, archived: true }, body: undefined })]);

    expect(fillPath('a/:id/b/:other', { id: 1, other: 'x', keep: true })).toEqual({ path: 'a/1/b/x', rest: { keep: true } });
  });

  it('throws ServerFlowError { status, code, message, retriable } for a non-2xx answer', async () => {
    const conflict = build(() => json(422, { result: 'key reused', code: 'EIDEMPOTENCY_CONFLICT', success: false }));
    const error = await conflict.server.call('booking/create_booking', { input: { date: 'x', guests: 1 } }).catch((e) => e);
    expect(error).toBeInstanceOf(ServerFlowError);
    expect(error).toMatchObject({ status: 422, code: 'EIDEMPOTENCY_CONFLICT', message: 'key reused', retriable: false });

    const down = build(() => new Response('"Internal server error"', { status: 500 }));
    await expect(down.server.call('booking/list_bookings', { input: {} })).rejects.toMatchObject({ status: 500, code: 'HTTP_500', message: 'Internal server error', retriable: true });
  });

  it('turns a network failure into a retriable ServerFlowError, but lets an abort through untouched', async () => {
    const offline = build(() => { throw new TypeError('Failed to fetch'); });
    await expect(offline.server.call('booking/list_bookings', { input: {} })).rejects.toMatchObject({ status: 0, code: 'NETWORK', retriable: true });

    const controller = new AbortController();
    const aborted = build(() => { controller.abort(abortError('left the page')); throw new DOMException('aborted', 'AbortError'); });
    const error = await aborted.server.call('booking/list_bookings', { input: {}, signal: controller.signal }).catch((e) => e);
    expect(error).toMatchObject({ name: 'AbortError', message: 'left the page' });
    expect(error).not.toBeInstanceOf(ServerFlowError);
  });

  it('does not send anything when the signal is already aborted, or a route parameter is missing, or the flow is unknown', async () => {
    const { server, request } = build(() => ok({}));
    const controller = new AbortController();
    controller.abort(abortError());

    await expect(server.call('booking/list_bookings', { input: {}, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(server.call('jobs/get_job', { input: {} as never })).rejects.toMatchObject({ code: 'MISSING_PARAM', retriable: false });
    await expect(server.call('nope/missing' as never, { input: {} as never })).rejects.toMatchObject({ code: 'UNKNOWN_FLOW' });
    expect(request).not.toHaveBeenCalled();
  });
});

describe('server.watch over SSE', () => {
  it('reports progress, ignores heartbeats, and resolves on done', async () => {
    const { server, request } = build(() => sse([
      ': connected\n\n',
      frame(1, 'progress', { status: 'running', progress: 0 }),
      ': ping\n\n',
      frame(2, 'progress', { status: 'running', progress: 60 }),
      frame(3, 'done', { status: 'done', progress: 100, result: { bookingId: 'b1' } }),
    ]));
    const onProgress = vi.fn();

    await expect(server.watch('j1', { onProgress })).resolves.toEqual({ status: 'done', progress: 100, result: { bookingId: 'b1' } });
    expect(onProgress.mock.calls.map(([p]) => p.progress)).toEqual([0, 60]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]).toEqual(['jobs/j1/events', { headers: { Accept: 'text/event-stream' }, signal: undefined }]);
  });

  it('parses frames that are split across network chunks', async () => {
    const text = frame(1, 'progress', { status: 'running', progress: 40 }) + frame(2, 'done', { status: 'done', progress: 100, result: 1 });
    const { server } = build(() => sse([text.slice(0, 9), text.slice(9, 31), text.slice(31, 70), text.slice(70)]));
    const onProgress = vi.fn();

    await expect(server.watch('j1', { onProgress })).resolves.toMatchObject({ status: 'done', result: 1 });
    expect(onProgress).toHaveBeenCalledWith({ status: 'running', progress: 40 });
  });

  it('rejects with JOB_FAILED when the job fails', async () => {
    const { server } = build(() => sse([frame(1, 'failed', { status: 'failed', progress: 30, error: 'the job failed' })]));
    await expect(server.watch('j1')).rejects.toMatchObject({ name: 'ServerFlowError', code: 'JOB_FAILED', message: 'the job failed', retriable: false });
  });

  it('reconnects with Last-Event-ID when the stream ends early, and when it breaks', async () => {
    const responses = [
      sse([frame(1, 'progress', { status: 'running', progress: 30 })]),
      sse([frame(2, 'progress', { status: 'running', progress: 60 })], 'error'),
      sse([frame(3, 'done', { status: 'done', progress: 100, result: null })]),
    ];
    const { server, request, clock } = build(() => responses.shift()!);
    const onProgress = vi.fn();

    await expect(server.watch('j1', { onProgress })).resolves.toMatchObject({ status: 'done' });
    expect(request.mock.calls.map(([, init]) => init.headers!['Last-Event-ID'])).toEqual([undefined, '1', '2']);
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(clock.sleep).toHaveBeenCalledTimes(2);
  });

  it('aborts: rejects with the abort reason while the stream is open, and passes the signal to the request', async () => {
    const controller = new AbortController();
    // The stream stays open and never reacts to the signal itself: watch has to end the read.
    const { server, request } = build(() => sse([frame(1, 'progress', { status: 'running', progress: 10 })], 'hang'));
    const onProgress = vi.fn(() => controller.abort(abortError('flow unregistered')));

    await expect(server.watch('j1', { signal: controller.signal, onProgress })).rejects.toMatchObject({ name: 'AbortError', message: 'flow unregistered' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![1].signal).toBe(controller.signal);
  });

  it('is final for 404 (and 401/403): no polling for a job that is not there or not yours', async () => {
    const { server, request } = build(() => new Response('"job not found"', { status: 404 }));
    await expect(server.watch('gone')).rejects.toMatchObject({ status: 404, code: 'HTTP_404', message: 'job not found' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('server.watch polling fallback', () => {
  const job = (status: string, progress: number, extra: object = {}) => ok({ id: 'j1', type: 't', status, progress, result: null, error: null, lastEventId: 0, ...extra });

  function polling(first: (path: string) => Response | never, polls: Array<() => Response>) {
    return build((path) => {
      if (path.endsWith('/events')) return first(path);
      return polls.shift()!();
    });
  }

  it('polls GET /api/jobs/:id with a growing delay when the response has no readable stream', async () => {
    const noStream = () => Object.assign(new Response(null, { status: 200, headers: { 'content-type': 'text/event-stream' } }), { body: null });
    const { server, request, clock } = polling(noStream, [() => job('running', 20), () => job('running', 70), () => job('done', 100, { result: { bookingId: 'b1' } })]);
    const onProgress = vi.fn();

    await expect(server.watch('j1', { onProgress })).resolves.toEqual({ status: 'done', progress: 100, result: { bookingId: 'b1' } });
    expect(request.mock.calls.map(([path]) => path)).toEqual(['jobs/j1/events', 'jobs/j1', 'jobs/j1', 'jobs/j1']);
    expect(onProgress.mock.calls.map(([p]) => p.progress)).toEqual([20, 70]);
    expect(clock.sleep.mock.calls.map(([ms]) => ms)).toEqual([10, 15]);
  });

  it('falls back when the stream request fails (500, network error, wrong content type)', async () => {
    for (const first of [
      () => new Response('nope', { status: 500 }),
      () => { throw new TypeError('Failed to fetch'); },
      () => ok({ html: true }),
    ]) {
      const { server, request } = polling(first as never, [() => job('done', 100)]);
      await expect(server.watch('j1')).resolves.toMatchObject({ status: 'done' });
      expect(request.mock.calls.map(([path]) => path)).toEqual(['jobs/j1/events', 'jobs/j1']);
    }
  });

  it('falls back after the stream kept ending without a single event', async () => {
    const { server, request } = polling(() => sse([': connected\n\n']), [() => job('done', 100)]);
    await expect(server.watch('j1')).resolves.toMatchObject({ status: 'done' });
    expect(request.mock.calls.map(([path]) => path)).toEqual(['jobs/j1/events', 'jobs/j1/events', 'jobs/j1/events', 'jobs/j1']);
  });

  it('rejects with JOB_FAILED when the polled job failed', async () => {
    const { server } = polling(() => new Response('', { status: 502 }), [() => job('failed', 30, { error: 'the job failed' })]);
    await expect(server.watch('j1')).rejects.toMatchObject({ code: 'JOB_FAILED', message: 'the job failed' });
  });

  it('keeps polling through transient errors, gives up after too many, and stops at once on a 404', async () => {
    const flaky = polling(() => new Response('', { status: 502 }), [() => new Response('', { status: 503 }), () => job('done', 100)]);
    await expect(flaky.server.watch('j1')).resolves.toMatchObject({ status: 'done' });

    const down = polling(() => new Response('', { status: 502 }), [1, 2, 3].map(() => () => new Response('', { status: 503 })));
    await expect(down.server.watch('j1')).rejects.toMatchObject({ status: 503 });
    expect(down.request).toHaveBeenCalledTimes(4);

    const gone = polling(() => new Response('', { status: 502 }), [() => new Response('"job not found"', { status: 404 })]);
    await expect(gone.server.watch('j1')).rejects.toMatchObject({ status: 404 });
    expect(gone.request).toHaveBeenCalledTimes(2);
  });

  it('stops polling when the signal aborts during the wait', async () => {
    const controller = new AbortController();
    const { server, request, clock } = polling(() => new Response('', { status: 502 }), [() => job('running', 10), () => job('running', 20)]);
    clock.sleep.mockImplementationOnce(async () => { controller.abort(abortError('stopped')); throw controller.signal.reason; });

    await expect(server.watch('j1', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError', message: 'stopped' });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
