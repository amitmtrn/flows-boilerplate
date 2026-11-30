# Recipes

Recipes that span server and client (a typed endpoint with its UI flow, a job with its progress
UI) are in the repo-root [`docs/recipes/`](../../docs/recipes/). This file is the server side only.

Step-by-step recipes for the common changes. Rules live in [ARCHITECTURE.md](../ARCHITECTURE.md);
agents start with [AGENTS.md](../AGENTS.md). After any recipe run `npm test`, `npm run typecheck`
and `npm run build`.

## Add an endpoint

1. Create `src/flows/<domain>/<verb>_<noun>.ts` with a FLOW MAP header (route, `ACTIONS:`, and a
   `STATE:` block if you use state). Copy `src/flows/note/create_note.ts`.
2. `export const triggers = [{ type: 'http', method: 'POST', path: '<plural>' }]`: the `/api/`
   prefix is added for you.
3. `export default [...]`: add `getIP` first if you need the client ip, `handleJson` if you read the
   body, `verifyAuthToken, getUser` if you need an account.
4. Write flow-local steps as named functions. Take only the ports you need:
   `unsafe: Pick<Unsafe, 'models' | 'state'>`.
5. End with a formatter returning `{ response: { result, success: true } }`.

No route table to update: `registerFolder` discovers the file at boot.

## Add a flow with `input` / `output` and regenerate the contracts

Model: `src/flows/booking/create_booking.ts`.

1. Export the schemas after `triggers`. Flows may import `zod`; keep shared limits as constants in
   `src/lib/`.

   ```ts
   import { z } from 'zod';
   import { parseInput, shapeOutput } from '@lib/validate';

   export const triggers = [{ type: 'http', method: 'POST', path: 'tables' }];
   export const input = z.object({ seats: z.number().int().min(1), label: z.string().trim().max(40) });
   export const output = z.object({ _id: z.string(), seats: z.number(), label: z.string() });
   ```

2. Validate in a flow-local step, after `handleJson` (and after auth, so an anonymous request gets
   401 before 400). Use `data.params` or `data.query` instead of `data.body` for a GET.

   ```ts
   function validateTableInput(data: { body?: unknown }) {
       return { ...data, input: parseInput(input, data.body) };   // throws HttpError(400)
   }
   ```

3. Shape the result in the terminal step. Unknown keys are dropped; a mismatch throws (500).

   ```ts
   function formatTable(data: { table: TableResponse }) {
       return { status: 201, response: { result: shapeOutput(output, data.table), success: true } };
   }
   ```

4. List both steps in the FLOW MAP `ACTIONS:` block, in array order.
5. Run `npm run contracts` (here or at the repo root). It rewrites
   `client/src/infra/contracts.gen.ts` with the flow id (`table/create_table`), method, path and
   the types of `input` / `output`. Commit that file. Do not edit it by hand.
6. `npm run contracts:check` and `npm test` must pass: both fail when the generated file is stale.

Notes: a flow with no `input` / `output` gets `unknown` in the contract. Only flows with an `http`
trigger are listed. Flows never import each other, so a shape shared by two flows is repeated in
both files. The codegen throws for a zod type it cannot print instead of emitting `any`.

## Make a write idempotent

Model: `createBooking` in `src/flows/booking/create_booking.ts`.

1. Wrap the write in the flow array. Give an explicit `scope` (the flow id) and the per-account key:

   ```ts
   withIdempotencyResponse(
       withIdempotency(createTable as Action, {
           scope: 'table/create_table',
           key: accountIdempotencyKey,            // '<accountId>:<Idempotency-Key header>'
           fingerprint: (data: any) => data.input,
           ttlMs: IDEMPOTENCY_TTL_MS,
       }),
   ),
   ```

2. Make the wrapped action return only what may be stored for 24 h: `return { table }`, not
   `{ ...data, table }` (`data.headers` holds the bearer token).
3. Copy `withIdempotencyResponse` from `create_booking.ts` into your flow file. It turns an
   `IdempotencyError` into `idempotencyHttpError(error)`: the error's own status (409 / 422), its
   `description`, and a JSON body with `code`. Do not use `withFallback` for this, and never send
   the error's `message`.
