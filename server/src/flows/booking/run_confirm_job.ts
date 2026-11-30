/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/RUN_CONFIRM_JOB.TS                                  — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  No HTTP route. Run by the job worker (src/triggers/jobs.ts) for every   ║
 * ║  queued `booking.confirm` job, with { jobId, bookingId, accountId }.     ║
 * ║  A FAKE slow job: it waits, reports progress a few times, then sets the  ║
 * ║  booking to `confirmed`. When a step throws, the worker marks the job    ║
 * ║  `failed`.                                                               ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • startJob              job → running, 0 %                            ║
 * ║    • simulateSlowWork      sleep + progress events (clock/config ports)  ║
 * ║    • confirmBooking        booking.status = 'confirmed'                  ║
 * ║    • completeJob           job → done, 100 %, result { bookingId }       ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import type { Unsafe } from '@infra/unsafe';

export default [
    startJob,
    simulateSlowWork,
    confirmBooking,
    completeJob,
];

interface ConfirmJobData { jobId: string; bookingId: string; accountId: string }

async function startJob(data: ConfirmJobData, unsafe: Pick<Unsafe, 'jobs'>) {
    await unsafe.jobs.update(data.jobId, { status: 'running', progress: 0 });
    return data;
}

async function simulateSlowWork(data: ConfirmJobData, unsafe: Pick<Unsafe, 'jobs' | 'clock' | 'config'>) {
    const { steps, stepMs } = unsafe.config.confirmJob();

    for (let step = 1; step <= steps; step += 1) {
        await unsafe.clock.sleep(stepMs);
        // The last 10 % is left for the write itself.
        await unsafe.jobs.update(data.jobId, { progress: Math.round((step / steps) * 90) });
    }

    return data;
}

async function confirmBooking(data: ConfirmJobData, unsafe: Pick<Unsafe, 'models'>) {
    const booking = await unsafe.models.Booking.findOneAndUpdate(
        { _id: data.bookingId, accountId: data.accountId },
        { $set: { status: 'confirmed' } },
        { new: true },
    );

    if (!booking) throw new Error('booking not found');

    return data;
}

async function completeJob(data: ConfirmJobData, unsafe: Pick<Unsafe, 'jobs'>) {
    await unsafe.jobs.update(data.jobId, { status: 'done', progress: 100, result: { bookingId: data.bookingId } });
    return data;
}
