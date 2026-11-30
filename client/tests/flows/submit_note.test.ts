/**
 * note/submit_note: the whole array, on the real engine and trigger, in Node, with a fake server
 * port. Happy path (create and edit), fallback + rollback, retry, timeout, abort, drop, invalid
 * detail. note/reveal_note, the flow that reacts to the announced fact, is covered at the end.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '@codeinkit/flows/core';
import { getHoaMeta, innermostAction } from '@codeinkit/flows-hoa';
import submitNote, { input, triggers } from '@/flows/note/submit_note';
import { saveNoteOnServer } from '@/actions/note/saveNoteOnServer';
import { queryKeys } from '@/lib/queryKeys';
import { ServerFlowError } from '@/lib/serverFlowError';
import type { Note } from '@/types/note';
import { deferred, fakePorts, flush, note } from '../support/fakePorts';
import { startRuntime } from '../support/runtime';

const DETAIL = { title: ' Groceries ', body: 'Oat milk', tags: ['home', ' home ', '', 'weekly'] };
const transient = () => new ServerFlowError({ status: 503, code: 'HTTP_503', message: 'unavailable', retriable: true });
const rejected = () => new ServerFlowError({ status: 400, code: 'HTTP_400', message: 'title: is required', retriable: false });

function setup() {
  const fakes = fakePorts();
  return { ...fakes, ...startRuntime(fakes) };
}

afterEach(() => { vi.useRealTimers(); });

describe('note/submit_note: shape', () => {
  it('listens to the command note.submit and drops a second one while running', () => {
    expect(triggers).toEqual([{ type: 'dom', event: 'note.submit', concurrency: 'drop' }]);
  });

  it('wraps the server call as withFallback(withRetry(withTimeout(saveNoteOnServer))), and guards the announcement', () => {
    const step = submitNote[3] as Action;
    const retry = getHoaMeta(step)!.inner[0];
    expect(getHoaMeta(step)?.wrapper).toBe('withFallback');
    expect(getHoaMeta(retry)).toMatchObject({ wrapper: 'withRetry', options: { maxAttempts: 3, idempotent: 'via-key', backoffMs: 1000, factor: 2, jitter: false } });
    expect(getHoaMeta(getHoaMeta(retry)!.inner[0])).toMatchObject({ wrapper: 'withTimeout', options: { ms: 8000 } });
    expect(innermostAction(step)).toBe(saveNoteOnServer);
    expect(getHoaMeta(submitNote[5])?.wrapper).toBe('withGuard');
    expect(submitNote.map((a) => innermostAction(a as Action).name)).toEqual([
      'prepareNote', 'assignIdempotencyKey', 'showPending', 'saveNoteOnServer', 'showSaved', 'announceCreated',
    ]);
  });
});

describe('note/submit_note: happy path', () => {
  it('create: shows a pending row at once, then confirms, goes back to the list and announces the fact', async () => {
    const t = setup();
    const call = deferred<Note>();
    t.mocks.server.call.mockReturnValue(call.promise);

    expect(t.emit('note.submit', DETAIL)).toBe(true);
    await flush();

    // While the server is thinking: optimistic row, status running, nothing announced.
    expect(t.statusOf('note.submit')).toMatchObject({ status: 'running', flowId: 'note/submit_note' });
    expect(t.state().noteUi.pending).toEqual([{ tempId: 'id-2', id: null, title: 'Groceries', tags: ['home', 'weekly'] }]);
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    expect(t.mocks.nav.go).not.toHaveBeenCalled();

    const saved = note({ _id: 'n9' });
    call.resolve(saved);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.mocks.server.call).toHaveBeenCalledWith('note/create_note', {
      input: { title: 'Groceries', body: 'Oat milk', tags: ['home', 'weekly'] },
      idempotencyKey: 'id-2',
      runId: 'id-1',
      signal: expect.any(AbortSignal),
    });
    expect(t.state().noteUi.pending).toEqual([]);
    expect(t.cached<Note>(queryKeys.notes.detail('n9'))).toEqual(saved);
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['notes', 'list']);
    expect(t.mocks.toast.show.mock.calls).toEqual([['notes.created', 'success']]);
    expect(t.mocks.nav.go).toHaveBeenCalledWith('/notes');
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('note.created', { id: 'n9' });
    expect(t.statusOf('note.submit')).toMatchObject({ status: 'done', error: null });
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
  });

  it('edit: a detail with an id saves that note through note/update_note and announces nothing', async () => {
    const t = setup();
    t.mocks.server.call.mockResolvedValue(note({ _id: 'n1', title: 'Shopping' }));

    t.emit('note.submit', { id: 'n1', title: 'Shopping', body: '', tags: [] });
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledWith('note/update_note', {
      input: { id: 'n1', title: 'Shopping', body: '', tags: [] },
      idempotencyKey: 'id-2',
      runId: 'id-1',
      signal: expect.any(AbortSignal),
    });
    expect(t.cached<Note>(queryKeys.notes.detail('n1'))).toMatchObject({ title: 'Shopping' });
    expect(t.mocks.toast.show.mock.calls).toEqual([['notes.updated', 'success']]);
    expect(t.mocks.nav.go).toHaveBeenCalledWith('/notes');
    // `note.created` is a fact about NEW notes: the guard skips it for an edit.
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    expect(t.names('note.submit')).toEqual(['running', 'done']);
  });

  it('edit: the card of the note is busy while the save is in flight', async () => {
    const t = setup();
    t.mocks.server.call.mockReturnValue(new Promise(() => undefined));
    t.emit('note.submit', { id: 'n1', title: 'Shopping', body: '', tags: ['a'] });
    await flush();
    expect(t.state().noteUi.pending).toEqual([{ tempId: 'id-2', id: 'n1', title: 'Shopping', tags: ['a'] }]);
  });
});

describe('note/submit_note: failure', () => {
  it('falls back: rolls the pending row back, explains, and skips the success steps', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(rejected());

    t.emit('note.submit', DETAIL);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1); // a 400 is not transient: no retry
    expect(t.state().noteUi.pending).toEqual([]);
    expect(t.mocks.toast.show.mock.calls).toEqual([['notes.saveFailed', 'error']]);
    expect(t.mocks.monitor.captureError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'title: is required' }),
      expect.objectContaining({ flow: 'note/submit_note', code: 'HTTP_400', runId: 'id-1' }),
    );
    expect(t.mocks.cache.set).not.toHaveBeenCalled();
    // The notes are refreshed: after an ambiguous failure only the server knows what exists.
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(['notes']);
    expect(t.mocks.nav.go).not.toHaveBeenCalled();
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    // The fallback handled it and ended the flow with $$.done: the run itself is `done`, not `error`.
    expect(t.names('note.submit')).toEqual(['running', 'done']);
  });

  it('retries a transient error once with the SAME idempotency key, then succeeds', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValueOnce(transient()).mockResolvedValueOnce(note({ _id: 'n9' }));

    t.emit('note.submit', DETAIL);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(2);
    expect(t.mocks.server.call.mock.calls.map(([, o]) => o.idempotencyKey)).toEqual(['id-2', 'id-2']);
    expect(t.mocks.clock.sleep).toHaveBeenCalledTimes(1); // the backoff, through the clock port
    expect(t.mocks.toast.show.mock.calls).toEqual([['notes.created', 'success']]);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('note.created', { id: 'n9' });
    expect(t.state().noteUi.pending).toEqual([]);
  });

  it('gives up after three transient failures and rolls back', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(transient());

    t.emit('note.submit', DETAIL);
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(3);
    expect((t.mocks.clock.sleep.mock.calls as unknown[][]).map(([ms]) => ms)).toEqual([1000, 2000]); // growing backoff, no jitter
    expect(t.mocks.toast.show.mock.calls).toEqual([['notes.saveFailed', 'error']]);
    expect(t.state().noteUi.pending).toEqual([]);
  });

  it('times an attempt out after 8 s, aborts its request through the signal, and retries', async () => {
    vi.useFakeTimers();
    const t = setup();
    const signals: AbortSignal[] = [];
    t.mocks.server.call
      .mockImplementationOnce((_id: string, o: { signal: AbortSignal }) => { signals.push(o.signal); return new Promise(() => undefined); })
      .mockImplementationOnce(async (_id: string, o: { signal: AbortSignal }) => { signals.push(o.signal); return note({ _id: 'n9' }); });

    t.emit('note.submit', DETAIL);
    await vi.advanceTimersByTimeAsync(7999);
    expect(signals[0]!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(50);

    expect(signals[0]!.aborted).toBe(true);
    expect((signals[0]!.reason as { code: string }).code).toBe('ETIMEOUT');
    expect(signals[1]!.aborted).toBe(false);
    expect(t.mocks.server.call).toHaveBeenCalledTimes(2);
    expect(t.names('note.submit')).toEqual(['running', 'done']);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('note.created', { id: 'n9' });
  });
});

describe('note/submit_note: the server finishes a write the client timed out on', () => {
  it('timeout, then 409 in progress, then the 201 replay: confirms with one key, no rollback', async () => {
    vi.useFakeTimers();
    const t = setup();
    const inProgress = new ServerFlowError({ status: 409, code: 'EIDEMPOTENCY_IN_PROGRESS', message: 'still in progress', retriable: true });
    t.mocks.server.call
      .mockImplementationOnce(() => new Promise(() => undefined))   // attempt 1: the server is slow, the client gives up at 8 s
      .mockRejectedValueOnce(inProgress)                             // attempt 2: the first request still holds the key
      .mockResolvedValueOnce(note({ _id: 'n9' }));                   // attempt 3: the stored 201 is replayed

    t.emit('note.submit', DETAIL);
    await vi.advanceTimersByTimeAsync(8000);
    await vi.advanceTimersByTimeAsync(50);

    expect(t.mocks.server.call).toHaveBeenCalledTimes(3);
    expect(t.mocks.server.call.mock.calls.map(([, o]) => o.idempotencyKey)).toEqual(['id-2', 'id-2', 'id-2']);
    expect((t.mocks.clock.sleep.mock.calls as unknown[][]).map(([ms]) => ms)).toEqual([1000, 2000]);

    // The success steps ran: showSaved + announceCreated.
    expect(t.cached<Note>(queryKeys.notes.detail('n9'))).toBeDefined();
    expect(t.state().noteUi.pending).toEqual([]);
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('note.created', { id: 'n9' });
    // No rollback: one toast, the success one, and nothing reported.
    expect(t.mocks.toast.show.mock.calls).toEqual([['notes.created', 'success']]);
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
    expect(t.names('note.submit')).toEqual(['running', 'done']);
  });

  it('an abort during the backoff is still not retried', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(transient());
    t.mocks.clock.sleep.mockImplementationOnce(() => new Promise(() => undefined)); // parked in the backoff

    t.emit('note.submit', DETAIL);
    await flush();
    t.release();
    await flush();

    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.names('note.submit')).toEqual(['running', 'cancelled']);
    expect(t.mocks.toast.show).not.toHaveBeenCalled();
  });
});

describe('note/submit_note: abort is not failure', () => {
  it('cancels the run without a fallback when the route scope is released', async () => {
    const t = setup();
    // Behaves like fetch: rejects with the signal's reason when it aborts.
    t.mocks.server.call.mockImplementation((_id: string, o: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
      o.signal.addEventListener('abort', () => reject(o.signal.reason));
    }));

    t.emit('note.submit', DETAIL);
    await flush();
    const { signal } = t.mocks.server.call.mock.calls[0]![1];
    expect(t.state().noteUi.pending).toHaveLength(1);

    t.release(); // the notes section unmounts
    await flush();

    expect(signal.aborted).toBe(true);
    expect(t.names('note.submit')).toEqual(['running', 'cancelled']);
    expect(t.statusOf('note.submit')).toMatchObject({ status: 'cancelled', error: { name: 'AbortError' } });
    // No fallback ran: nothing was explained or reported, and no retry was made.
    expect(t.mocks.toast.show).not.toHaveBeenCalled();
    expect(t.mocks.monitor.captureError).not.toHaveBeenCalled();
    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.mocks.dom.emit).not.toHaveBeenCalled();
    expect(t.mocks.nav.go).not.toHaveBeenCalled();
    // The optimistic row does not outlive the cancelled run.
    expect(t.state().noteUi.pending).toEqual([]);
    // And the event has no listener any more.
    expect(t.emit('note.submit', DETAIL)).toBe(false);
  });
});

describe('note/submit_note: at the trigger', () => {
  it('drops a second submit while the first is running', async () => {
    const t = setup();
    const call = deferred<Note>();
    t.mocks.server.call.mockReturnValue(call.promise);

    t.emit('note.submit', DETAIL);
    t.emit('note.submit', DETAIL);
    await flush();

    expect(t.names('note.submit')).toEqual(['running', 'dropped']);
    expect(t.mocks.server.call).toHaveBeenCalledTimes(1);
    expect(t.state().noteUi.pending).toHaveLength(1);
    // `dropped` does not overwrite the status of the run that is still going.
    expect(t.statusOf('note.submit')).toMatchObject({ status: 'running', runId: 'id-1' });

    call.resolve(note());
    await flush();
    expect(t.statusOf('note.submit')!.status).toBe('done');
  });

  it.each([
    ['a blank title', { title: '   ', body: '', tags: [] }],
    ['a title that is too long', { title: 'x'.repeat(201), body: '', tags: [] }],
    ['tags as a string', { title: 't', body: '', tags: 'home' }],
    ['a missing body', { title: 't', tags: [] }],
    ['an empty id', { id: '', title: 't', body: '', tags: [] }],
    ['no detail', undefined],
  ])('never starts the flow for an invalid detail (%s), and reports it', async (_name, detail) => {
    const t = setup();
    t.emit('note.submit', detail);
    await flush();

    expect(t.names('note.submit')).toEqual(['invalid']);
    expect(t.statusOf('note.submit')).toMatchObject({ status: 'invalid', error: { code: 'INVALID_DETAIL' } });
    expect(t.mocks.monitor.captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'invalid', event: 'note.submit' }));
    expect(t.mocks.ids.uuid).toHaveBeenCalledTimes(1); // only the runId: assignIdempotencyKey never ran
    expect(t.mocks.server.call).not.toHaveBeenCalled();
    expect(t.state().noteUi.pending).toEqual([]);
    expect(input.safeParse(detail).success).toBe(false);
  });
});

describe('note/reveal_note: a flow that reacts to the fact', () => {
  it('note.created records the id to reveal in the store, without the DOM or the clock', async () => {
    const t = setup();

    t.emit('note.created', { id: 'n9' });
    await flush();

    expect(t.state().noteUi.revealId).toBe('n9');
    expect(t.mocks.clock.sleep).not.toHaveBeenCalled();
    expect(t.names('note.created')).toEqual(['running', 'done']);
    expect(t.statusOf('note.created')).toMatchObject({ status: 'done', flowId: 'note/reveal_note' });
  });

  it('the whole chain: a submit that creates a note ends with a request to reveal its card', async () => {
    const t = setup();
    t.mocks.server.call.mockResolvedValue(note({ _id: 'n9' }));

    t.emit('note.submit', DETAIL);
    await flush();

    expect(t.names('note.submit')).toEqual(['running', 'done']);
    expect(t.names('note.created')).toEqual(['running', 'done']);
    expect(t.state().noteUi.revealId).toBe('n9');
  });

  it('an edit requests nothing: the fact is only announced for new notes', async () => {
    const t = setup();
    t.mocks.server.call.mockResolvedValue(note({ _id: 'n1' }));

    t.emit('note.submit', { id: 'n1', title: 'Shopping', body: '', tags: [] });
    await flush();

    expect(t.names('note.submit')).toEqual(['running', 'done']);
    expect(t.names('note.created')).toEqual([]);
    expect(t.state().noteUi.revealId).toBeNull();
  });

  it('a failed create requests nothing', async () => {
    const t = setup();
    t.mocks.server.call.mockRejectedValue(rejected());

    t.emit('note.submit', DETAIL);
    await flush();

    expect(t.mocks.toast.show).toHaveBeenCalledWith('notes.saveFailed', 'error');
    expect(t.names('note.created')).toEqual([]);
    expect(t.state().noteUi.revealId).toBeNull();
  });
});