4. With a retry around it: `withRetry(withIdempotency(…), { maxAttempts: 3, idempotent: 'via-key', retryOn })`.
5. The FLOW MAP bullet is the inner action name (`createTable`).

## Add a long-running job with SSE progress

Model: `booking/confirm_booking` (queue), `booking/run_confirm_job` (work), `triggers/jobs.ts`
(worker). The two follow-up endpoints already exist and work for every job type:
`GET /api/jobs/:id` and `GET /api/jobs/:id/events`.

1. **Queue flow** (`src/flows/report/build_report.ts`, `POST /api/reports/:id/build`): auth, load
   the owned resource (404 when not owned), then queue and answer 202.

   ```ts
   const BUILD_JOB = 'report.build';

   async function queueBuildJob(data: { reportId: string; account: { _id: string } }, unsafe: Pick<Unsafe, 'jobs'>) {
       const payload = { reportId: data.reportId };
       const job = await unsafe.jobs.findActive(BUILD_JOB, data.account._id, payload)   // reuse the running one
           ?? await unsafe.jobs.create({ type: BUILD_JOB, accountId: data.account._id, payload });
       return { ...data, jobId: job.id };
   }

   function formatAccepted(data: { jobId: string }) {
       return { status: 202, response: { result: shapeOutput(output, { jobId: data.jobId }), success: true } };
   }
   ```

   Export `output = z.object({ jobId: z.string() })` and regenerate the contracts.

2. **Work flow** (`src/flows/report/run_build_job.ts`): no `triggers` export. It receives
   `{ ...payload, jobId, accountId }`. Report through the port; every `update` becomes one event.

   ```ts
   export default [startJob, buildReport, completeJob];

   async function startJob(data: BuildJobData, unsafe: Pick<Unsafe, 'jobs'>) {
       await unsafe.jobs.update(data.jobId, { status: 'running', progress: 0 });
       return data;
   }
   // inside the work: await unsafe.jobs.update(data.jobId, { progress: 40 });
   async function completeJob(data: BuildJobData, unsafe: Pick<Unsafe, 'jobs'>) {
       await unsafe.jobs.update(data.jobId, { status: 'done', progress: 100, result: { reportId: data.reportId } });
       return data;
   }
   ```

   Do not catch errors to mark the job failed: when a step throws, the worker sets `failed` with a
   fixed message. Scope every write by `accountId`. Wait with `unsafe.clock.sleep`, never
   `setTimeout`.

3. **Register the job type** in `JOB_FLOWS` in `src/triggers/jobs.ts`:
   `'report.build': 'report/run_build_job'`. A type with no entry is logged and never runs.
4. **Progress needs no new code.** The client opens `GET /api/jobs/<jobId>/events` and receives
   `progress` events, then `done` or `failed`; it reconnects with `Last-Event-ID`. A client that
   cannot stream polls `GET /api/jobs/<jobId>`.
5. **A new SSE endpoint** (only when the job stream does not fit): copy `streamJobEvents` from
   `src/flows/jobs/job_events.ts`. Keep auth and ownership steps before it, write the headers and a
   first comment at once (`SSE_HEADERS`, `formatSseComment`), send a heartbeat with
   `unsafe.clock.every(unsafe.config.sseHeartbeatMs(), …)`, give every event an `id`, clean up on
   `res.on('close')`, and return `{ httpSent: true }`.
6. Test with fakes: `tests/flows/confirm_booking.test.ts` and `tests/flows/job_events.test.ts`.

Limit: the job store is in memory. One process only; a restart loses jobs. The shared store for
several instances is not chosen yet (ARCHITECTURE.md, section 9.2).

## Add a reusable action

1. Create `src/actions/<domain>/<verb>.ts` exporting one named `async function`.
2. Import only `@lib/*` (values) and types. Everything else comes from `unsafe`.
3. Use the action in at least one flow (an unused export fails `npm test`).
4. Add `tests/actions/<verb>.test.ts` with a plain fake of the ports you declared, no module mocks.

## Add a pure helper

Put it in `src/lib/<name>.ts`. No I/O, no clock, no env, no randomness, no module state. If you need
the time or a random value, take it as a parameter and let the action pass `unsafe.clock.now()` or
`unsafe.ids.uuid()`.

