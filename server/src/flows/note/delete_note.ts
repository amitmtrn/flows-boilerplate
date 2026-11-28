/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/DELETE_NOTE.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DELETE /api/notes/:id                                                   ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • loadOwnedNote         ownership-scoped lookup (404 when not owned)  ║
 * ║    • deleteNote            remove the document                           ║
 * ║    • formatDeleted         shape the response envelope                   ║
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
import type { Unsafe } from '@infra/unsafe';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'DELETE', path: 'notes/:id' }];
export default [
    getIP,
    verifyAuthToken,
    getUser,
    loadOwnedNote,
    deleteNote,
    formatDeleted,
];

async function deleteNote(data: {}, unsafe: Pick<Unsafe, 'state'>) {
    await unsafe.state.note!.deleteOne();

    return data;
}

function formatDeleted(data: { note: NoteResponse }) {
    return {
        response: { result: { _id: data.note._id, deleted: true }, success: true },
    };
}
