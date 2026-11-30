/**
 * Job worker trigger: decides WHEN a queued job runs and hands it to a flow.
 *
 * `booking/confirm_booking` only creates a job through the `jobs` port and answers 202. This
 * trigger hears about the new job and executes the flow that does the work, outside any HTTP
 * request. When that flow rejects, the job is marked `failed`, which ends the client's SSE stream.
 *
 * In memory, so one process: with several instances, replace `ports.jobs` with a shared store and
 * claim each job atomically here (see infra/jobs.ts).
 */
import type { Flows } from '@codeinkit/flows';
import type { Ports } from '@infra/unsafe';
import type { Job } from '@type/job';

/** job type → the flow that runs it */
const JOB_FLOWS: Readonly<Record<string, string>> = {
    'booking.confirm': 'booking/run_confirm_job',
};

export function startJobWorker(flows: Pick<Flows, 'execute'>, ports: Readonly<Pick<Ports, 'jobs' | 'log'>>): () => void {
    return ports.jobs.onQueued((job: Job) => {
        const flowName = JOB_FLOWS[job.type];

        if (!flowName) {
            ports.log.warn('no flow for job type', { type: job.type, jobId: job.id });
            return;
        }

        // Scope is `{}`: ports live on the Flows instance, never in the per-execution scope.
        flows.execute(flowName, { ...job.payload, jobId: job.id, accountId: job.accountId } as any, {})
            .catch(async (error: Error) => {
                ports.log.error('job failed', { jobId: job.id, type: job.type, message: error.message });
                // The client sees a fixed message: internal errors do not leak through the stream.
                await ports.jobs.update(job.id, { status: 'failed', error: 'the job failed' }).catch(() => undefined);
            });
    });
}
