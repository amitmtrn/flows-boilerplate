/**
 * booking/confirm_booking (202 → job → continue) and app/init (resume after a reload), on the
 * real engine and trigger, in Node, with a fake server port.
 */
import { describe, expect, it } from 'vitest';
import { PENDING_CONFIRM_KEY } from '@/lib/booking';
import { queryKeys } from '@/lib/queryKeys';
import { ServerFlowError } from '@/lib/serverFlowError';
import type { Booking, JobOutcome, JobProgress } from '@/types/booking';
import { booking, deferred, fakePorts, flush } from '../support/fakePorts';
import { startRuntime } from '../support/runtime';

const DONE: JobOutcome = { status: 'done', progress: 100, result: { bookingId: 'b1' } };
const failure = (status: number, code: string) => new ServerFlowError({ status, code, message: code, retriable: false });

function setup(options: { scope?: boolean } = {}) {
  const fakes = fakePorts();
  const t = { ...fakes, ...startRuntime(fakes, options) };
  t.seedCache(queryKeys.bookings.list(), [booking({ _id: 'b1' }), booking({ _id: 'b2' })]);
  const watch = deferred<JobOutcome>();
  let onProgress: (p: JobProgress) => void = () => undefined;
  t.mocks.server.call.mockResolvedValue({ jobId: 'j1' });
  t.mocks.server.watch.mockImplementation((_jobId: string, o: { signal: AbortSignal; onProgress: typeof onProgress }) => {
    onProgress = o.onProgress;
    o.signal.addEventListener('abort', () => watch.reject(o.signal.reason));
    return watch.promise;
  });
  return { ...t, watch, progress: (progress: number) => onProgress({ status: 'running', progress }) };
}

describe('booking/confirm_booking', () => {
  it('gets a jobId, saves it, follows the job with progress in the store, then confirms in the UI', async () => {
    const t = setup();

    expect(t.emit('booking.confirm', { id: 'b1' })).toBe(true);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledWith('booking/confirm_booking', { input: { id: 'b1' }, runId: 'id-1', signal: expect.any(AbortSignal) });
    expect(t.mocks.storage.set).toHaveBeenCalledWith(PENDING_CONFIRM_KEY, { jobId: 'j1', bookingId: 'b1' });
    expect(t.mocks.server.watch).toHaveBeenCalledWith('j1', { signal: expect.any(AbortSignal), onProgress: expect.any(Function) });
    expect(t.state().bookingUi.confirmations).toEqual({ b1: { jobId: 'j1', progress: 0 } });
    expect(t.statusOf('booking.confirm')!.status).toBe('running');

    t.progress(30);
    t.progress(60);
    t.progress(45); // a replayed event after a reconnect: progress never goes backwards
    expect(t.state().bookingUi.confirmations.b1!.progress).toBe(60);

    t.watch.resolve(DONE);
    await flush();

    expect(t.cached<Booking[]>(queryKeys.bookings.list())!.map((b) => [b._id, b.status])).toEqual([['b1', 'confirmed'], ['b2', 'held']]);
    expect(t.state().bookingUi.confirmations).toEqual({});
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.confirmed', 'success']]);
    expect(t.mocks.storage.get(PENDING_CONFIRM_KEY)).toBeNull();
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('booking.confirmed', { id: 'b1' });
    expect(t.names('booking.confirm')).toEqual(['running', 'done']);
  });

  it('explains a failed job, clears the progress and the saved job, and announces nothing', async () => {
    const t = setup();
    t.emit('booking.confirm', { id: 'b1' });
    await flush();

    t.watch.reject(failure(200, 'JOB_FAILED'));
    await flush();

    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.confirmFailed', 'error']]);
    expect(t.mocks.monitor.captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ code: 'JOB_FAILED', bookingId: 'b1' }));
    expect(t.state().bookingUi.confirmations).toEqual({});
    expect(t.mocks.storage.get(PENDING_CONFIRM_KEY)).toBeNull();
    expect(t.cached<Booking[]>(queryKeys.bookings.list())![0]!.status).toBe('held');
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    expect(t.names('booking.confirm')).toEqual(['running', 'done']);
  });

  it('explains a rejected request (409 already confirmed) without watching anything', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(failure(409, 'HTTP_409'));

    t.emit('booking.confirm', { id: 'b1' });
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1); // not idempotent: never retried
    expect(t.mocks.server.watch).not.toHaveBeenCalled();
    expect(t.mocks.storage.set).not.toHaveBeenCalled();
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.confirmFailed', 'error']]);
    expect(t.state().bookingUi.confirmations).toEqual({});
  });

  it('abort is not failure: the run is cancelled, nothing is explained, and the job stays saved for a resume', async () => {
    const t = setup();
    t.emit('booking.confirm', { id: 'b1' });
    await flush();
    t.progress(40);

    t.release(); // the Booking page unmounts while the job runs
    await flush();

    expect(t.mocks.server.watch.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(t.names('booking.confirm')).toEqual(['running', 'cancelled']);
    expect(t.mocks.toast.show).not.toHaveBeenCalled();
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    expect(t.state().bookingUi.confirmations).toEqual({});
    expect(t.mocks.storage.get(PENDING_CONFIRM_KEY)).toEqual({ jobId: 'j1', bookingId: 'b1' });
  });

  it('never starts for a detail without an id', async () => {
    const t = setup();
    t.emit('booking.confirm', { id: '' });
    await flush();
    expect(t.names('booking.confirm')).toEqual(['invalid']);
    expect(t.mocks.server.call).not.toHaveBeenCalled();
  });
});

