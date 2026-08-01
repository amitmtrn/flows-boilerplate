import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** Cross-cutting UI state. Component-local state belongs in the component, not here. */
interface UiState {
  isSidebarOpen: boolean;
  activeNoteId: string | null;
}

const initialState: UiState = {
  isSidebarOpen: false,
  activeNoteId: null,
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toggleSidebar(state) {
      state.isSidebarOpen = !state.isSidebarOpen;
    },
    setSidebarOpen(state, action: PayloadAction<boolean>) {
      state.isSidebarOpen = action.payload;
    },
    setActiveNoteId(state, action: PayloadAction<string | null>) {
      state.activeNoteId = action.payload;
    },
  },
});

export const { toggleSidebar, setSidebarOpen, setActiveNoteId } = uiSlice.actions;

export default uiSlice.reducer;
