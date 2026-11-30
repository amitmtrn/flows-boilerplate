/** note/update_note with fake ports: one `input` (route id + body), the whitelist, the `output` shape. */
import { Flows } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import updateNote, { input, output, triggers } from '../../src/flows/note/update_note';
import { ACCOUNT_ID, asModels, fakeAccountDoc, fakeNoteDoc, fakeNoteModel, fakePorts, fakeReq, oid } from '../support/fakes';

const NOTE_ID = 'b'.repeat(24);

function build(found: boolean = true) {
    const { Note } = fakeNoteModel();
    const doc = fakeNoteDoc({ _id: oid(NOTE_ID) }) as any;
    doc.set = jest.fn((updates: object) => Object.assign(doc, updates));
    doc.save = jest.fn(async () => doc);
    Note.findOne.mockResolvedValue(found ? doc : null);
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(fakeAccountDoc({ _id: oid(ACCOUNT_ID) })) };
    const flows = new Flows({ ports: fakePorts({ models: asModels({ Account, Note }) }) });
    flows.register('note/update_note', updateNote as Action[]);
    const put = (body: unknown, id = NOTE_ID) => flows.execute(
        'note/update_note', { params: { id }, query: {}, headers: { authorization: 'Bearer t' } }, { req: fakeReq(body) },
    ) as Promise<any>;
    return { put, doc, Note };
}

describe('note/update_note', () => {
    it('declares PUT /api/notes/:id', () => {
        expect(triggers).toEqual([{ type: 'http', method: 'PUT', path: 'notes/:id' }]);
    });

    it('applies only the whitelisted fields and answers in the shape of `output`', async () => {
        const { put, doc } = build();
        const out = await put({ title: '  New title ', tags: [' a ', ''], archived: true, accountId: 'someone-else' });

        expect(doc.set).toHaveBeenCalledWith({ title: 'New title', tags: ['a'], archived: true });
        expect(doc.save).toHaveBeenCalledTimes(1);
        expect(out.status).toBeUndefined();
        expect(output.safeParse(out.response.result).success).toBe(true);
        expect(out.response.result).toMatchObject({ _id: NOTE_ID, title: 'New title', tags: ['a'], archived: true });
    });

    it.each([
        ['an empty body', {}, /no updatable fields provided/],
        ['only unknown fields', { accountId: 'x' }, /no updatable fields provided/],
        ['a blank title', { title: ' ' }, /title: must be a non-empty string/],
        ['a body that is too long', { body: 'x'.repeat(20001) }, /body: must be at most 20000 characters/],
        ['archived that is not a boolean', { archived: 'yes' }, /archived/],
    ])('answers 400 for %s and saves nothing', async (_name, body, message) => {
        const { put, doc } = build();
        await expect(put(body)).rejects.toMatchObject({ status: 400, description: expect.stringMatching(message) });
        expect(doc.save).not.toHaveBeenCalled();
    });

    it('answers 404 for a note of another account, and 400 for an invalid id', async () => {
        await expect(build(false).put({ title: 'x' })).rejects.toMatchObject({ status: 404 });
        await expect(build().put({ title: 'x' }, 'nope')).rejects.toMatchObject({ status: 400 });
    });

    it('`input` is one object: the route id plus the body', () => {
        expect(input.safeParse({ id: NOTE_ID, archived: false }).success).toBe(true);
        expect(input.safeParse({ id: NOTE_ID }).success).toBe(false);
        expect(input.safeParse({ title: 'x' }).success).toBe(false);
    });
});
