/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/CREATE_BOOKING.TS                                   — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  POST /api/bookings            (optional header: Idempotency-Key)        ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip onto data.headers.ip        ║
 * ║    • handleJson            parse the request body onto data.body         ║
 * ║    • verifyAuthToken       token → data.firebaseUser (retry + timeout)   ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • validateBookingInput  body → data.input via the `input` schema      ║
 * ║    • createBooking         persist once per Idempotency-Key              ║
 * ║    • formatBooking         201, shaped by the `output` schema            ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ║  `input` and `output` are the contract: `npm run contracts` turns them   ║
 * ║  into client/src/infra/contracts.gen.ts.                                 ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { handleJson } from '@codeinkit/http-trigger/dist';
import { defineHoa, isIdempotencyError, withIdempotency, withRetry, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { DATE_PATTERN, MAX_GUESTS, MAX_NOTE_LENGTH, toBookingResponse } from '@lib/booking';
import { IDEMPOTENCY_TTL_MS, accountIdempotencyKey, idempotencyHttpError } from '@lib/idempotency';
import { parseInput, shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';
import type { BookingResponse } from '@type/booking';

export const triggers = [{ type: 'http', method: 'POST', path: 'bookings' }];

export const input = z.object({
    date: z.string().regex(DATE_PATTERN, 'date must be YYYY-MM-DD'),
    guests: z.number().int().min(1).max(MAX_GUESTS),
    note: z.string().trim().max(MAX_NOTE_LENGTH).optional(),
});

// The Booking shape is repeated in list_bookings on purpose: flows never import each other.
export const output = z.object({
    _id: z.string(),
    date: z.string(),
    guests: z.number(),
    note: z.string().nullable(),
    status: z.enum(['held', 'confirmed']),
    createdAt: z.string(),
    updatedAt: z.string(),
});

// The write is wrapped with `withIdempotency`: the first request with an Idempotency-Key claims
// the key in the `idempotency` port (Mongo, 24 h TTL), runs createBooking and stores its result.
// The same key + the same input replays that result without writing again; the same key with a
// different input is a conflict. The HOA throws an `IdempotencyError` that carries its own
// `status` (422 conflict, 409 still in progress, 400 key required) and a client-safe
// `description`; `withIdempotencyResponse` only gives it the JSON body the client reads `code`
// from. Every other error passes through untouched.
export default [
    getIP,
    handleJson,
    withRetry(withTimeout(verifyAuthToken as Action, { ms: 3000 }), {
        maxAttempts: 2,
        idempotent: true,
        backoffMs: 100,
        retryOn: (e: any) => e?.code === 'ETIMEOUT',
    }),
    getUser,
    validateBookingInput,
    withIdempotencyResponse(
        withIdempotency(createBooking as Action, {
            scope: 'booking/create_booking',
            key: accountIdempotencyKey,
            fingerprint: (data: any) => data.input,
            ttlMs: IDEMPOTENCY_TTL_MS,
        }),
    ),
    formatBooking,
];

type BookingInput = z.infer<typeof input>;

function validateBookingInput(data: { body?: unknown }) {
    return { ...data, input: parseInput(input, data.body) };
}

/**
 * Returns ONLY the booking: this result is what the idempotency store keeps for 24 h, so it must
 * not carry the request headers (the bearer token) along.
 */
async function createBooking(data: { input: BookingInput }, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const booking = new unsafe.models.Booking({
        accountId: unsafe.state.account!._id,
        date: data.input.date,
        guests: data.input.guests,
        note: data.input.note || null,
        status: 'held',
    });

    await booking.save();

    return { booking: toBookingResponse(booking) };
}

/**
 * Flow-local HOA. `withFallback` cannot do this: its fallback only sees `{ action, message, code }`,
 * not the error's `status` and `description` (and `message` holds the idempotency key).
 */
function withIdempotencyResponse(action: Action): Action {
    async function answerIdempotencyError(data: any, unsafe: any, ctx: any) {
        try {
            return await action(data, unsafe, ctx);
        } catch (error) {
            throw isIdempotencyError(error) ? idempotencyHttpError(error) : error;
        }
    }
    return defineHoa(answerIdempotencyError as Action, { wrapper: 'withIdempotencyResponse', inner: [action] });
}

function formatBooking(data: { booking: BookingResponse }) {
    return {
        status: 201,
        response: { result: shapeOutput(output, data.booking), success: true },
    };
}
