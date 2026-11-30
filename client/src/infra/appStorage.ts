/**
 * localStorage / sessionStorage access for app-level settings (language, theme) and sign-out
 * cleanup. The keys are the pure constants of `lib/storageKeys.ts`.
 *
 * UI flows do not use this: they reach storage through the `storage` port (storagePort.ts).
 */
import { SESSION_KEYS, STORAGE_KEYS, type StorageKey } from '@/lib/storageKeys';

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
