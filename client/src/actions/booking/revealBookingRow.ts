import { signalOf, throwIfAborted } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { Ctx, TriggerData } from '@/types/flow';

const RENDER_WAIT_MS = 50;

/**
 * Brings the row of a booking into view and focuses it (keyboard and screen-reader users land
 * on what just changed). The row is found by its `data-flow-id`, through the dom port: the
 * action never sees an element. The fact is announced before React has rendered the row, so a
 * miss is retried once after a short wait.
 */
export async function revealBookingRow(data: TriggerData<{ id: string }>, unsafe: Pick<Unsafe, 'dom' | 'clock'>, ctx?: Ctx) {
  const { id } = data.detail;

  if (!unsafe.dom.scrollTo(id)) {
    await unsafe.clock.sleep(RENDER_WAIT_MS, signalOf(ctx));
    // A newer fact may have replaced this run while it waited (concurrency: latest).
    throwIfAborted(signalOf(ctx));
    unsafe.dom.scrollTo(id);
  }

  return { bookingId: id, revealed: unsafe.dom.focus(id) };
}
