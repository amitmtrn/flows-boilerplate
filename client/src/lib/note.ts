/** Pure note helpers shared by the UI flows, their actions and the components. */
import type { Note, NoteDraft, PendingNote } from '@/types/note';

/** Mirrors the limits of server/src/lib/noteResponse.ts (the server validates again). */
export const MAX_TITLE_LENGTH = 200;
export const MAX_BODY_LENGTH = 20000;

/** `"a, b ,, a"` → `['a', 'b']`: trimmed, no blanks, no duplicates, order kept. */
export function parseTags(text: string): string[] {
  return [...new Set(text.split(',').map((tag) => tag.trim()).filter(Boolean))];
}

/** Trims the title and tidies the tags. The `id` is kept only when there is one. */
export function normalizeNote(draft: NoteDraft): NoteDraft {
  const note = { title: draft.title.trim(), body: draft.body, tags: parseTags(draft.tags.join(',')) };
  return draft.id ? { id: draft.id, ...note } : note;
}

export function toPendingNote(tempId: string, draft: NoteDraft): PendingNote {
  return { tempId, id: draft.id ?? null, title: draft.title, tags: draft.tags };
}

/** A pending create as a card-shaped note, so the list can render it before the server answers. */
export function pendingAsNote(pending: PendingNote): Note {
  return { _id: pending.tempId, title: pending.title, body: '', tags: pending.tags, archived: false, createdAt: '', updatedAt: '' };
}
