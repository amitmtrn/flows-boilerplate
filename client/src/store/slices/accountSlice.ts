import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Account } from '@/types/account';

/**
 * Auth/session state that many parts of the tree read synchronously.
 *
 * Server DATA lives in react-query, not here — this slice holds only what react-query is a poor
 * fit for: the current auth phase, and the account snapshot the shell renders before any query
 * has resolved.
 */
interface AccountState {
  status: 'initializing' | 'authenticated' | 'anonymous';
  account: Account | null;
  language: string;
}

const initialState: AccountState = {
  status: 'initializing',
  account: null,
  language: 'en',
};

const accountSlice = createSlice({
  name: 'account',
  initialState,
  reducers: {
    setAuthenticated(state, action: PayloadAction<Account>) {
      state.status = 'authenticated';
      state.account = action.payload;
    },
    setAnonymous(state) {
      state.status = 'anonymous';
      state.account = null;
    },
    setLanguage(state, action: PayloadAction<string>) {
      state.language = action.payload;
    },
  },
});

export const { setAuthenticated, setAnonymous, setLanguage } = accountSlice.actions;

export default accountSlice.reducer;
