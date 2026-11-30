/** The server port with a fake request function: no network, no Firebase, plain Node. */
import { describe, expect, it, vi } from 'vitest';
import { serverRoutes } from '@/infra/contracts.gen';
import { createServerPort, fillPath, type ServerRequestInit } from '@/infra/serverPort';
import { ServerFlowError } from '@/lib/serverFlowError';
import { abortError } from '../support/fakePorts';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ok = (result: unknown, status = 200) => json(status, { result, success: true });

function build(handler: (path: string, init: ServerRequestInit) => Response | Promise<Response>) {
  const request = vi.fn(async (path: string, init: ServerRequestInit) => handler(path, init));
  const server = createServerPort({ request, routes: serverRoutes });
  return { server, request };
}

describe('server.call', () => {
  it('maps the flow id to method + path through the contract and unwraps the envelope', async () => {
    const { server, request } = build(() => ok({ _id: 'n1' }, 201));
    const input = { title: 'Groceries', tags: ['home'] };

    await expect(server.call('note/create_note', { input })).resolves.toEqual({ _id: 'n1' });
    expect(request).toHaveBeenCalledWith('notes', { method: 'POST', headers: {}, signal: undefined, query: undefined, body: input });
  });

  it('sends Idempotency-Key and X-Flow-Trace, and passes the signal on', async () => {
    const { server, request } = build(() => ok({}));
    const { signal } = new AbortController();

    await server.call('note/create_note', { input: { title: 'Groceries' }, idempotencyKey: 'key-1', runId: 'run-9', signal });

    const init = request.mock.calls[0]![1];
    expect(init.headers).toEqual({ 'Idempotency-Key': 'key-1', 'X-Flow-Trace': 'run-9' });
    expect(init.signal).toBe(signal);
  });

  it('fills :params from the input; the rest is the body (writes) or the query (reads)', async () => {
    const { server, request } = build(() => ok({}));

    await server.call('note/update_note', { input: { id: 'n 1/x', title: 'New' } });
    expect(request.mock.calls[0]).toEqual(['notes/n%201%2Fx', expect.objectContaining({ method: 'PUT', body: { title: 'New' }, query: undefined })]);

    await server.call('note/delete_note', { input: { id: 'n1' } as never });
    expect(request.mock.calls[1]).toEqual(['notes/n1', expect.objectContaining({ method: 'DELETE', body: undefined, query: undefined })]);

    await server.call('note/list_notes', { input: { page: 2, archived: true } });
    expect(request.mock.calls[2]).toEqual(['notes', expect.objectContaining({ method: 'GET', query: { page: 2, archived: true }, body: undefined })]);

    expect(fillPath('a/:id/b/:other', { id: 1, other: 'x', keep: true })).toEqual({ path: 'a/1/b/x', rest: { keep: true } });
  });

  it('throws ServerFlowError { status, code, message, retriable } for a non-2xx answer', async () => {
    const conflict = build(() => json(422, { result: 'key reused', code: 'EIDEMPOTENCY_CONFLICT', success: false }));
    const error = await conflict.server.call('note/create_note', { input: { title: 'x' } }).catch((e) => e);
    expect(error).toBeInstanceOf(ServerFlowError);
    expect(error).toMatchObject({ status: 422, code: 'EIDEMPOTENCY_CONFLICT', message: 'key reused', retriable: false });

    const down = build(() => new Response('"Internal server error"', { status: 500 }));
    await expect(down.server.call('note/list_notes', { input: {} })).rejects.toMatchObject({ status: 500, code: 'HTTP_500', message: 'Internal server error', retriable: true });
  });

  it('turns a network failure into a retriable ServerFlowError, but lets an abort through untouched', async () => {
    const offline = build(() => { throw new TypeError('Failed to fetch'); });
    await expect(offline.server.call('note/list_notes', { input: {} })).rejects.toMatchObject({ status: 0, code: 'NETWORK', retriable: true });

    const controller = new AbortController();
    const aborted = build(() => { controller.abort(abortError('left the page')); throw new DOMException('aborted', 'AbortError'); });
    const error = await aborted.server.call('note/list_notes', { input: {}, signal: controller.signal }).catch((e) => e);
    expect(error).toMatchObject({ name: 'AbortError', message: 'left the page' });
    expect(error).not.toBeInstanceOf(ServerFlowError);
  });

  it('does not send anything when the signal is already aborted, or a route parameter is missing, or the flow is unknown', async () => {
    const { server, request } = build(() => ok({}));
    const controller = new AbortController();
    controller.abort(abortError());

    await expect(server.call('note/list_notes', { input: {}, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(server.call('note/update_note', { input: { title: 'x' } as never })).rejects.toMatchObject({ code: 'MISSING_PARAM', retriable: false });
    await expect(server.call('nope/missing' as never, { input: {} as never })).rejects.toMatchObject({ code: 'UNKNOWN_FLOW' });
    expect(request).not.toHaveBeenCalled();
  });
});
