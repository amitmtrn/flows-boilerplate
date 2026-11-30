/**
 * Every react-query key, in one hierarchy.
 *
 * Keeping them here makes invalidation precise: `queryKeys.notes.all` invalidates every note
 * query, `queryKeys.notes.detail(id)` just one. Inline array literals scattered across hooks are
 * how caches quietly stop invalidating.
 */
export const queryKeys = {
  account: {
    all: ['account'] as const,
    current: () => [...queryKeys.account.all, 'current'] as const,
  },
  notes: {
    all: ['notes'] as const,
    lists: () => [...queryKeys.notes.all, 'list'] as const,
    list: (filters: { archived?: boolean; tag?: string | null; page?: number }) =>
      [...queryKeys.notes.lists(), filters] as const,
    details: () => [...queryKeys.notes.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.notes.details(), id] as const,
  },
  bookings: {
    all: ['bookings'] as const,
    list: () => [...queryKeys.bookings.all, 'list'] as const,
  },
} as const;
