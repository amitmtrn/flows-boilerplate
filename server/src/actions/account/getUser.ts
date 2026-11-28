/**
 * Account resolution. Consumes `data.firebaseUser` (produced by @actions/auth/verifyAuthToken)
 * and puts the mongoose document on `unsafe.state.account`.
 *
 * The document goes on `unsafe.state`, not `data`: the framework JSON-round-trips `data`
 * between every action, which would strip the document of its methods. A serializable
 * projection is returned on `data.account` for actions that only need to read fields.
 */
import { HttpError } from '@lib/httpError';
import { toAccountResponse } from '@lib/accountResponse';
import type { Unsafe } from '@infra/unsafe';
import type { IAccount } from '@type/account';
import type { FirebaseUser } from '@type/firebase';
import type { Models } from '@type/common';

interface AccountData {
    firebaseUser?: FirebaseUser;
    headers?: { ip?: string | null;[key: string]: any };
}

/**
 * Private module helper — NOT an action. The rule that bans calling an action from inside an
 * action is about flow composition: every *step* must be visible in the flow's array. Sharing
 * a local, non-exported function is fine and expected.
 */
async function findOrCreateAccount(
    firebaseUser: FirebaseUser,
    ip: string | null,
    models: Models,
    now: Date,
): Promise<IAccount> {
    const { uid, email, name, picture } = firebaseUser;

    return models.Account.findOneAndUpdate(
        { firebaseUid: uid },
        {
            $set: { lastSeenAt: now, lastSeenIp: ip },
            $setOnInsert: { firebaseUid: uid, email, name, photoURL: picture, role: 'user' },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true },
    ) as Promise<IAccount>;
}

/**
 * Requires `data.firebaseUser`. Finds the matching account or provisions one on first sign-in,
 * then records last-seen metadata. Throws 401 if the token step was skipped.
 */
export async function getUser(data: AccountData, unsafe: Pick<Unsafe, 'models' | 'clock' | 'state'>) {
    if (!data.firebaseUser) {
        throw new HttpError(401, 'missing authentication token');
    }

    const account = await findOrCreateAccount(
        data.firebaseUser,
        data.headers?.ip ?? null,
        unsafe.models,
        unsafe.clock.date(),
    );
    unsafe.state.account = account;

    return { ...data, account: toAccountResponse(account) };
}
