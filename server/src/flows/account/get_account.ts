/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  ACCOUNT/GET_ACCOUNT.TS                                      — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/account                                                        ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                resolve client ip onto data.headers.ip         ║
 * ║    • verifyAuthToken      bearer token → data.firebaseUser               ║
 * ║    • getUser              find-or-create → unsafe.account                ║
 * ║    • formatAccount        shape the response envelope                    ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { getIP } from '@actions/ip';
import { verifyAuthToken } from '@actions/auth';
import { getUser } from '@actions/account';
import type { AccountResponse } from '@type/account';

export const triggers = [{ type: 'http', method: 'GET', path: 'account' }];
export default [
    getIP,
    verifyAuthToken,
    getUser,
    formatAccount,
];

function formatAccount(data: { account: AccountResponse }) {
    return {
        response: { result: data.account, success: true },
    };
}
