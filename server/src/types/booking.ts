import type { Document, Types } from 'mongoose';

export type BookingStatus = 'held' | 'confirmed';

export interface IBooking extends Document {
    _id: Types.ObjectId;
    accountId: Types.ObjectId;
    /** Calendar date, `YYYY-MM-DD`. A string on purpose: a calendar day has no time zone. */
    date: string;
    guests: number;
    note?: string | null;
    status: BookingStatus;
    createdAt: Date;
    updatedAt: Date;
}

/** Shape returned to the client — never the raw document. Timestamps are ISO strings. */
export interface BookingResponse {
    _id: string;
    date: string;
    guests: number;
    note: string | null;
    status: BookingStatus;
    createdAt: string;
    updatedAt: string;
}
