/** The note actions one by one, each with only the ports it declares. */
import { describe, expect, it, vi } from 'vitest';
import { announceCreated } from '@/actions/note/announceCreated';
import { assignIdempotencyKey } from '@/actions/note/assignIdempotencyKey';
import { prepareNote } from '@/actions/note/prepareNote';
import { revealNote } from '@/actions/note/revealNote';
import { rollbackAndExplain } from '@/actions/note/rollbackAndExplain';
import { saveNoteOnServer } from '@/actions/note/saveNoteOnServer';
import { showPending } from '@/actions/note/showPending';
import { showSaved } from '@/actions/note/showSaved';
import { queryKeys } from '@/lib/queryKeys';
import { abortError, fakePorts, note } from '../support/fakePorts';

const trigger = <D,>(detail: D) => ({ event: 'note.submit', detail, runId: 'run-1', source: { flowId: 'note/submit_note' } });

describe('prepareNote', () => {
  it('tidies the detail onto data.note and keeps the id only when there is one', () => {
    expect(prepareNote(trigger({ title: ' a ', body: 'b', tags: ['x', 'x ', ''] })).note).toEqual({ title: 'a', body: 'b', tags: ['x'] });
    expect(prepareNote(trigger({ id: 'n1', title: 'a', body: '', tags: [] })).note).toEqual({ id: 'n1', title: 'a', body: '', tags: [] });
  });
});

describe('assignIdempotencyKey', () => {
  it('takes the key from the ids port', () => {
    const { ports } = fakePorts();
    expect(assignIdempotencyKey({ a: 1 }, ports)).toEqual({ a: 1, idempotencyKey: 'id-1' });
  });
});

describe('showPending', () => {
  it('adds one pending save to the store, keyed by the idempotency key', () => {
    const t = fakePorts();
    showPending({ note: { title: 'a', body: '', tags: ['x'] }, idempotencyKey: 'k1' }, t.ports);
    showPending({ note: { title: 'a', body: '', tags: ['x'] }, idempotencyKey: 'k1' }, t.ports);
    expect(t.state().noteUi.pending).toEqual([{ tempId: 'k1', id: null, title: 'a', tags: ['x'] }]);
  });
});

describe('saveNoteOnServer', () => {
  it('creates without an id, updates with one, and passes key, runId and signal on', async () => {
    const t = fakePorts();
    t.mocks.server.call.mockResolvedValue(note());
    const { signal } = new AbortController();
    const base = { idempotencyKey: 'k1', runId: 'run-1' };

    const created = await saveNoteOnServer({ ...base, note: { title: 'a', body: '', tags: [] } }, t.ports, { signal } as never);
    const updated = await saveNoteOnServer({ ...base, note: { id: 'n1', title: 'a', body: '', tags: [] } }, t.ports, undefined);

    expect(t.mocks.server.call.mock.calls).toEqual([
      ['note/create_note', { input: { title: 'a', body: '', tags: [] }, idempotencyKey: 'k1', runId: 'run-1', signal }],
      ['note/update_note', { input: { id: 'n1', title: 'a', body: '', tags: [] }, idempotencyKey: 'k1', runId: 'run-1', signal: undefined }],
    ]);
    expect([created.created, updated.created]).toEqual([true, false]);
    expect(created.saved).toEqual(note());
  });
});

describe('rollbackAndExplain', () => {
  it('rolls back, refreshes, explains, reports and ends the flow', () => {
    const t = fakePorts();
    showPending({ note: { title: 'a', body: '', tags: [] }, idempotencyKey: 'k1' }, t.ports);

    const out = rollbackAndExplain({ idempotencyKey: 'k1', runId: 'run-1', fallbackFrom: { action: 'saveNoteOnServer', message: 'boom', code: 'HTTP_500' } }, t.ports);

    expect(t.state().noteUi.pending).toEqual([]);
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(queryKeys.notes.all);
    expect(t.mocks.toast.show).toHaveBeenCalledWith('notes.saveFailed', 'error');
    expect(t.mocks.monitor.captureError).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }), { flow: 'note/submit_note', code: 'HTTP_500', runId: 'run-1' });
    expect(out).toMatchObject({ failed: 'HTTP_500', $$: { done: true } });
  });

  it('works without a key or a fallback reason', () => {
    const t = fakePorts();
    expect(rollbackAndExplain({}, t.ports)).toMatchObject({ failed: 'error', $$: { done: true } });
  });
});

describe('showSaved', () => {
  it.each([[true, 'notes.created'], [false, 'notes.updated']] as const)('created=%s: caches the note, clears pending, invalidates the lists, toasts, goes to the list', (created, key) => {
    const t = fakePorts();
    showPending({ note: { title: 'a', body: '', tags: [] }, idempotencyKey: 'k1' }, t.ports);

    showSaved({ saved: note({ _id: 'n9' }), created, idempotencyKey: 'k1' }, t.ports);

    expect(t.cached(queryKeys.notes.detail('n9'))).toEqual(note({ _id: 'n9' }));
    expect(t.state().noteUi.pending).toEqual([]);
    expect(t.mocks.cache.invalidate).toHaveBeenCalledWith(queryKeys.notes.lists());
    expect(t.mocks.toast.show).toHaveBeenCalledWith(key, 'success');
    expect(t.mocks.nav.go).toHaveBeenCalledWith('/notes');
  });
});

describe('announceCreated', () => {
  it('emits the fact with the id of the new note', () => {
    const t = fakePorts();
    expect(announceCreated({ saved: note({ _id: 'n9' }) }, t.ports)).toEqual({ noteId: 'n9' });
    expect(t.mocks.dom.emit).toHaveBeenCalledWith('note.created', { id: 'n9' });
  });
});

describe('revealNote', () => {
  it('focuses at once when the card is there', async () => {
    const t = fakePorts();
    await expect(revealNote(trigger({ id: 'n9' }), t.ports)).resolves.toEqual({ noteId: 'n9', revealed: true });
    expect(t.mocks.clock.sleep).not.toHaveBeenCalled();
  });

  it('stops waiting when the run is aborted', async () => {
    const t = fakePorts();
    const controller = new AbortController();
    t.mocks.dom.scrollTo.mockReturnValue(false);
    t.mocks.clock.sleep.mockImplementation(async () => { controller.abort(abortError('replaced')); });

    await expect(revealNote(trigger({ id: 'n9' }), t.ports, { signal: controller.signal } as never)).rejects.toMatchObject({ name: 'AbortError', message: 'replaced' });
    expect(t.mocks.dom.focus).not.toHaveBeenCalled();
    expect(vi.mocked(t.mocks.dom.scrollTo)).toHaveBeenCalledTimes(1);
  });
});
