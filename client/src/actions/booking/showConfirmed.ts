import { markConfirmed } from '@/lib/booking';
import { queryKeys } from '@/lib/queryKeys';
import { confirmationEnded } from '@/store/slices/bookingUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { Booking } from '@/types/booking';

/** The job is done: mark the booking confirmed in the cache, drop the progress, tell the user. */
export function showConfirmed<T extends { bookingId: string }>(data: T, unsafe: Pick<Unsafe, 'store' | 'cache' | 'toast'>) {
  unsafe.cache.set<Booking[]>(queryKeys.bookings.list(), (old) => markConfirmed(old, data.bookingId));
  unsafe.store.dispatch(confirmationEnded(data.bookingId));
  unsafe.toast.show('booking.confirmed', 'success');
  unsafe.cache.invalidate(queryKeys.bookings.all);

  return data;
}