describe('app/init: resume after a reload', () => {
  it('re-attaches to the saved job and finishes the confirmation, without the booking route mounted', async () => {
    const t = setup({ scope: false });
    t.mocks.storage.set(PENDING_CONFIRM_KEY, { jobId: 'j7', bookingId: 'b2' });

    expect(t.emit('app.boot', {})).toBe(true);
    await flush();

    expect(t.mocks.server.call).not.toHaveBeenCalled(); // no second confirm request: only the watch
    expect(t.mocks.server.watch).toHaveBeenCalledWith('j7', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(t.state().bookingUi.confirmations).toEqual({ b2: { jobId: 'j7', progress: 0 } });

    t.progress(80);
    expect(t.state().bookingUi.confirmations.b2!.progress).toBe(80);
    t.watch.resolve({ ...DONE, result: { bookingId: 'b2' } });
    await flush();

    expect(t.cached<Booking[]>(queryKeys.bookings.list())!.map((b) => b.status)).toEqual(['held', 'confirmed']);
    expect(t.mocks.storage.get(PENDING_CONFIRM_KEY)).toBeNull();
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.confirmed', 'success']]);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('booking.confirmed', { id: 'b2' });
    expect(t.names('app.boot')).toEqual(['running', 'done']);
  });

  it('does nothing when no job is saved', async () => {
    const t = setup({ scope: false });
    t.emit('app.boot', {});
    await flush();

    expect(t.mocks.server.watch).not.toHaveBeenCalled();
    expect(t.mocks.toast.show).not.toHaveBeenCalled();
    expect(t.state().bookingUi.confirmations).toEqual({});
    expect(t.names('app.boot')).toEqual(['running', 'done']);
  });

  it.each([[404, 'HTTP_404'], [401, 'HTTP_401']])('forgets a job that is gone or not reachable (%i) without bothering the user', async (status, code) => {
    const t = setup({ scope: false });
    t.mocks.storage.set(PENDING_CONFIRM_KEY, { jobId: 'j7', bookingId: 'b2' });
    t.emit('app.boot', {});
    await flush();

    t.watch.reject(failure(status, code));
    await flush();

    expect(t.mocks.toast.show).not.toHaveBeenCalled();
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
    expect(t.mocks.storage.get(PENDING_CONFIRM_KEY)).toBeNull();
    expect(t.state().bookingUi.confirmations).toEqual({});
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
  });

  it('tells the user when the resumed job failed', async () => {
    const t = setup({ scope: false });
    t.mocks.storage.set(PENDING_CONFIRM_KEY, { jobId: 'j7', bookingId: 'b2' });
    t.emit('app.boot', {});
    await flush();

    t.watch.reject(failure(200, 'JOB_FAILED'));
    await flush();
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.confirmFailed', 'error']]);
  });

  it('ignores a corrupt storage entry', async () => {
    const t = setup({ scope: false });
    t.mocks.storage.set(PENDING_CONFIRM_KEY, { jobId: 7 });
    t.emit('app.boot', {});
    await flush();
    expect(t.mocks.server.watch).not.toHaveBeenCalled();
  });
});
