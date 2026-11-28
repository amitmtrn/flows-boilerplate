import { loadOwnedNote } from '@actions/note/loadOwnedNote';
import type { State } from '@type/common';
import { asModels, fakeAccountDoc, fakeNoteDoc, oid } from '../support/fakes';

const ID = 'c'.repeat(24);

function setup(found: unknown, valid = true) {
    const account = fakeAccountDoc({ _id: oid('d'.repeat(24)) });
    const findOne = jest.fn().mockResolvedValue(found);
    const isValidObjectId = jest.fn(() => valid);
    const state: State = { account };
    const models = asModels({ Note: { findOne, base: { isValidObjectId } } });
    return { account, findOne, isValidObjectId, state, unsafe: { models, state } };
}

describe('loadOwnedNote', () => {
    it.each([[undefined], ['not-an-id']])('answers 400 for an invalid id (%s)', async (id) => {
        const { unsafe, findOne } = setup(null, false);
        await expect(loadOwnedNote({ params: id ? { id } : {} }, unsafe)).rejects.toMatchObject({ status: 400 });
        expect(findOne).not.toHaveBeenCalled();
    });

    it('answers 404 when the note does not exist or belongs to someone else', async () => {
        const { unsafe, state } = setup(null);
        await expect(loadOwnedNote({ params: { id: ID } }, unsafe)).rejects.toMatchObject({ status: 404 });
        expect(state.note).toBeUndefined();
    });

    it('scopes the query by the signed-in account id', async () => {
        const { unsafe, findOne, account } = setup(null);
        await loadOwnedNote({ params: { id: ID } }, unsafe).catch(() => undefined);
        expect(findOne).toHaveBeenCalledWith({ _id: ID, accountId: account._id });
    });

    it('writes state.note and returns the projection', async () => {
        const note = fakeNoteDoc();
        const { unsafe, state } = setup(note);
        const out = await loadOwnedNote({ params: { id: ID } }, unsafe);

        expect(state.note).toBe(note);
        expect(out.note).toMatchObject({ _id: 'b'.repeat(24), title: 'Hello', body: 'World', tags: ['x'], archived: false });
        expect(out.params).toEqual({ id: ID });
    });
});
