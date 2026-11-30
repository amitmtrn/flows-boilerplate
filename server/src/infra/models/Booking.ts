import type mongoose from 'mongoose';
import { BOOKING_STATUSES, DATE_PATTERN, MAX_GUESTS, MAX_NOTE_LENGTH } from '@lib/booking';
import type { IBooking } from '@type/booking';

export function buildBookingModel(mongoose: typeof import('mongoose')): mongoose.Model<IBooking> {
    const { Schema } = mongoose;

    if (mongoose.models.Booking) {
        return mongoose.models.Booking as mongoose.Model<IBooking>;
    }

    const bookingSchema = new Schema({
        accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
        date: { type: String, required: true, match: DATE_PATTERN },
        guests: { type: Number, required: true, min: 1, max: MAX_GUESTS },
        note: { type: String, default: null, maxlength: MAX_NOTE_LENGTH },
        status: { type: String, enum: BOOKING_STATUSES, default: 'held' },
    }, { timestamps: true });

    // Backs the listing: an account's bookings, soonest first.
    bookingSchema.index({ accountId: 1, date: 1, createdAt: -1 });

    return mongoose.model<IBooking>('Booking', bookingSchema);
}
