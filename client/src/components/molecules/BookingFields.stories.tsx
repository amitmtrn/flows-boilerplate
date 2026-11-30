import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { BookingFields, type BookingFieldsValue } from '@/components/molecules/BookingFields';

const meta = {
  title: 'Molecules/BookingFields',
  component: BookingFields,
  args: {
    value: { date: '2030-01-15', guests: '2', note: '' },
    labels: { date: 'Date', guests: 'Guests', note: 'Note', notePlaceholder: 'Anything we should know?' },
    minDate: '2030-01-10',
    maxGuests: 20,
    maxNoteLength: 500,
    onChange: fn(),
  },
  // Controlled by its parent: the story keeps the value, like an organism would.
  render: function Controlled(args) {
    const [value, setValue] = useState<BookingFieldsValue>(args.value);
    return <BookingFields {...args} value={value} onChange={(next) => { setValue(next); args.onChange(next); }} />;
  },
} satisfies Meta<typeof BookingFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Note'), 'Hi');
    await expect(args.onChange).toHaveBeenLastCalledWith({ date: '2030-01-15', guests: '2', note: 'Hi' });
  },
};

export const Empty: Story = { args: { value: { date: '', guests: '', note: '' } } };
export const Disabled: Story = { args: { disabled: true, value: { date: '2030-01-15', guests: '4', note: 'Window table' } } };
