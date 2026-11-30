import { configureStore, combineReducers, createAction, type Action } from '@reduxjs/toolkit';
import accountReducer from './slices/accountSlice';
import bookingUiReducer from './slices/bookingUiSlice';
import flowsReducer from './slices/flowsSlice';
import uiReducer from './slices/uiSlice';

/**
 * Dispatched on sign-out. The root reducer below resets every slice to its initial state, so no
 * previous user's data can leak into the next session — clearing slices individually is how that
 * kind of leak happens.
 */
export const resetApp = createAction('RESET_APP');

const appReducer = combineReducers({
  account: accountReducer,
  ui: uiReducer,
  // Status of every UI flow run, fed by the dom trigger (triggers/dom.ts).
  flows: flowsReducer,
  bookingUi: bookingUiReducer,
});

const rootReducer = (state: ReturnType<typeof appReducer> | undefined, action: Action) => {
  if (resetApp.match(action)) {
    // Preserve the chosen language across sign-out — it is a device preference, not user data.
    const language = state?.account.language;
    const next = appReducer(undefined, action);
    return language ? { ...next, account: { ...next.account, language } } : next;
  }

  return appReducer(state, action);
};

/** A fresh store. The app uses the `store` singleton below; tests build their own. */
export const createAppStore = () => configureStore({ reducer: rootReducer });

export const store = createAppStore();

export type AppStore = typeof store;
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
