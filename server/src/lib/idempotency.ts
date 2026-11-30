import { HttpError } from '@lib/httpError';

/** HTTP status of each error `withIdempotency` (@codeinkit/flows-hoa) throws, by its `code`. */
export const IDEMPOTENCY_STATUS: Readonly<Record<string, number>> = {
    EIDEMPOTENCY_KEY_REQUIRED: 400,
    EIDEMPOTENCY_IN_PROGRESS: 409,
    EIDEMPOTENCY_CONFLICT: 422,
};

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function isIdempotencyError(error: unknown): boolean {
    const code = (error as { code?: unknown } | null)?.code;
    return typeof code === 'string' && code in IDEMPOTENCY_STATUS;
}

/** The HttpError for an idempotency error code. The JSON body carries `code` for the client's ServerFlowError. */
export function idempotencyHttpError(code: string, message: string): HttpError {
    return new HttpError(IDEMPOTENCY_STATUS[code] ?? 500, message, { response: { result: message, code, success: false } });
}

/** Idempotency keys are namespaced by account, so one client can never replay another one's result. */
export function accountIdempotencyKey(data: { account?: { _id?: string }; headers?: Record<string, unknown> }): string | undefined {
    const header = data.headers?.['idempotency-key'];
    const key = Array.isArray(header) ? header[0] : header;
    if (typeof key !== 'string' || !key.trim() || !data.account?._id) return undefined;
    return `${data.account._id}:${key.trim()}`;
}
