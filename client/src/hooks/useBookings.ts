import { useQuery } from '@tanstack/react-query';
import { api } from '@/infra/apiClient';
import { queryKeys } from '@/lib/queryKeys';
import type { ServerFlows } from '@/infra/contracts.gen';

type BookingList = ServerFlows['booking/list_bookings']['output'];

/**
 * Server state for bookings: the READ side. Writes go through UI flows (`booking.submit`,
 * `booking.confirm`), which update and invalidate this query through the cache port.
 *
 * `refetchOnMount: 'always'`: a flow that was cancelled by leaving the page never ran its
 * "invalidate" step, so coming back must ask the server again.
 */
export function useBookings() {
  return useQuery({
    queryKey: queryKeys.bookings.list(),
    queryFn: async (): Promise<BookingList> => (await api.get<BookingList>('bookings')) ?? [],
    refetchOnMount: 'always',
  });
}
