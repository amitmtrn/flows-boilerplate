import type { INote, NoteResponse } from '@type/note';

/** Limits shared by the note flows' `input` schemas (the client mirrors them in its own lib/note.ts). */
export const MAX_TITLE_LENGTH = 200;
export const MAX_BODY_LENGTH = 20000;

/**
 * Projection helper (pure). Mongoose documents cannot travel on `data` (the framework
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
