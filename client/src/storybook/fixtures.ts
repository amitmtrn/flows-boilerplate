/** Plain data for stories. Dates are fixed so stories render the same every time. */
import type { Account } from '@/types/account';
import type { Booking } from '@/types/booking';
import type { Note } from '@/types/note';

export const account = (overrides: Partial<Account> = {}): Account => ({
  _id: 'a1',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  photoURL: null,
  role: 'user',
  settings: { locale: 'en', theme: 'system' },
  createdAt: '2030-01-01T09:00:00.000Z',
  ...overrides,
});

export const note = (overrides: Partial<Note> = {}): Note => ({
  _id: 'n1',
  title: 'Groceries',
  body: 'Oat milk, rye bread, two lemons.',
  tags: ['home', 'weekly'],
  archived: false,
  createdAt: '2030-01-10T12:00:00.000Z',
  updatedAt: '2030-01-10T12:00:00.000Z',
  ...overrides,
});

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
