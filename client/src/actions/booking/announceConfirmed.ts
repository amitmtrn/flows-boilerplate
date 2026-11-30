import type { Unsafe } from '@/infra/unsafe';

/** A fact, past tense: `flows:booking.confirmed`. */
export function announceConfirmed(data: { bookingId: string }, unsafe: Pick<Unsafe, 'dom'>) {
  unsafe.dom.emit('booking.confirmed', { id: data.bookingId });
  return { bookingId: data.bookingId };
}
