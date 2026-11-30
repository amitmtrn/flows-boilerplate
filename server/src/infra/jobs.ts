/**
 * In-memory implementation of the `jobs` port: job records, their event log, and pub/sub for SSE.
 *
 * ONE PROCESS ONLY. Jobs live in this process's memory, so:
 *   • a restart loses every job (the client's polling fallback then gets 404 and gives up);
 *   • with more than one dyno / instance, the SSE or polling request can land on an instance that
 *     never saw the job. A multi-instance deployment needs a shared store behind this same port:
 *     job documents in Mongo (or Redis) for create/update/get, and a change stream or Redis
 *     pub/sub for subscribe/onQueued. Nothing else has to change: actions only see the port.
 *
 * `findActive(type, accountId, match)` is how a flow avoids duplicate work: it returns the job
 * that is still queued or running for the same thing (payload keys compared with `match`), so
 * a second "confirm" answers with the first job's id. Here it is a scan of the map. A shared
 * store should back it with an index on { type, accountId, status } and, to close the window
 * between "find" and "create" across instances, a unique partial index on the active job.
 */
import type { Job, JobEvent, JobPatch, JobsPort } from '@type/job';

const RETENTION_MS = 60 * 60 * 1000;

const isTerminal = (status: Job['status']) => status === 'done' || status === 'failed';

export function createMemoryJobs(deps: { now: () => number; uuid: () => string }): JobsPort {
    const jobs = new Map<string, Job>();
    const listeners = new Map<string, Set<(event: JobEvent) => void>>();
    const queueListeners = new Set<(job: Job) => void>();

    const snapshot = (job: Job): Job => structuredClone(job);
    const safely = (fn: () => void) => { try { fn(); } catch { /* a listener must never break the store */ } };

    /** Finished jobs are kept for an hour so a reconnecting client can still read the outcome. */
    function prune() {
        const cutoff = deps.now() - RETENTION_MS;
        for (const [id, job] of jobs) {
            if (isTerminal(job.status) && job.updatedAt < cutoff) {
                jobs.delete(id);
                listeners.delete(id);
            }
        }
    }

    return {
        async create({ type, accountId, payload = {} }) {
            prune();
            const now = deps.now();
            const job: Job = { id: deps.uuid(), type, accountId, status: 'queued', progress: 0, payload, events: [], createdAt: now, updatedAt: now };
            jobs.set(job.id, job);
            for (const listener of [...queueListeners]) safely(() => listener(snapshot(job)));
            return snapshot(job);
        },

        async update(id, patch: JobPatch) {
            const job = jobs.get(id);
            if (!job || isTerminal(job.status)) return job ? snapshot(job) : null;

            if (patch.status !== undefined) job.status = patch.status;
            if (patch.progress !== undefined) job.progress = Math.max(0, Math.min(100, patch.progress));
            if (patch.result !== undefined) job.result = patch.result;
            if (patch.error !== undefined) job.error = patch.error;
            job.updatedAt = deps.now();

            const event: JobEvent = {
                id: job.events.length + 1,
                type: job.status === 'done' ? 'done' : job.status === 'failed' ? 'failed' : 'progress',
                data: { status: job.status, progress: job.progress, result: job.result, error: job.error },
            };
            job.events.push(event);
            for (const listener of [...(listeners.get(id) ?? [])]) safely(() => listener(structuredClone(event)));
            if (isTerminal(job.status)) listeners.delete(id);
            return snapshot(job);
        },

        async get(id) {
            const job = jobs.get(id);
            return job ? snapshot(job) : null;
        },

        async findActive(type, accountId, match = {}) {
            const active = [...jobs.values()].filter((job) => job.type === type
                && job.accountId === accountId
                && !isTerminal(job.status)
                && Object.entries(match).every(([key, value]) => job.payload[key] === value));
            // A Map keeps insertion order, so the last one is the newest.
            const newest = active[active.length - 1];
            return newest ? snapshot(newest) : null;
        },

        subscribe(id, listener, options = {}) {
            const job = jobs.get(id);
            if (!job) return () => undefined;

            const after = options.afterEventId ?? 0;
            for (const event of job.events.filter((e) => e.id > after)) safely(() => listener(structuredClone(event)));
            if (isTerminal(job.status)) return () => undefined;

            const set = listeners.get(id) ?? new Set();
            listeners.set(id, set);
            set.add(listener);
            return () => { set.delete(listener); };
        },

        onQueued(listener) {
            queueListeners.add(listener);
            return () => { queueListeners.delete(listener); };
        },
    };
}
