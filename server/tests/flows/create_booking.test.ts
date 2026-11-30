/**
 * booking/create_booking end to end with fake ports: validation through the `input` schema,
 * the 201 envelope, and idempotency (replay, conflict, per-account keys).
 */
import { Flows } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import { getHoaMeta } from '@codeinkit/flows-hoa';
import createBooking, { input, output, triggers } from '../../src/flows/booking/create_booking';
import { ACCOUNT_ID, asModels, fakeAccountDoc, fakeBookingModel, fakePorts, fakeReq, flush, oid } from '../support/fakes';

const VALID = { date: '2030-01-15', guests: 2, note: '  window seat ' };

function build(accountId = ACCOUNT_ID, idempotency?: unknown) {
    const { Booking, saved, failNextSave, holdNextSave } = fakeBookingModel();
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(fakeAccountDoc({ _id: oid(accountId) })) };
    const ports = fakePorts({ models: asModels({ Account, Note: {}, Booking }), ...(idempotency ? { idempotency } : {}) });
    const flows = new Flows({ ports });
    flows.register('booking/create_booking', createBooking as Action[]);
    const post = (body: unknown, key?: string) => flows.execute(
        'booking/create_booking',
        { params: {}, query: {}, headers: { authorization: 'Bearer t', ...(key ? { 'idempotency-key': key } : {}) } },
        { req: fakeReq(body) },
    ) as Promise<any>;
    return { flows, ports, saved, post, failNextSave, holdNextSave };
}

describe('booking/create_booking', () => {
    it('declares POST /api/bookings', () => {
        expect(triggers).toEqual([{ type: 'http', method: 'POST', path: 'bookings' }]);
    });

    it('creates a held booking and answers 201 in the shape of `output`', async () => {
        const { post, saved } = build();
        const out = await post(VALID);

        expect(out.status).toBe(201);
        expect(out.response.success).toBe(true);
        expect(output.safeParse(out.response.result).success).toBe(true);
        expect(out.response.result).toMatchObject({ date: '2030-01-15', guests: 2, note: 'window seat', status: 'held' });
        expect(saved).toHaveLength(1);
        expect(String(saved[0]!.accountId)).toBe(ACCOUNT_ID);
    });

    it.each([
        ['a missing date', { guests: 2 }, /date/],
        ['a malformed date', { date: '15/01/2030', guests: 2 }, /YYYY-MM-DD/],
        ['zero guests', { date: '2030-01-15', guests: 0 }, /guests/],
        ['too many guests', { date: '2030-01-15', guests: 21 }, /guests/],
        ['a non-integer guest count', { date: '2030-01-15', guests: 1.5 }, /guests/],
        ['a note that is too long', { date: '2030-01-15', guests: 2, note: 'x'.repeat(501) }, /note/],
    ])('answers 400 for %s and writes nothing', async (_name, body, message) => {
        const { post, saved } = build();
        await expect(post(body)).rejects.toMatchObject({ status: 400, description: expect.stringMatching(message) });
        expect(saved).toHaveLength(0);
    });

    it('answers 401 without a token, before validation', async () => {
        const { flows, saved } = build();
        await expect(flows.execute('booking/create_booking', { headers: {} }, { req: fakeReq({}) })).rejects.toMatchObject({ status: 401 });
        expect(saved).toHaveLength(0);
    });

    it('the `input` schema is the validation', () => {
        expect(input.safeParse(VALID).success).toBe(true);
        expect(input.safeParse({ ...VALID, guests: '2' }).success).toBe(false);
    });
});

