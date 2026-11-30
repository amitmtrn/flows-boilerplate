import { queryKeys } from '@/lib/queryKeys';
import { pendingRemoved } from '@/store/slices/noteUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { Note } from '@/types/note';

/**
 * Confirms the save: the server's note enters the query cache (so opening it again renders at
 * once), the optimistic state leaves the store, the lists are invalidated so TanStack Query
 * reads them from the server again, and the user lands on the list.
 */
export function showSaved<T extends { saved: Note; created: boolean; idempotencyKey: string }>(
  data: T,
  unsafe: Pick<Unsafe, 'store' | 'cache' | 'toast' | 'nav'>,
) {
  unsafe.cache.set<Note>(queryKeys.notes.detail(data.saved._id), data.saved);
  unsafe.store.dispatch(pendingRemoved(data.idempotencyKey));
  unsafe.cache.invalidate(queryKeys.notes.lists());
  unsafe.toast.show(data.created ? 'notes.created' : 'notes.updated', 'success');
  unsafe.nav.go('/notes');

  return data;
}
