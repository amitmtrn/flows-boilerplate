/** The small ports, in Node, each over a fake of what it wraps. */
import { describe, expect, it, vi } from 'vitest';
import { createCachePort } from '@/infra/cachePort';
import { createAppDomPort } from '@/infra/domPort';
import { createNavPort } from '@/infra/navPort';
import { createClockPort, createIdsPort, createLogPort, createMonitorPort } from '@/infra/runtimePorts';
import { createStoragePort } from '@/infra/storagePort';
import { createStorePort } from '@/infra/storePort';
import { createAppStore } from '@/store';
import { pendingAdded, selectPendingBookings } from '@/store/slices/bookingUiSlice';
import { abortError } from '../support/fakePorts';

describe('store port', () => {
  it('dispatches to and selects from the RTK store', () => {
    const store = createAppStore();
    const port = createStorePort(store);
    port.dispatch(pendingAdded({ tempId: 'k', date: '2030-01-15', guests: 2, note: null }));
    expect(port.select(selectPendingBookings)).toHaveLength(1);
    expect(port.select((s) => s.account.status)).toBe('initializing');
  });
});

describe('cache port', () => {
  it('maps invalidate and set onto the QueryClient', () => {
    const client = { invalidateQueries: vi.fn(async () => undefined), setQueryData: vi.fn() };
    const port = createCachePort(client as never);
    const updater = (old: number[] | undefined) => [...(old ?? []), 1];

    expect(port.invalidate(['bookings'])).toBeUndefined();
    port.set(['bookings', 'list'], updater);

    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['bookings'] });
    expect(client.setQueryData).toHaveBeenCalledWith(['bookings', 'list'], updater);
  });
});

describe('storage port', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
  };

  it('stores JSON values', () => {
    const port = createStoragePort(memory);
    const shared = memory();
    const same = createStoragePort(() => shared);
    same.set('k', { jobId: 'j1' });
    expect(same.get('k')).toEqual({ jobId: 'j1' });
    same.remove('k');
    expect(same.get('k')).toBeNull();
    expect(port.get('missing')).toBeNull();
  });

  it('never throws: unavailable or throwing storage, and corrupt JSON, read as null', () => {
    const none = createStoragePort(() => undefined);
    const throwing = createStoragePort(() => { throw new Error('SecurityError'); });
    const corrupt = createStoragePort(() => ({ getItem: () => '{oops', setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => undefined }));

    for (const port of [none, throwing, corrupt]) {
      expect(port.get('k')).toBeNull();
      expect(() => port.set('k', 1)).not.toThrow();
      expect(() => port.remove('k')).not.toThrow();
    }
  });
});

describe('nav port', () => {
  it('go(path) and back() call the router', () => {
    const navigate = vi.fn();
    const port = createNavPort(navigate);
    port.go('/bookings');
    port.back();
    expect(navigate.mock.calls).toEqual([['/bookings'], [-1]]);
  });
});

describe('clock, ids, log, monitor ports', () => {
  it('sleep resolves after the delay and rejects with the reason as soon as the signal aborts', async () => {
    vi.useFakeTimers();
    const clock = createClockPort();
    const done = vi.fn();
    clock.sleep(100).then(done);
    await vi.advanceTimersByTimeAsync(99);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();

    const controller = new AbortController();
    const sleeping = clock.sleep(10_000, controller.signal).catch((e) => e);
    controller.abort(abortError('left'));
    await expect(sleeping).resolves.toMatchObject({ name: 'AbortError', message: 'left' });
    await expect(clock.sleep(10, controller.signal)).rejects.toMatchObject({ message: 'left' });
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    expect(clock.now()).toBeGreaterThan(0);
  });

  it('uuid gives distinct ids', () => {
    const ids = createIdsPort();
    expect(ids.uuid()).not.toBe(ids.uuid());
  });

  it('log prefixes messages and only prints debug when asked; monitor reports to the console', () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    createLogPort().debug('quiet');
    createLogPort({ debug: true }).debug('loud', { a: 1 });
    createLogPort().warn('careful');
    createMonitorPort().captureError(new Error('x'), { flow: 'f' });

    expect(debug.mock.calls).toEqual([['[flows] loud', { a: 1 }]]);
    expect(warn).toHaveBeenCalledWith('[flows] careful');
    expect(error).toHaveBeenCalledWith('[monitor]', expect.any(Error), { flow: 'f' });
  });
});

describe('dom port without a document (Node, SSR)', () => {
  it('does nothing and answers false', () => {
    const port = createAppDomPort();
    expect(port.emit('booking.created', { id: 'b1' })).toBe(false);
    expect(port.focus('b1')).toBe(false);
    expect(port.scrollTo('b1')).toBe(false);
  });
});
