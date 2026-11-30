/** The dom trigger wiring (triggers/dom.ts): status → store, route scoping, concurrency, stop. */
import { describe, expect, it, vi } from 'vitest';
import { getRunTarget, scopeFlows, startDomTrigger } from '@/triggers/dom';
import flowsReducer, { flowStatusChanged, selectFlowStatus } from '@/store/slices/flowsSlice';
import { deferred, fakePorts, flush } from '../support/fakePorts';
import { flowModules, startRuntime } from '../support/runtime';

describe('flows registration', () => {
  it('registers every flow file under its path, with structured cloning between actions', async () => {
    const fakes = fakePorts();
    const { runtime } = startRuntime(fakes);
    const names = Object.keys(flowModules).map((k) => k.replace('/src/flows/', '').replace('.ts', '')).sort();
    expect(names).toEqual(['note/reveal_note', 'note/submit_note']);

    // `undefined` survives structuredClone (JSON would drop the key).
    runtime.flows.register('probe', [(d: object) => ({ ...d, kept: undefined, at: new Date(0) }), (d: object) => ({ keys: Object.keys(d), isDate: (d as { at: unknown }).at instanceof Date })]);
    await expect(runtime.flows.execute('probe', {}, {})).resolves.toMatchObject({ keys: expect.arrayContaining(['kept', 'at']), isDate: true });
  });

  it('freezes the ports: an action cannot replace one', () => {
    const fakes = fakePorts();
    startRuntime(fakes);
    expect(Object.isFrozen(fakes.ports)).toBe(true);
    expect(() => { (fakes.ports as { toast: unknown }).toast = null; }).toThrow(TypeError);
  });
});

const DETAIL = { title: 'Groceries', body: '', tags: [] };

/** A flow outside every route scope, registered by hand: it listens from start to stop. */
function addGlobalFlow(t: ReturnType<typeof startRuntime>, action: (data: object) => unknown = (data) => data) {
  t.runtime.flows.register('app/ping', [action as never]);
  t.runtime.trigger.register('app/ping', [{ type: 'dom', event: 'app.ping', concurrency: 'drop' }]);
  return (detail: unknown = {}) => t.emit('app.ping' as never, detail);
}

describe('route scoping', () => {
  it('note/* flows listen only while a scope is held; a flow outside ROUTE_SCOPED always does', async () => {
    const fakes = fakePorts();
    const t = startRuntime(fakes, { scope: false });
    const ping = addGlobalFlow(t);

    expect(t.emit('note.submit', DETAIL)).toBe(false);
    expect(t.emit('note.created', { id: 'n1' })).toBe(false);
    expect(ping()).toBe(true);
    await flush();
    expect(fakes.mocks.server.call).not.toHaveBeenCalled();

    const release = t.runtime.trigger.scope('note/');
    expect(t.emit('note.created', { id: '' })).toBe(true); // handled (and rejected as invalid)
    release();
    expect(t.emit('note.created', { id: '' })).toBe(false);
    expect(ping()).toBe(true);
  });

  it('counts holders (StrictMode mounts twice) and releasing twice is harmless', () => {
    const fakes = fakePorts();
    const t = startRuntime(fakes, { scope: false });
    const first = scopeFlows('note/');
    const second = scopeFlows('note/');

    first();
    first();
    expect(t.emit('note.created', { id: '' })).toBe(true);
    second();
    expect(t.emit('note.created', { id: '' })).toBe(false);

    // Mount again after a full release.
    const third = scopeFlows('note/');
    expect(t.emit('note.created', { id: '' })).toBe(true);
    third();
  });
});

describe('status → store', () => {
  it('writes { status, runId, flowId, error } per event; an error is serialized and reported', async () => {
    const fakes = fakePorts();
    const t = startRuntime(fakes);
    fakes.mocks.dom.scrollTo.mockImplementation(() => { throw Object.assign(new Error('no layout'), { code: 'E_DOM' }); });

    t.emit('note.created', { id: 'n1' });
    await flush();

    expect(t.statusOf('note.created')).toEqual({
      status: 'error', runId: 'id-1', flowId: 'note/reveal_note', error: { name: 'Error', message: 'no layout', code: 'E_DOM' },
    });
    expect(fakes.mocks.monitor.captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ status: 'error', flowId: 'note/reveal_note' }));
    expect(selectFlowStatus({ flows: fakes.state().flows }, 'note.submit')).toBeUndefined();
  });

  it('the slice ignores `dropped`, so a double click cannot hide a running flow', () => {
    const running = flowsReducer(undefined, flowStatusChanged({ event: 'a.b', flowId: 'f', status: 'running', runId: 'r1', error: null }));
    const after = flowsReducer(running, flowStatusChanged({ event: 'a.b', flowId: 'f', status: 'dropped', runId: 'r2', error: null }));
    expect(after.byEvent['a.b']).toEqual({ status: 'running', runId: 'r1', flowId: 'f', error: null });
  });
});

describe('concurrency: latest', () => {
  it('a newer fact aborts the run of the older one (note/reveal_note)', async () => {
    const fakes = fakePorts();
    const t = startRuntime(fakes);
    const wait = deferred();
    fakes.mocks.dom.scrollTo.mockReturnValueOnce(false); // first run: the card is not there yet, so it waits
    fakes.mocks.clock.sleep.mockReturnValueOnce(wait.promise);

    t.emit('note.created', { id: 'n1' });
    await flush();
    t.emit('note.created', { id: 'n2' });
    wait.resolve();
    await flush();

    expect(t.names('note.created')).toEqual(['running', 'cancelled', 'running', 'done']);
    expect(fakes.mocks.dom.focus.mock.calls).toEqual([['n2']]);
    expect(t.statusOf('note.created')).toMatchObject({ status: 'done', runId: 'id-2' });
  });
});

describe('stop (HMR dispose)', () => {
  it('removes the listeners, aborts running flows and stops writing to the store', async () => {
    const fakes = fakePorts();
    const t = startRuntime(fakes);
    fakes.mocks.server.call.mockImplementation((_id: string, o: { signal: AbortSignal }) => new Promise((_r, reject) => {
      o.signal.addEventListener('abort', () => reject(o.signal.reason));
    }));

    t.emit('note.submit', DETAIL);
    await flush();
    const dispatch = vi.spyOn(fakes.store, 'dispatch');

    t.runtime.stop();
    await flush();

    expect(fakes.mocks.server.call.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(t.names('note.submit')).toEqual(['running', 'cancelled']);
    expect(t.emit('note.submit', DETAIL)).toBe(false);
    expect(scopeFlows('note/')).toBeTypeOf('function'); // no runtime: a no-op release
    expect(getRunTarget('id-1')).toBeNull();
    // The cancelled status itself is delivered before the listener goes away; nothing after it.
    expect(dispatch.mock.calls.every(([action]) => (action as { type: string }).type === 'flows/flowStatusChanged')).toBe(true);
  });

  it('starting again replaces the previous runtime', () => {
    const first = startRuntime(fakePorts());
    const stop = vi.spyOn(first.runtime.trigger, 'stop');
    const second = startDomTrigger({ ports: fakePorts().ports, modules: flowModules, base: '/src/flows', target: new EventTarget() });
    expect(stop).toHaveBeenCalled();
    second.stop();
  });
});
