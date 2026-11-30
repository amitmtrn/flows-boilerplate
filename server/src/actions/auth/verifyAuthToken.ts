/**
 * Token verification. Produces `data.firebaseUser`; it does NOT touch the database.
 *
 * The token is read from the `Authorization: Bearer <token>` header and from nowhere else. A token
 * in the URL (`?token=`) is not accepted: URLs end up in access logs, proxies and browser history.
 *
 * Account provisioning is a separate, sequential step — see `getUser` in @actions/account/getUser.
 * Keeping them apart is what the "never call an action from inside another action" rule asks
 * for: a flow reads `[verifyAuthToken, getUser, ...]` and every step is independently testable.
 */
import { HttpError } from '@lib/httpError';
import type { Unsafe } from '@infra/unsafe';

interface AuthData {
    headers?: { authorization?: string;[key: string]: any };
}

function extractToken(data: AuthData): string | undefined {
    const header = data.headers?.authorization;
    if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();
    return undefined;
}

/** Requires a valid token. Throws 401 when absent or unverifiable. */
export async function verifyAuthToken(data: AuthData, unsafe: Pick<Unsafe, 'firebase' | 'log'>) {
    const token = extractToken(data);

    if (!token) {
        throw new HttpError(401, 'missing authentication token');
    }

    try {
        const firebaseUser = await unsafe.firebase.verifyIdToken(token);
        return { ...data, firebaseUser };
    } catch (error) {
        unsafe.log.warn('token verification failed', { message: (error as Error).message });
        throw new HttpError(401, 'invalid authentication token');
    }
}
