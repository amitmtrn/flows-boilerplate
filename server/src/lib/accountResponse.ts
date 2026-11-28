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
        settings: account.settings,
        createdAt: account.createdAt,
    };
}
