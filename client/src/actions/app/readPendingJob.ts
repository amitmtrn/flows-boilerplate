import { PENDING_CONFIRM_KEY } from '@/lib/booking';
import type { Unsafe } from '@/infra/unsafe';
import type { PendingConfirmation } from '@/types/booking';

/**
 * On boot: was a confirmation job being watched when the page went away? If so, put it on
 * `data` (marked `resumed`) for the steps that re-attach to it. If not, the flow ends here.
 */
export function readPendingJob<T extends object>(data: T, unsafe: Pick<Unsafe, 'storage'>) {
  const pending = unsafe.storage.get<PendingConfirmation>(PENDING_CONFIRM_KEY);

  if (!pending || typeof pending.jobId !== 'string' || typeof pending.bookingId !== 'string') {
    return { ...data, resumed: false, $$: { done: true } };
  }

  return { ...data, jobId: pending.jobId, bookingId: pending.bookingId, resumed: true };
}
