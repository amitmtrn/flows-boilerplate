import { PENDING_CONFIRM_KEY } from '@/lib/booking';
import { confirmationStarted } from '@/store/slices/bookingUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { PendingConfirmation } from '@/types/booking';

/**
 * Saves the job through the storage port, so a reload can pick it up again (`app/init`), and
 * shows the booking as "confirming" in the store.
 */
export function rememberJob<T extends PendingConfirmation>(data: T, unsafe: Pick<Unsafe, 'storage' | 'store'>) {
  const pending: PendingConfirmation = { jobId: data.jobId, bookingId: data.bookingId };
  unsafe.storage.set(PENDING_CONFIRM_KEY, pending);
  unsafe.store.dispatch(confirmationStarted(pending));

  return data;
}
