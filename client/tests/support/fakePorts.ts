/**
 * Fake ports for UI flow and action tests. Everything runs in plain Node: the store is the real
 * RTK store (reducers are pure), every other port is a `vi.fn()` or a tiny in-memory stand-in.
 */
import { vi } from 'vitest';
import { createStorePort } from '@/infra/storePort';
import { createAppStore } from '@/store';
import type { Ports } from '@/infra/unsafe';
import type { Booking } from '@/types/booking';

/** 2030-01-10 12:00 UTC: the same calendar day in every time zone a test machine is likely to use. */
export const NOW = Date.UTC(2030, 0, 10, 12, 0, 0);

export const booking = (overrides: Partial<Booking> = {}): Booking => ({
  _id: 'b1',
  date: '2030-01-15',
  guests: 2,
  note: null,
  status: 'held',
  createdAt: '2030-01-10T12:00:00.000Z',
  updatedAt: '2030-01-10T12:00:00.000Z',
  ...overrides,
});

export function fakePorts() {
  const store = createAppStore();
  const cacheData = new Map<string, unknown>();
  const stored = new Map<string, string>();
  let n = 0;

  const ports = {
    store: createStorePort(store),
    cache: {
      invalidate: vi.fn(),
      set: vi.fn((key: readonly unknown[], value: unknown) => {
        const k = JSON.stringify(key);
        cacheData.set(k, typeof value === 'function' ? (value as (old: unknown) => unknown)(cacheData.get(k)) : value);
      }),
    },
    server: { call: vi.fn(), watch: vi.fn() },
    dom: { emit: vi.fn(() => true), focus: vi.fn(() => true), scrollTo: vi.fn(() => true) },
    nav: { go: vi.fn(), back: vi.fn() },
    toast: { show: vi.fn() },
    storage: {
      get: vi.fn((key: string) => (stored.has(key) ? JSON.parse(stored.get(key)!) : null)),
      set: vi.fn((key: string, value: unknown) => { stored.set(key, JSON.stringify(value)); }),
      remove: vi.fn((key: string) => { stored.delete(key); }),
    },
    // `sleep` resolves at once: flows-hoa uses `unsafe.clock.sleep` for the retry backoff.
    clock: { now: vi.fn(() => NOW), sleep: vi.fn(async () => undefined) },
    ids: { uuid: vi.fn(() => `id-${++n}`) },
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    monitor: { captureError: vi.fn() },
  };

  return {
    /** Typed as the real contract for the code under test... */
    ports: ports as unknown as Ports,
    /** ...and as mocks for the assertions. */
    mocks: ports,
    store,
    state: () => store.getState(),
    cached: <T>(key: readonly unknown[]) => cacheData.get(JSON.stringify(key)) as T | undefined,
    seedCache: (key: readonly unknown[], value: unknown) => { cacheData.set(JSON.stringify(key), value); },
  };
}

export type Fakes = ReturnType<typeof fakePorts>;

/** A promise with its resolvers, for steps the test wants to hold open. */
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Lets pending promise callbacks (the flows engine awaits between actions) run. */
export const flush = async (rounds = 25) => { for (let i = 0; i < rounds; i += 1) await new Promise((r) => setTimeout(r, 0)); };

export const abortError = (message = 'aborted') => Object.assign(new Error(message), { name: 'AbortError', code: 'ABORT_ERR' });
