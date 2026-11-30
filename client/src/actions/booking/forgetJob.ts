import { PENDING_CONFIRM_KEY } from '@/lib/booking';
import type { Unsafe } from '@/infra/unsafe';

/** The job has ended: there is nothing left to resume after a reload. */
export function forgetJob<T extends object>(data: T, unsafe: Pick<Unsafe, 'storage'>) {
  unsafe.storage.remove(PENDING_CONFIRM_KEY);
  return data;
}
