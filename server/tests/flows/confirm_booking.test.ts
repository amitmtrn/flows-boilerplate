/** booking/list_bookings, booking/confirm_booking (202 + job), the job flow and the worker trigger. */
import { Flows } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import confirmBooking, { triggers } from '../../src/flows/booking/confirm_booking';
import listBookings, { output as listOutput } from '../../src/flows/booking/list_bookings';
import runConfirmJob from '../../src/flows/booking/run_confirm_job';
import { startJobWorker } from '../../src/triggers/jobs';
import { ACCOUNT_ID, BOOKING_ID, asModels, fakeAccountDoc, fakeBookingDoc, fakeBookingModel, fakePorts, flush, oid } from '../support/fakes';

function build() {
    const { Booking } = fakeBookingModel();
    Booking.findOne.mockResolvedValue(fakeBookingDoc());
    Booking.findOneAndUpdate.mockResolvedValue(fakeBookingDoc({ status: 'confirmed' }));
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(fakeAccountDoc({ _id: oid(ACCOUNT_ID) })) };
    const ports = fakePorts({ models: asModels({ Account, Note: {}, Booking }) });
    const flows = new Flows({ ports });
    flows.register('booking/confirm_booking', confirmBooking as Action[]);
    flows.register('booking/list_bookings', listBookings as Action[]);
    flows.register('booking/run_confirm_job', runConfirmJob as Action[]);
    const confirm = (id: string, headers: object = { authorization: 'Bearer t' }) =>
        flows.execute('booking/confirm_booking', { params: { id }, query: {}, headers }, {}) as Promise<any>;
    return { flows, ports, Booking, confirm };
}

describe('booking/list_bookings', () => {
    it('returns the account\'s bookings in the shape of `output`', async () => {
        const { flows, Booking } = build();
        const limit = jest.fn().mockResolvedValue([fakeBookingDoc(), fakeBookingDoc({ _id: oid('c'.repeat(24)), status: 'confirmed', note: 'hi' })]);
        const sort = jest.fn(() => ({ limit }));
        Booking.find.mockReturnValue({ sort });

        const out: any = await flows.execute('booking/list_bookings', { headers: { authorization: 'Bearer t' } }, {});

        expect(String(Booking.find.mock.calls[0][0].accountId)).toBe(ACCOUNT_ID);
        expect(sort).toHaveBeenCalledWith({ date: 1, createdAt: -1 });
        expect(listOutput.safeParse(out.response.result).success).toBe(true);
        expect(out.response.result.map((b: any) => b.status)).toEqual(['held', 'confirmed']);
    });

    it('answers 401 without a token', async () => {
        const { flows } = build();
        await expect(flows.execute('booking/list_bookings', { headers: {} }, {})).rejects.toMatchObject({ status: 401 });
    });
});

describe('booking/confirm_booking', () => {
    it('declares POST /api/bookings/:id/confirm', () => {
        expect(triggers).toEqual([{ type: 'http', method: 'POST', path: 'bookings/:id/confirm' }]);
    });

    it('queues a job owned by the caller and answers 202 { jobId }', async () => {
        const { confirm, ports, Booking } = build();
        const out = await confirm(BOOKING_ID);

        expect(out.status).toBe(202);
        expect(out.response).toEqual({ result: { jobId: expect.any(String) }, success: true });
        expect(String(Booking.findOne.mock.calls[0][0].accountId)).toBe(ACCOUNT_ID);

        const job = await ports.jobs.get(out.response.result.jobId);
        expect(job).toMatchObject({ type: 'booking.confirm', accountId: ACCOUNT_ID, status: 'queued', payload: { bookingId: BOOKING_ID } });
    });

    it('a second confirm while the job is queued or running returns the same jobId and queues nothing', async () => {
        const { confirm, ports } = build();

        const first = await confirm(BOOKING_ID);
        const whileQueued = await confirm(BOOKING_ID);
        await ports.jobs.update(first.response.result.jobId, { status: 'running', progress: 40 });
        const whileRunning = await confirm(BOOKING_ID);

        expect(whileQueued.status).toBe(202);
        expect(whileQueued.response.result.jobId).toBe(first.response.result.jobId);
        expect(whileRunning.response.result.jobId).toBe(first.response.result.jobId);
        expect(ports.jobs.create).toHaveBeenCalledTimes(1);
        expect(ports.jobs.findActive).toHaveBeenCalledWith('booking.confirm', ACCOUNT_ID, { bookingId: BOOKING_ID });
    });

    it('does not reuse the job of another booking or of another account', async () => {
        const { confirm, ports, Booking } = build();
        const OTHER = 'c'.repeat(24);
        await ports.jobs.create({ type: 'booking.confirm', accountId: 'f'.repeat(24), payload: { bookingId: BOOKING_ID } });

        const mine = await confirm(BOOKING_ID);
        Booking.findOne.mockResolvedValueOnce(fakeBookingDoc({ _id: oid(OTHER) }));
        const other = await confirm(OTHER);

        const ids = [mine.response.result.jobId, other.response.result.jobId];
        expect(new Set(ids).size).toBe(2);
        expect((await ports.jobs.get(ids[0]))!.accountId).toBe(ACCOUNT_ID);
        expect(ports.jobs.create).toHaveBeenCalledTimes(3);
    });

    it('queues a fresh job after the previous one failed', async () => {
        const { confirm, ports } = build();
        const first = await confirm(BOOKING_ID);
        await ports.jobs.update(first.response.result.jobId, { status: 'failed', error: 'the job failed' });

        const second = await confirm(BOOKING_ID);
        expect(second.response.result.jobId).not.toBe(first.response.result.jobId);
    });

    it('answers 404 for a booking of another account, 409 when already confirmed, 400 for a bad id, 401 without a token', async () => {
        const { confirm, Booking, ports } = build();
        const { create } = ports.jobs;

        Booking.findOne.mockResolvedValueOnce(null);
        await expect(confirm(BOOKING_ID)).rejects.toMatchObject({ status: 404 });
        Booking.findOne.mockResolvedValueOnce(fakeBookingDoc({ status: 'confirmed' }));
        await expect(confirm(BOOKING_ID)).rejects.toMatchObject({ status: 409 });
        await expect(confirm('nope')).rejects.toMatchObject({ status: 400 });
        await expect(confirm(BOOKING_ID, {})).rejects.toMatchObject({ status: 401 });
        expect(create).not.toHaveBeenCalled();
    });
});

