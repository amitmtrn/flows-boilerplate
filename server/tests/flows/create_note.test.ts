/**
 * note/create_note end to end with fake ports: validation through the `input` schema, the 201
 * envelope shaped by `output`, and idempotency (replay, conflict, per-account keys).
 */
import { Flows } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import { getHoaMeta } from '@codeinkit/flows-hoa';
import createNote, { input, output, triggers } from '../../src/flows/note/create_note';
import { ACCOUNT_ID, asModels, fakeAccountDoc, fakeNoteModel, fakePorts, fakeReq, flush, oid } from '../support/fakes';

const VALID = { title: '  Groceries ', body: 'Oat milk', tags: [' home ', '', 'weekly'] };

function build(accountId = ACCOUNT_ID, idempotency?: unknown) {
    const { Note, saved, failNextSave, holdNextSave } = fakeNoteModel();
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(fakeAccountDoc({ _id: oid(accountId) })) };
    const ports = fakePorts({ models: asModels({ Account, Note }), ...(idempotency ? { idempotency } : {}) });
    const flows = new Flows({ ports });
    flows.register('note/create_note', createNote as Action[]);
    const post = (body: unknown, key?: string) => flows.execute(
        'note/create_note',
        { params: {}, query: {}, headers: { authorization: 'Bearer t', ...(key ? { 'idempotency-key': key } : {}) } },
        { req: fakeReq(body) },
    ) as Promise<any>;
    return { flows, ports, saved, post, failNextSave, holdNextSave };
}

describe('note/create_note', () => {
    it('declares POST /api/notes', () => {
        expect(triggers).toEqual([{ type: 'http', method: 'POST', path: 'notes' }]);
    });

    it('creates the note and answers 201 in the shape of `output`', async () => {
        const { post, saved } = build();
        const out = await post(VALID);

        expect(out.status).toBe(201);
        expect(out.response.success).toBe(true);
        expect(output.safeParse(out.response.result).success).toBe(true);
        expect(out.response.result).toMatchObject({ title: 'Groceries', body: 'Oat milk', tags: ['home', 'weekly'], archived: false });
        expect(Object.keys(out.response.result).sort()).toEqual(['_id', 'archived', 'body', 'createdAt', 'tags', 'title', 'updatedAt']);
        expect(saved).toHaveLength(1);
        expect(String(saved[0]!.accountId)).toBe(ACCOUNT_ID);
    });

    it('defaults the body to an empty string and the tags to none', async () => {
        const { post, saved } = build();
        await post({ title: 'Only a title' });
        expect(saved[0]).toMatchObject({ title: 'Only a title', body: '', tags: [] });
    });

    it.each([
        ['a missing title', {}, /title/],
        ['a blank title', { title: '   ' }, /title: is required/],
        ['a title that is too long', { title: 'x'.repeat(201) }, /title: must be at most 200 characters/],
        ['a body that is not a string', { title: 't', body: 5 }, /body/],
        ['a body that is too long', { title: 't', body: 'x'.repeat(20001) }, /body: must be at most 20000 characters/],
        ['tags that are not strings', { title: 't', tags: ['a', 1] }, /tags/],
        ['no body at all', undefined, /./],
    ])('answers 400 for %s and writes nothing', async (_name, body, message) => {
        const { post, saved } = build();
        await expect(post(body)).rejects.toMatchObject({ status: 400, description: expect.stringMatching(message) });
        expect(saved).toHaveLength(0);
    });

    it('answers 401 without a token, before validation', async () => {
        const { flows, saved } = build();
        await expect(flows.execute('note/create_note', { headers: {} }, { req: fakeReq({}) })).rejects.toMatchObject({ status: 401 });
        expect(saved).toHaveLength(0);
    });

    it('the `input` schema is the validation', () => {
        expect(input.safeParse(VALID).success).toBe(true);
        expect(input.safeParse({ ...VALID, tags: 'home' }).success).toBe(false);
    });
});

describe('note/create_note idempotency', () => {
    it('wraps the write as withIdempotencyResponse(withIdempotency(createNote))', () => {
        const step = (createNote as Action[])[5]!;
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
        await post({ title: 'a', body: 'b' }, 'key-1');
        await post({ body: 'b', title: 'a' }, 'key-1');
        expect(saved).toHaveLength(1);
    });

    it('answers 422 with the conflict code when the key is reused with another body', async () => {
        const { post, saved } = build();
        await post(VALID, 'key-1');

        const error = await post({ ...VALID, title: 'Another' }, 'key-1').catch((e) => e);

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
        expect(ports.idempotency.delete).toHaveBeenCalledWith(`note/create_note:${ACCOUNT_ID}:key-1`);
        await expect(post(VALID, 'key-1')).resolves.toMatchObject({ status: 201 });
        expect(saved).toHaveLength(1);
    });

    it('keeps keys of different accounts apart, and stores no request headers', async () => {
        const a = build('a'.repeat(24));
        const b = build('c'.repeat(24), a.ports.idempotency);
        const headers = { authorization: 'Bearer secret-token', 'idempotency-key': 'same' };

        await a.flows.execute('note/create_note', { headers }, { req: fakeReq(VALID) });
        await b.flows.execute('note/create_note', { headers }, { req: fakeReq(VALID) });

        expect(a.saved).toHaveLength(1);
        expect(b.saved).toHaveLength(1);
        const record = await a.ports.idempotency.get(`note/create_note:${'a'.repeat(24)}:same`);
        expect(record?.state).toBe('done');
        expect(JSON.stringify(record)).not.toContain('secret-token');
        expect(Object.keys(record!.result as object)).toEqual(['note']);
    });
});
