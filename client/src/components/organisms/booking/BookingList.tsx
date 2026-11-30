import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { Skeleton } from '@/components/atoms/skeleton';
import { BookingRow } from '@/components/molecules/BookingRow';
import { EmptyState } from '@/components/molecules/EmptyState';
import { useBookings } from '@/hooks/useBookings';
import { useEmit } from '@/hooks/useEmit';
import { useFlowStatus } from '@/hooks/useFlowStatus';
import { formatBookingDate } from '@/lib/booking';
import { useAppSelector } from '@/store/hooks';
import { selectConfirmations, selectPendingBookings } from '@/store/slices/bookingUiSlice';

/**
 * Organism: the bookings of the signed-in account.
 *   • reads   server rows from TanStack Query (`useBookings`), optimistic rows and job progress
 *             from the store (written by the booking flows)
 *   • writes  nothing itself: the confirm button raises the COMMAND `flows:booking.confirm`
 */
export function BookingList() {
  const { t, i18n } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const emit = useEmit(root);

  const { data, isPending, isError, refetch } = useBookings();
  const pending = useAppSelector(selectPendingBookings);
  const confirmations = useAppSelector(selectConfirmations);
  const confirm = useFlowStatus('booking.confirm');
  const resume = useFlowStatus('app.boot');
  const isConfirming = confirm.isPending || resume.isPending;

  const guests = (count: number) => t('booking.guests', { count });

  if (isPending) {
    return (
      <div className="space-y-3">
        {[0, 1].map((index) => <Skeleton key={index} className="h-20 w-full" />)}
      </div>
    );
  }

  if (isError) {
    return (
      <EmptyState
        title={t('booking.loadFailed')}
        action={<Button variant="outline" onClick={() => refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const bookings = data ?? [];

  return (
    <div ref={root} className="space-y-3">
      {bookings.length === 0 && pending.length === 0 ? (
        <EmptyState icon={CalendarDays} title={t('booking.empty')} description={t('booking.emptyDescription')} />
      ) : null}

      {pending.map((row) => (
        <BookingRow
          key={row.tempId}
          tone="pending"
          dateLabel={formatBookingDate(row.date, i18n.language)}
          guestsLabel={guests(row.guests)}
          note={row.note}
          statusLabel={t('booking.status.pending')}
        />
      ))}

      {bookings.map((booking) => {
        const job = confirmations[booking._id];

        return (
          <BookingRow
            key={booking._id}
            flowId={booking._id}
            tone={booking.status}
            dateLabel={formatBookingDate(booking.date, i18n.language)}
            guestsLabel={guests(booking.guests)}
            note={booking.note}
            statusLabel={t(`booking.status.${booking.status}`)}
            progress={job?.progress}
            progressLabel={job ? t('booking.confirming', { progress: job.progress }) : undefined}
            action={booking.status === 'held' ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isConfirming}
                onClick={() => emit('booking.confirm', { id: booking._id })}
              >
                {t('booking.confirm')}
              </Button>
            ) : undefined}
          />
        );
      })}
    </div>
  );
}
