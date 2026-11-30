import { z } from 'zod';
import { IdempotencyConflictError, IdempotencyInProgressError, IdempotencyKeyRequiredError } from '@codeinkit/flows-hoa';
import { accountIdempotencyKey, idempotencyHttpError } from '@lib/idempotency';
import { parseInput, shapeOutput } from '@lib/validate';

describe('lib/validate', () => {
    const schema = z.object({ count: z.number().int().min(1), name: z.string() });

    it('returns the parsed value', () => {
        expect(parseInput(schema, { count: 2, name: 'x', extra: true })).toEqual({ count: 2, name: 'x' });
    });

    it('throws a 400 HttpError naming the failing paths', () => {
        expect(() => parseInput(schema, { count: 0 })).toThrow(expect.objectContaining({ status: 400, description: expect.stringMatching(/count: .*; name: /) }));
        expect(() => parseInput(schema, undefined)).toThrow(expect.objectContaining({ status: 400 }));
    });

    it('shapeOutput drops unknown keys and throws a plain Error (500) on a mismatch', () => {
        expect(shapeOutput(schema, { count: 1, name: 'd', secret: 1 })).toEqual({ count: 1, name: 'd' });
        const error = (() => { try { shapeOutput(schema, {}); } catch (e) { return e as any; } })();
        expect(error.message).toContain('output schema');
        expect(error.status).toBeUndefined();
    });
});

describe('lib/idempotency', () => {
    it('answers with the error\'s own status and description, in a JSON body that carries the code', () => {
        const conflict = new IdempotencyConflictError('note/create_note', 'acc:key-1');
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
