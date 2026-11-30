/** Small fakes for the ports. Each test passes only the `Pick<Unsafe, ...>` its action declares. */
import type { Unsafe } from '@infra/unsafe';
import type { IAccount } from '@type/account';
import type { INote } from '@type/note';

export const NOW = new Date('2024-01-02T03:04:05.000Z');

export const fakeLog = () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() });

export const fakeClock = (date: Date = NOW) => ({
    now: jest.fn(() => date.getTime()),
    date: jest.fn(() => date),
    uptimeSeconds: jest.fn(() => 42),
    sleep: jest.fn(async () => undefined),
    every: jest.fn(() => () => undefined),
});

/** An ObjectId stand-in: the code under test only calls `toString()`. */
export const oid = (hex: string) => ({ toString: () => hex });

export const fakeAccountDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: oid('a'.repeat(24)),
    email: 'ada@example.com',
    name: 'Ada',
    photoURL: null,
    role: 'user',
    settings: { locale: 'en', theme: 'system' },
    createdAt: NOW,
    ...overrides,
}) as unknown as IAccount;

export const fakeNoteDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: oid('b'.repeat(24)),
    title: 'Hello',
    body: 'World',
    tags: ['x'],
    archived: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
}) as unknown as INote;

export const asModels = (models: object) => models as unknown as Unsafe['models'];

// ---------------------------------------------------------------- phase 4: bookings, jobs, SSE

import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { createMemoryIdempotencyStore } from '@codeinkit/flows-hoa';
import { createMemoryJobs } from '@infra/jobs';
import type { Ports } from '@infra/unsafe';

export const ACCOUNT_ID = 'a'.repeat(24);
export const BOOKING_ID = 'b'.repeat(24);
export const firebaseUser = { uid: 'u1', email: 'a@b.c', name: null, picture: null, emailVerified: true, signInProvider: null };

/** A clock whose `every` timers only fire when the test calls `tick()`. */
export function manualClock(date: Date = NOW) {
    const timers: { ms: number; fn: () => void; active: boolean }[] = [];
    return {
        ...fakeClock(date),
        every: jest.fn((ms: number, fn: () => void) => {
            const timer = { ms, fn, active: true };
            timers.push(timer);
            return () => { timer.active = false; };
        }),
        // Functions, not the array itself: Flows deep-freezes plain arrays and objects in ports.
        activeTimers: () => timers.filter((t) => t.active).length,
        tick: () => timers.filter((t) => t.active).forEach((t) => t.fn()),
    };
}

/** A booking document stand-in with the fields `toBookingResponse` reads. */
export const fakeBookingDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: oid(BOOKING_ID),
    date: '2030-01-15',
    guests: 2,
    note: null,
    status: 'held',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
});

/** `new Booking(fields)` + `.save()`, recording what was saved. */
export function fakeBookingModel() {
    const saved: Record<string, unknown>[] = [];
    const before: (() => Promise<void>)[] = [];
    class Booking {
        [key: string]: unknown;
        static base = { isValidObjectId: (id: string) => /^[a-f0-9]{24}$/.test(id) };
        static findOne = jest.fn();
        static findOneAndUpdate = jest.fn();
        static find = jest.fn();
        constructor(fields: Record<string, unknown>) {
            Object.assign(this, fakeBookingDoc({ _id: oid((saved.length + 1).toString(16).padStart(24, '0')) }), fields);
        }
        save = jest.fn(async () => {
            await before.shift()?.();
            saved.push({ ...this });
        });
    }
    return {
        Booking,
        saved,
        /** The next `.save()` rejects with `error`. */
        failNextSave: (error: Error) => { before.push(async () => { throw error; }); },
        /** The next `.save()` waits until the returned function is called. */
        holdNextSave: () => {
            let release: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            before.push(() => gate);
            return release;
        },
    };
}

/** Wraps every method in a jest.fn that calls through. Ports get frozen, so `jest.spyOn` cannot be used on them later. */
export function spied<T extends object>(target: T): { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? jest.Mock<R, A> : T[K] } {
    return Object.fromEntries(Object.entries(target).map(([key, value]) => [key, typeof value === 'function' ? jest.fn(value as any) : value])) as any;
}

/** Every port, faked, for running a whole flow through `new Flows({ ports })`. */
export function fakePorts(overrides: Partial<Record<keyof Ports, unknown>> = {}) {
    const account = fakeAccountDoc({ _id: oid(ACCOUNT_ID) });
    const clock = manualClock();
    let n = 0;
    const ids = { uuid: jest.fn(() => `id-${++n}`) };
    return {
        log: fakeLog(),
        clock,
        ids,
        config: {
            port: jest.fn(() => 3000),
            sseHeartbeatMs: jest.fn(() => 20000),
            confirmJob: jest.fn(() => ({ steps: 3, stepMs: 5 })),
        },
        firebase: { verifyIdToken: jest.fn().mockResolvedValue(firebaseUser) },
        db: { readyState: jest.fn(() => 1) },
        models: { Account: { findOneAndUpdate: jest.fn().mockResolvedValue(account) }, Note: {}, Booking: fakeBookingModel().Booking },
        idempotency: spied(createMemoryIdempotencyStore({ now: () => NOW.getTime() })),
        jobs: spied(createMemoryJobs({ now: () => NOW.getTime(), uuid: ids.uuid })),
        ...overrides,
    } as unknown as Omit<Ports, 'clock' | 'jobs' | 'idempotency'> & {
        clock: ReturnType<typeof manualClock>;
        jobs: ReturnType<typeof spied<Ports['jobs']>>;
        idempotency: ReturnType<typeof spied<Ports['idempotency']>>;
    };
}

/** The `req` http-trigger puts on unsafe: `handleJson` reads the JSON body from it. */
export const fakeReq = (body?: unknown) => Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);

/** The `res` http-trigger puts on unsafe, recording what an SSE flow writes. */
export function fakeRes() {
    const res = Object.assign(new EventEmitter(), {
        status: 0,
        headers: {} as Record<string, string>,
        chunks: [] as string[],
        ended: false,
        writeHead: jest.fn((status: number, headers: Record<string, string> = {}) => { res.status = status; Object.assign(res.headers, headers); return res; }),
        write: jest.fn((chunk: string) => { res.chunks.push(chunk); return true; }),
        end: jest.fn(() => { res.ended = true; res.emit('close'); }),
        text: () => res.chunks.join(''),
    });
    return res;
}

/** Lets pending promise callbacks (and the flows engine's awaits) run. */
export const flush = async (rounds = 20) => { for (let i = 0; i < rounds; i += 1) await new Promise((r) => setImmediate(r)); };
