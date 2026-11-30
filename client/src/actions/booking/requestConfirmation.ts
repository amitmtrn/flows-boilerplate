import { signalOf } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { Ctx, TriggerData } from '@/types/flow';

/** Asks the server to confirm: it queues a job and answers 202 `{ jobId }` right away. */
export async function requestConfirmation(data: TriggerData<{ id: string }>, unsafe: Pick<Unsafe, 'server'>, ctx?: Ctx) {
  const { jobId } = await unsafe.server.call('booking/confirm_booking', {
    input: { id: data.detail.id },
    signal: signalOf(ctx),
    runId: data.runId,
  });

  return { ...data, bookingId: data.detail.id, jobId };
}
