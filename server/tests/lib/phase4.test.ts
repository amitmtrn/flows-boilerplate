import { z } from 'zod';
import { toBookingResponse } from '@lib/booking';
import { IdempotencyConflictError, IdempotencyInProgressError, IdempotencyKeyRequiredError } from '@codeinkit/flows-hoa';
import { accountIdempotencyKey, idempotencyHttpError } from '@lib/idempotency';
import { isTerminalJobStatus, toJobResponse } from '@lib/job';
import { formatSseComment, formatSseEvent, parseLastEventId } from '@lib/sse';
import { parseInput, shapeOutput } from '@lib/validate';
import { fakeBookingDoc } from '../support/fakes';

describe('lib/sse', () => {
    it('formats an event frame with id, event and data, ending with a blank line', () => {
        expect(formatSseEvent({ id: 3, type: 'progress', data: { progress: 50 } })).toBe('id: 3\nevent: progress\ndata: {"progress":50}\n\n');
        expect(formatSseEvent({ data: null })).toBe('data: null\n\n');
    });

    it('formats a comment frame on one line', () => {
        expect(formatSseComment('ping')).toBe(': ping\n\n');
        expect(formatSseComment('a\nb')).toBe(': a b\n\n');
    });

    it('parses Last-Event-ID leniently', () => {
        expect(parseLastEventId('7')).toBe(7);
        expect(parseLastEventId(['4', '9'])).toBe(4);
        for (const bad of [undefined, null, '', 'abc', '-2', '0']) expect(parseLastEventId(bad)).toBe(0);
    });
});

describe('lib/validate', () => {
    const schema = z.object({ guests: z.number().int().min(1), date: z.string() });

    it('returns the parsed value', () => {
        expect(parseInput(schema, { guests: 2, date: 'x', extra: true })).toEqual({ guests: 2, date: 'x' });
    });

    it('throws a 400 HttpError naming the failing paths', () => {
        expect(() => parseInput(schema, { guests: 0 })).toThrow(expect.objectContaining({ status: 400, description: expect.stringMatching(/guests: .*; date: /) }));
        expect(() => parseInput(schema, undefined)).toThrow(expect.objectContaining({ status: 400 }));
    });

    it('shapeOutput drops unknown keys and throws a plain Error (500) on a mismatch', () => {
        expect(shapeOutput(schema, { guests: 1, date: 'd', secret: 1 })).toEqual({ guests: 1, date: 'd' });
        const error = (() => { try { shapeOutput(schema, {}); } catch (e) { return e as any; } })();
        expect(error.message).toContain('output schema');
        expect(error.status).toBeUndefined();
    });
});

describe('lib/idempotency', () => {
    it('answers with the error\'s own status and description, in a JSON body that carries the code', () => {
        const conflict = new IdempotencyConflictError('booking/create_booking', 'acc:key-1');
        const error = idempotencyHttpError(conflict);
        expect(error).toMatchObject({ name: 'HttpError', status: 422, response: { result: conflict.description, code: 'EIDEMPOTENCY_CONFLICT', success: false } });
        expect(JSON.stringify(error.response)).not.toContain('key-1');
        expect(idempotencyHttpError(new IdempotencyInProgressError('s', 'k')).status).toBe(409);
        expect(idempotencyHttpError(new IdempotencyKeyRequiredError('s')).status).toBe(400);
    });

    it('namespaces the key by account; no key or no account means no idempotency', () => {
        expect(accountIdempotencyKey({ account: { _id: 'a1' }, headers: { 'idempotency-key': ' k ' } })).toBe('a1:k');
        expect(accountIdempotencyKey({ account: { _id: 'a1' }, headers: { 'idempotency-key': ['k', 'z'] } })).toBe('a1:k');
        expect(accountIdempotencyKey({ account: { _id: 'a1' }, headers: {} })).toBeUndefined();
        expect(accountIdempotencyKey({ headers: { 'idempotency-key': 'k' } })).toBeUndefined();
    });
});

describe('lib/booking and lib/job projections', () => {
    it('projects a booking with ISO timestamps and a null note', () => {
        expect(toBookingResponse(fakeBookingDoc() as any)).toEqual({
            _id: 'b'.repeat(24), date: '2030-01-15', guests: 2, note: null, status: 'held',
            createdAt: '2024-01-02T03:04:05.000Z', updatedAt: '2024-01-02T03:04:05.000Z',
        });
    });

    it('projects a job without payload, owner or event log', () => {
        const job = { id: 'j', type: 't', accountId: 'a', status: 'running', progress: 5, payload: { x: 1 }, events: [{ id: 1 }, { id: 2 }], createdAt: 0, updatedAt: 0 } as any;
        expect(toJobResponse(job)).toEqual({ id: 'j', type: 't', status: 'running', progress: 5, result: null, error: null, lastEventId: 2 });
        expect(toJobResponse({ ...job, events: [] }).lastEventId).toBe(0);
        expect(['queued', 'running', 'done', 'failed'].map((s) => isTerminalJobStatus(s as any))).toEqual([false, false, true, true]);
    });
});
