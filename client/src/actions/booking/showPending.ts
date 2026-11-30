import { toPendingBooking } from '@/lib/booking';
import { pendingAdded } from '@/store/slices/bookingUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { BookingDraft } from '@/types/booking';

/** Optimistic row: the list shows the booking at once, keyed by the idempotency key. */
export function showPending<T extends { booking: BookingDraft; idempotencyKey: string }>(data: T, unsafe: Pick<Unsafe, 'store'>) {
  unsafe.store.dispatch(pendingAdded(toPendingBooking(data.idempotencyKey, data.booking)));
  return data;
}
