import type { Unsafe } from '@/infra/unsafe';

/**
 * One key per run, chosen BEFORE the request: every retry of this run sends the same
 * `Idempotency-Key`, so the server creates the booking at most once.
 */
export function assignIdempotencyKey<T extends object>(data: T, unsafe: Pick<Unsafe, 'ids'>) {
  return { ...data, idempotencyKey: unsafe.ids.uuid() };
}
