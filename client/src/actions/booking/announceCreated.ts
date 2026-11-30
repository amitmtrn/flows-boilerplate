import type { Unsafe } from '@/infra/unsafe';
import type { Booking } from '@/types/booking';

/** A fact, past tense: `flows:booking.created`. Other flows (reveal_booking) react to it. */
export function announceCreated(data: { created: Booking }, unsafe: Pick<Unsafe, 'dom'>) {
  unsafe.dom.emit('booking.created', { id: data.created._id });
  return { bookingId: data.created._id };
}
