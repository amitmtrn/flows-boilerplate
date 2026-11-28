import { getUser } from '@actions/account/getUser';
import type { State } from '@type/common';
import { asModels, fakeAccountDoc, fakeClock, NOW } from '../support/fakes';

const firebaseUser = { uid: 'u1', email: 'a@b.c', name: 'Ada', picture: 'p.png', emailVerified: true, signInProvider: 'google.com' };

function setup() {
    const doc = fakeAccountDoc();
    const findOneAndUpdate = jest.fn().mockResolvedValue(doc);
    const clock = fakeClock();
    const state: State = {};
    return { doc, findOneAndUpdate, clock, state, unsafe: { models: asModels({ Account: { findOneAndUpdate } }), clock, state } };
}

describe('getUser', () => {
    it('answers 401 when firebaseUser is missing', async () => {
        const { unsafe, findOneAndUpdate } = setup();
        await expect(getUser({}, unsafe)).rejects.toMatchObject({ status: 401 });
        expect(findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('upserts the account by firebase uid with the clock time and request ip', async () => {
        const { unsafe, findOneAndUpdate, clock } = setup();
        await getUser({ firebaseUser, headers: { ip: '9.9.9.9' } }, unsafe);

        expect(clock.date).toHaveBeenCalledTimes(1);
        const [filter, update, options] = findOneAndUpdate.mock.calls[0];
        expect(filter).toEqual({ firebaseUid: 'u1' });
        expect(update.$set).toEqual({ lastSeenAt: NOW, lastSeenIp: '9.9.9.9' });
        expect(update.$setOnInsert).toMatchObject({ firebaseUid: 'u1', email: 'a@b.c', photoURL: 'p.png', role: 'user' });
        expect(options).toMatchObject({ new: true, upsert: true });
    });

    it('stores null as the ip when none was resolved', async () => {
        const { unsafe, findOneAndUpdate } = setup();
        await getUser({ firebaseUser }, unsafe);
        expect(findOneAndUpdate.mock.calls[0][1].$set.lastSeenIp).toBeNull();
    });

    it('writes the document to state.account and returns only the projection', async () => {
        const { unsafe, state, doc } = setup();
        const out = await getUser({ firebaseUser }, unsafe);

        expect(state.account).toBe(doc);
        expect(out.account).toEqual({
            _id: 'a'.repeat(24), email: 'ada@example.com', name: 'Ada', photoURL: null,
            role: 'user', settings: { locale: 'en', theme: 'system' }, createdAt: NOW,
        });
        expect(out.account).not.toBe(doc);
        expect(JSON.parse(JSON.stringify(out))).toBeDefined();
    });
});
