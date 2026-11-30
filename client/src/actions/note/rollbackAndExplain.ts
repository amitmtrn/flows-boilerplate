import { queryKeys } from '@/lib/queryKeys';
import { pendingRemoved } from '@/store/slices/noteUiSlice';
import type { Unsafe } from '@/infra/unsafe';
import type { FallbackFrom } from '@/types/flow';

/**
 * Fallback of the save step (every error except an abort): takes the optimistic state back,
 * tells the user, reports the error, and ends the flow with `$$.done` so the success steps
 * (showSaved, announceCreated) do not run.
 *
 * It also refreshes the notes: after a timeout or a network error the client cannot know whether
 * the server saved the note, so the server gets the last word.
 */
export function rollbackAndExplain<T extends { idempotencyKey?: string; runId?: string } & FallbackFrom>(
  data: T,
  unsafe: Pick<Unsafe, 'store' | 'cache' | 'toast' | 'monitor'>,
) {
  if (data.idempotencyKey) unsafe.store.dispatch(pendingRemoved(data.idempotencyKey));

  unsafe.cache.invalidate(queryKeys.notes.all);
  unsafe.toast.show('notes.saveFailed', 'error');
  unsafe.monitor.captureError(new Error(data.fallbackFrom?.message ?? 'note save failed'), {
    flow: 'note/submit_note',
    code: data.fallbackFrom?.code,
    runId: data.runId,
  });

  return { ...data, failed: data.fallbackFrom?.code ?? 'error', $$: { done: true } };
}
