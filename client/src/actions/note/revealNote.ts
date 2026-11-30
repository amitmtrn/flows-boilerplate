import { signalOf, throwIfAborted } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { Ctx, TriggerData } from '@/types/flow';

const RENDER_WAIT_MS = 150;
const MAX_TRIES = 20;

/**
 * Brings the card of a note into view and focuses it (keyboard and screen-reader users land on
 * what just changed). The card is found by its `data-flow-id`, through the dom port: the action
 * never sees an element. The fact is announced before the list has refetched and rendered the
 * card, so a miss is tried again after a short wait, for about three seconds.
 */
export async function revealNote(data: TriggerData<{ id: string }>, unsafe: Pick<Unsafe, 'dom' | 'clock'>, ctx?: Ctx) {
  const { id } = data.detail;

  for (let attempt = 1; !unsafe.dom.scrollTo(id) && attempt < MAX_TRIES; attempt += 1) {
    await unsafe.clock.sleep(RENDER_WAIT_MS, signalOf(ctx));
    // A newer fact may have replaced this run while it waited (concurrency: latest).
    throwIfAborted(signalOf(ctx));
  }

  return { noteId: id, revealed: unsafe.dom.focus(id) };
}
