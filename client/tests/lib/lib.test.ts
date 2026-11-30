import { describe, expect, it } from 'vitest';
import { formatBookingDate, isPastDate, localDate, markConfirmed, normalizeBooking, toPendingBooking, upsertBooking } from '@/lib/booking';
import { isAbortError, isNotAbort, serializeError, signalOf, throwIfAborted } from '@/lib/flowErrors';
import { isTransient } from '@/lib/isTransient';
import { ServerFlowError, isRetriable, serverFlowErrorFrom } from '@/lib/serverFlowError';
import { createSseParser, type SseEvent } from '@/lib/sseParser';
import { NOW, abortError, booking } from '../support/fakePorts';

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

describe('lib/sseParser', () => {
  const parse = (...chunks: string[]) => {
    const events: SseEvent[] = [];
    const parser = createSseParser((e) => events.push(e));
    chunks.forEach((c) => parser.feed(c));
    return { events, parser };
  };

  it('parses id, event and data; a frame ends at the blank line', () => {
    const { events, parser } = parse('id: 1\nevent: progress\ndata: {"progress":50}\n\n');
    expect(events).toEqual([{ id: '1', event: 'progress', data: '{"progress":50}' }]);
    expect(parser.lastEventId()).toBe('1');
  });

  it('ignores comments (heartbeats) and frames without data', () => {
    expect(parse(': connected\n\n', ': ping\n\n', 'event: noop\n\n', 'data: x\n\n').events).toEqual([{ id: null, event: 'message', data: 'x' }]);
  });

  it('joins multi-line data and keeps the last id for later events', () => {
    const { events } = parse('id: 7\ndata: a\ndata: b\n\n', 'data: c\n\n');
    expect(events).toEqual([{ id: '7', event: 'message', data: 'a\nb' }, { id: '7', event: 'message', data: 'c' }]);
  });

  it('handles a chunk boundary anywhere: mid-field, mid-line and between \\r and \\n', () => {
    const whole = 'id: 3\r\nevent: done\r\ndata: {"ok":true}\r\n\r\n';
    for (let cut = 1; cut < whole.length; cut += 1) {
      const { events } = parse(whole.slice(0, cut), whole.slice(cut));
      expect(events, `cut at ${cut}`).toEqual([{ id: '3', event: 'done', data: '{"ok":true}' }]);
    }
    expect(parse(...whole.split('')).events).toHaveLength(1);
  });

  it('accepts fields without a space after the colon and ignores unknown fields', () => {
    expect(parse('retry: 3000\nfoo\ndata:x\nid:9\n\n').events).toEqual([{ id: '9', event: 'message', data: 'x' }]);
  });

  it('does not emit an unfinished frame', () => {
    expect(parse('id: 1\ndata: half').events).toEqual([]);
  });
});

describe('lib/booking', () => {
  it('compares calendar dates against the local day', () => {
    expect(localDate(NOW)).toBe('2030-01-10');
    expect(isPastDate('2030-01-09', NOW)).toBe(true);
    expect(isPastDate('2030-01-10', NOW)).toBe(false);
    expect(isPastDate('2030-02-01', NOW)).toBe(false);
  });

  it('normalises a draft: trims the note, drops an empty one', () => {
    expect(normalizeBooking({ date: '2030-01-15', guests: 2, note: '  hi  ' })).toEqual({ date: '2030-01-15', guests: 2, note: 'hi' });
    expect(normalizeBooking({ date: '2030-01-15', guests: 2, note: '   ' })).toEqual({ date: '2030-01-15', guests: 2 });
    expect(toPendingBooking('k1', { date: '2030-01-15', guests: 2 })).toEqual({ tempId: 'k1', date: '2030-01-15', guests: 2, note: null });
  });

  it('upserts into the cached list in date order without duplicates, and never mutates it', () => {
    const list = [booking({ _id: 'a', date: '2030-01-20' })];
    const next = upsertBooking(list, booking({ _id: 'b', date: '2030-01-12' }));
    expect(next.map((b) => b._id)).toEqual(['b', 'a']);
    expect(upsertBooking(next, booking({ _id: 'a', date: '2030-01-20', guests: 9 })).map((b) => [b._id, b.guests])).toEqual([['b', 2], ['a', 9]]);
    expect(upsertBooking(undefined, booking())).toHaveLength(1);
    expect(list).toHaveLength(1);
  });

  it('marks one booking confirmed', () => {
    expect(markConfirmed([booking({ _id: 'a' }), booking({ _id: 'b' })], 'b').map((b) => b.status)).toEqual(['held', 'confirmed']);
    expect(markConfirmed(undefined, 'b')).toEqual([]);
  });

  it('formats a calendar date for a locale, and leaves junk alone', () => {
    expect(formatBookingDate('2030-01-15', 'en')).toBe('Jan 15, 2030');
    expect(formatBookingDate('2030-01-15', 'he')).toContain('2030');
    expect(formatBookingDate('soon', 'en')).toBe('soon');
  });
});