## Add a port (a new dependency, for example a mailer)

1. Add it to `Ports` in `src/infra/unsafe.ts` with a narrow, typed surface:
   `readonly mail: { readonly send: (to: string, subject: string, body: string) => Promise<void> }`.
2. Implement it in `src/infra/mail.ts` (SDK imports and env reads live here).
3. Build it in `buildPorts()` (`src/infra/ports.ts`). Do no I/O at build time.
4. If it needs a setting, add a getter to `src/infra/config.ts`, add it to `config` in `Ports`
   (`src/infra/unsafe.ts`) and to `buildPorts()`.
5. Actions declare `Pick<Unsafe, 'mail'>`. Tests pass `{ mail: { send: jest.fn() } }`.

## Add a model

1. Add the interface to `src/types/<name>.ts` and the model to `Models` in `src/types/common.ts`.
2. Create `src/infra/models/<Name>.ts` exporting `build<Name>Model(mongoose)`; reuse
   `mongoose.models.<Name>` if it is already compiled (see `Note.ts`).
3. Register it in `buildModels()` (`src/infra/models/index.ts`).
4. Actions use `unsafe.models.<Name>`. Never import the model class.

## Use `unsafe.state` (only when you must)

1. Add the key to `State` in `src/types/common.ts`.
2. One action writes it: `unsafe.state.thing = doc`. Declare `Pick<Unsafe, 'state'>`.
3. Declare it in every flow that uses that action: a `STATE (unsafe.state):` block listing
   `• thing      written by <action>` (the header block of `create_note.ts` shows the format).
4. Keep documents here and a plain projection on `data`.

## Wrap a step with a HOA

```ts
import { withRetry, withTimeout, withFallback, withGuard } from '@codeinkit/flows-hoa'; // 0.2.0-alpha.1
import type { Action } from '@codeinkit/flows';

withRetry(withTimeout(fetchRate as Action, { ms: 2000 }), {
    maxAttempts: 3, idempotent: true, backoffMs: 200, retryOn: (e: any) => e?.code === 'ETIMEOUT',
}),
withFallback(fetchLive as Action, fetchCached as Action),
withGuard((data: any) => data.amount > 0, chargeCard as Action),
```

Only inside a flow array. `idempotent: true` is a promise that repeating the step is safe: only for
reads. For a write behind an idempotency key use `idempotent: 'via-key'` with `withIdempotency`
inside (see "Make a write idempotent"). The FLOW MAP bullet uses the innermost action name. See
section 6 of ARCHITECTURE.md for the ordering rules.

## Add an interval trigger

1. Create `src/triggers/<name>.ts` exporting `start<Name>(flows, ports)`. Read settings through
   `ports.config`, log through `ports.log`.
2. Run flows with `flows.execute(name, data, {})`: the scope is `{}`, never the ports.
3. Keep a re-entrancy guard in a closure variable, not module state.
4. Start it from `index.ts` after `registerFolder`.

A trigger that reacts to queued work instead of a timer is `src/triggers/jobs.ts`.

## Add or change a script (seed, migrate)

Scripts live in the repo-root `scripts/`, run through `scripts/run-in-server.mjs`, and boot with
`const ports = await bootPorts()` from `@infra/boot`. Use `ports.models`. Disconnect with
`disconnectMongo()` (from `@infra/mongo`) or `mongoose.disconnect()` when done.

## Test an action

```ts
const unsafe = { models: { Note: { findOne: jest.fn().mockResolvedValue(null), base: { isValidObjectId: () => true } } },
                 state: { account: { _id: 'a1' } } } as any;
await expect(loadOwnedNote({ params: { id: 'n1' } }, unsafe)).rejects.toMatchObject({ status: 404 });
```

Tests under `tests/actions/` pass plain fakes for the ports an action declares. Flow-level tests
(`tests/boot/flows-v4.test.ts`, `tests/flows/*.test.ts`) build `new Flows({ ports })` with fake
ports (`tests/support/fakes.ts`) and execute the real flow arrays. `tests/boot/http-sse.test.ts`
runs them over real HTTP with `HttpTrigger`. Nothing here needs a database.
