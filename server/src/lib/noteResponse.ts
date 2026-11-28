import type { INote, NoteResponse } from '@type/note';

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
