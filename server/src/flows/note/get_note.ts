/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/GET_NOTE.TS                                            — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/notes/:id                                                      ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • loadOwnedNote         ownership-scoped lookup (404 when not owned)  ║
 * ║    • formatNote            shape the response envelope                   ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║    • note         written by loadOwnedNote                               ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { loadOwnedNote } from '@actions/note/loadOwnedNote';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'GET', path: 'notes/:id' }];
export default [
    getIP,
    verifyAuthToken,
    getUser,
    loadOwnedNote,
    formatNote,
];

function formatNote(data: { note: NoteResponse }) {
    return {
        response: { result: data.note, success: true },
    };
}
