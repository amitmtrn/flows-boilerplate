/**
 * Account resolution. Consumes `data.firebaseUser` (produced by @actions/auth) and puts the
 * mongoose document on `unsafe.account`.
 *
 * The document goes on `unsafe`, not `data`: the framework JSON-round-trips `data` between
 * every action, which would strip the document of its methods. A serializable projection is
 * returned on `data.account` for actions that only need to read fields.
 */
import { HttpError } from '@codeinkit/http-trigger/dist';
import type { IAccount, AccountResponse } from '@type/account';
import type { FirebaseUser } from '@type/firebase';
import type { Models } from '@type/common';

interface AccountData {
    firebaseUser?: FirebaseUser;
    headers?: { ip?: string | null;[key: string]: any };
}

function toAccountResponse(account: IAccount): AccountResponse {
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

/**
 * Private module helper — NOT an action, so both actions below may call it. The rule that
 * bans calling an action from inside an action is about flow composition: every *step* must be
 * visible in the flow's array. Sharing a local, non-exported function is fine and expected.
 */
async function findOrCreateAccount(
    firebaseUser: FirebaseUser,
    ip: string | null,
    models: Models,
): Promise<IAccount> {
    const { uid, email, name, picture } = firebaseUser;

    return models.Account.findOneAndUpdate(
        { firebaseUid: uid },
        {
            $set: { lastSeenAt: new Date(), lastSeenIp: ip },
            $setOnInsert: { firebaseUid: uid, email, name, photoURL: picture, role: 'user' },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true },
    ) as Promise<IAccount>;
}

/**
 * Requires `data.firebaseUser`. Finds the matching account or provisions one on first sign-in,
 * then records last-seen metadata. Throws 401 if the token step was skipped.
 */
export async function getUser(data: AccountData, unsafe: { models: Models; account?: IAccount }) {
    if (!data.firebaseUser) {
        throw new HttpError(401, 'missing authentication token');
    }

    const account = await findOrCreateAccount(data.firebaseUser, data.headers?.ip ?? null, unsafe.models);
    unsafe.account = account;

    return { ...data, account: toAccountResponse(account) };
}

/**
 * Anonymous-friendly counterpart. Pairs with `verifyOptionalAuthToken`: when no token was
 * supplied it leaves `unsafe.account` unset and the flow continues as a guest.
 */
export async function getOptionalUser(data: AccountData, unsafe: { models: Models; account?: IAccount }) {
    if (!data.firebaseUser) return data;

    const account = await findOrCreateAccount(data.firebaseUser, data.headers?.ip ?? null, unsafe.models);
    unsafe.account = account;

    return { ...data, account: toAccountResponse(account) };
}

/** Rejects the request unless the resolved account has the admin role. */
export async function requireAdmin(data: {}, unsafe: { account?: IAccount }) {
    if (unsafe.account?.role !== 'admin') {
        throw new HttpError(403, 'admin role required');
    }

    return data;
}
