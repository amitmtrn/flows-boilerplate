/** account/update_account with fake ports: the whitelist of mutable fields. */
import { Flows } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import updateAccount, { triggers } from '../../src/flows/account/update_account';
import { ACCOUNT_ID, asModels, fakeAccountDoc, fakeNoteModel, fakePorts, fakeReq, oid } from '../support/fakes';

function build() {
    const doc = fakeAccountDoc({ _id: oid(ACCOUNT_ID) }) as any;
    doc.set = jest.fn((updates: Record<string, unknown>) => {
        if (updates.name !== undefined) doc.name = updates.name;
        if (updates['settings.locale'] !== undefined) doc.settings = { ...doc.settings, locale: updates['settings.locale'] };
    });
    doc.save = jest.fn(async () => doc);
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(doc) };
    const flows = new Flows({ ports: fakePorts({ models: asModels({ Account, Note: fakeNoteModel().Note }) }) });
    flows.register('account/update_account', updateAccount as Action[]);
    const patch = (body: unknown) => flows.execute(
        'account/update_account', { params: {}, query: {}, headers: { authorization: 'Bearer t' } }, { req: fakeReq(body) },
    ) as Promise<any>;
    return { patch, doc };
}

describe('account/update_account', () => {
    it('declares PATCH /api/account', () => {
        expect(triggers).toEqual([{ type: 'http', method: 'PATCH', path: 'account' }]);
    });

    it('updates name and settings.locale and answers with the projection', async () => {
        const { patch, doc } = build();
        const out = await patch({ name: '  Grace ', settings: { locale: 'he' } });

        expect(doc.set).toHaveBeenCalledWith({ name: 'Grace', 'settings.locale': 'he' });
        expect(doc.save).toHaveBeenCalledTimes(1);
        expect(out.response).toMatchObject({ success: true, result: { _id: ACCOUNT_ID, name: 'Grace', settings: { locale: 'he' } } });
    });

    it('no longer knows settings.theme: it is dropped next to a real update', async () => {
        const { patch, doc } = build();
        const out = await patch({ settings: { locale: 'he', theme: 'dark' } });

        expect(doc.set).toHaveBeenCalledWith({ 'settings.locale': 'he' });
        expect(out.response.result.settings).toEqual({ locale: 'he' });
    });

    it.each([
        ['only settings.theme', { settings: { theme: 'dark' } }, 'no updatable fields provided'],
        ['an empty body', {}, 'no updatable fields provided'],
        ['an empty name', { name: ' ' }, 'name must be a non-empty string'],
        ['settings that is not an object', { settings: 'he' }, 'settings must be an object'],
        ['a locale that is not a string', { settings: { locale: 5 } }, 'settings.locale must be a string'],
    ])('answers 400 for %s', async (_label, body, message) => {
        const { patch, doc } = build();
        await expect(patch(body)).rejects.toMatchObject({ status: 400, message });
        expect(doc.save).not.toHaveBeenCalled();
    });
});
