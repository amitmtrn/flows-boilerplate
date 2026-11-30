import { queryKeys } from '@/lib/queryKeys';
import { pendingRemoved } from '@/store/slices/bookingUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { FallbackFrom } from '@/types/flow';

/**
 * Fallback of the create step (every error except an abort): takes the optimistic row back,
 * tells the user, reports the error, and ends the flow with `$$.done` so the success steps
 * (showConfirmation, announceCreated) do not run.
 *
 * It also refreshes the list: after a timeout or a network error the client cannot know whether
 * the server created the booking, so the server gets the last word.
 */
export function rollbackAndExplain<T extends { idempotencyKey?: string; runId?: string } & FallbackFrom>(
  data: T,
  unsafe: Pick<Unsafe, 'store' | 'cache' | 'toast' | 'monitor'>,
) {
  if (data.idempotencyKey) unsafe.store.dispatch(pendingRemoved(data.idempotencyKey));

  unsafe.cache.invalidate(queryKeys.bookings.all);
  unsafe.toast.show('booking.createFailed', 'error');
  unsafe.monitor.captureError(new Error(data.fallbackFrom?.message ?? 'booking create failed'), {
    flow: 'booking/submit_booking',
    code: data.fallbackFrom?.code,
    runId: data.runId,
  });

  return { ...data, failed: data.fallbackFrom?.code ?? 'error', $$: { done: true } };
}
