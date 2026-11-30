/**
 * The one error the server port throws: a server flow answered with an error status, the network
 * failed, or a watched job failed. Pure, so `lib/isTransient` and the tests can use it too.
 */
export interface ServerFlowErrorInit {
  status: number;
  code: string;
  message: string;
  retriable: boolean;
}

export class ServerFlowError extends Error {
  /** HTTP status; 0 when no response arrived (network error). */
  readonly status: number;
  /** The server's `code` when it sent one (e.g. `EIDEMPOTENCY_CONFLICT`), else `HTTP_<status>`, `NETWORK`, `JOB_FAILED`. */
  readonly code: string;
  /** True when sending the same request again may succeed. */
  readonly retriable: boolean;

  constructor(init: ServerFlowErrorInit) {
    super(init.message);
    this.name = 'ServerFlowError';
    this.status = init.status;
    this.code = init.code;
    this.retriable = init.retriable;
  }
}

const RETRIABLE_STATUS = [0, 408, 425, 429];
const RETRIABLE_CODES = ['EIDEMPOTENCY_IN_PROGRESS'];

export function isRetriable(status: number, code?: string): boolean {
  return status >= 500 || RETRIABLE_STATUS.includes(status) || (!!code && RETRIABLE_CODES.includes(code));
}

/** Builds the error for a non-2xx response. `body` is the parsed JSON body, or the text. */
export function serverFlowErrorFrom(status: number, body: unknown, statusText = ''): ServerFlowError {
  const json = body && typeof body === 'object' ? (body as { code?: unknown; result?: unknown; description?: unknown; message?: unknown }) : null;
  const text = typeof body === 'string' ? body : json?.description ?? json?.message ?? json?.result;
  const code = typeof json?.code === 'string' ? json.code : `HTTP_${status}`;

  return new ServerFlowError({
    status,
    code,
    message: typeof text === 'string' && text ? text : statusText || `request failed with status ${status}`,
    retriable: isRetriable(status, code),
  });
}
