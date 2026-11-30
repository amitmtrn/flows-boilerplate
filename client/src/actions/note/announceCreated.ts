import type { Unsafe } from '@/infra/unsafe';
import type { Note } from '@/types/note';

/** A fact, past tense: `flows:note.created`. Other flows (note/reveal_note) react to it. */
export function announceCreated(data: { saved: Note }, unsafe: Pick<Unsafe, 'dom'>) {
  unsafe.dom.emit('note.created', { id: data.saved._id });
  return { noteId: data.saved._id };
}
