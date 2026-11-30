# Add a long-running job with SSE

Goal: work that takes longer than a request should. The endpoint answers `202 { jobId }` at once,
a job does the work and reports progress, and the UI follows it. Reference: confirming a booking
(`server/src/flows/booking/confirm_booking.ts`, `run_confirm_job.ts`,
`client/src/flows/booking/confirm_booking.ts`).

> The job store is **in memory, one process**. A restart loses the jobs, and with several
> instances a request can land on one that never saw the job. A multi-instance deployment needs
> a shared store behind the same `jobs` port; which one is not decided yet. See
> `server/src/infra/jobs.ts`.

You do NOT write an SSE endpoint. `GET /api/jobs/:id/events` (stream) and `GET /api/jobs/:id`
(polling) already serve every job type, with ownership checks.

## Server

### 1. The flow that queues the job (answers 202)

```ts
// server/src/flows/report/build_report.ts
export const triggers = [{ type: 'http', method: 'POST', path: 'reports/:id/build' }];
export const input = z.object({ id: z.string().min(1) });
export const output = z.object({ jobId: z.string() });

export default [getIP, verifyAuthToken, getUser, validateBuildInput, loadOwnedReport, queueBuildJob, formatAccepted];

const BUILD_JOB = 'report.build';

async function queueBuildJob(data: { reportId: string; account: { _id: string } }, unsafe: Pick<Unsafe, 'jobs'>) {
    const payload = { reportId: data.reportId };
    // A second request for the same thing answers with the job that is already doing it.
    const job = await unsafe.jobs.findActive(BUILD_JOB, data.account._id, payload)
        ?? await unsafe.jobs.create({ type: BUILD_JOB, accountId: data.account._id, payload });
    return { ...data, jobId: job.id };
}

function formatAccepted(data: { jobId: string }) {
    return { status: 202, response: { result: shapeOutput(output, { jobId: data.jobId }), success: true } };
}
```

Check ownership BEFORE queueing (404 for "not yours"). The request never waits for the work.

### 2. The flow that does the work (no HTTP trigger)

```ts
// server/src/flows/report/run_build_job.ts     — no `triggers` export: the job worker runs it
export default [startJob, buildReport, completeJob];

interface BuildJobData { jobId: string; reportId: string; accountId: string }

async function startJob(data: BuildJobData, unsafe: Pick<Unsafe, 'jobs'>) {
    await unsafe.jobs.update(data.jobId, { status: 'running', progress: 0 });
    return data;
}

async function buildReport(data: BuildJobData, unsafe: Pick<Unsafe, 'jobs' | 'models'>) {
    // … the real work, in steps; after each one:
    await unsafe.jobs.update(data.jobId, { progress: 50 });
    return data;
}

async function completeJob(data: BuildJobData, unsafe: Pick<Unsafe, 'jobs'>) {
    await unsafe.jobs.update(data.jobId, { status: 'done', progress: 100, result: { reportId: data.reportId } });
    return data;
}
```

Every `jobs.update` becomes an event on the stream. When a step throws, the worker marks the job
`failed` with a fixed message (internal errors do not leak through the stream).

### 3. Map the job type to its flow

```ts
// server/src/triggers/jobs.ts
const JOB_FLOWS = {
    'booking.confirm': 'booking/run_confirm_job',
    'report.build': 'report/run_build_job',
};
```

### 4. Tests and contracts

- Flow tests for both flows with the fake `jobs` port (`server/tests/support/fakes.ts`); see
  `server/tests/flows/confirm_booking.test.ts`.
- `npm run contracts` (the 202 flow has `input` / `output`), commit `contracts.gen.ts`.

What the stream does for you (`server/src/flows/jobs/job_events.ts`): it writes the events itself
on `unsafe.res` and returns `{ httpSent: true }`; every event has an `id`; a reconnect with
`Last-Event-ID` replays only what the client has not seen; a comment frame is sent as a heartbeat
(`config.sseHeartbeatMs()`) so proxies keep the connection open; the stream ends on `done` or
`failed`, or when the client goes away.

## Client

### 5. The UI flow

```ts
// client/src/flows/report/build_report.ts
export const triggers = [{ type: 'dom', event: 'report.build', concurrency: 'drop' }];
export const input = z.object({ id: z.string().min(1) });

export default [
  // Not retried: it is not idempotent (findActive makes a repeat harmless, a retry is still not needed).
  withFallback(withTimeout(requestBuild as Action, { ms: 8000 }), explainBuildFailure as Action, { fallbackOn: isNotAbort }),
  rememberJob,         // storage port + store: survive a reload, show progress
  withFallback(awaitBuildJob as Action, explainBuildFailure as Action, { fallbackOn: isNotAbort }),
  showBuilt,           // cache port: update or invalidate the query
  forgetJob,
  announceBuilt,       // emit flows:report.built
];
```

### 6. The two server steps

```ts
export async function requestBuild(data: TriggerData<{ id: string }>, unsafe: Pick<Unsafe, 'server'>, ctx?: Ctx) {
  const { jobId } = await unsafe.server.call('report/build_report', { input: { id: data.detail.id }, signal: signalOf(ctx), runId: data.runId });
  return { ...data, reportId: data.detail.id, jobId };
}

export async function awaitBuildJob<T extends { jobId: string; reportId: string }>(data: T, unsafe: Pick<Unsafe, 'server' | 'store'>, ctx?: Ctx) {
  const job = await unsafe.server.watch(data.jobId, {
    signal: signalOf(ctx),
    onProgress: ({ progress }) => unsafe.store.dispatch(buildProgressed({ reportId: data.reportId, progress })),
  });
  return { ...data, job };
}
```

`server.watch` reads the SSE stream with `fetch` (so the `Authorization` header is sent),
reconnects with `Last-Event-ID`, and falls back to polling `GET /api/jobs/:id` with backoff. It
resolves on `done` and rejects on `failed` and on abort.

### 7. Progress in the UI

Keep progress in a slice the actions write through the `store` port (see `bookingUiSlice`:
`confirmationStarted`, `confirmationProgressed`, `confirmationEnded`). The organism reads it with
a selector and renders `<Progress value={…} />`; `useFlowStatus('report.build').isPending`
disables the button.

### 8. Resume after a reload (optional)

`rememberJob` stores `{ jobId, … }` under a key from `SESSION_KEYS` (`client/src/lib/storageKeys.ts`,
so sign-out clears it). A boot flow re-attaches: see `client/src/flows/app/init.ts`, which reads
the stored job, watches it and finishes what the first flow started. An abort leaves the job in
storage on purpose.

### 9. Check

```bash
npm run events && npm run contracts
env -u MONGODB_URI -u MONGODB_DB npm test && npm run typecheck && npm run lint && npm run build
```
