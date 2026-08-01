/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/CREATE_NOTE.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  POST /api/notes                                                         ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip onto data.headers.ip        ║
 * ║    • handleJson            parse the request body onto data.body         ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.account               ║
 * ║    • validateNoteInput     reject bad input before touching the db       ║
 * ║    • createNote            persist the document                          ║
 * ║    • formatNote            shape the response envelope                   ║
 * ║                                                                          ║
 * ║  THIS IS THE REFERENCE IMPLEMENTATION. Copy its shape for new flows:     ║
 * ║  doc block → imports → triggers → default [] → local actions, each one   ║
 * ║  a named function doing exactly one thing.                               ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson, HttpError } from '@codeinkit/http-trigger/dist';
import { getIP } from '@actions/ip';
import { verifyAuthToken } from '@actions/auth';
import { getUser } from '@actions/account';
import { toNoteResponse } from '@actions/note';
import type { IAccount } from '@type/account';
import type { NoteResponse } from '@type/note';
import type { Models } from '@type/common';

export const triggers = [{ type: 'http', method: 'POST', path: 'notes' }];
export default [
    getIP,
    handleJson,
    verifyAuthToken,
    getUser,
    validateNoteInput,
    createNote,
    formatNote,
];

const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 20000;

async function validateNoteInput(data: { body?: Record<string, any> }) {
    const { title, body, tags } = data.body ?? {};

    if (typeof title !== 'string' || !title.trim()) {
        throw new HttpError(400, 'title is required');
    }
    if (title.trim().length > MAX_TITLE_LENGTH) {
        throw new HttpError(400, `title must be at most ${MAX_TITLE_LENGTH} characters`);
    }
    if (body !== undefined && typeof body !== 'string') {
        throw new HttpError(400, 'body must be a string');
    }
    if (typeof body === 'string' && body.length > MAX_BODY_LENGTH) {
        throw new HttpError(400, `body must be at most ${MAX_BODY_LENGTH} characters`);
    }
    if (tags !== undefined && (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string'))) {
        throw new HttpError(400, 'tags must be an array of strings');
    }

    return {
        ...data,
        input: {
            title: title.trim(),
            body: typeof body === 'string' ? body : '',
            tags: Array.isArray(tags) ? tags.map((tag: string) => tag.trim()).filter(Boolean) : [],
        },
    };
}

async function createNote(
    data: { input: { title: string; body: string; tags: string[] } },
    unsafe: { models: Models; account: IAccount },
) {
    const note = new unsafe.models.Note({
        accountId: unsafe.account._id,
        title: data.input.title,
        body: data.input.body,
        tags: data.input.tags,
    });

    await note.save();

    return { ...data, note: toNoteResponse(note) };
}

function formatNote(data: { note: NoteResponse }) {
    return {
        status: 201,
        response: { result: data.note, success: true },
    };
}
