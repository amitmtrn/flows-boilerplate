/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/CONFIRM_BOOKING.TS                                  — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  POST /api/bookings/:id/confirm     → 202 { jobId }                      ║
 * ║                                                                          ║
 * ║  The long-running example: this flow only QUEUES the work. The job       ║
 * ║  worker trigger (triggers/jobs.ts) runs booking/run_confirm_job, and     ║
 * ║  the client follows it on GET /api/jobs/:id/events (SSE) or polls        ║
 * ║  GET /api/jobs/:id.                                                      ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • validateConfirmInput  params → data.input via the `input` schema    ║
 * ║    • loadOwnedBooking      ownership-scoped lookup (404 when not owned)  ║
 * ║    • queueConfirmJob       reuse the booking's active job, else create   ║
 * ║                            one (a 2nd confirm never queues a 2nd job)    ║
 * ║    • formatAccepted        202, shaped by the `output` schema            ║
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
import { HttpError } from '@lib/httpError';
import { parseInput, shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';

export const triggers = [{ type: 'http', method: 'POST', path: 'bookings/:id/confirm' }];

export const input = z.object({ id: z.string().min(1) });

export const output = z.object({ jobId: z.string() });

export default [
    getIP,
    verifyAuthToken,
    getUser,
    validateConfirmInput,
    loadOwnedBooking,
    queueConfirmJob,
    formatAccepted,
];

const CONFIRM_JOB = 'booking.confirm';

function validateConfirmInput(data: { params?: Record<string, string> }) {
    return { ...data, input: parseInput(input, data.params) };
}

async function loadOwnedBooking(data: { input: { id: string } }, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const { id } = data.input;

    if (!unsafe.models.Booking.base.isValidObjectId(id)) {
        throw new HttpError(400, 'a valid booking id is required');
    }

    const booking = await unsafe.models.Booking.findOne({ _id: id, accountId: unsafe.state.account!._id });

    // Somebody else's booking answers 404, not 403: a 403 would confirm that the id exists.
    if (!booking) throw new HttpError(404, 'booking not found');
    if (booking.status === 'confirmed') throw new HttpError(409, 'booking is already confirmed');

    return { ...data, bookingId: booking._id.toString() };
}

/**
 * A confirm for a booking that is already being confirmed (a second tab, a reload, a double
 * request) answers with the job that is doing it: the client then watches the same job.
 */
async function queueConfirmJob(data: { bookingId: string; account: { _id: string } }, unsafe: Pick<Unsafe, 'jobs'>) {
    const payload = { bookingId: data.bookingId };
    const job = await unsafe.jobs.findActive(CONFIRM_JOB, data.account._id, payload)
        ?? await unsafe.jobs.create({ type: CONFIRM_JOB, accountId: data.account._id, payload });

    return { ...data, jobId: job.id };
}

function formatAccepted(data: { jobId: string }) {
    return {
        status: 202,
        response: { result: shapeOutput(output, { jobId: data.jobId }), success: true },
    };
}
