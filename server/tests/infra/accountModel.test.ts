/**
 * The Account model against documents written by an older version, with the REAL mongoose and no
 * database: `Model.hydrate(raw)` builds a document from raw MongoDB data the way a query does.
 *
 * `settings.theme` was removed from the schema. Stored documents may still hold it: reading,
 * validating, projecting and updating them must keep working. Strict mode gives the unknown path
 * no getter, no validation and no write; the stored value stays in MongoDB, untouched.
 */
import mongoose from 'mongoose';
import { buildAccountModel } from '@infra/models/Account';
import { toAccountResponse } from '@lib/accountResponse';

const Account = buildAccountModel(mongoose);

const legacy = (settings?: Record<string, unknown>) => Account.hydrate({
    _id: new mongoose.Types.ObjectId('a'.repeat(24)),
    firebaseUid: 'u1',
    email: 'ada@example.com',
    name: 'Ada',
    photoURL: null,
    role: 'user',
    ...(settings ? { settings } : {}),
    createdAt: new Date('2024-01-02T03:04:05.000Z'),
    updatedAt: new Date('2024-01-02T03:04:05.000Z'),
});

describe('Account model: documents that still hold settings.theme', () => {
    it('has no theme path in the schema any more', () => {
        expect(Account.schema.path('settings.theme')).toBeUndefined();
        expect(Object.keys((Account.schema.path('settings') as any).schema.paths)).toEqual(['locale']);
    });

    it('hydrates and validates a stored document with settings.theme, without exposing theme', () => {
        const doc = legacy({ locale: 'he', theme: 'dark' });

        expect(doc.validateSync()).toBeUndefined();
        expect(doc.settings.locale).toBe('he');
        expect((doc.settings as any).theme).toBeUndefined();
    });

    it('keeps the stored value in the raw document, and the projection keeps it off the wire', () => {
        const doc = legacy({ locale: 'he', theme: 'dark' });

        // Reading does not strip what MongoDB returned: toObject()/toJSON() still carry it. This is
        // why toAccountResponse copies `settings` field by field instead of passing the subdocument.
        expect(doc.toObject().settings).toEqual({ locale: 'he', theme: 'dark' });
        expect(JSON.parse(JSON.stringify(toAccountResponse(doc)))).toEqual({
            _id: 'a'.repeat(24), email: 'ada@example.com', name: 'Ada', photoURL: null,
            role: 'user', settings: { locale: 'he' }, createdAt: '2024-01-02T03:04:05.000Z',
        });
    });

    it('accepts a stored theme value the old enum would have rejected', () => {
        expect(legacy({ locale: 'en', theme: 'sepia' }).validateSync()).toBeUndefined();
    });

    it('updates the locale of such a document with a $set of that path only', () => {
        const doc = legacy({ locale: 'en', theme: 'dark' });
        doc.set({ 'settings.locale': 'he' });

        expect(doc.validateSync()).toBeUndefined();
        expect(doc.modifiedPaths()).toEqual(expect.arrayContaining(['settings.locale']));
        expect(doc.getChanges()).toEqual({ $set: { 'settings.locale': 'he' } });
    });

    it('ignores a theme written through set(): strict mode drops the unknown path', () => {
        const doc = legacy({ locale: 'en' });
        doc.set({ 'settings.theme': 'dark' });

        expect(doc.isModified()).toBe(false);
        expect(doc.toObject().settings).toEqual({ locale: 'en' });
    });

    it('defaults the locale for a new account and for a stored document without settings', () => {
        expect(new Account({ firebaseUid: 'u2' }).toObject().settings).toEqual({ locale: 'en' });
        expect(toAccountResponse(legacy()).settings).toEqual({ locale: 'en' });
    });
});
