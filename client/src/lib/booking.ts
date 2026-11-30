/** Pure booking helpers shared by the UI flows, their actions and the components. */
import { SESSION_KEYS } from '@/lib/storageKeys';
import type { Booking, BookingDraft, PendingBooking } from '@/types/booking';

/** Mirrors the limits of server/src/lib/booking.ts (the server validates again). */
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_GUESTS = 20;
export const MAX_NOTE_LENGTH = 500;

/** Storage-port key of the confirmation job that is being watched, so a reload can resume it. */
export const PENDING_CONFIRM_KEY = SESSION_KEYS.pendingConfirm;

/** `YYYY-MM-DD` of the given instant in the local time zone. */
export function localDate(nowMs: number): string {
  const d = new Date(nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** ISO dates compare correctly as strings. */
export function isPastDate(date: string, nowMs: number): boolean {
  return date < localDate(nowMs);
}

/** Trims the note and drops it when it is empty. */
export function normalizeBooking(draft: BookingDraft): BookingDraft {
  const note = draft.note?.trim();
  return note ? { date: draft.date, guests: draft.guests, note } : { date: draft.date, guests: draft.guests };
}

export function toPendingBooking(tempId: string, draft: BookingDraft): PendingBooking {
  return { tempId, date: draft.date, guests: draft.guests, note: draft.note ?? null };
}

const byDate = (a: Booking, b: Booking) => a.date.localeCompare(b.date) || b.createdAt.localeCompare(a.createdAt);

/** The cached list with `booking` added (or replaced), in the server's order: soonest first. */
export function upsertBooking(list: Booking[] | undefined, booking: Booking): Booking[] {
  return [...(list ?? []).filter((b) => b._id !== booking._id), booking].sort(byDate);
}

/** The cached list with one booking marked confirmed. */
export function markConfirmed(list: Booking[] | undefined, id: string): Booking[] {
  return (list ?? []).map((b) => (b._id === id ? { ...b, status: 'confirmed' as const } : b));
}

/** A calendar date for display. `locale` comes from i18n; the date is read as a local day. */
export function formatBookingDate(date: string, locale: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(year, month - 1, day));
}
