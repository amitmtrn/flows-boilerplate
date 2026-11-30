/** Every UI action on its own, with fake ports. An action only knows `data` and `unsafe`. */
import { describe, expect, it } from 'vitest';
import { readPendingJob } from '@/actions/app/readPendingJob';
import { announceConfirmed } from '@/actions/booking/announceConfirmed';
import { announceCreated } from '@/actions/booking/announceCreated';
import { assignIdempotencyKey } from '@/actions/booking/assignIdempotencyKey';
import { awaitServerJob } from '@/actions/booking/awaitServerJob';
import { createBookingOnServer } from '@/actions/booking/createBookingOnServer';
import { explainConfirmFailure } from '@/actions/booking/explainConfirmFailure';
import { forgetJob } from '@/actions/booking/forgetJob';
import { rememberJob } from '@/actions/booking/rememberJob';
import { requestConfirmation } from '@/actions/booking/requestConfirmation';
import { revealBookingRow } from '@/actions/booking/revealBookingRow';
import { rollbackAndExplain } from '@/actions/booking/rollbackAndExplain';
import { showConfirmation } from '@/actions/booking/showConfirmation';
import { showConfirmed } from '@/actions/booking/showConfirmed';
import { showPending } from '@/actions/booking/showPending';
import { validateBooking } from '@/actions/booking/validateBooking';
import { PENDING_CONFIRM_KEY } from '@/lib/booking';
import { queryKeys } from '@/lib/queryKeys';
import { confirmationStarted, pendingAdded } from '@/store/slices/bookingUiSlice';
import type { Booking } from '@/types/booking';
import type { Ctx, TriggerData } from '@/types/flow';
import { booking, fakePorts } from '../support/fakePorts';

const trigger = <D>(detail: D): TriggerData<D> => ({ event: 'x.y', detail, runId: 'run-1', source: { flowId: 'f' } });
const ctx = (signal?: AbortSignal) => ({ signal }) as unknown as Ctx;
const draft = { date: '2030-01-15', guests: 2 };

describe('validateBooking', () => {
  it('normalises the detail onto data.booking', () => {
    const { ports, mocks } = fakePorts();
    const out = validateBooking(trigger({ ...draft, note: '  hi ' }), ports);
    expect(out).toMatchObject({ booking: { ...draft, note: 'hi' }, runId: 'run-1' });
    expect(mocks.toast.show).not.toHaveBeenCalled();
  });

  it('ends the flow with an explanation for a date before today (clock port)', () => {
    const { ports, mocks } = fakePorts();
    const out = validateBooking(trigger({ date: '2030-01-09', guests: 2 }), ports);
    expect(out).toMatchObject({ rejected: 'pastDate', $$: { done: true } });
    expect(out).not.toHaveProperty('booking');
    expect(mocks.toast.show).toHaveBeenCalledWith('booking.errors.pastDate', 'error');
  });
});

describe('assignIdempotencyKey', () => {
  it('takes the key from the ids port and keeps the data', () => {
    const { ports } = fakePorts();
    expect(assignIdempotencyKey({ a: 1 }, ports)).toEqual({ a: 1, idempotencyKey: 'id-1' });
  });
});

describe('showPending', () => {
  it('adds an optimistic row keyed by the idempotency key', () => {
    const { ports, state } = fakePorts();
    const data = { booking: { ...draft, note: 'hi' }, idempotencyKey: 'k1' };
    expect(showPending(data, ports)).toBe(data);
    expect(state().bookingUi.pending).toEqual([{ tempId: 'k1', date: '2030-01-15', guests: 2, note: 'hi' }]);
  });
});

describe('createBookingOnServer', () => {
  it('calls the server flow with input, key, signal and runId, and returns the created booking', async () => {
    const { ports, mocks } = fakePorts();
    const { signal } = new AbortController();
    mocks.server.call.mockResolvedValue(booking({ _id: 'b9' }));

    const out = await createBookingOnServer({ booking: draft, idempotencyKey: 'k1', runId: 'run-1' }, ports, ctx(signal));

    expect(mocks.server.call).toHaveBeenCalledWith('booking/create_booking', { input: draft, idempotencyKey: 'k1', signal, runId: 'run-1' });
    expect(out.created._id).toBe('b9');
  });

  it('lets the server error through (the HOAs in the flow decide what happens next)', async () => {
    const { ports, mocks } = fakePorts();
    mocks.server.call.mockRejectedValue(new Error('down'));
    await expect(createBookingOnServer({ booking: draft, idempotencyKey: 'k1' }, ports)).rejects.toThrow('down');
  });
});

