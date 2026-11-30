# Server Architecture Guidelines

This server follows an **Action-Oriented Architecture** built on
[`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows) **v4** (ports) and
[`@codeinkit/flows-hoa`](https://www.npmjs.com/package/@codeinkit/flows-hoa) (higher-order actions).
Both are pinned to exact alpha versions in `package.json` (`4.0.0-alpha.1` and `0.2.0-alpha.1`).

> [!CAUTION]
> The rules in this file are STRICT and MUST be followed without exception by all developers and
> AI agents. `npm test` enforces most of them (see [Enforcement](#7-enforcement)).

## 1. The model in one screen

- A **flow** is an array of **actions**. The array IS the pipeline.
- An **action** is a sealed function: `(data, unsafe) => data`. It imports nothing except pure
  `lib/` code. Everything with side effects reaches it through **ports** on `unsafe`.
- **`lib/`** is pure: deterministic input → output.
- **`infra/`** holds everything with side effects (Mongo, Firebase, logger, config, clock, the
  idempotency store, the job store). It is built once at boot into **ports**, which are handed to
  `new Flows({ ports })` and deep-frozen.
- **Higher-order actions (HOAs)** (`withRetry`, `withTimeout`, `withFallback`, `withGuard`,
  `withIdempotency`) wrap an action to change *how it runs*. They are applied in the flow array,
  never inside an action.
- The only mutable thing is **`unsafe.state`** (discouraged), declared in the flow's FLOW MAP.
- A flow may export zod schemas `input` and `output`. They validate the request, shape the response
  and are the source of the client's generated contract (see [3.1](#31-input-and-output-the-contract)).

## 2. The golden rule: `src/` layout

`src/` holds exactly these six folders. NO OTHER DIRECTORIES ARE ALLOWED IN `src/`.

| Folder | Holds | May import (value imports) |
|---|---|---|
| `flows/` | One file per process: `triggers`, optional `input` / `output` zod schemas, the ordered action array, FLOW MAP header. Small flow-local actions (and a flow-local HOA) may live in the file. | `@actions/<domain>/<name>`, `@lib/*`, `@codeinkit/http-trigger/dist` (`handleJson`), `@codeinkit/flows-hoa`, `zod`. Never `@infra/*`, `node:*`, another flow file, or an I/O SDK (`mongoose`, `firebase-admin`, `winston`) |
| `actions/` | Reusable single-responsibility steps, one per file: `actions/<domain>/<verb>.ts`. Only things a flow references. | `@lib/*` only |
| `lib/` | PURE functions and constants: projections, `HttpError` re-export, roles, `validate` (`parseInput`, `shapeOutput`), `sse` (wire format), `idempotency`, `job`, `booking`. | `@lib/*`, relative files in `lib/`, and the allow-list in `tests/support/archCheck.ts` (`@codeinkit/http-trigger/dist`) |
| `infra/` | Side effects, built once at boot: `unsafe.ts` (the typed ports contract), `ports.ts`, `boot.ts`, `mongo.ts`, `firebase.ts`, `logger.ts`, `config.ts`, `clock.ts`, `idempotency.ts`, `jobs.ts`, `models/`. | anything (npm, `node:*`) and other `infra/` files. Never actions or flows. |
| `triggers/` | Entry points that decide WHEN to run a flow: `interval.ts` (archive sweep), `jobs.ts` (job worker). | `infra/` (types and values), `@codeinkit/flows` types |
| `types/` | Shared TypeScript interfaces. Type-only: no runtime values. | `import type` only |

`import type` is always allowed, from anywhere. That is how an action names `Unsafe`:
`import type { Unsafe } from '@infra/unsafe'`.

Boot (`server/index.ts`) and the maintenance scripts (`scripts/db/*`) are outside `src/` and are
the only other places that value-import `infra/`.

### Import matrix

| from \ to | own folder | other action | `lib/` | `infra/` | `flows/` | `types/` | npm / `node:*` |
|---|---|---|---|---|---|---|---|
| **action** | n/a (flat files) | ❌ | ✅ | type only | ❌ | type only | ❌ |
| **lib** | ✅ | ❌ | ✅ | ❌ | ❌ | type only | ❌ (one allow-listed re-export) |
| **flow** | n/a | ✅ (that is its job) | ✅ | type only | ❌ | type only | `handleJson`, the HOAs, `zod`; never `node:*` or an I/O SDK |
| **infra** | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ |
| **trigger** | n/a | ❌ | ✅ | ✅ | type only | ✅ | ✅ |

## 3. Flows (`src/flows/`)

A **flow** is one complete process (`create_note`, `update_account`). The framework runs the
array in order, threading the returned object into the next action.

- **FLOW MAP header**: every flow file MUST open with a block comment with the route, an
  `ACTIONS:` list that matches the array **in order**, and a `STATE (unsafe.state):` block when it
  uses state. A wrapped step is listed by its inner action name. See
  [`src/flows/note/create_note.ts`](src/flows/note/create_note.ts) (the reference implementation).
- **File order**: 1) header, 2) imports, 3) `export const triggers` (if any), 4)
  `export const input` / `export const output` (if any), 5) `export default [...]`, 6) local
  action functions.
- **No other exports**: a flow file exports `triggers`, `input`, `output` and `default` only.
- **Actions are named function declarations**, never arrows (the framework logs `actionFn.name`).
- **A flow with no `triggers` export** is still valid: it is executed by name from a trigger or a
  script (see `note/archive_stale_notes`).
- **Reuse happens in flows, not between actions.** To share a step, put the same action in several
  flow arrays. To share a *sequence* (for example `getIP, verifyAuthToken, getUser`), repeat the
  steps in each flow: it stays visible and copy-safe. This starter has no shared-chain mechanism.
- Never put `init` in a flow's path: the framework concatenates every flow whose name contains
  `init` into one boot flow (this starter has none; models are built in `infra/`).

### 3.1 `input` and `output`: the contract

A flow may export two zod schemas next to `triggers`. The full example is
[`src/flows/booking/create_booking.ts`](src/flows/booking/create_booking.ts); shortened here:

```ts
export const input = z.object({
    date: z.string().regex(DATE_PATTERN, 'date must be YYYY-MM-DD'),
    guests: z.number().int().min(1).max(MAX_GUESTS),
});
export const output = z.object({ _id: z.string(), date: z.string(), status: z.enum(['held', 'confirmed']) });
```

- **`input` validates.** A flow-local step calls `parseInput(input, data.body)` (or `data.params`)
  from `@lib/validate` and puts the result on `data.input`. A mismatch throws `HttpError(400)` with
  the first three issues as the message. Nothing calls `parseInput` for you: a flow that exports
  `input` without such a step (`jobs/get_job`, `jobs/job_events`, `booking/list_bookings`) only
  declares the contract.
- **`output` shapes the response.** The terminal step returns `shapeOutput(output, value)` as
  `result`. Unknown keys are dropped. A mismatch is a server bug: it throws a plain `Error` (500).
  A flow that streams (`jobs/job_events`) exports no `output`.
- **Both feed the contracts codegen.** `npm run contracts` (`scripts/codegen/contracts.ts`) requires
  every flow file and, for each flow whose `triggers` has an `http` entry (the first one is used),
  writes the flow id, method, path and the TypeScript types of `input` / `output` to
  `client/src/infra/contracts.gen.ts` (`unknown` when a flow exports none). A flow without an http
  trigger is not listed. `npm run contracts:check` exits 1 when that file is stale, and `npm test`
  (`tests/contracts.test.ts`) fails on a stale file too. **When a schema or a trigger changes, run
  `npm run contracts` and commit the generated file.**
- The schemas live in the flow file. `lib/validate` takes them structurally (`SchemaLike`), so
  `lib/` does not import `zod`. Flows never import each other, so a shape used by two flows is
  repeated (see `create_booking` and `list_bookings`); shared limits are constants in `lib/`.

## 4. Actions (`src/actions/`)

An action does exactly ONE thing and is **sealed**:

- It value-imports only `@lib/*`. No npm packages, no `node:*`, no `process.env`, no `Date.now()`,
  no `Math.random()`, no module-level mutable state. Time, config, logging, ids, database and
  third-party SDKs come from ports.
- **Never import another action.** Compose in the flow array instead.
- **Declare the smallest ports you use**: `unsafe: Pick<Unsafe, 'models' | 'clock' | 'state'>`.
- **Prefer `data` over `unsafe`.** Return a new object: `return { ...data, thing }`. `data` is
  JSON-cloned between actions, so keep it serializable (no Mongoose documents, no `Date` you care
  about, no `req`/`res`).
- **Named as verbs**: `getUser`, `verifyAuthToken`, `loadOwnedNote`.
- **Errors are `HttpError`**, imported from `@lib/httpError`:
  `throw new HttpError(404, 'note not found')`.
- **One file per action** under `actions/<domain>/`. Private helpers may live (unexported) in the
  same file. An action that grows helpers can become `actions/<domain>/<name>/index.ts` and import
  its own folder.
- Every exported action must be used by a flow. Unused exports are dead code and fail the test.

## 5. Ports and state

### Ports (`infra/unsafe.ts`, `infra/ports.ts`)

`buildPorts()` returns the frozen ports object. It performs no I/O (the database is read lazily),
so it works in unit tests without a database. Current ports:

| Port | What it gives actions |
|---|---|
| `log` | `debug/info/warn/error(message, meta?)` |
| `clock` | `now()`, `date()`, `uptimeSeconds()`, `sleep(ms)`, `every(ms, fn)` (returns the cancel function) |
| `ids` | `uuid()` |
| `config` | `firebaseConfigured()`, `archiveSweep()`, `corsOrigins()`, `port()`, `sseHeartbeatMs()`, `confirmJob()` |
| `firebase` | `verifyIdToken(token)` |
| `db` | `readyState()` |
| `models` | `Account`, `Note`, `Booking` (Mongoose models, compiled once in `infra/models/`) |
| `idempotency` | The store `withIdempotency` reads: `claim`, `get`, `set`, `delete`. Mongo, TTL index (`infra/idempotency.ts`). Actions do not call it directly. |
| `jobs` | Long-running work: `create`, `update`, `get`, `findActive`, `subscribe`, `onQueued` (`JobsPort` in `types/job.ts`). In memory (`infra/jobs.ts`), see [9.2](#92-long-running-work-202--job). |

On an HTTP request `unsafe` also carries `req` and `res`, added by http-trigger. Only a streaming
terminal action uses `res` (see [9.3](#93-server-sent-events)).

Timers are a port too: a flow or action never calls `setTimeout` / `setInterval`; it uses
`unsafe.clock.sleep` and `unsafe.clock.every`.

Adding a port: add it to `Ports` in `infra/unsafe.ts`, build it in `infra/ports.ts`, and write a
fake in your test. Actions never read `process.env`: put the setting in `infra/config.ts` and
expose it through the `config` port.

Ports are **read-only**. Never write to a port or below it (`unsafe.models.X = …`). Flows v4
deep-freezes plain objects and arrays; class instances (a Mongoose model) are left usable.

### State (`unsafe.state`)

`state` is a fresh `{}` for every flow execution and the **only** mutable part of `unsafe`. Use it
only for values that cannot survive the JSON clone of `data` (here: Mongoose documents that need
`.save()` / `.deleteOne()`).

- Type the keys in `State` (`src/types/common.ts`).
- Declare every key in the flow's FLOW MAP:

```
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
```

- Exactly one step writes a key; every reader comes after the writer; every declared key is written.
- Prefer returning a projection in `data` and re-loading by id when you can.

## 6. Higher-order actions (`@codeinkit/flows-hoa`)

HOAs wrap an action: `withRetry`, `withTimeout`, `withFallback`, `withGuard`, `withIdempotency`.
Apply them **in the flow array**, never inside an action, never around a lib function.

```ts
withRetry(withTimeout(verifyAuthToken as Action, { ms: 3000 }), {
    maxAttempts: 2,
    idempotent: true,                         // you must state repeating the step is safe
    backoffMs: 100,
    retryOn: (e: any) => e?.code === 'ETIMEOUT',
}),
```

Rules:

- `withRetry` requires `idempotent: true | 'via-key'`. Only claim it for a step that writes nothing,
  or whose write is protected by an idempotency key. Never retry a step that mutates `unsafe.state`.
- Always set `retryOn`, keep `maxAttempts` at 5 or less, and keep the worst case under ~30 s for an
  HTTP flow.
- Order matters: `withRetry(withTimeout(x))` is one timeout per attempt; `withTimeout(withRetry(x))`
  is one timeout for all attempts. `withTimeout` does not cancel the inner promise.
- Retry and fallback react to **thrown** errors only. An `HttpError(401)` thrown by a step is final
  unless your `retryOn` says otherwise.
- The HOAs type `unsafe` as `unknown`, so a typed action needs an `as Action` cast (import
  `Action` from `@codeinkit/flows`).
- `ACTION_ATTEMPT` (see `index.ts`) fires for every attempt, so retries are visible in the logs.
- When you combine them, `withIdempotency` goes **inside** `withRetry`, and the retry states
  `idempotent: 'via-key'`: `withRetry(withIdempotency(x, …), { maxAttempts: 3, idempotent: 'via-key' })`.
  A failed attempt releases the key, so the next attempt runs.
- A flow may define its own HOA with `defineHoa` from `@codeinkit/flows-hoa`, as a function in the
  flow file (see `withIdempotencyResponse` below). The FLOW MAP bullet still names the innermost
  action.

## 7. Enforcement

| Where | What |
|---|---|
| `npm test` → `tests/architecture.test.ts` | Runs the import-graph checker `tests/support/archCheck.ts` over every file in `src/`: ARCH-001 actions sealed, ARCH-002 lib pure (and no hidden inputs in actions), ARCH-003 flows compose only (no `@infra/*`, no Node built-ins, no `mongoose` / `firebase-admin` / `winston`, no other flow file, actions imported as `@actions/<domain>/<name>`, no `process.env`), ARCH-004 types hold declarations only, ARCH-005 only boot/triggers/scripts value-import `infra/` (and `infra/` never imports actions or flows), ARCH-006 no orphan actions, ARCH-007 FLOW MAP matches the array and `STATE`, ARCH-008 no bare `"*"` tsconfig alias. Also asserts `ARCHITECTURE.md` and `.cursorrules` are identical. |
| `npm test` → `tests/contracts.test.ts` | `client/src/infra/contracts.gen.ts` equals what the codegen produces from the flows now. `npm run contracts:check` is the same check as a command. |
| `.skuld/rules.json` | `{ "tier": "strict" }`: when this repo is opened in Skuld, the full FLOW-001…016 checker runs with the same rules. |
| `npm run typecheck`, `npm run build` | Types and path aliases (`tsc-alias`) resolve. |

The checker is deliberately small. It does not replace Skuld's complete FLOW rules. It does not
check which names a flow file exports, the file order, or that an `input` schema is actually parsed:
those rules are yours to keep. If a rule
blocks something you believe is valid, change the architecture on purpose in this file, not by
sneaking around the test.

## 8. Framework behaviour you MUST know

### 8.1 Ports and HttpTrigger: pass `{}`

`@codeinkit/http-trigger` runs every request as
`flows.execute(name, data, { ...unsafe, req, res })`. Flows v4 builds the action's `unsafe` as
`{ ...scope, ...ports, state }` and **rejects** the execution with
`unsafe key "x" collides with a port` when the scope contains a port key.

So: `new Flows({ ports })`, and `new HttpTrigger(flows, {}, cors, staticDir)`. **The unsafe given
to HttpTrigger MUST be `{}`.** The same goes for any `flows.execute(name, data, scope)` call in a
trigger or script. Ports live only on the `Flows` instance. `tests/boot/flows-v4.test.ts` documents it.

### 8.2 `data` is JSON-cloned between EVERY action

`Date` becomes an ISO string; `Map`, `Set`, `undefined` and class instances do not survive; a
Mongoose document arrives without `.save()` and `ObjectId`s become strings. Put documents on
`unsafe.state` and project a plain object onto `data`.

### 8.3 Boot order

`bootPorts()` (connect Mongo, then `buildPorts()`) → `new Flows({ ports })` → hooks →
`registerFolder(src/flows)` → `not-found` flow → triggers → `HttpTrigger`. In v4, `registerFolder`
loads files in sorted order, one at a time.

### 8.4 Routing

- Every HTTP route is prefixed with `/api/`. `{ path: 'notes/:id' }` registers `/api/notes/:id`
  and puts `id` in `data.params`.
- The initial `data` for an HTTP flow is `{ params, query, headers }`. **The body is not parsed**:
  add `handleJson` to the array to get `data.body`.
- Any GET with no matching route falls back to `static/index.html` (SPA routing). Keep the
  committed placeholder `static/index.html`, or those requests hang.
- Non-GET requests with no match run the `not-found` flow registered in `index.ts`.

### 8.5 A terminal action returns the HTTP response

The last action returns `{ status?, response?, redirect?, headers?, httpSent? }`. The convention
is `{ response: { result, success: true } }`, with `status` added only when it is not 200
(201 created, 202 accepted).

- A thrown error with a `status` is answered with that status. The body is `error.response` when
  the error has one, else its `description` as a JSON string (`"note not found"`).
  `new HttpError(status, description, { response })` sets a JSON body; `idempotencyHttpError` uses it.
- `{ httpSent: true }` means the action already wrote the response itself through `unsafe.res`;
  http-trigger then leaves the response alone. Only streaming flows do this (see
  [9.3](#93-server-sent-events)).

### 8.6 `tsconfig` paths must stay prefixed

Only prefixed aliases (`@actions/*`, `@infra/*`, `@lib/*`, `@type/*`) belong in `paths`.
`tsconfig-paths` patches Node's resolver process-wide, so a bare `"*"` catch-all breaks packages
that pin their own nested dependencies. The test fails on a bare `"*"`.

## 9. Patterns in this starter

The booking example (`flows/booking/*`, `flows/jobs/*`) shows three patterns. Copy them.

### 9.1 Idempotent writes (`withIdempotency`)

`booking/create_booking` wraps its write so a client can send the same request again:

```ts
withIdempotencyResponse(
    withIdempotency(createBooking as Action, {
        scope: 'booking/create_booking',
        key: accountIdempotencyKey,
        fingerprint: (data: any) => data.input,
        ttlMs: IDEMPOTENCY_TTL_MS,
    }),
),
```

- **Key**: `accountIdempotencyKey` (`lib/idempotency.ts`) reads the `Idempotency-Key` header and
  returns `<accountId>:<key>`, so one account can never replay another account's result. With the
  scope, the stored key is `booking/create_booking:<accountId>:<key>`.
- **The header is optional here** (`required` is not set). Without it the write runs every time.
- **Same key, same `data.input`**: the stored result is returned, `createBooking` does not run. Key
  order in the body does not matter.
- **Same key, different input**: 422. **Same key while the first request is still running**: 409.
- **The write throws**: the key is released, a retry with the same key runs the write again.
- **The wrapped action returns only what may be stored**: `createBooking` returns `{ booking }`,
  not `{ ...data, booking }`. Its result is kept for 24 h, so it must not carry the request headers
  (the bearer token).
- **Store**: the `idempotency` port (`infra/idempotency.ts`), collection `idempotency_keys`. One
  document per key with the key as `_id`. `claim` is an insert, so of two concurrent requests one
  gets the duplicate-key error (E11000) and loses. A TTL index on `expiresAt` removes records after
  `ttlMs` (`IDEMPOTENCY_TTL_MS`, 24 h). `get` also checks `expiresAt`, because the TTL monitor runs
  about once a minute.

**Errors.** `withIdempotency` throws an `IdempotencyError` that carries its own fields:

| Error | `status` | `code` |
|---|---|---|
| key required (only with `required: true`; not used by `create_booking`) | 400 | `EIDEMPOTENCY_KEY_REQUIRED` |
| still in progress | 409 | `EIDEMPOTENCY_IN_PROGRESS` |
| conflict (other input) | 422 | `EIDEMPOTENCY_CONFLICT` |

The flow answers with the error's OWN `status` and its client-safe `description`, in a JSON body
that carries `code`: `{ result: <description>, code, success: false }`. That body is built by
`idempotencyHttpError` in `lib/idempotency.ts`. The step that calls it is `withIdempotencyResponse`,
a flow-local HOA made with `defineHoa`: it runs the inner action, and when the thrown error passes
`isIdempotencyError` it throws the `HttpError` instead. Every other error passes through untouched.

It is a flow-local HOA and not `withFallback` because the fallback only receives
`fallbackFrom: { action, message, code }`. It does not get `status` or `description`, and `message`
holds the scope and the idempotency key. **Never send an idempotency error's `message` to a client.**

### 9.2 Long-running work: 202 + job

Never block an HTTP request on slow work. Queue a job, answer 202, let the client follow the job.

| Step | Where | What it does |
|---|---|---|
| Queue | `POST /api/bookings/:id/confirm` (`booking/confirm_booking`) | Checks ownership, then `queueConfirmJob` returns the booking's active job (`jobs.findActive`) or creates one (`jobs.create`). Answers `202 { result: { jobId }, success: true }`. |
| Run | `triggers/jobs.ts` (`startJobWorker`, started in `index.ts`) | Listens with `jobs.onQueued`. Maps the job type to a flow (`'booking.confirm'` → `booking/run_confirm_job`) and executes it with `{ ...payload, jobId, accountId }` and scope `{}`. |
| Work | `booking/run_confirm_job` (no `triggers`) | `jobs.update` to `running`, progress updates, the write, then `done` with `result: { bookingId }`. The shipped job is a fake slow one: it sleeps `config.confirmJob()` steps. |
| Follow | `GET /api/jobs/:id/events` (SSE) or `GET /api/jobs/:id` (polling) | See 9.3 and below. |

Rules the code follows:

- **Ownership answers 404.** `loadOwnedBooking` answers 404 for a booking of another account, 400
  for an invalid id and 409 when the booking is already confirmed. `loadOwnedJob`
  (`actions/job/loadOwnedJob.ts`) answers 404 for an unknown job and for a job of another account.
- **A second confirm does not queue a second job.** `findActive(type, accountId, { bookingId })`
  returns the newest job of that type and account that is still `queued` or `running` and whose
  payload matches. The second request gets the same `jobId`. After a job `failed`, a new confirm
  queues a fresh job.
- **A job that throws is marked `failed`** by the worker, with the fixed error text
  `'the job failed'`. The real message is logged, not sent to the client. A job type with no entry
  in `JOB_FLOWS` is logged and not run.
- **Every `jobs.update` appends one event** to the job's log: type `done` or `failed` for a terminal
  status, else `progress`; data `{ status, progress, result, error }`. Event ids count from 1 per
  job. Progress is clamped to 0..100. Updates after a terminal status are ignored.
- **Polling**: `GET /api/jobs/:id` returns `{ id, type, status, progress, result, error, lastEventId }`
  (`toJobResponse`). The payload, the owner and the event log are not returned.

> [!WARNING]
> **The job store is in memory** (`infra/jobs.ts`): one `Map` in one process. A restart loses every
> job (a client that polls then gets 404). With several instances, the SSE or polling request can
> reach an instance that never saw the job, and the worker only hears about jobs created in its own
> process. Finished jobs are kept for one hour. Running more than one instance needs a shared store
> behind the same `jobs` port, with an atomic claim of each job in the worker. **Which store is not
> decided yet.** Actions and flows only see the port, so they do not change when it is.

### 9.3 Server-Sent Events

`GET /api/jobs/:id/events` (`jobs/job_events`) streams a job's events. The steps before the last
one are normal (`getIP`, `verifyAuthToken`, `getUser`, `loadOwnedJob`), so a 401 or 404 is a normal
JSON answer and nothing is written to the stream. The terminal action `streamJobEvents` then writes
the response itself through `unsafe.res` and returns `{ httpSent: true }`:

1. `res.writeHead(200, SSE_HEADERS)` and a first comment frame `: connected`, at once, so proxies
   see traffic before any job event. `SSE_HEADERS` (`lib/sse.ts`) is `text/event-stream`,
   `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, `X-Accel-Buffering: no`.
2. **Heartbeat**: a comment frame `: ping` every `config.sseHeartbeatMs()` (env `SSE_HEARTBEAT_MS`,
   default 20 s), through `unsafe.clock.every`.
3. **Events**: `jobs.subscribe(jobId, listener, { afterEventId })` first replays the events already
   in the log, synchronously and in order, then delivers the live ones. Each is written with
   `formatSseEvent` as `id: <n>`, `event: <progress|done|failed>`, `data: <JSON>`.
4. **Resume**: `afterEventId` is `parseLastEventId` of the `Last-Event-ID` header, or of
   `?lastEventId=`; 0 when absent or not a positive integer. A reconnecting client gets only the
   events with a higher id.
5. **End**: the stream closes after the first event that is not `progress` (`done` or `failed`),
   when the client disconnects (`res.on('close')`), or at once when the job has already ended and
   the client has seen its last event. Closing stops the heartbeat and the subscription.

The action's promise resolves only when the stream has ended, so the flow and its hooks span the
whole connection. `lib/sse.ts` holds only the wire format (pure); the writing happens in the flow.

### 9.4 Request headers, CORS and `X-Flow-Trace`

- The CORS allowed headers (`index.ts`) are `Content-Type`, `Authorization`, `X-Requested-With`,
  `Accept`, `Origin`, `Locale`, `Idempotency-Key`, `X-Flow-Trace`, `Last-Event-ID`, `Cache-Control`.
  A new request header the browser client sends must be added there.
- **`X-Flow-Trace`** is sent by the client's server port. Its value is the `runId` of the UI flow
  that made the call. The `EXCEPTION` hook in `index.ts` logs it as `trace` next to `flowName`,
  `actionName`, `message` and `status`, so a server error can be matched to the UI flow run. Nothing
  else reads it.
- Header names arrive in lower case on `data.headers` (`'idempotency-key'`, `'last-event-id'`,
  `'x-flow-trace'`).

## 10. Where did everything else go?

| Concern | Location |
|---|---|
| Database models | `src/infra/models/<Name>.ts`, exposed as `unsafe.models` |
| Request validation, response shape | `input` / `output` zod schemas in the flow file, `parseInput` / `shapeOutput` from `@lib/validate` |
| Client contract types | generated: `npm run contracts` → `client/src/infra/contracts.gen.ts` |
| Idempotency | `withIdempotency` in the flow array, store in `src/infra/idempotency.ts` (`unsafe.idempotency`) |
| Long-running work | `unsafe.jobs` (`src/infra/jobs.ts`), run by `src/triggers/jobs.ts` |
| Config and env | `src/infra/config.ts`, exposed as `unsafe.config` |
| Logger, Firebase, Mongo | `src/infra/*`, exposed as `unsafe.log`, `unsafe.firebase`, `unsafe.db` |
| Pure helpers and projections | `src/lib/` |
| Constants | `src/lib/` (or `types/` for type unions) |
| Errors | `HttpError` from `@lib/httpError` |
| Retry, timeout, fallback, guard, idempotency | HOAs from `@codeinkit/flows-hoa`, in the flow array |
| Timers, sleep | `unsafe.clock.sleep`, `unsafe.clock.every` |
| Maintenance scripts | repo-root `scripts/` (use `bootPorts()`) |
| Static assets | `server/static/` |

See [`docs/recipes.md`](docs/recipes.md) for step-by-step recipes, the repo-root
[`docs/recipes/`](../docs/recipes/) for the recipes that span server and client, and the repo-root
[`MIGRATING.md`](../MIGRATING.md) for the mapping from the previous (v3) layout.
