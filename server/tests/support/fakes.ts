/** Small fakes for the ports. Each test passes only the `Pick<Unsafe, ...>` its action declares. */
import { Readable } from 'node:stream';
import { createMemoryIdempotencyStore } from '@codeinkit/flows-hoa';
import type { Ports, Unsafe } from '@infra/unsafe';
import type { IAccount } from '@type/account';
import type { INote } from '@type/note';

export const NOW = new Date('2024-01-02T03:04:05.000Z');

export const fakeLog = () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() });

export const fakeClock = (date: Date = NOW) => ({
    now: jest.fn(() => date.getTime()),
    date: jest.fn(() => date),
    uptimeSeconds: jest.fn(() => 42),
    sleep: jest.fn(async () => undefined),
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

// ---------------------------------------------------------------- whole flows

export const ACCOUNT_ID = 'a'.repeat(24);
export const firebaseUser = { uid: 'u1', email: 'a@b.c', name: null, picture: null, emailVerified: true, signInProvider: null };

/** `new Note(fields)` + `.save()`, recording what was saved. */
export function fakeNoteModel() {
    const saved: Record<string, unknown>[] = [];
    const before: (() => Promise<void>)[] = [];
    class Note {
        [key: string]: unknown;
        static base = { isValidObjectId: (id: string) => /^[a-f0-9]{24}$/.test(id) };
        static findOne = jest.fn();
        constructor(fields: Record<string, unknown>) {
            Object.assign(this, fakeNoteDoc({ _id: oid((saved.length + 1).toString(16).padStart(24, '0')) }), fields);
        }
        save = jest.fn(async () => {
            await before.shift()?.();
            saved.push({ ...this });
        });
    }
    return {
        Note,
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
    let n = 0;
    return {
        log: fakeLog(),
        clock: fakeClock(),
        ids: { uuid: jest.fn(() => `id-${++n}`) },
        config: { port: jest.fn(() => 3000) },
        firebase: { verifyIdToken: jest.fn().mockResolvedValue(firebaseUser) },
        db: { readyState: jest.fn(() => 1) },
        models: { Account: { findOneAndUpdate: jest.fn().mockResolvedValue(account) }, Note: fakeNoteModel().Note },
        idempotency: spied(createMemoryIdempotencyStore({ now: () => NOW.getTime() })),
        ...overrides,
    } as unknown as Omit<Ports, 'idempotency'> & { idempotency: ReturnType<typeof spied<Ports['idempotency']>> };
}

/** The `req` http-trigger puts on unsafe: `handleJson` reads the JSON body from it. */
export const fakeReq = (body?: unknown) => Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);

/** Lets pending promise callbacks (and the flows engine's awaits) run. */
export const flush = async (rounds = 20) => { for (let i = 0; i < rounds; i += 1) await new Promise((r) => setImmediate(r)); };
