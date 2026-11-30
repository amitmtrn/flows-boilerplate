import { toPendingNote } from '@/lib/note';
import { pendingAdded } from '@/store/slices/noteUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { NoteDraft } from '@/types/note';

/** Optimistic state: the list shows the save at once, keyed by the idempotency key. */
export function showPending<T extends { note: NoteDraft; idempotencyKey: string }>(data: T, unsafe: Pick<Unsafe, 'store'>) {
  unsafe.store.dispatch(pendingAdded(toPendingNote(data.idempotencyKey, data.note)));
  return data;
}
