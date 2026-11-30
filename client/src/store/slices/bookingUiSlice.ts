import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { PendingBooking } from '@/types/booking';
import { flowStatusChanged } from './flowsSlice';

/**
 * Client-only booking state: what the UI flows are in the middle of. The bookings themselves are
 * server data and live in TanStack Query (`useBookings`), never here.
 *
 *   pending        optimistic rows of submits that have not been answered yet
 *   confirmations  progress of the confirmation job of a booking, by booking id
 */
export interface ConfirmationProgress {
  jobId: string;
  /** 0..100 */
  progress: number;
}

interface BookingUiState {
  pending: PendingBooking[];
  confirmations: Record<string, ConfirmationProgress>;
}

const initialState: BookingUiState = { pending: [], confirmations: {} };

const bookingUiSlice = createSlice({
  name: 'bookingUi',
  initialState,
  reducers: {
    pendingAdded(state, action: PayloadAction<PendingBooking>) {
      state.pending = [...state.pending.filter((p) => p.tempId !== action.payload.tempId), action.payload];
    },
    pendingRemoved(state, action: PayloadAction<string>) {
      state.pending = state.pending.filter((p) => p.tempId !== action.payload);
    },
    confirmationStarted(state, action: PayloadAction<{ bookingId: string; jobId: string }>) {
      state.confirmations[action.payload.bookingId] = { jobId: action.payload.jobId, progress: 0 };
    },
    confirmationProgressed(state, action: PayloadAction<{ bookingId: string; progress: number }>) {
      const entry = state.confirmations[action.payload.bookingId];
      // Progress never moves backwards (an SSE replay after a reconnect may repeat old events).
      if (entry) entry.progress = Math.max(entry.progress, action.payload.progress);
    },
    confirmationEnded(state, action: PayloadAction<string>) {
      delete state.confirmations[action.payload];
    },
  },
  extraReducers: (builder) => {
    // Abort is not failure, so no fallback runs to roll the optimistic state back. A cancelled
    // run (the page was left, the trigger stopped) simply leaves nothing in progress here.
    builder.addCase(flowStatusChanged, (state, action) => {
      if (action.payload.status !== 'cancelled') return;
      if (action.payload.event === 'booking.submit') state.pending = [];
      if (action.payload.event === 'booking.confirm' || action.payload.event === 'app.boot') state.confirmations = {};
    });
  },
  selectors: {
    selectPendingBookings: (state) => state.pending,
    selectConfirmations: (state) => state.confirmations,
  },
});

export const { pendingAdded, pendingRemoved, confirmationStarted, confirmationProgressed, confirmationEnded } = bookingUiSlice.actions;
export const { selectPendingBookings, selectConfirmations } = bookingUiSlice.selectors;

export default bookingUiSlice.reducer;
