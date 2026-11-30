import { confirmationProgressed } from '@/store/slices/bookingUiSlice';
import { signalOf } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { PendingConfirmation } from '@/types/booking';
import type { Ctx } from '@/types/flow';

/**
 * Follows the job to its end with `server.watch` (SSE, polling fallback), writing every
 * progress event to the store. Resolves when the job is done; rejects when it failed, or with
 * the abort reason when the run is cancelled.
 */
export async function awaitServerJob<T extends PendingConfirmation>(data: T, unsafe: Pick<Unsafe, 'server' | 'store'>, ctx?: Ctx) {
  const job = await unsafe.server.watch(data.jobId, {
    signal: signalOf(ctx),
    onProgress: ({ progress }) => unsafe.store.dispatch(confirmationProgressed({ bookingId: data.bookingId, progress })),
  });

  return { ...data, job };
}
