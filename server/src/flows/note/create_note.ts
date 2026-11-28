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
 * ║    • verifyAuthToken       token → data.firebaseUser (retry + timeout)   ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • validateNoteInput     reject bad input before touching the db       ║
 * ║    • createNote            persist the document                          ║
 * ║    • formatNote            shape the response envelope                   ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ║  THIS IS THE REFERENCE IMPLEMENTATION. Copy its shape for new flows:     ║
 * ║  doc block → imports → triggers → default [] → local actions, each one   ║
 * ║  a named function doing exactly one thing.                               ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson } from '@codeinkit/http-trigger/dist';
import { HttpError } from '@lib/httpError';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import type { Action } from '@codeinkit/flows';
import { withRetry, withTimeout } from '@codeinkit/flows-hoa';
import { toNoteResponse } from '@lib/noteResponse';
import type { Unsafe } from '@infra/unsafe';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'POST', path: 'notes' }];
// Token verification is wrapped with higher-order actions, in the flow array only (never inside
// an action). It is safe to retry because it is idempotent: it only reads and verifies the
// token and writes nothing. `retryOn` retries only when the timeout wrapper fired
// (code 'ETIMEOUT'); a rejected token (HttpError 401) is final and is not retried.
// The `as Action` cast is needed because the HOAs type `unsafe` as `unknown`.
export default [
    getIP,
    handleJson,
    withRetry(withTimeout(verifyAuthToken as Action, { ms: 3000 }), {
        maxAttempts: 2,
        idempotent: true,
        backoffMs: 100,
        retryOn: (e: any) => e?.code === 'ETIMEOUT',
    }),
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
    unsafe: Pick<Unsafe, 'models' | 'state'>,
) {
    const note = new unsafe.models.Note({
        accountId: unsafe.state.account!._id,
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
