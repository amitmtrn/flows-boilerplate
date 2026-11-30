/**
 * Every localStorage key the app uses, in one place (constants only: reading and writing is
 * `infra/appStorage.ts`).
 *
 * Centralising them keeps `clearAppStorage` honest — a key invented inline somewhere is a key
 * that survives sign-out.
 */
export const STORAGE_KEYS = {
  appLanguage: 'appLanguage',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];
