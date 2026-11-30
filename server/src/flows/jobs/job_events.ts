/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  JOBS/JOB_EVENTS.TS                                          — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/jobs/:id/events      Server-Sent Events (text/event-stream)    ║
 * ║                                                                          ║
 * ║  The flow writes the response itself and returns { httpSent: true }      ║
 * ║  (http-trigger 2.x then leaves the response alone).                      ║
 * ║    • first byte at once (headers + a comment), so proxies see traffic    ║
 * ║    • every event has an `id`; a client that reconnects with              ║
 * ║      Last-Event-ID gets the events it missed, then the live ones         ║
 * ║    • a heartbeat comment every config.sseHeartbeatMs() (20 s by default: ║
 * ║      Heroku cuts a connection that is silent for 55 s)                   ║
 * ║    • the stream ends on done / failed, or when the client disconnects    ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip                             ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • loadOwnedJob          ownership-scoped lookup (404 when not owned)  ║
 * ║    • streamJobEvents       write the SSE stream until it ends            ║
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
import { isTerminalJobStatus } from '@lib/job';
import { SSE_HEADERS, formatSseComment, formatSseEvent, parseLastEventId } from '@lib/sse';
import type { Unsafe } from '@infra/unsafe';
import type { Job, JobEvent } from '@type/job';

export const triggers = [{ type: 'http', method: 'GET', path: 'jobs/:id/events' }];

// No `output`: the response is a stream, not a JSON envelope. The client reads it with server.watch().
export const input = z.object({ id: z.string().min(1) });

export default [
    getIP,
    verifyAuthToken,
    getUser,
    loadOwnedJob,
    streamJobEvents,
];

interface StreamData {
    job: Job;
    headers?: Record<string, unknown>;
    query?: Record<string, string>;
}

/** Resolves when the stream has ended, so the flow (and its hooks) span the whole connection. */
async function streamJobEvents(data: StreamData, unsafe: Pick<Unsafe, 'res' | 'jobs' | 'clock' | 'config'>) {
    const res = unsafe.res!;
    const afterEventId = parseLastEventId(data.headers?.['last-event-id'] ?? data.query?.lastEventId);

    res.writeHead(200, SSE_HEADERS);
    res.write(formatSseComment('connected'));

    await new Promise<void>((resolve) => {
        let closed = false;
        let stopHeartbeat: () => void = () => undefined;
        let unsubscribe: () => void = () => undefined;

        const close = () => {
            if (closed) return;
            closed = true;
            stopHeartbeat();
            unsubscribe();
            res.end();
            resolve();
        };

        // The client went away (tab closed, flow aborted): stop writing and free the subscription.
        res.on('close', close);

        stopHeartbeat = unsafe.clock.every(unsafe.config.sseHeartbeatMs(), () => {
            if (!closed) res.write(formatSseComment('ping'));
        });

        // Replays the events after Last-Event-ID synchronously, then delivers the live ones.
        unsubscribe = unsafe.jobs.subscribe(data.job.id, (event: JobEvent) => {
            if (closed) return;
            res.write(formatSseEvent({ id: event.id, type: event.type, data: event.data }));
            if (event.type !== 'progress') close();
        }, { afterEventId });

        // `close` may have run during the replay, before the two functions above were assigned.
        if (closed) {
            stopHeartbeat();
            unsubscribe();
            return;
        }

        // The job had already finished and the client has seen its last event: nothing will come.
        unsafe.jobs.get(data.job.id).then((job) => {
            if (!job || (isTerminalJobStatus(job.status) && afterEventId >= job.events.length)) close();
        }, close);
    });

    return { httpSent: true };
}
