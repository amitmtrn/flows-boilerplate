/**
 * The typed contract between UI actions and the outside world. TYPES ONLY, no runtime imports.
 *
 * `Ports` are built once in `infra/ports.ts`, handed to `new Flows({ ports })` and deep-frozen by
 * the framework. UI actions read them from their 2nd parameter, `unsafe`, and declare the
 * smallest `Pick<Unsafe, ...>` they need. Actions and `lib/` never touch `document`, `window`,
 * storage, `fetch` or React: only `infra/` does, behind these ports.
 */
import type { UnknownAction } from '@reduxjs/toolkit';
import type { ServerFlowId, ServerFlows } from '@/infra/contracts.gen';
import type { UiEvents } from '@/events/events.gen';
import type { RootState } from '@/store';
import type { JobOutcome, JobProgress } from '@/types/booking';

export type ToastTone = 'success' | 'error' | 'info';

export interface CallOptions<I> {
  /** Validated by the server flow's `input` schema. `:params` of the route are taken from it. */
  input: I;
  /** Sent as `Idempotency-Key`: the server replays the stored result for a repeated key. */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** The UI flow's runId, sent as `X-Flow-Trace` so server logs can be matched to it. */
  runId?: string;
}

export interface WatchOptions {
  signal?: AbortSignal;
  onProgress?: (progress: JobProgress) => void;
}

export interface Ports {
  readonly store: {
    readonly dispatch: (action: UnknownAction) => void;
    readonly select: <T>(selector: (state: RootState) => T) => T;
  };
  readonly cache: {
    readonly invalidate: (key: readonly unknown[]) => void;
    /** `value` may be an updater `(old) => next`, like `queryClient.setQueryData`. */
    readonly set: <T>(key: readonly unknown[], value: T | ((old: T | undefined) => T)) => void;
  };
  readonly server: {
    /** Calls a server flow by id. Throws `ServerFlowError { status, code, message, retriable }`. */
    readonly call: <K extends ServerFlowId>(flowId: K, options: CallOptions<ServerFlows[K]['input']>) => Promise<ServerFlows[K]['output']>;
    /** Follows a job (SSE, polling fallback). Resolves on `done`, rejects on `failed` and on abort. */
    readonly watch: (jobId: string, options?: WatchOptions) => Promise<JobOutcome>;
  };
  readonly dom: {
    /** Announces a fact on the document: `flows:<event>`. True when a trigger handled it. */
    readonly emit: <K extends keyof UiEvents & string>(event: K, detail: UiEvents[K]) => boolean;
    /** Focuses the element of a run (by runId) or the element with `data-flow-id="<id>"`. */
    readonly focus: (id: string) => boolean;
    readonly scrollTo: (id: string) => boolean;
  };
  readonly nav: { readonly go: (path: string) => void; readonly back: () => void };
  /** `key` is an i18n key (en + he), never display text. */
  readonly toast: { readonly show: (key: string, tone?: ToastTone, params?: Record<string, unknown>) => void };
  /** sessionStorage, JSON values. Never throws. */
  readonly storage: {
    readonly get: <T>(key: string) => T | null;
    readonly set: (key: string, value: unknown) => void;
    readonly remove: (key: string) => void;
  };
  readonly clock: { readonly now: () => number; readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void> };
  readonly ids: { readonly uuid: () => string };
  readonly log: {
    readonly debug: (message: string, meta?: unknown) => void;
    readonly info: (message: string, meta?: unknown) => void;
    readonly warn: (message: string, meta?: unknown) => void;
    readonly error: (message: string, meta?: unknown) => void;
  };
  /** Error reporting. A console stub for now: swap the implementation for Sentry or similar. */
  readonly monitor: { readonly captureError: (error: unknown, context?: Record<string, unknown>) => void };
}

/** What a UI action receives as its 2nd parameter: the ports plus the per-run `state`. */
export type Unsafe = Ports & { state: Record<string, unknown> };
