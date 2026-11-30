import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { BookingForm } from '@/components/organisms/booking/BookingForm';
import { capturedFlowEvents } from '@/storybook/flowEvents';
import { flowStatusChanged } from '@/store/slices/flowsSlice';

const run = { event: 'booking.submit', flowId: 'booking/submit_booking', runId: 'run-1', error: null };

const meta = {
  title: 'Organisms/Booking/BookingForm',
  component: BookingForm,
  args: { initialDate: '2030-01-15', initialGuests: 2, minDate: '2030-01-10' },
  decorators: [(Story) => <div className="max-w-sm"><Story /></div>],
} satisfies Meta<typeof BookingForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Submitting raises the COMMAND `flows:booking.submit` (see the events panel under the form). */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Note'), '  Window table  ');
    await userEvent.click(canvas.getByRole('button', { name: 'Book' }));

    await expect(capturedFlowEvents(canvasElement)).toEqual([
      { name: 'booking.submit', detail: { date: '2030-01-15', guests: 2, note: 'Window table' } },
    ]);
  },
};

/** An empty note is left out of the detail (the flow's `input` has it optional). */
export const WithoutNote: Story = {
  args: { initialGuests: 4 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Book' }));

    await expect(capturedFlowEvents(canvasElement)).toEqual([
      { name: 'booking.submit', detail: { date: '2030-01-15', guests: 4 } },
    ]);
  },
};

/** The pending state is read from the `flows` slice (the dom trigger writes it in the app). */
export const Submitting: Story = {
  parameters: { app: { store: [flowStatusChanged({ ...run, status: 'running' })] } },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('button', { name: /Booking…/ })).toBeDisabled();
    await expect(capturedFlowEvents(canvasElement)).toEqual([]);
  },
};

export const Invalid: Story = {
  parameters: { app: { store: [flowStatusChanged({ ...run, status: 'invalid' })] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Check the date and the number of guests.');
  },
};

export const Failed: Story = {
  parameters: { app: { store: [flowStatusChanged({ ...run, status: 'error', error: { name: 'Error', message: 'The server did not answer.', code: null } })] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The server did not answer.');
  },
};
