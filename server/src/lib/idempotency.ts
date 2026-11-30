import { HttpError } from '@lib/httpError';

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** The fields every `IdempotencyError` of @codeinkit/flows-hoa carries. */
export interface IdempotencyFailure { status: number; code: string; description: string }

/**
 * The HttpError for an error `withIdempotency` threw, built from the error's OWN `status`
 * (400 / 409 / 422) and `description` (client-safe: no key, no scope). The JSON body carries
 * `code` for the client's ServerFlowError. The error's `message` is never sent: it holds the key.
 */
export function idempotencyHttpError(error: IdempotencyFailure): HttpError {
    return new HttpError(error.status, error.description, {
        response: { result: error.description, code: error.code, success: false },
    });
}

/** Idempotency keys are namespaced by account, so one client can never replay another one's result. */
export function accountIdempotencyKey(data: { account?: { _id?: string }; headers?: Record<string, unknown> }): string | undefined {
    const header = data.headers?.['idempotency-key'];
    const key = Array.isArray(header) ? header[0] : header;
    if (typeof key !== 'string' || !key.trim() || !data.account?._id) return undefined;
    return `${data.account._id}:${key.trim()}`;
}
