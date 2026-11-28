import { toNoteResponse } from '@lib/noteResponse';
import { toAccountResponse } from '@lib/accountResponse';
import { ACCOUNT_ROLES } from '@lib/roles';
import { fakeAccountDoc, fakeNoteDoc, NOW, oid } from '../support/fakes';

describe('toNoteResponse', () => {
    it('keeps only the public fields and stringifies the id', () => {
        const doc = { ...fakeNoteDoc(), accountId: oid('secret'), __v: 3 } as any;
        const out = toNoteResponse(doc);
        expect(out).toEqual({ _id: 'b'.repeat(24), title: 'Hello', body: 'World', tags: ['x'], archived: false, createdAt: NOW, updatedAt: NOW });
        expect(out).not.toHaveProperty('accountId');
    });
});

describe('toAccountResponse', () => {
    it('keeps only the public fields and stringifies the id', () => {
        const doc = { ...fakeAccountDoc(), firebaseUid: 'secret', lastSeenIp: '1.1.1.1' } as any;
        const out = toAccountResponse(doc);
        expect(out).toEqual({
            _id: 'a'.repeat(24), email: 'ada@example.com', name: 'Ada', photoURL: null,
            role: 'user', settings: { locale: 'en', theme: 'system' }, createdAt: NOW,
        });
        expect(out).not.toHaveProperty('firebaseUid');
        expect(out).not.toHaveProperty('lastSeenIp');
    });
});

describe('ACCOUNT_ROLES', () => {
    it('lists the user and admin roles', () => {
        expect([...ACCOUNT_ROLES]).toEqual(['user', 'admin']);
    });
});
