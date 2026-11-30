/**
 * booking/submit_booking: the whole array, on the real engine and trigger, in Node, with a fake
 * server port. Happy path, fallback + rollback, retry, timeout, abort, drop, invalid detail.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '@codeinkit/flows/core';
import { getHoaMeta, innermostAction } from '@codeinkit/flows-hoa';
import submitBooking, { input, triggers } from '@/flows/booking/submit_booking';
import { createBookingOnServer } from '@/actions/booking/createBookingOnServer';
import { queryKeys } from '@/lib/queryKeys';
import { ServerFlowError } from '@/lib/serverFlowError';
import type { Booking } from '@/types/booking';
import { booking, deferred, fakePorts, flush } from '../support/fakePorts';
import { startRuntime } from '../support/runtime';

const DETAIL = { date: '2030-01-15', guests: 2, note: ' window ' };
const transient = () => new ServerFlowError({ status: 503, code: 'HTTP_503', message: 'unavailable', retriable: true });
const rejected = () => new ServerFlowError({ status: 400, code: 'HTTP_400', message: 'guests: too many', retriable: false });

function setup() {
  const fakes = fakePorts();
  return { ...fakes, ...startRuntime(fakes) };
}

afterEach(() => { vi.useRealTimers(); });

describe('booking/submit_booking: shape', () => {
  it('listens to the command booking.submit and drops a second one while running', () => {
    expect(triggers).toEqual([{ type: 'dom', event: 'booking.submit', concurrency: 'drop' }]);
  });

  it('wraps the server call as withFallback(withRetry(withTimeout(createBookingOnServer)))', () => {
    const step = submitBooking[3] as Action;
    const retry = getHoaMeta(step)!.inner[0];
    expect(getHoaMeta(step)?.wrapper).toBe('withFallback');
    expect(getHoaMeta(retry)).toMatchObject({ wrapper: 'withRetry', options: { maxAttempts: 3, idempotent: 'via-key', backoffMs: 1000, factor: 2, jitter: false } });
    expect(getHoaMeta(getHoaMeta(retry)!.inner[0])).toMatchObject({ wrapper: 'withTimeout', options: { ms: 8000 } });
    expect(innermostAction(step)).toBe(createBookingOnServer);
    expect(submitBooking.map((a) => innermostAction(a as Action).name)).toEqual([
      'validateBooking', 'assignIdempotencyKey', 'showPending', 'createBookingOnServer', 'showConfirmation', 'announceCreated',
    ]);
  });
});

describe('booking/submit_booking: happy path', () => {
  it('shows a pending row at once, then swaps it for the server booking and announces it', async () => {
    const t = setup();
    const call = deferred<Booking>();
    t.mocks.server.call.mockReturnValue(call.promise);
    t.seedCache(queryKeys.bookings.list(), [booking({ _id: 'old', date: '2030-03-01' })]);

    expect(t.emit('booking.submit', DETAIL)).toBe(true);
    await flush();

    // While the server is thinking: optimistic row, status running, nothing announced.
    expect(t.statusOf('booking.submit')).toMatchObject({ status: 'running', flowId: 'booking/submit_booking' });
    expect(t.state().bookingUi.pending).toEqual([{ tempId: 'id-2', date: '2030-01-15', guests: 2, note: 'window' }]);
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();

    call.resolve(booking({ _id: 'b9' }));
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.mocks.server.call).toHaveBeenCalledWith('booking/create_booking', {
      input: { date: '2030-01-15', guests: 2, note: 'window' },
      idempotencyKey: 'id-2',
      runId: 'id-1',
      signal: expect.any(AbortSignal),
    });
    expect(t.state().bookingUi.pending).toEqual([]);
    expect(t.cached<Booking[]>(queryKeys.bookings.list())!.map((b) => b._id)).toEqual(['b9', 'old']);
    expect(t.mocks.toast.show).toHaveBeenCalledWith('booking.created', 'success');
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('booking.created', { id: 'b9' });
    expect(t.statusOf('booking.submit')).toMatchObject({ status: 'done', error: null });
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
  });
});

describe('booking/submit_booking: failure', () => {
  it('falls back: rolls the pending row back, explains, and skips the success steps', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(rejected());

    t.emit('booking.submit', DETAIL);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1); // a 400 is not transient: no retry
    expect(t.state().bookingUi.pending).toEqual([]);
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.createFailed', 'error']]);
    expect(t.mocks.monitor.captureError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'guests: too many' }),
      expect.objectContaining({ flow: 'booking/submit_booking', code: 'HTTP_400', runId: 'id-1' }),
    );
    expect(t.mocks.cache.set).not.toHaveBeenCalled();
    // The list is refreshed: after an ambiguous failure only the server knows what exists.
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['bookings']);
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    // The fallback handled it and ended the flow with $$.done: the run itself is `done`, not `error`.
    expect(t.names('booking.submit')).toEqual(['running', 'done']);
  });

  it('retries a transient error once with the SAME idempotency key, then succeeds', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValueOnce(transient()).mockResolvedValueOnce(booking({ _id: 'b9' }));

    t.emit('booking.submit', DETAIL);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(2);
    expect(t.mocks.server.call.mock.calls.map(([, o]) => o.idempotencyKey)).toEqual(['id-2', 'id-2']);
    expect(t.mocks.clock.sleep).toHaveBeenCalledTimes(1); // the backoff, through the clock port
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.created', 'success']]);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('booking.created', { id: 'b9' });
    expect(t.state().bookingUi.pending).toEqual([]);
  });

  it('gives up after three transient failures and rolls back', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(transient());

    t.emit('booking.submit', DETAIL);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(3);
    expect((t.mocks.clock.sleep.mock.calls as unknown[][]).map(([ms]) => ms)).toEqual([1000, 2000]); // growing backoff, no jitter
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.createFailed', 'error']]);
    expect(t.state().bookingUi.pending).toEqual([]);
  });

  it('times an attempt out after 8 s, aborts its request through the signal, and retries', async () => {
    vi.useFakeTimers();
    const t = setup();
    const signals: AbortSignal[] = [];
    t.mocks.server.call
      .mockImplementationOnce((_id: string, o: { signal: AbortSignal }) => { signals.push(o.signal); return new Promise(() => undefined); })
      .mockImplementationOnce(async (_id: string, o: { signal: AbortSignal }) => { signals.push(o.signal); return booking({ _id: 'b9' }); });

    t.emit('booking.submit', DETAIL);
    await vi.advanceTimersByTimeAsync(7999);
    expect(signals[0]!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(50);

    expect(signals[0]!.aborted).toBe(true);
    expect((signals[0]!.reason as { code: string }).code).toBe('ETIMEOUT');
    expect(signals[1]!.aborted).toBe(false);
    expect(t.mocks.server.call).toHaveBeenCalledTimes(2);
    expect(t.names('booking.submit')).toEqual(['running', 'done']);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('booking.created', { id: 'b9' });
  });
});

describe('booking/submit_booking: the server finishes a write the client timed out on', () => {
  it('timeout, then 409 in progress, then the 201 replay: confirms with one key, no rollback', async () => {
    vi.useFakeTimers();
    const t = setup();
    const inProgress = new ServerFlowError({ status: 409, code: 'EIDEMPOTENCY_IN_PROGRESS', message: 'still in progress', retriable: true });
    t.mocks.server.call
      .mockImplementationOnce(() => new Promise(() => undefined))   // attempt 1: the server is slow, the client gives up at 8 s
      .mockRejectedValueOnce(inProgress)                             // attempt 2: the first request still holds the key
      .mockResolvedValueOnce(booking({ _id: 'b9' }));                // attempt 3: the stored 201 is replayed

    t.emit('booking.submit', DETAIL);
    await vi.advanceTimersByTimeAsync(8000);
    await vi.advanceTimersByTimeAsync(50);

    expect(t.mocks.server.call).toHaveBeenCalledTimes(3);
    expect(t.mocks.server.call.mock.calls.map(([, o]) => o.idempotencyKey)).toEqual(['id-2', 'id-2', 'id-2']);
    expect((t.mocks.clock.sleep.mock.calls as unknown[][]).map(([ms]) => ms)).toEqual([1000, 2000]);

    // The success steps ran: showConfirmation + announceCreated.
    expect(t.cached<Booking[]>(queryKeys.bookings.list())!.map((b) => b._id)).toEqual(['b9']);
    expect(t.state().bookingUi.pending).toEqual([]);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('booking.created', { id: 'b9' });
    // No rollback: one toast, the success one, and nothing reported.
    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.created', 'success']]);
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
    expect(t.names('booking.submit')).toEqual(['running', 'done']);
  });

  it('an abort during the backoff is still not retried', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(transient());
    t.mocks.clock.sleep.mockImplementationOnce(() => new Promise(() => undefined)); // parked in the backoff

    t.emit('booking.submit', DETAIL);
    await flush();
    t.release();
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.names('booking.submit')).toEqual(['running', 'cancelled']);
    expect(t.mocks.toast.show).not.toHaveBeenCalled();
  });
});

describe('booking/submit_booking: abort is not failure', () => {
  it('cancels the run without a fallback when the route scope is released', async () => {
    const t = setup();
    // Behaves like fetch: rejects with the signal's reason when it aborts.
    t.mocks.server.call.mockImplementation((_id: string, o: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
      o.signal.addEventListener('abort', () => reject(o.signal.reason));
    }));

    t.emit('booking.submit', DETAIL);
    await flush();
    const { signal } = t.mocks.server.call.mock.calls[0]![1];
    expect(t.state().bookingUi.pending).toHaveLength(1);

    t.release(); // the Booking page unmounts
    await flush();

    expect(signal.aborted).toBe(true);
    expect(t.names('booking.submit')).toEqual(['running', 'cancelled']);
    expect(t.statusOf('booking.submit')).toMatchObject({ status: 'cancelled', error: { name: 'AbortError' } });
    // No fallback ran: nothing was explained or reported, and no retry was made.
    expect(t.mocks.toast.show).not.toHaveBeenCalled();
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    // The optimistic row does not outlive the cancelled run.
    expect(t.state().bookingUi.pending).toEqual([]);
    // And the event has no listener any more.
    expect(t.emit('booking.submit', DETAIL)).toBe(false);
  });
});

describe('booking/submit_booking: at the trigger', () => {
  it('drops a second submit while the first is running', async () => {
    const t = setup();
    const call = deferred<Booking>();
    t.mocks.server.call.mockReturnValue(call.promise);

    t.emit('booking.submit', DETAIL);
    t.emit('booking.submit', DETAIL);
    await flush();

    expect(t.names('booking.submit')).toEqual(['running', 'dropped']);
    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.state().bookingUi.pending).toHaveLength(1);
    // `dropped` does not overwrite the status of the run that is still going.
    expect(t.statusOf('booking.submit')).toMatchObject({ status: 'running', runId: 'id-1' });

    call.resolve(booking());
    await flush();
    expect(t.statusOf('booking.submit')!.status).toBe('done');
  });

  it.each([
    ['guests as a string', { date: '2030-01-15', guests: '2' }],
    ['a malformed date', { date: '15.1.2030', guests: 2 }],
    ['too many guests', { date: '2030-01-15', guests: 21 }],
    ['no detail', undefined],
  ])('never starts the flow for an invalid detail (%s), and reports it', async (_name, detail) => {
    const t = setup();
    t.emit('booking.submit', detail);
    await flush();

    expect(t.names('booking.submit')).toEqual(['invalid']);
    expect(t.statusOf('booking.submit')).toMatchObject({ status: 'invalid', error: { code: 'INVALID_DETAIL' } });
    expect(t.mocks.monitor.captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'invalid', event: 'booking.submit' }));
    expect(t.mocks.ids.uuid).toHaveBeenCalledTimes(1); // only the runId: assignIdempotencyKey never ran
    expect(t.mocks.server.call).not.toHaveBeenCalled();
    expect(t.state().bookingUi.pending).toEqual([]);
    expect(input.safeParse(detail).success).toBe(false);
  });

  it('ends early, with an explanation, for a date in the past', async () => {
    const t = setup();
    t.emit('booking.submit', { date: '2030-01-09', guests: 2 });
    await flush();

    expect(t.mocks.toast.show.mock.calls).toEqual([['booking.errors.pastDate', 'error']]);
    expect(t.mocks.server.call).not.toHaveBeenCalled();
    expect(t.state().bookingUi.pending).toEqual([]);
    expect(t.names('booking.submit')).toEqual(['running', 'done']);
  });
});
