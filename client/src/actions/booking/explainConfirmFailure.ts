import { PENDING_CONFIRM_KEY } from '@/lib/booking';
import { queryKeys } from '@/lib/queryKeys';
import { confirmationEnded } from '@/store/slices/bookingUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { FallbackFrom } from '@/types/flow';

/** A resumed job that is gone, or a signed-out user: nothing to tell, just forget it. */
const SILENT_ON_RESUME = ['HTTP_401', 'HTTP_403', 'HTTP_404'];

/**
 * Fallback of both confirmation steps (every error except an abort): clears the progress and
 * the saved job, refreshes the list (the booking may have been confirmed anyway), tells the
 * user, and ends the flow with `$$.done`.
 */
export function explainConfirmFailure<T extends { bookingId?: string; detail?: unknown; resumed?: boolean; runId?: string } & FallbackFrom>(
  data: T,
  unsafe: Pick<Unsafe, 'store' | 'storage' | 'cache' | 'toast' | 'monitor'>,
) {
  const bookingId = data.bookingId ?? (data.detail as { id?: string } | undefined)?.id;
  const code = data.fallbackFrom?.code ?? 'error';

  if (bookingId) unsafe.store.dispatch(confirmationEnded(bookingId));
  unsafe.storage.remove(PENDING_CONFIRM_KEY);
  unsafe.cache.invalidate(queryKeys.bookings.all);

  if (!(data.resumed && SILENT_ON_RESUME.includes(code))) {
    unsafe.toast.show('booking.confirmFailed', 'error');
    unsafe.monitor.captureError(new Error(data.fallbackFrom?.message ?? 'booking confirm failed'), { code, bookingId, runId: data.runId });
  }

  return { ...data, failed: code, $$: { done: true } };
}
