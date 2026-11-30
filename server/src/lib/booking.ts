import type { BookingResponse, BookingStatus, IBooking } from '@type/booking';

/** Limits shared by the Booking model and the flows' zod schemas. Pure constants. */
export const BOOKING_STATUSES: readonly BookingStatus[] = ['held', 'confirmed'];
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_GUESTS = 20;
export const MAX_NOTE_LENGTH = 500;

/** Projection helper (pure): a Mongoose document cannot travel on `data`. */
export function toBookingResponse(booking: IBooking): BookingResponse {
    return {
        _id: booking._id.toString(),
        date: booking.date,
        guests: booking.guests,
        note: booking.note ?? null,
        status: booking.status,
        createdAt: new Date(booking.createdAt).toISOString(),
        updatedAt: new Date(booking.updatedAt).toISOString(),
    };
}
