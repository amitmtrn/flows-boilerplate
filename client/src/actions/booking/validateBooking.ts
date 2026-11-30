import { isPastDate, normalizeBooking } from '@/lib/booking';
import type { Unsafe } from '@/infra/unsafe';
import type { BookingDraft } from '@/types/booking';
import type { TriggerData } from '@/types/flow';

/**
 * The trigger already checked the detail's SHAPE with the flow's `input` schema. This step adds
 * the rule a schema cannot know (today's date, from the clock port) and normalises the draft
 * onto `data.booking`. A booking in the past ends the flow with an explanation.
 */
export function validateBooking(data: TriggerData<BookingDraft>, unsafe: Pick<Unsafe, 'clock' | 'toast'>) {
  const booking = normalizeBooking(data.detail);

  if (isPastDate(booking.date, unsafe.clock.now())) {
    unsafe.toast.show('booking.errors.pastDate', 'error');
    return { ...data, rejected: 'pastDate', $$: { done: true } };
  }

  return { ...data, booking };
}
