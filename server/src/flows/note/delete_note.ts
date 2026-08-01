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
 * ║    • getUser               find-or-create → unsafe.account               ║
 * ║    • loadOwnedNote         ownership-scoped lookup (404 when not owned)  ║
 * ║    • deleteNote            remove the document                           ║
 * ║    • formatDeleted         shape the response envelope                   ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { getIP } from '@actions/ip';
import { verifyAuthToken } from '@actions/auth';
import { getUser } from '@actions/account';
import { loadOwnedNote } from '@actions/note';
import type { INote, NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'DELETE', path: 'notes/:id' }];
export default [
    getIP,
    verifyAuthToken,
    getUser,
    loadOwnedNote,
    deleteNote,
    formatDeleted,
];

async function deleteNote(data: {}, unsafe: { note: INote }) {
    await unsafe.note.deleteOne();

    return data;
}

function formatDeleted(data: { note: NoteResponse }) {
    return {
        response: { result: { _id: data.note._id, deleted: true }, success: true },
    };
}
