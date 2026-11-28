/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  ACCOUNT/UPDATE_ACCOUNT.TS                                   — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  PATCH /api/account                                                      ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                    resolve client ip                          ║
 * ║    • handleJson               parse the request body onto data.body      ║
 * ║    • verifyAuthToken          bearer token → data.firebaseUser           ║
 * ║    • getUser                  find-or-create → unsafe.state.account      ║
 * ║    • validateAccountUpdates   whitelist the mutable fields               ║
 * ║    • applyAccountUpdates      persist and re-project                     ║
 * ║    • formatAccount            shape the response envelope                ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson } from '@codeinkit/http-trigger/dist';
import { HttpError } from '@lib/httpError';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { toAccountResponse } from '@lib/accountResponse';
import type { Unsafe } from '@infra/unsafe';
import type { AccountResponse } from '@type/account';

export const triggers = [{ type: 'http', method: 'PATCH', path: 'account' }];
export default [
    getIP,
    handleJson,
    verifyAuthToken,
    getUser,
    validateAccountUpdates,
    applyAccountUpdates,
    formatAccount,
];

const THEMES = ['system', 'light', 'dark'];

async function validateAccountUpdates(data: { body?: Record<string, any> }) {
    const { name, settings } = data.body ?? {};
    const updates: Record<string, any> = {};

    if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
            throw new HttpError(400, 'name must be a non-empty string');
        }
        updates.name = name.trim();
    }

    if (settings !== undefined) {
        if (typeof settings !== 'object' || settings === null) {
            throw new HttpError(400, 'settings must be an object');
        }
        if (settings.locale !== undefined) {
            if (typeof settings.locale !== 'string') throw new HttpError(400, 'settings.locale must be a string');
            updates['settings.locale'] = settings.locale;
        }
        if (settings.theme !== undefined) {
            if (!THEMES.includes(settings.theme)) {
                throw new HttpError(400, `settings.theme must be one of: ${THEMES.join(', ')}`);
            }
            updates['settings.theme'] = settings.theme;
        }
    }

    if (Object.keys(updates).length === 0) {
        throw new HttpError(400, 'no updatable fields provided');
    }

    return { ...data, updates };
}

async function applyAccountUpdates(data: { updates: Record<string, any> }, unsafe: Pick<Unsafe, 'state'>) {
    const doc = unsafe.state.account!;
    doc.set(data.updates);
    await doc.save();

    const account: AccountResponse = toAccountResponse(doc);

    return { ...data, account };
}

function formatAccount(data: { account: AccountResponse }) {
    return {
        response: { result: data.account, success: true },
    };
}
