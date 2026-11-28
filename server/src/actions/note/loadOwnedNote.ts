/**
 * Loads the note named by `data.params.id`, scoped to the signed-in account.
 *
 * A note owned by somebody else answers 404, not 403 — a 403 would confirm the id exists and
 * leak the existence of other accounts' data.
 *
 * The document lands on `unsafe.state.note` (mutable, for the update/delete flows) and a
 * serializable projection on `data.note`. Requires `unsafe.state.account` (written by getUser).
 */
import { HttpError } from '@lib/httpError';
import { toNoteResponse } from '@lib/noteResponse';
import type { Unsafe } from '@infra/unsafe';

export async function loadOwnedNote(
    data: { params?: Record<string, string> },
    unsafe: Pick<Unsafe, 'models' | 'state'>,
) {
    const id = data.params?.id;

    if (!id || !unsafe.models.Note.base.isValidObjectId(id)) {
        throw new HttpError(400, 'a valid note id is required');
    }

    const note = await unsafe.models.Note.findOne({ _id: id, accountId: unsafe.state.account!._id });

    if (!note) {
        throw new HttpError(404, 'note not found');
    }

    unsafe.state.note = note;

    return { ...data, note: toNoteResponse(note) };
}
