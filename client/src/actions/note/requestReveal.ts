import { revealRequested } from '@/store/slices/noteUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { TriggerData } from '@/types/flow';

/**
 * Records WHICH note should get focus (keyboard and screen-reader users land on what just
 * changed). It does not look for the card: the list focuses it in an effect of the render that
 * shows it, and then clears the request (NoteList, NoteCard `reveal`). No waiting, no DOM.
 */
export function requestReveal(data: TriggerData<{ id: string }>, unsafe: Pick<Unsafe, 'store'>) {
  unsafe.store.dispatch(revealRequested(data.detail.id));
  return { noteId: data.detail.id };
}
