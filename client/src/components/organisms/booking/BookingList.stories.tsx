import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { BookingList } from '@/components/organisms/booking/BookingList';
import { ApiError, PENDING } from '@/storybook/fakeApi';
import { booking } from '@/storybook/fixtures';
import { capturedFlowEvents } from '@/storybook/flowEvents';
import { confirmationProgressed, confirmationStarted, pendingAdded } from '@/store/slices/bookingUiSlice';
import { flowStatusChanged } from '@/store/slices/flowsSlice';

const bookings = [
  booking({ _id: 'b1', date: '2030-01-15', guests: 2 }),
  booking({ _id: 'b2', date: '2030-02-01', guests: 6, note: 'Birthday', status: 'confirmed' }),
];

const meta = {
  title: 'Organisms/Booking/BookingList',
  component: BookingList,
  parameters: { app: { api: { 'GET bookings': bookings } } },
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof BookingList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The confirm button of a held booking raises the COMMAND `flows:booking.confirm`. */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Confirm' }));

    await expect(capturedFlowEvents(canvasElement)).toEqual([{ name: 'booking.confirm', detail: { id: 'b1' } }]);
    await expect(canvas.getByText('Birthday')).toBeInTheDocument();
  },
};

export const Empty: Story = {
  parameters: { app: { api: { 'GET bookings': [] } } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('No bookings yet')).toBeInTheDocument();
  },
};

export const Loading: Story = { parameters: { app: { api: { 'GET bookings': PENDING } } } };

export const LoadFailed: Story = {
  parameters: { app: { api: { 'GET bookings': new ApiError(500, 'boom') } } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Could not load bookings')).toBeInTheDocument();
  },
};

/** An optimistic row: `booking/submit_booking` added it to the store while the server answers. */
export const WithPendingRow: Story = {
  parameters: {
    app: {
      api: { 'GET bookings': bookings },
      store: [pendingAdded({ tempId: 'key-1', date: '2030-03-09', guests: 3, note: 'Window table' })],
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Saving…')).toBeInTheDocument();
  },
};

/** A confirmation job is running: progress comes from the store, and no second confirm can start. */
export const Confirming: Story = {
  parameters: {
    app: {
      api: { 'GET bookings': [booking({ _id: 'b1' }), booking({ _id: 'b3', date: '2030-04-02' })] },
      store: [
        flowStatusChanged({ event: 'booking.confirm', flowId: 'booking/confirm_booking', runId: 'run-1', status: 'running', error: null }),
        confirmationStarted({ bookingId: 'b1', jobId: 'j1' }),
        confirmationProgressed({ bookingId: 'b1', progress: 60 }),
      ],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole('progressbar')).toHaveValue(60);
    for (const button of canvas.getAllByRole('button', { name: 'Confirm' })) await expect(button).toBeDisabled();
    await expect(capturedFlowEvents(canvasElement)).toEqual([]);
  },
};