describe('booking/create_booking idempotency', () => {
    it('wraps the write as withIdempotencyResponse(withIdempotency(createBooking))', () => {
        const step = (createBooking as Action[])[5]!;
        expect(getHoaMeta(step)?.wrapper).toBe('withIdempotencyResponse');
        expect(getHoaMeta(getHoaMeta(step)!.inner[0])?.wrapper).toBe('withIdempotency');
    });

    it('replays the stored result for the same key and the same body', async () => {
        const { post, saved } = build();
        const first = await post(VALID, 'key-1');
        const second = await post(VALID, 'key-1');

        expect(saved).toHaveLength(1);
        expect(second.status).toBe(201);
        expect(second.response.result).toEqual(first.response.result);
    });

    it('treats key order in the body as the same request', async () => {
        const { post, saved } = build();
        await post({ date: '2030-01-15', guests: 2 }, 'key-1');
        await post({ guests: 2, date: '2030-01-15' }, 'key-1');
        expect(saved).toHaveLength(1);
    });

    it('answers 422 with the conflict code when the key is reused with another body', async () => {
        const { post, saved } = build();
        await post(VALID, 'key-1');

        const error = await post({ ...VALID, guests: 5 }, 'key-1').catch((e) => e);

        expect(error).toMatchObject({ name: 'HttpError', status: 422 });
        expect(error.response).toEqual({
            result: 'This Idempotency-Key was already used with a different request.', code: 'EIDEMPOTENCY_CONFLICT', success: false,
        });
        // The HOA's `message` holds the scope and the key: it never reaches the client.
        expect(JSON.stringify(error.response)).not.toContain('key-1');
        expect(saved).toHaveLength(1);
    });

    it('answers 409 while the first request with that key is still running', async () => {
        const { post, saved, holdNextSave } = build();
        const release = holdNextSave();

        const first = post(VALID, 'key-1');
        await flush();
        const error = await post(VALID, 'key-1').catch((e) => e);
        expect(error).toMatchObject({ status: 409 });
        expect(error.response.code).toBe('EIDEMPOTENCY_IN_PROGRESS');

        release();
        await expect(first).resolves.toMatchObject({ status: 201 });
        expect(saved).toHaveLength(1);
    });

    it('writes every time when no key is sent', async () => {
        const { post, saved } = build();
        await post(VALID);
        await post(VALID);
        expect(saved).toHaveLength(2);
    });

    it('keeps the key claimed when the result cannot be stored: a repeat answers 409, never a second write', async () => {
        const { post, saved, ports } = build();
        ports.idempotency.set.mockRejectedValueOnce(new Error('store down'));

        await expect(post(VALID, 'key-1')).rejects.toThrow('store down');
        await expect(post(VALID, 'key-1')).rejects.toMatchObject({ status: 409 });
        expect(saved).toHaveLength(1);
    });

    it('releases the key when the write itself fails, so a retry with the same key runs', async () => {
        const { post, saved, ports, failNextSave } = build();
        failNextSave(new Error('mongo down'));

        await expect(post(VALID, 'key-1')).rejects.toThrow('mongo down');
        expect(ports.idempotency.delete).toHaveBeenCalledWith(`booking/create_booking:${ACCOUNT_ID}:key-1`);
        await expect(post(VALID, 'key-1')).resolves.toMatchObject({ status: 201 });
        expect(saved).toHaveLength(1);
    });

    it('keeps keys of different accounts apart, and stores no request headers', async () => {
        const a = build('a'.repeat(24));
        const b = build('c'.repeat(24), a.ports.idempotency);
        const headers = { authorization: 'Bearer secret-token', 'idempotency-key': 'same' };

        await a.flows.execute('booking/create_booking', { headers }, { req: fakeReq(VALID) });
        await b.flows.execute('booking/create_booking', { headers }, { req: fakeReq(VALID) });

        expect(a.saved).toHaveLength(1);
        expect(b.saved).toHaveLength(1);
        const record = await a.ports.idempotency.get(`booking/create_booking:${'a'.repeat(24)}:same`);
        expect(record?.state).toBe('done');
        expect(JSON.stringify(record)).not.toContain('secret-token');
        expect(Object.keys(record!.result as object)).toEqual(['booking']);
    });
});
