/**
 * Every localStorage key the app uses, in one place.
 *
 * Centralising them keeps `logoutCleanup` honest — a key invented inline somewhere is a key that
 * survives sign-out.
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

/** localStorage throws in private-mode Safari and inside some webviews — never let it break a render. */
export function readStorage(key: StorageKey): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: StorageKey, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — non-fatal */
  }
}

export function clearAppStorage(): void {
  try {
    for (const key of Object.values(STORAGE_KEYS)) localStorage.removeItem(key);
  } catch {
    /* storage unavailable — non-fatal */
  }

  try {
    for (const key of Object.values(SESSION_KEYS)) sessionStorage.removeItem(key);
  } catch {
    /* storage unavailable — non-fatal */
  }
}
