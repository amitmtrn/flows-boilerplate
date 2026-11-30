export type JobStatus = 'queued' | 'running' | 'done' | 'failed';

/** One entry of a job's event log. `id` increases by one per event, so SSE can resume from it. */
export interface JobEvent {
    id: number;
    type: 'progress' | 'done' | 'failed';
    data: { status: JobStatus; progress: number; result?: unknown; error?: string };
}

export interface Job {
    id: string;
    type: string;
    /** Owner: every read checks it (a job of another account answers 404). */
    accountId: string;
    status: JobStatus;
    /** 0..100 */
    progress: number;
    payload: Record<string, unknown>;
    result?: unknown;
    error?: string;
    events: JobEvent[];
    createdAt: number;
    updatedAt: number;
}

export interface JobPatch {
    status?: JobStatus;
    progress?: number;
    result?: unknown;
    error?: string;
}

/** Shape returned by GET /api/jobs/:id. */
export interface JobResponse {
    id: string;
    type: string;
    status: JobStatus;
    progress: number;
    result: unknown;
    error: string | null;
    lastEventId: number;
}

/**
 * The `jobs` port. The shipped implementation (`infra/jobs.ts`) is in memory: one process only.
 * `create`, `update` and `get` are async so a shared store (Mongo, Redis) can implement the port.
 */
export interface JobsPort {
    create(input: { type: string; accountId: string; payload?: Record<string, unknown> }): Promise<Job>;
    /** Applies the patch and appends one event (`done` / `failed` for a terminal status, else `progress`). */
    update(id: string, patch: JobPatch): Promise<Job | null>;
    get(id: string): Promise<Job | null>;
    /**
     * The newest job of this type and account that has not ended (queued or running) and whose
     * payload contains every key of `match` with an equal value; null when there is none.
     * Lets a flow hand out the job that is already doing the work instead of queuing a second one.
     */
    findActive(type: string, accountId: string, match?: Record<string, unknown>): Promise<Job | null>;
    /**
     * Calls `listener` for every event with an id above `afterEventId` (default 0): first the
     * ones already in the log, synchronously and in order, then the live ones. Returns the unsubscribe.
     */
    subscribe(id: string, listener: (event: JobEvent) => void, options?: { afterEventId?: number }): () => void;
    /** Calls `listener` for every newly created job. Used by the job worker trigger. Returns the unsubscribe. */
    onQueued(listener: (job: Job) => void): () => void;
}
