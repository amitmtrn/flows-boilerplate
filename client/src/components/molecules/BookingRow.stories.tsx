import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Button } from '@/components/atoms/button';
import { BookingRow } from '@/components/molecules/BookingRow';

const onConfirm = fn();

const meta = {
  title: 'Molecules/BookingRow',
  component: BookingRow,
  args: { dateLabel: 'Tue, Jan 15, 2030', guestsLabel: '2 guests', statusLabel: 'Held', tone: 'held' },
  argTypes: { tone: { control: 'inline-radio', options: ['pending', 'held', 'confirmed'] } },
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof BookingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Held: Story = {
  args: { action: <Button variant="outline" size="sm" onClick={onConfirm}>Confirm</Button> },
  play: async ({ canvas, userEvent }) => {
    onConfirm.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Confirm' }));
    await expect(onConfirm).toHaveBeenCalledTimes(1);
  },
};

export const Pending: Story = { args: { tone: 'pending', statusLabel: 'Saving…' } };
export const Confirmed: Story = { args: { tone: 'confirmed', statusLabel: 'Confirmed', note: 'Window table, please.' } };
export const Confirming: Story = { args: { progress: 60, progressLabel: 'Confirming… 60%' } };
