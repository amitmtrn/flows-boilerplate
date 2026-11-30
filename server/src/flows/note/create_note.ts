/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/CREATE_NOTE.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  POST /api/notes               (optional header: Idempotency-Key)        ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip onto data.headers.ip        ║
 * ║    • handleJson            parse the request body onto data.body         ║
 * ║    • verifyAuthToken       token → data.firebaseUser (retry + timeout)   ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • validateNoteInput     body → data.input via the `input` schema      ║
 * ║    • createNote            persist once per Idempotency-Key              ║
 * ║    • formatNote            201, shaped by the `output` schema            ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ║  THIS IS THE REFERENCE IMPLEMENTATION. Copy its shape for new flows:     ║
 * ║  doc block → imports → triggers → input / output → default [] → local    ║
 * ║  actions, each one a named function doing exactly one thing.             ║
 * ║                                                                          ║
 * ║  `input` and `output` are the contract: `npm run contracts` turns them   ║
 * ║  into client/src/infra/contracts.gen.ts.                                 ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { handleJson } from '@codeinkit/http-trigger/dist';
import { defineHoa, isIdempotencyError, withIdempotency, withRetry, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { IDEMPOTENCY_TTL_MS, accountIdempotencyKey, idempotencyHttpError } from '@lib/idempotency';
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH, toNoteResponse } from '@lib/noteResponse';
import { parseInput, shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'POST', path: 'notes' }];

export const input = z.object({
    title: z.string().trim().min(1, 'is required').max(MAX_TITLE_LENGTH, `must be at most ${MAX_TITLE_LENGTH} characters`),
    body: z.string().max(MAX_BODY_LENGTH, `must be at most ${MAX_BODY_LENGTH} characters`).optional(),
    tags: z.array(z.string()).optional(),
});

// The Note shape is repeated in update_note on purpose: flows never import each other.
export const output = z.object({
    _id: z.string(),
    title: z.string(),
    body: z.string(),
    tags: z.array(z.string()),
    archived: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

// Token verification is wrapped with higher-order actions, in the flow array only (never inside
// an action). It is safe to retry because it is idempotent: it only reads and verifies the
// token and writes nothing. `retryOn` retries only when the timeout wrapper fired
// (code 'ETIMEOUT'); a rejected token (HttpError 401) is final and is not retried.
// The `as Action` cast is needed because the HOAs type `unsafe` as `unknown`.
//
// The write is wrapped with `withIdempotency`: the first request with an Idempotency-Key claims
// the key in the `idempotency` port (Mongo, 24 h TTL), runs createNote and stores its result.
// The same key + the same input replays that result without writing again; the same key with a
// different input is a conflict. That is what makes it safe for a client to retry this POST.
// The HOA throws an `IdempotencyError` that carries its own `status` (422 conflict, 409 still in
// progress) and a client-safe `description`; `withIdempotencyResponse` only gives it the JSON
// body the client reads `code` from. Every other error passes through untouched.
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
    withIdempotencyResponse(
        withIdempotency(createNote as Action, {
            scope: 'note/create_note',
            key: accountIdempotencyKey,
            fingerprint: (data: any) => data.input,
            ttlMs: IDEMPOTENCY_TTL_MS,
        }),
    ),
    formatNote,
];

type NoteInput = z.infer<typeof input>;

function validateNoteInput(data: { body?: unknown }) {
    return { ...data, input: parseInput(input, data.body) };
}

/**
 * Returns ONLY the note: this result is what the idempotency store keeps for 24 h, so it must
 * not carry the request headers (the bearer token) along.
 */
async function createNote(data: { input: NoteInput }, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const note = new unsafe.models.Note({
        accountId: unsafe.state.account!._id,
        title: data.input.title,
        body: data.input.body ?? '',
        tags: (data.input.tags ?? []).map((tag) => tag.trim()).filter(Boolean),
    });

    await note.save();

    return { note: toNoteResponse(note) };
}

/**
 * Flow-local HOA. `withFallback` cannot do this: its fallback only sees `{ action, message, code }`,
 * not the error's `status` and `description` (and `message` holds the idempotency key).
 */
function withIdempotencyResponse(action: Action): Action {
    async function answerIdempotencyError(data: any, unsafe: any, ctx: any) {
        try {
            return await action(data, unsafe, ctx);
        } catch (error) {
            throw isIdempotencyError(error) ? idempotencyHttpError(error) : error;
        }
    }
    return defineHoa(answerIdempotencyError as Action, { wrapper: 'withIdempotencyResponse', inner: [action] });
}

function formatNote(data: { note: NoteResponse }) {
    return {
        status: 201,
        response: { result: shapeOutput(output, data.note), success: true },
    };
}
