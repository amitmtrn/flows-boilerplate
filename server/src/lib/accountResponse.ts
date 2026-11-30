import type { IAccount, AccountResponse } from '@type/account';

/**
 * Projection helper (pure). Mongoose documents cannot travel on `data`, so every flow that
 * returns an account projects it first.
 */
export function toAccountResponse(account: IAccount): AccountResponse {
    return {
        _id: account._id.toString(),
        email: account.email,
        name: account.name,
        photoURL: account.photoURL,
        role: account.role,
        // Field by field: a document written by an older version may hold paths the schema no
        // longer has (e.g. `settings.theme`); they never reach the client.
        settings: { locale: account.settings?.locale ?? 'en' },
        createdAt: account.createdAt,
    };
}
