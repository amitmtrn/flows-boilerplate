import { isAbortError } from './flowErrors';

/**
 * `retryOn` for UI flows: is it worth sending the same request again?
 *
 * Yes for a `ServerFlowError` the server port marked `retriable` (network down, 5xx, 408, 429,
 * "still in progress") and for the timeout of `withTimeout` (`ETIMEOUT`). Never for an abort,
 * a validation error (4xx) or a conflict.
 */
export function isTransient(error: unknown): boolean {
  if (isAbortError(error)) return false;
  const e = error as { retriable?: unknown; code?: unknown } | null;
  return e?.retriable === true || e?.code === 'ETIMEOUT';
}
