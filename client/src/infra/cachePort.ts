/** The `cache` port: the TanStack QueryClient, narrowed to what UI flows may do with server state. */
import type { QueryClient } from '@tanstack/react-query';
import type { Ports } from './unsafe';

export function createCachePort(queryClient: Pick<QueryClient, 'invalidateQueries' | 'setQueryData'>): Ports['cache'] {
  return {
    // Not awaited: a flow should not wait for the refetch it kicked off.
    invalidate: (key) => { void queryClient.invalidateQueries({ queryKey: key }); },
    set: (key, value) => { queryClient.setQueryData(key, value as never); },
  };
}
