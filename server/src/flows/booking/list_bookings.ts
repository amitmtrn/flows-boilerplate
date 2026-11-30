/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/LIST_BOOKINGS.TS                                    — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/bookings          the read behind the client's useBookings()   ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • queryBookings         the account's bookings, soonest first         ║
 * ║    • formatBookings        shaped by the `output` schema                 ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { toBookingResponse } from '@lib/booking';
import { shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';
import type { BookingResponse } from '@type/booking';

export const triggers = [{ type: 'http', method: 'GET', path: 'bookings' }];

export const input = z.object({});

// The Booking shape is repeated in create_booking on purpose: flows never import each other.
export const output = z.array(z.object({
    _id: z.string(),
    date: z.string(),
    guests: z.number(),
    note: z.string().nullable(),
    status: z.enum(['held', 'confirmed']),
    createdAt: z.string(),
    updatedAt: z.string(),
}));

export default [
    getIP,
    verifyAuthToken,
    getUser,
    queryBookings,
    formatBookings,
];

const MAX_BOOKINGS = 200;

async function queryBookings(data: object, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const documents = await unsafe.models.Booking
        .find({ accountId: unsafe.state.account!._id })
        .sort({ date: 1, createdAt: -1 })
        .limit(MAX_BOOKINGS);

    const bookings: BookingResponse[] = documents.map(toBookingResponse);

    return { ...data, bookings };
}

function formatBookings(data: { bookings: BookingResponse[] }) {
    return {
        response: { result: shapeOutput(output, data.bookings), success: true },
    };
}
