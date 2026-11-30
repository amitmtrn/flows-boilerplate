import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/atoms/button';
import { Spinner } from '@/components/atoms/spinner';
import { BookingFields, type BookingFieldsValue } from '@/components/molecules/BookingFields';
import { useEmit } from '@/hooks/useEmit';
import { useFlowEvent } from '@/hooks/useFlowEvent';
import { useFlowStatus } from '@/hooks/useFlowStatus';
import { MAX_GUESTS, MAX_NOTE_LENGTH } from '@/lib/booking';

interface BookingFormProps {
  /** Prefill from the route (`/bookings?date=2030-01-15&guests=4`). */
  initialDate?: string;
  initialGuests?: number;
  /** Earliest selectable date. */
  minDate?: string;
}

/**
 * Organism: collects a booking and raises the COMMAND `flows:booking.submit` from its root
 * element. That is all it does: no fetch, no mutation. The flow `booking/submit_booking` takes
 * it from there, and the pending state comes back through `useFlowStatus`, which reads what the
 * dom trigger wrote to the store.
 *
 * The note is cleared only when the FACT `flows:booking.created` arrives for a submit of this
 * form. A submit that fails (the flow rolls back) or is cancelled leaves everything the user
 * typed in place, ready to send again.
 */
export function BookingForm({ initialDate = '', initialGuests = 2, minDate }: BookingFormProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLFormElement>(null);
  const emit = useEmit(root);
  const { isPending, status, error } = useFlowStatus('booking.submit');
  const [value, setValue] = useState<BookingFieldsValue>({ date: initialDate, guests: String(initialGuests), note: '' });

  // True from a submit of THIS form until its flow ends. `booking.submit` is `drop`, so at most
  // one run is in flight, and a `booking.created` that arrives meanwhile is that run's.
  const awaitingResult = useRef(false);

  useFlowEvent('booking.created', () => {
    if (!awaitingResult.current) return;
    awaitingResult.current = false;
    setValue((current) => ({ ...current, note: '' }));
  });

  // The run ended without announcing a booking (failed, rejected or cancelled): stop waiting,
  // keep the form as it is. On success the fact arrives before the status changes.
  useEffect(() => {
    if (status !== 'running') awaitingResult.current = false;
  }, [status]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    const note = value.note.trim();
    awaitingResult.current = emit('booking.submit', {
      date: value.date,
      guests: Number(value.guests),
      ...(note ? { note } : {}),
    });
  };

  return (
    <form ref={root} onSubmit={handleSubmit} className="space-y-4" aria-busy={isPending}>
      <BookingFields
        value={value}
        onChange={setValue}
        minDate={minDate}
        maxGuests={MAX_GUESTS}
        maxNoteLength={MAX_NOTE_LENGTH}
        disabled={isPending}
        labels={{
          date: t('booking.dateLabel'),
          guests: t('booking.guestsLabel'),
          note: t('booking.noteLabel'),
          notePlaceholder: t('booking.notePlaceholder'),
        }}
      />

      {status === 'invalid' ? (
        <p role="alert" className="text-sm text-norn-error-text">{t('booking.errors.invalid')}</p>
      ) : null}
      {status === 'error' ? (
        <p role="alert" className="text-sm text-norn-error-text">{error?.message ?? t('common.error')}</p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? <Spinner label={t('booking.submitting')} /> : null}
          {isPending ? t('booking.submitting') : t('booking.submit')}
        </Button>
      </div>
    </form>
  );
}
