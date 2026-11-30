/**
 * The typed contract between actions and the outside world. TYPES ONLY, no runtime imports.
 *
 * - `Ports` are built once at boot (`infra/ports.ts`), handed to `new Flows({ ports })` and
 *   deep-frozen by the framework. Actions read them from their 2nd parameter, `unsafe`, and
 *   declare the smallest `Pick<Unsafe, ...>` they need.
 * - `state` is the only mutable part: a fresh object per execution, for values that cannot
 *   survive the JSON clone of `data` (Mongoose documents). Discouraged; every key a flow uses
 *   is declared in that flow's FLOW MAP `STATE:` block.
 * - `req` / `res` are added per request by http-trigger.
 * - Actions, `lib/` and flows may only `import type` from here. Only boot, triggers and
 *   scripts may value-import from `infra/`.
 */
import type http from 'node:http';
import type { FirebaseUser } from '@type/firebase';
import type { IdempotencyStore } from '@codeinkit/flows-hoa';
import type { Models, State } from '@type/common';
import type { JobsPort } from '@type/job';

type LogFn = (message: string, meta?: Record<string, unknown>) => void;

export interface Ports {
    readonly log: { readonly debug: LogFn; readonly info: LogFn; readonly warn: LogFn; readonly error: LogFn };
    readonly clock: {
        readonly now: () => number;
        readonly date: () => Date;
        readonly uptimeSeconds: () => number;
        readonly sleep: (ms: number) => Promise<void>;
        /** Calls `fn` every `ms`; returns the cancel function. */
        readonly every: (ms: number, fn: () => void) => () => void;
    };
    readonly ids: { readonly uuid: () => string };
    readonly config: {
        readonly firebaseConfigured: () => boolean;
        readonly archiveSweep: () => { enabled: boolean; intervalMs: number };
        readonly corsOrigins: () => string[];
        readonly port: () => number;
        readonly sseHeartbeatMs: () => number;
        readonly confirmJob: () => { steps: number; stepMs: number };
    };
    readonly firebase: { readonly verifyIdToken: (idToken: string) => Promise<FirebaseUser> };
    readonly db: { readonly readyState: () => number };
    readonly models: Models;
    /** Store of `withIdempotency` (@codeinkit/flows-hoa): Idempotency-Key -> stored result. */
    readonly idempotency: IdempotencyStore;
    /** Long-running work: records, progress events and subscriptions. */
    readonly jobs: JobsPort;
}

export type Unsafe = Ports & {
    state: State;
    req?: http.IncomingMessage;
    res?: http.ServerResponse;
};
