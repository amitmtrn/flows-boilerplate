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
