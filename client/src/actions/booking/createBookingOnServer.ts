import { signalOf } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { BookingDraft } from '@/types/booking';
import type { Ctx } from '@/types/flow';

/**
 * Calls the server flow `booking/create_booking`. Wrapped in the flow array with
 * `withTimeout` (whose child signal reaches `fetch` through `ctx.signal`) and `withRetry`.
 * The server still does all auth and validation: this step is UX only.
 */
export async function createBookingOnServer<T extends { booking: BookingDraft; idempotencyKey: string; runId?: string }>(
  data: T,
  unsafe: Pick<Unsafe, 'server'>,
  ctx?: Ctx,
) {
  const created = await unsafe.server.call('booking/create_booking', {
    input: data.booking,
    idempotencyKey: data.idempotencyKey,
    signal: signalOf(ctx),
    runId: data.runId,
  });

  return { ...data, created };
}
