import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { BookingForm } from '@/components/organisms/booking/BookingForm';
import { BookingList } from '@/components/organisms/booking/BookingList';
import { BookingLayout } from '@/components/templates/BookingLayout';
import { DATE_PATTERN, MAX_GUESTS, localDate } from '@/lib/booking';
import { FlowScope } from '@/triggers/FlowScope';

/**
 * Page: the `/bookings` route. It decides three things and renders no markup of its own:
 *   • scoping   `booking/*` flows listen only while this page is mounted; leaving it aborts them
 *   • params    `?date=2030-01-15&guests=4` prefill the form, and so end up in the event detail
 *   • template  BookingLayout
 */
export default function Booking() {
  const { t } = useTranslation();
  const [params] = useSearchParams();

  const date = params.get('date') ?? '';
  const guests = Number(params.get('guests'));

  return (
    <FlowScope prefix="booking/">
      <BookingLayout
        title={t('booking.title')}
        formTitle={t('booking.new')}
        listTitle={t('booking.yours')}
        form={(
          <BookingForm
            initialDate={DATE_PATTERN.test(date) ? date : ''}
            initialGuests={Number.isInteger(guests) && guests >= 1 && guests <= MAX_GUESTS ? guests : 2}
            minDate={localDate(Date.now())}
          />
        )}
        list={<BookingList />}
      />
    </FlowScope>
  );
}
