/**
 * Every localStorage key the app uses, in one place (constants only: reading and writing is
 * `infra/appStorage.ts`).
 *
 * Centralising them keeps `clearAppStorage` honest — a key invented inline somewhere is a key
 * that survives sign-out.
 */
export const STORAGE_KEYS = {
  appLanguage: 'appLanguage',
  theme: 'theme',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/**
 * sessionStorage keys, written by UI flows through the `storage` port ("what was I in the middle
 * of"). Listed here for the same reason: sign-out must clear them too.
 */
export const SESSION_KEYS = {
  pendingConfirm: 'flows:booking.pendingConfirm',
} as const;
