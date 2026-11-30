/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  JOBS/GET_JOB.TS                                             — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/jobs/:id        polling fallback for clients that cannot       ║
 * ║                           stream GET /api/jobs/:id/events                ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • loadOwnedJob          ownership-scoped lookup (404 when not owned)  ║
 * ║    • formatJob             shaped by the `output` schema                 ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { loadOwnedJob } from '@actions/job/loadOwnedJob';
import { toJobResponse } from '@lib/job';
import { shapeOutput } from '@lib/validate';
import type { Job } from '@type/job';

export const triggers = [{ type: 'http', method: 'GET', path: 'jobs/:id' }];

export const input = z.object({ id: z.string().min(1) });

export const output = z.object({
    id: z.string(),
    type: z.string(),
    status: z.enum(['queued', 'running', 'done', 'failed']),
    progress: z.number(),
    result: z.unknown(),
    error: z.string().nullable(),
    lastEventId: z.number(),
});

export default [
    getIP,
    verifyAuthToken,
    getUser,
    loadOwnedJob,
    formatJob,
];

function formatJob(data: { job: Job }) {
    return {
        response: { result: shapeOutput(output, toJobResponse(data.job)), success: true },
    };
}
