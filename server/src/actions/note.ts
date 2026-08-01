/**
 * Note actions shared by more than one flow.
 *
 * A flow-specific action stays inside its flow file; anything reused — like ownership loading,
 * which three of the note flows need — belongs here.
 */
import { HttpError } from '@codeinkit/http-trigger/dist';
import type { IAccount } from '@type/account';
import type { INote, NoteResponse } from '@type/note';
import type { Models } from '@type/common';

/**
 * Projection helper — NOT an action. Mongoose documents cannot travel on `data` (the framework
 * JSON-round-trips it between actions), so every flow that returns a note projects it first.
 */
export function toNoteResponse(note: INote): NoteResponse {
    return {
        _id: note._id.toString(),
        title: note.title,
        body: note.body,
        tags: note.tags,
        archived: note.archived,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
    };
}

/**
 * Loads the note named by `data.params.id`, scoped to the signed-in account.
 *
 * A note owned by somebody else answers 404, not 403 — a 403 would confirm the id exists and
 * leak the existence of other accounts' data.
 *
 * The document lands on `unsafe.note` (mutable, for the update/delete flows) and a serializable
 * projection on `data.note`.
 */
export async function loadOwnedNote(
    data: { params?: Record<string, string> },
    unsafe: { models: Models; account: IAccount; note?: INote },
) {
    const id = data.params?.id;

    if (!id || !unsafe.models.Note.base.isValidObjectId(id)) {
        throw new HttpError(400, 'a valid note id is required');
    }

    const note = await unsafe.models.Note.findOne({ _id: id, accountId: unsafe.account._id });

    if (!note) {
        throw new HttpError(404, 'note not found');
    }

    unsafe.note = note;

    return { ...data, note: toNoteResponse(note) };
}
