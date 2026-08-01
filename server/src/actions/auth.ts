/**
 * Token verification. Produces `data.firebaseUser`; it does NOT touch the database.
 *
 * Account provisioning is a separate, sequential step — see `getUser` in @actions/account.
 * Keeping them apart is what the "never call an action from inside another action" rule asks
 * for: a flow reads `[verifyAuthToken, getUser, ...]` and every step is independently testable.
 */
import { HttpError } from '@codeinkit/http-trigger/dist';
import { verifyFirebaseToken } from '@actions/config/firebase';
import { logger } from '@actions/lib/logger';

interface AuthData {
    headers?: { authorization?: string;[key: string]: any };
    query?: { token?: string };
}

function extractToken(data: AuthData): string | undefined {
    const header = data.headers?.authorization;
    if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();

    // EventSource and <img> requests cannot set headers — allow ?token= for those only.
    return data.query?.token;
}

/** Requires a valid token. Throws 401 when absent or unverifiable. */
export async function verifyAuthToken(data: AuthData) {
    const token = extractToken(data);

    if (!token) {
        throw new HttpError(401, 'missing authentication token');
    }

    try {
        const firebaseUser = await verifyFirebaseToken(token);
        return { ...data, firebaseUser };
    } catch (error) {
        logger.warn('token verification failed', { message: (error as Error).message });
        throw new HttpError(401, 'invalid authentication token');
    }
}

/**
 * Allows anonymous access. A missing token continues with `data.firebaseUser` undefined; an
 * INVALID token still throws 401 so the client knows to refresh or clear its stale credential.
 */
export async function verifyOptionalAuthToken(data: AuthData) {
    const token = extractToken(data);

    if (!token) return data;

    try {
        const firebaseUser = await verifyFirebaseToken(token);
        return { ...data, firebaseUser };
    } catch (error) {
        logger.warn('optional token verification failed', { message: (error as Error).message });
        throw new HttpError(401, 'invalid authentication token');
    }
}
