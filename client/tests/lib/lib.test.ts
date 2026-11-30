import { describe, expect, it } from 'vitest';
import { isAbortError, isNotAbort, serializeError, signalOf, throwIfAborted } from '@/lib/flowErrors';
import { isTransient } from '@/lib/isTransient';
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH, normalizeNote, parseTags, pendingAsNote, toPendingNote } from '@/lib/note';
import { ServerFlowError, isRetriable, serverFlowErrorFrom } from '@/lib/serverFlowError';
import { abortError } from '../support/fakePorts';

describe('lib/serverFlowError', () => {
  it('reads code and message from a JSON error body', () => {
    const error = serverFlowErrorFrom(422, { result: 'key reused', code: 'EIDEMPOTENCY_CONFLICT', success: false });
    expect(error).toBeInstanceOf(ServerFlowError);
    expect(error).toMatchObject({ name: 'ServerFlowError', status: 422, code: 'EIDEMPOTENCY_CONFLICT', message: 'key reused', retriable: false });
  });

  it('uses a text body as the message and HTTP_<status> as the code', () => {
    expect(serverFlowErrorFrom(400, 'guests: too small')).toMatchObject({ status: 400, code: 'HTTP_400', message: 'guests: too small', retriable: false });
    expect(serverFlowErrorFrom(503, null, 'Service Unavailable')).toMatchObject({ code: 'HTTP_503', message: 'Service Unavailable', retriable: true });
    expect(serverFlowErrorFrom(500, null).message).toBe('request failed with status 500');
  });

  it('marks network errors, 408, 429, 5xx and "in progress" as retriable; other 4xx not', () => {
    expect([0, 408, 425, 429, 500, 502, 503].every((s) => isRetriable(s))).toBe(true);
    expect([400, 401, 403, 404, 409, 422].some((s) => isRetriable(s))).toBe(false);
    expect(isRetriable(409, 'EIDEMPOTENCY_IN_PROGRESS')).toBe(true);
  });
});

describe('lib/isTransient', () => {
  it('retries a retriable ServerFlowError and a withTimeout timeout', () => {
    expect(isTransient(new ServerFlowError({ status: 503, code: 'HTTP_503', message: 'x', retriable: true }))).toBe(true);
    expect(isTransient(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }))).toBe(true);
  });

  it('never retries a client error, an unknown error or an abort', () => {
    expect(isTransient(new ServerFlowError({ status: 400, code: 'HTTP_400', message: 'x', retriable: false }))).toBe(false);
    expect(isTransient(new Error('boom'))).toBe(false);
    expect(isTransient(Object.assign(abortError(), { retriable: true }))).toBe(false);
    expect(isTransient(null)).toBe(false);
  });
});

describe('lib/flowErrors', () => {
  it('recognises an abort by name or code', () => {
    expect(isAbortError(abortError())).toBe(true);
    expect(isAbortError({ code: 'ABORT_ERR' })).toBe(true);
    expect(isNotAbort(abortError())).toBe(false);
    expect(isNotAbort(new Error('x'))).toBe(true);
    expect(isNotAbort(undefined)).toBe(true);
  });

  it('serializes errors for the store, zod issues included', () => {
    expect(serializeError(undefined)).toBeNull();
    expect(serializeError(new ServerFlowError({ status: 500, code: 'HTTP_500', message: 'down', retriable: true }))).toEqual({ name: 'ServerFlowError', message: 'down', code: 'HTTP_500' });
    expect(serializeError({ issues: [{ path: ['guests'], message: 'Expected number' }, { path: [], message: 'Required' }] }))
      .toEqual({ name: 'ValidationError', message: 'guests: Expected number; detail: Required', code: 'INVALID_DETAIL' });
    expect(serializeError('plain')).toEqual({ name: 'Error', message: 'plain', code: null });
  });

  it('signalOf reads ctx.signal', () => {
    const { signal } = new AbortController();
    expect(signalOf({ signal })).toBe(signal);
    expect(signalOf(undefined)).toBeUndefined();
  });

  it('throwIfAborted throws the signal reason, and nothing for a live or missing signal', () => {
    const controller = new AbortController();
    expect(() => throwIfAborted(controller.signal)).not.toThrow();
    expect(() => throwIfAborted(undefined)).not.toThrow();
    controller.abort(abortError('gone'));
    expect(() => throwIfAborted(controller.signal)).toThrow('gone');
  });
});

describe('lib/note', () => {
  it('parses a comma-separated tag field: trimmed, no blanks, no duplicates, order kept', () => {
    expect(parseTags(' home, weekly ,, home,')).toEqual(['home', 'weekly']);
    expect(parseTags('')).toEqual([]);
  });

  it('normalises a draft: trims the title, tidies the tags, keeps the id only when there is one', () => {
    expect(normalizeNote({ title: '  hi  ', body: ' kept as is ', tags: ['a', ' a ', '', 'b'] })).toEqual({ title: 'hi', body: ' kept as is ', tags: ['a', 'b'] });
    expect(normalizeNote({ id: 'n1', title: 'hi', body: '', tags: [] })).toEqual({ id: 'n1', title: 'hi', body: '', tags: [] });
    expect('id' in normalizeNote({ id: '', title: 'hi', body: '', tags: [] })).toBe(false);
  });

  it('describes a save in flight, and renders a pending create as a card-shaped note', () => {
    expect(toPendingNote('k1', { title: 'hi', body: 'b', tags: ['a'] })).toEqual({ tempId: 'k1', id: null, title: 'hi', tags: ['a'] });
    expect(toPendingNote('k2', { id: 'n1', title: 'hi', body: '', tags: [] }).id).toBe('n1');
    expect(pendingAsNote({ tempId: 'k1', id: null, title: 'hi', tags: ['a'] })).toMatchObject({ _id: 'k1', title: 'hi', tags: ['a'], body: '', archived: false });
  });

  it('mirrors the server limits', () => {
    expect([MAX_TITLE_LENGTH, MAX_BODY_LENGTH]).toEqual([200, 20000]);
  });
});
