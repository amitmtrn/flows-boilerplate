import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { PendingNote } from '@/types/note';
import { flowStatusChanged } from './flowsSlice';

/**
 * Client-only note state: what the UI flow `note/submit_note` is in the middle of. The notes
 * themselves are server data and live in TanStack Query (`useNotes`), never here.
 *
 *   pending   saves that have not been answered yet (an optimistic row for a new note, a busy
 *             card for an edited one), keyed by the idempotency key of the submit
 */
interface NoteUiState {
  pending: PendingNote[];
}

const initialState: NoteUiState = { pending: [] };

const noteUiSlice = createSlice({
  name: 'noteUi',
  initialState,
  reducers: {
    pendingAdded(state, action: PayloadAction<PendingNote>) {
      state.pending = [...state.pending.filter((p) => p.tempId !== action.payload.tempId), action.payload];
    },
    pendingRemoved(state, action: PayloadAction<string>) {
      state.pending = state.pending.filter((p) => p.tempId !== action.payload);
    },
  },
  extraReducers: (builder) => {
    // Abort is not failure, so no fallback runs to roll the optimistic state back. A cancelled
    // run (the notes pages were left, the trigger stopped) simply leaves nothing in progress here.
    builder.addCase(flowStatusChanged, (state, action) => {
      if (action.payload.status === 'cancelled' && action.payload.event === 'note.submit') state.pending = [];
    });
  },
  selectors: {
    selectPendingNotes: (state) => state.pending,
  },
});

export const { pendingAdded, pendingRemoved } = noteUiSlice.actions;
export const { selectPendingNotes } = noteUiSlice.selectors;

export default noteUiSlice.reducer;
