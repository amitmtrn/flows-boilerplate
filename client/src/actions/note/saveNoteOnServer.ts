import { signalOf } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { NoteDraft } from '@/types/note';
import type { Ctx } from '@/types/flow';

/**
 * Calls the server flow: `note/create_note` for a new note, `note/update_note` for an existing
 * one. Wrapped in the flow array with `withTimeout` (whose child signal reaches `fetch` through
 * `ctx.signal`) and `withRetry`. The server still does all auth and validation.
 */
export async function saveNoteOnServer<T extends { note: NoteDraft; idempotencyKey: string; runId?: string }>(
  data: T,
  unsafe: Pick<Unsafe, 'server'>,
  ctx?: Ctx,
) {
  const { id, ...fields } = data.note;
  const options = { idempotencyKey: data.idempotencyKey, signal: signalOf(ctx), runId: data.runId };

  const saved = id
    ? await unsafe.server.call('note/update_note', { input: { id, ...fields }, ...options })
    : await unsafe.server.call('note/create_note', { input: fields, ...options });

  return { ...data, saved, created: !id };
}
