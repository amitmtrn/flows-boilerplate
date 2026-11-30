import { useId } from 'react';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Textarea } from '@/components/atoms/textarea';

export interface BookingFieldsValue {
  date: string;
  guests: string;
  note: string;
}

interface BookingFieldsProps {
  value: BookingFieldsValue;
  onChange: (value: BookingFieldsValue) => void;
  labels: { date: string; guests: string; note: string; notePlaceholder?: string };
  /** Earliest selectable date, `YYYY-MM-DD`. */
  minDate?: string;
  maxGuests?: number;
  maxNoteLength?: number;
  disabled?: boolean;
}

/**
 * Molecule: the three booking fields as one controlled unit. It composes atoms and raises every
 * change through `onChange`; it knows nothing about flows, stores or the server.
 */
export function BookingFields({ value, onChange, labels, minDate, maxGuests, maxNoteLength, disabled }: BookingFieldsProps) {
  const id = useId();
  const set = (patch: Partial<BookingFieldsValue>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-date`}>{labels.date}</Label>
          <Input
            id={`${id}-date`}
            type="date"
            required
            min={minDate}
            disabled={disabled}
            value={value.date}
            onChange={(event) => set({ date: event.target.value })}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${id}-guests`}>{labels.guests}</Label>
          <Input
            id={`${id}-guests`}
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={maxGuests}
            step={1}
            disabled={disabled}
            value={value.guests}
            onChange={(event) => set({ guests: event.target.value })}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-note`}>{labels.note}</Label>
        <Textarea
          id={`${id}-note`}
          rows={3}
          maxLength={maxNoteLength}
          placeholder={labels.notePlaceholder}
          disabled={disabled}
          value={value.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </div>
    </div>
  );
}
