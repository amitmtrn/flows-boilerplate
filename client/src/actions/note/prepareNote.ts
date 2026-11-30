import { normalizeNote } from '@/lib/note';
import type { NoteDraft } from '@/types/note';
import type { TriggerData } from '@/types/flow';

/**
 * The trigger already validated the detail with the flow's `input` schema (a bad detail never
 * starts the flow). This step tidies it onto `data.note`: trimmed title, tags without blanks or
 * duplicates. The server validates again: a UI flow is UX only.
 */
export function prepareNote(data: TriggerData<NoteDraft>) {
  return { ...data, note: normalizeNote(data.detail) };
}
