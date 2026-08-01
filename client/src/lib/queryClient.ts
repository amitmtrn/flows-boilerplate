import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './apiClient';

/**
 * Shared QueryClient.
 *
 * - `refetchOnWindowFocus: false` — on Capacitor, focus fires on every app resume, which would
 *   turn each backgrounding into a refetch storm.
 * - `retry` skips 4xx: a 401/404 will not become a 200 by asking again.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 24 * 60 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 1;
      },
    },
    mutations: { retry: 0 },
  },
});
