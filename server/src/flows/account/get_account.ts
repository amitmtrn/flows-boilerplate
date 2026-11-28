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
 * ║    • getUser              find-or-create → unsafe.state.account          ║
 * ║    • formatAccount        shape the response envelope                    ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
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