describe('rollbackAndExplain', () => {
  it('removes the pending row, shows an error toast, reports, and ends the flow', () => {
    const { ports, mocks, store, state } = fakePorts();
    store.dispatch(pendingAdded({ tempId: 'k1', ...draft, note: null }));
    store.dispatch(pendingAdded({ tempId: 'other', ...draft, note: null }));

    const out = rollbackAndExplain({ idempotencyKey: 'k1', runId: 'run-1', fallbackFrom: { action: 'a', message: 'boom', code: 'HTTP_500' } }, ports);

    expect(state().bookingUi.pending.map((p) => p.tempId)).toEqual(['other']);
    expect(mocks.toast.show).toHaveBeenCalledWith('booking.createFailed', 'error');
    expect(mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
    expect(mocks.monitor.captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }), expect.objectContaining({ code: 'HTTP_500' }));
    expect(out).toMatchObject({ failed: 'HTTP_500', $$: { done: true } });
  });
});

describe('showConfirmation', () => {
  it('puts the real booking in the cache, drops the temp row, toasts and invalidates', () => {
    const { ports, mocks, store, state, cached, seedCache } = fakePorts();
    store.dispatch(pendingAdded({ tempId: 'k1', ...draft, note: null }));
    seedCache(queryKeys.bookings.list(), [booking({ _id: 'old', date: '2030-02-01' })]);

    showConfirmation({ created: booking({ _id: 'b9' }), idempotencyKey: 'k1' }, ports);

    expect(cached<Booking[]>(queryKeys.bookings.list())!.map((b) => b._id)).toEqual(['b9', 'old']);
    expect(state().bookingUi.pending).toEqual([]);
    expect(mocks.toast.show).toHaveBeenCalledWith('booking.created', 'success');
    expect(mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
  });
});

describe('announceCreated / announceConfirmed', () => {
  it('emit the facts through the dom port', () => {
    const { ports, mocks } = fakePorts();
    expect(announceCreated({ created: booking({ _id: 'b9' }) }, ports)).toEqual({ bookingId: 'b9' });
    expect(announceConfirmed({ bookingId: 'b9' }, ports)).toEqual({ bookingId: 'b9' });
    expect(mocks.dom.emit.mock.calls).toEqual([['booking.created', { id: 'b9' }], ['booking.confirmed', { id: 'b9' }]]);
  });
});

describe('requestConfirmation', () => {
  it('asks the server and puts bookingId + jobId on the data', async () => {
    const { ports, mocks } = fakePorts();
    const { signal } = new AbortController();
    mocks.server.call.mockResolvedValue({ jobId: 'j1' });

    const out = await requestConfirmation(trigger({ id: 'b1' }), ports, ctx(signal));

    expect(mocks.server.call).toHaveBeenCalledWith('booking/confirm_booking', { input: { id: 'b1' }, signal, runId: 'run-1' });
    expect(out).toMatchObject({ bookingId: 'b1', jobId: 'j1' });
  });
});

describe('rememberJob / forgetJob / readPendingJob', () => {
  it('save, read back and clear the job through the storage port', () => {
    const { ports, mocks, state } = fakePorts();

    expect(readPendingJob({}, ports)).toEqual({ resumed: false, $$: { done: true } });

    rememberJob({ jobId: 'j1', bookingId: 'b1', extra: true }, ports);
    expect(mocks.storage.set).toHaveBeenCalledWith(PENDING_CONFIRM_KEY, { jobId: 'j1', bookingId: 'b1' });
    expect(state().bookingUi.confirmations).toEqual({ b1: { jobId: 'j1', progress: 0 } });

    expect(readPendingJob({ event: 'app.boot' }, ports)).toEqual({ event: 'app.boot', jobId: 'j1', bookingId: 'b1', resumed: true });

    expect(forgetJob({ a: 1 }, ports)).toEqual({ a: 1 });
    expect(mocks.storage.remove).toHaveBeenCalledWith(PENDING_CONFIRM_KEY);
    expect(readPendingJob({}, ports)).toMatchObject({ resumed: false });
  });
});

describe('awaitServerJob', () => {
  it('watches the job with the run signal and writes progress to the store', async () => {
    const { ports, mocks, store, state } = fakePorts();
    const { signal } = new AbortController();
    store.dispatch(confirmationStarted({ bookingId: 'b1', jobId: 'j1' }));
    mocks.server.watch.mockImplementation(async (_id: string, o: { onProgress: (p: object) => void }) => {
      o.onProgress({ status: 'running', progress: 55 });
      expect(state().bookingUi.confirmations.b1!.progress).toBe(55);
      return { status: 'done', progress: 100, result: null };
    });

    const out = await awaitServerJob({ jobId: 'j1', bookingId: 'b1' }, ports, ctx(signal));

    expect(mocks.server.watch).toHaveBeenCalledWith('j1', { signal, onProgress: expect.any(Function) });
    expect(out.job).toEqual({ status: 'done', progress: 100, result: null });
  });
});

describe('showConfirmed', () => {
  it('marks the booking confirmed in the cache, clears the progress, toasts and invalidates', () => {
    const { ports, mocks, store, state, cached, seedCache } = fakePorts();
    store.dispatch(confirmationStarted({ bookingId: 'b1', jobId: 'j1' }));
    seedCache(queryKeys.bookings.list(), [booking({ _id: 'b1' })]);

    showConfirmed({ bookingId: 'b1' }, ports);

    expect(cached<Booking[]>(queryKeys.bookings.list())![0]!.status).toBe('confirmed');
    expect(state().bookingUi.confirmations).toEqual({});
    expect(mocks.toast.show).toHaveBeenCalledWith('booking.confirmed', 'success');
    expect(mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
  });
});

describe('explainConfirmFailure', () => {
  const failed = (code: string) => ({ fallbackFrom: { action: 'a', message: 'm', code } });

  it('clears progress and storage, refreshes, explains and ends the flow', () => {
    const { ports, mocks, store, state } = fakePorts();
    store.dispatch(confirmationStarted({ bookingId: 'b1', jobId: 'j1' }));

    const out = explainConfirmFailure({ bookingId: 'b1', ...failed('JOB_FAILED') }, ports);

    expect(state().bookingUi.confirmations).toEqual({});
    expect(mocks.storage.remove).toHaveBeenCalledWith(PENDING_CONFIRM_KEY);
    expect(mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
    expect(mocks.toast.show).toHaveBeenCalledWith('booking.confirmFailed', 'error');
    expect(out).toMatchObject({ failed: 'JOB_FAILED', $$: { done: true } });
  });

  it('finds the booking in the trigger detail when the request itself failed', () => {
    const { ports, store, state } = fakePorts();
    store.dispatch(confirmationStarted({ bookingId: 'b1', jobId: 'j1' }));
    explainConfirmFailure({ ...trigger({ id: 'b1' }), ...failed('HTTP_409') }, ports);
    expect(state().bookingUi.confirmations).toEqual({});
  });

  it('is silent for a resumed job that is gone, but not for a fresh one', () => {
    const resumed = fakePorts();
    explainConfirmFailure({ bookingId: 'b1', resumed: true, ...failed('HTTP_404') }, resumed.ports);
    expect(resumed.mocks.toast.show).not.toHaveBeenCalled();
    expect(resumed.mocks.storage.remove).toHaveBeenCalled();

    const fresh = fakePorts();
    explainConfirmFailure({ bookingId: 'b1', ...failed('HTTP_404') }, fresh.ports);
    expect(fresh.mocks.toast.show).toHaveBeenCalledWith('booking.confirmFailed', 'error');
  });
});

describe('revealBookingRow', () => {
  it('scrolls to and focuses the row through the dom port', async () => {
    const { ports, mocks } = fakePorts();
    await expect(revealBookingRow(trigger({ id: 'b1' }), ports)).resolves.toEqual({ bookingId: 'b1', revealed: true });
    expect(mocks.dom.scrollTo.mock.calls).toEqual([['b1']]);
    expect(mocks.dom.focus).toHaveBeenCalledWith('b1');
    expect(mocks.clock.sleep).not.toHaveBeenCalled();
  });

  it('waits once (clock port, abortable) when the row is not rendered yet', async () => {
    const { ports, mocks } = fakePorts();
    const { signal } = new AbortController();
    mocks.dom.scrollTo.mockReturnValueOnce(false);
    mocks.dom.focus.mockReturnValue(false);

    await expect(revealBookingRow(trigger({ id: 'b1' }), ports, ctx(signal))).resolves.toEqual({ bookingId: 'b1', revealed: false });
    expect(mocks.clock.sleep).toHaveBeenCalledWith(50, signal);
    expect(mocks.dom.scrollTo).toHaveBeenCalledTimes(2);
  });

  it('touches nothing after the wait when the run was aborted meanwhile', async () => {
    const { ports, mocks } = fakePorts();
    const controller = new AbortController();
    mocks.dom.scrollTo.mockReturnValueOnce(false);
    mocks.clock.sleep.mockImplementationOnce(async () => { controller.abort(); });

    await expect(revealBookingRow(trigger({ id: 'b1' }), ports, ctx(controller.signal))).rejects.toMatchObject({ name: 'AbortError' });
    expect(mocks.dom.scrollTo).toHaveBeenCalledTimes(1);
    expect(mocks.dom.focus).not.toHaveBeenCalled();
  });
});
