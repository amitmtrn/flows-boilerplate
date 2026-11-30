import type { Job, JobResponse, JobStatus } from '@type/job';

export const isTerminalJobStatus = (status: JobStatus): boolean => status === 'done' || status === 'failed';

/** Projection helper (pure): hides the payload, the owner and the event log. */
export function toJobResponse(job: Job): JobResponse {
    return {
        id: job.id,
        type: job.type,
        status: job.status,
        progress: job.progress,
        result: job.result ?? null,
        error: job.error ?? null,
        lastEventId: job.events.length ? job.events[job.events.length - 1]!.id : 0,
    };
}