describe('booking/run_confirm_job + the job worker trigger', () => {
    it('runs the queued job: progress events, then the booking is confirmed and the job is done', async () => {
        const { flows, ports, Booking, confirm } = build();
        const stop = startJobWorker(flows, ports);

        const { response } = await confirm(BOOKING_ID);
        await flush();
        const job = (await ports.jobs.get(response.result.jobId))!;

        expect(job.status).toBe('done');
        expect(job.result).toEqual({ bookingId: BOOKING_ID });
        expect(job.events.map((e) => [e.id, e.type, e.data.progress])).toEqual([
            [1, 'progress', 0], [2, 'progress', 30], [3, 'progress', 60], [4, 'progress', 90], [5, 'done', 100],
        ]);
        expect(ports.clock.sleep).toHaveBeenCalledTimes(3);
        expect(Booking.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: BOOKING_ID, accountId: ACCOUNT_ID }, { $set: { status: 'confirmed' } }, { new: true },
        );
        stop();
    });

    it('two confirms run ONE job; once it is done, a new confirm answers 409 already confirmed', async () => {
        const { flows, ports, Booking, confirm } = build();
        startJobWorker(flows, ports);
        // Keep the job in its first work step until the second confirm has been answered.
        let finishWork: () => void = () => undefined;
        ports.clock.sleep.mockImplementationOnce(() => new Promise<undefined>((resolve) => { finishWork = () => resolve(undefined); }));

        const a = await confirm(BOOKING_ID);
        await flush();
        expect((await ports.jobs.get(a.response.result.jobId))!.status).toBe('running');
        const b = await confirm(BOOKING_ID);
        expect(b.response.result.jobId).toBe(a.response.result.jobId);

        finishWork();
        await flush();

        expect((await ports.jobs.get(a.response.result.jobId))!.status).toBe('done');
        expect(Booking.findOneAndUpdate).toHaveBeenCalledTimes(1);

        // The job set the booking to confirmed: the model now returns it that way.
        Booking.findOne.mockResolvedValue(fakeBookingDoc({ status: 'confirmed' }));
        await expect(confirm(BOOKING_ID)).rejects.toMatchObject({ status: 409, description: 'booking is already confirmed' });
        expect(ports.jobs.create).toHaveBeenCalledTimes(1);
    });

    it('marks the job failed, without leaking the error, when the flow throws', async () => {
        const { flows, ports, Booking, confirm } = build();
        Booking.findOneAndUpdate.mockRejectedValue(new Error('mongo exploded at 10.0.0.3'));
        startJobWorker(flows, ports);

        const { response } = await confirm(BOOKING_ID);
        await flush();
        const job = (await ports.jobs.get(response.result.jobId))!;

        expect(job.status).toBe('failed');
        expect(job.error).toBe('the job failed');
        expect(job.events[job.events.length - 1]).toMatchObject({ type: 'failed' });
        expect(ports.log.error).toHaveBeenCalledWith('job failed', expect.objectContaining({ message: 'mongo exploded at 10.0.0.3' }));
    });

    it('does not run after the worker is stopped, and ignores unknown job types', async () => {
        const { flows, ports } = build();
        const execute = jest.spyOn(flows, 'execute');
        const stop = startJobWorker(flows, ports);

        await ports.jobs.create({ type: 'unknown.type', accountId: ACCOUNT_ID });
        expect(execute).not.toHaveBeenCalled();
        expect(ports.log.warn).toHaveBeenCalledWith('no flow for job type', expect.any(Object));

        stop();
        await ports.jobs.create({ type: 'booking.confirm', accountId: ACCOUNT_ID, payload: { bookingId: BOOKING_ID } });
        expect(execute).not.toHaveBeenCalled();
    });
});
