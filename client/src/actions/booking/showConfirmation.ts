import { upsertBooking } from '@/lib/booking';
import { queryKeys } from '@/lib/queryKeys';
import { pendingRemoved } from '@/store/slices/bookingUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { Booking } from '@/types/booking';

/**
 * Swaps the optimistic row for the real booking: the temp row leaves the store, the server's
 * booking enters the query cache (so there is no gap between the two), then the list is
 * invalidated so TanStack Query confirms it against the server.
 */
export function showConfirmation<T extends { created: Booking; idempotencyKey: string }>(
  data: T,
  unsafe: Pick<Unsafe, 'store' | 'cache' | 'toast'>,
) {
  unsafe.cache.set<Booking[]>(queryKeys.bookings.list(), (old) => upsertBooking(old, data.created));
  unsafe.store.dispatch(pendingRemoved(data.idempotencyKey));
  unsafe.toast.show('booking.created', 'success');
  unsafe.cache.invalidate(queryKeys.bookings.all);

  return data;
}
