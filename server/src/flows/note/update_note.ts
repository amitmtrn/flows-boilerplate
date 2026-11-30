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
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • loadOwnedNote         ownership-scoped lookup (404 when not owned)  ║
 * ║    • validateNoteUpdates   params + body → data.updates via `input`      ║
 * ║    • applyNoteUpdates      persist and re-project                        ║
 * ║    • formatNote            shaped by the `output` schema                 ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║    • note         written by loadOwnedNote                               ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { handleJson } from '@codeinkit/http-trigger/dist';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { loadOwnedNote } from '@actions/note/loadOwnedNote';
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH, toNoteResponse } from '@lib/noteResponse';
import { parseInput, shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'PUT', path: 'notes/:id' }];

// The client sends ONE input object: `id` fills the route parameter, the rest is the body.
export const input = z.object({
    id: z.string().min(1),
    title: z.string().trim().min(1, 'must be a non-empty string').max(MAX_TITLE_LENGTH, `must be at most ${MAX_TITLE_LENGTH} characters`).optional(),
    body: z.string().max(MAX_BODY_LENGTH, `must be at most ${MAX_BODY_LENGTH} characters`).optional(),
    tags: z.array(z.string()).optional(),
    archived: z.boolean().optional(),
}).refine((value) => Object.keys(value).some((key) => key !== 'id' && value[key as keyof typeof value] !== undefined), 'no updatable fields provided');

// The Note shape is repeated in create_note on purpose: flows never import each other.
export const output = z.object({
    _id: z.string(),
    title: z.string(),
    body: z.string(),
    tags: z.array(z.string()),
    archived: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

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

type NoteUpdates = Omit<z.infer<typeof input>, 'id'>;

function validateNoteUpdates(data: { params?: Record<string, string>; body?: Record<string, unknown> }) {
    const { id: _id, ...updates } = parseInput(input, { ...data.body, id: data.params?.id });
    if (updates.tags) updates.tags = updates.tags.map((tag) => tag.trim()).filter(Boolean);

    return { ...data, updates };
}

async function applyNoteUpdates(data: { updates: NoteUpdates }, unsafe: Pick<Unsafe, 'state'>) {
    const doc = unsafe.state.note!;
    doc.set(data.updates);
    await doc.save();

    return { ...data, note: toNoteResponse(doc) };
}

function formatNote(data: { note: NoteResponse }) {
    return {
        response: { result: shapeOutput(output, data.note), success: true },
    };
}
