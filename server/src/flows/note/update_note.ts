/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/UPDATE_NOTE.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  PUT /api/notes/:id                                                      ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • handleJson            parse the request body onto data.body         ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.account               ║
 * ║    • loadOwnedNote         ownership-scoped lookup (404 when not owned)  ║
 * ║    • validateNoteUpdates   whitelist the mutable fields                  ║
 * ║    • applyNoteUpdates      persist and re-project                        ║
 * ║    • formatNote            shape the response envelope                   ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson, HttpError } from '@codeinkit/http-trigger/dist';
import { getIP } from '@actions/ip';
import { verifyAuthToken } from '@actions/auth';
import { getUser } from '@actions/account';
import { loadOwnedNote, toNoteResponse } from '@actions/note';
import type { INote, NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'PUT', path: 'notes/:id' }];
export default [
    getIP,
    handleJson,
    verifyAuthToken,
    getUser,
    loadOwnedNote,
    validateNoteUpdates,
    applyNoteUpdates,
    formatNote,
];

const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 20000;

async function validateNoteUpdates(data: { body?: Record<string, any> }) {
    const { title, body, tags, archived } = data.body ?? {};
    const updates: Record<string, any> = {};

    if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) {
            throw new HttpError(400, 'title must be a non-empty string');
        }
        if (title.trim().length > MAX_TITLE_LENGTH) {
            throw new HttpError(400, `title must be at most ${MAX_TITLE_LENGTH} characters`);
        }
        updates.title = title.trim();
    }

    if (body !== undefined) {
        if (typeof body !== 'string') throw new HttpError(400, 'body must be a string');
        if (body.length > MAX_BODY_LENGTH) {
            throw new HttpError(400, `body must be at most ${MAX_BODY_LENGTH} characters`);
        }
        updates.body = body;
    }

    if (tags !== undefined) {
        if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
            throw new HttpError(400, 'tags must be an array of strings');
        }
        updates.tags = tags.map((tag: string) => tag.trim()).filter(Boolean);
    }

    if (archived !== undefined) {
        if (typeof archived !== 'boolean') throw new HttpError(400, 'archived must be a boolean');
        updates.archived = archived;
    }

    if (Object.keys(updates).length === 0) {
        throw new HttpError(400, 'no updatable fields provided');
    }

    return { ...data, updates };
}

async function applyNoteUpdates(data: { updates: Record<string, any> }, unsafe: { note: INote }) {
    unsafe.note.set(data.updates);
    await unsafe.note.save();

    return { ...data, note: toNoteResponse(unsafe.note) };
}

function formatNote(data: { note: NoteResponse }) {
    return {
        response: { result: data.note, success: true },
    };
}
