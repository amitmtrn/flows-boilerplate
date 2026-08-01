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
 * ║    • getUser                  find-or-create → unsafe.account            ║
 * ║    • validateAccountUpdates   whitelist the mutable fields               ║
 * ║    • applyAccountUpdates      persist and re-project                     ║
 * ║    • formatAccount            shape the response envelope                ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson, HttpError } from '@codeinkit/http-trigger/dist';
import { getIP } from '@actions/ip';
import { verifyAuthToken } from '@actions/auth';
import { getUser } from '@actions/account';
import type { IAccount, AccountResponse } from '@type/account';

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

async function applyAccountUpdates(data: { updates: Record<string, any> }, unsafe: { account: IAccount }) {
    unsafe.account.set(data.updates);
    await unsafe.account.save();

    const account: AccountResponse = {
        _id: unsafe.account._id.toString(),
        email: unsafe.account.email,
        name: unsafe.account.name,
        photoURL: unsafe.account.photoURL,
        role: unsafe.account.role,
        settings: unsafe.account.settings,
        createdAt: unsafe.account.createdAt,
    };

    return { ...data, account };
}

function formatAccount(data: { account: AccountResponse }) {
    return {
        response: { result: data.account, success: true },
    };
}
