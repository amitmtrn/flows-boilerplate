import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { PendingNote } from '@/types/note';
import { flowStatusChanged } from './flowsSlice';

/**
 * Client-only note state: what the UI flow `note/submit_note` is in the middle of. The notes
 * themselves are server data and live in TanStack Query (`useNotes`), never here.
 *
 *   pending   saves that have not been answered yet (an optimistic row for a new note, a busy
 *             card for an edited one), keyed by the idempotency key of the submit
 *   revealId  the note whose card should get focus once it is on screen: written by the UI flow
 *             `note/reveal_note`, cleared by NoteList when it focused the card (or found that
 *             the loaded list does not hold it)
 */
interface NoteUiState {
  pending: PendingNote[];
  revealId: string | null;
}

const initialState: NoteUiState = { pending: [], revealId: null };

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
    revealRequested(state, action: PayloadAction<string>) {
      state.revealId = action.payload;
    },
    /** Clears the request for THIS id only: a newer request is never dropped by an older card. */
    revealCleared(state, action: PayloadAction<string>) {
      if (state.revealId === action.payload) state.revealId = null;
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
    selectRevealId: (state) => state.revealId,
  },
});

export const { pendingAdded, pendingRemoved, revealRequested, revealCleared } = noteUiSlice.actions;
export const { selectPendingNotes, selectRevealId } = noteUiSlice.selectors;

export default noteUiSlice.reducer;
