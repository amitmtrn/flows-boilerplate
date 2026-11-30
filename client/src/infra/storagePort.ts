/**
 * The `storage` port: sessionStorage with JSON values. Session-scoped on purpose: it holds
 * "what was I in the middle of" (a job id to resume after a reload), not preferences.
 * Storage throws in private-mode Safari and some webviews, so every call is guarded.
 */
import type { Ports } from './unsafe';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function createStoragePort(resolve: () => StorageLike | undefined = () => globalThis.sessionStorage): Ports['storage'] {
  const guarded = <T>(fn: (storage: StorageLike) => T, fallback: T): T => {
    try {
      const storage = resolve();
      return storage ? fn(storage) : fallback;
    } catch {
      return fallback;
    }
  };

  return {
    get: <T>(key: string) => guarded((storage) => {
      const raw = storage.getItem(key);
      return raw === null ? null : (JSON.parse(raw) as T);
    }, null),
    set: (key, value) => guarded((storage) => storage.setItem(key, JSON.stringify(value)), undefined),
    remove: (key) => guarded((storage) => storage.removeItem(key), undefined),
  };
}
