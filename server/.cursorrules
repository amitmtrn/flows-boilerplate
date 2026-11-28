# Server Architecture Guidelines

This server follows an **Action-Oriented Architecture** built on
[`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows) **v4** (ports) and
[`@codeinkit/flows-hoa`](https://www.npmjs.com/package/@codeinkit/flows-hoa) (higher-order actions).
Both are pinned to exact alpha versions in `package.json` (`4.0.0-alpha.0` and `0.1.0-alpha.0`).

> [!CAUTION]
> The rules in this file are STRICT and MUST be followed without exception by all developers and
> AI agents. `npm test` enforces most of them (see [Enforcement](#7-enforcement)).

## 1. The model in one screen

- A **flow** is an array of **actions**. The array IS the pipeline.
- An **action** is a sealed function: `(data, unsafe) => data`. It imports nothing except pure
  `lib/` code. Everything with side effects reaches it through **ports** on `unsafe`.
- **`lib/`** is pure: deterministic input → output.
- **`infra/`** holds everything with side effects (Mongo, Firebase, logger, config, clock). It is
  built once at boot into **ports**, which are handed to `new Flows({ ports })` and deep-frozen.
- **Higher-order actions (HOAs)** (`withRetry`, `withTimeout`, `withFallback`, `withGuard`) wrap an
  action to change *how it runs*. They are applied in the flow array, never inside an action.
- The only mutable thing is **`unsafe.state`** (discouraged), declared in the flow's FLOW MAP.

## 2. The golden rule: `src/` layout

`src/` holds exactly these six folders. NO OTHER DIRECTORIES ARE ALLOWED IN `src/`.

| Folder | Holds | May import (value imports) |
|---|---|---|
| `flows/` | One file per process: `triggers`, the ordered action array, FLOW MAP header. Small flow-local actions may live in the file. | `@actions/<domain>/<name>`, `@lib/*`, `@codeinkit/http-trigger/dist` (`handleJson`), `@codeinkit/flows-hoa` |
| `actions/` | Reusable single-responsibility steps, one per file: `actions/<domain>/<verb>.ts`. Only things a flow references. | `@lib/*` only |
| `lib/` | PURE functions and constants: projections, `HttpError` re-export, roles. | `@lib/*`, relative files in `lib/`, and the allow-list in `tests/support/archCheck.ts` (`@codeinkit/http-trigger/dist`) |
| `infra/` | Side effects, built once at boot: `unsafe.ts` (the typed ports contract), `ports.ts`, `boot.ts`, `mongo.ts`, `firebase.ts`, `logger.ts`, `config.ts`, `clock.ts`, `models/`. | anything (npm, `node:*`) and other `infra/` files. Never actions or flows. |
| `triggers/` | Entry points that decide WHEN to run a flow (intervals, queues, CLI). | `infra/` (types and values), `@codeinkit/flows` types |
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
| **flow** | n/a | ✅ (that is its job) | ✅ | type only | ❌ | type only | only `handleJson` and the HOAs |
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
  `export default [...]`, 5) local action functions.
- **No other exports**: a flow file exports `triggers` and `default` only.
- **Actions are named function declarations**, never arrows (the framework logs `actionFn.name`).
- **A flow with no `triggers` export** is still valid: it is executed by name from a trigger or a
  script (see `note/archive_stale_notes`).
- **Reuse happens in flows, not between actions.** To share a step, put the same action in several
  flow arrays. To share a *sequence* (for example `getIP, verifyAuthToken, getUser`), repeat the
  steps in each flow: it stays visible and copy-safe. This starter has no shared-chain mechanism.
- Never put `init` in a flow's path: the framework concatenates every flow whose name contains
  `init` into one boot flow (this starter has none; models are built in `infra/`).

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
| `clock` | `now()`, `date()`, `uptimeSeconds()` |
| `ids` | `uuid()` |
| `config` | `firebaseConfigured()`, `archiveSweep()`, `corsOrigins()`, `port()` |
| `firebase` | `verifyIdToken(token)` |
| `db` | `readyState()` |
| `models` | `Account`, `Note` (Mongoose models, compiled once in `infra/models/`) |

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

HOAs wrap an action: `withRetry`, `withTimeout`, `withFallback`, `withGuard`. Apply them **in the
flow array**, never inside an action, never around a lib function.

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

## 7. Enforcement

| Where | What |
|---|---|
| `npm test` → `tests/architecture.test.ts` | Runs the import-graph checker `tests/support/archCheck.ts` over every file in `src/`: ARCH-001 actions sealed, ARCH-002 lib pure (and no hidden inputs in actions), ARCH-003 flows compose only, ARCH-004 types hold declarations only, ARCH-005 only boot/triggers/scripts value-import `infra/`, ARCH-006 no orphan actions, ARCH-007 FLOW MAP matches the array and `STATE`, ARCH-008 no bare `"*"` tsconfig alias. Also asserts `ARCHITECTURE.md` and `.cursorrules` are identical. |
| `.skuld/rules.json` | `{ "tier": "strict" }`: when this repo is opened in Skuld, the full FLOW-001…016 checker runs with the same rules. |
| `npm run typecheck`, `npm run build` | Types and path aliases (`tsc-alias`) resolve. |

The checker is deliberately small. It does not replace Skuld's complete FLOW rules. If a rule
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
is `{ response: { result, success: true } }`, with `status` added only when it is not 200.

### 8.6 `tsconfig` paths must stay prefixed

Only prefixed aliases (`@actions/*`, `@infra/*`, `@lib/*`, `@type/*`) belong in `paths`.
`tsconfig-paths` patches Node's resolver process-wide, so a bare `"*"` catch-all breaks packages
that pin their own nested dependencies. The test fails on a bare `"*"`.

## 9. Where did everything else go?

| Concern | Location |
|---|---|
| Database models | `src/infra/models/<Name>.ts`, exposed as `unsafe.models` |
| Config and env | `src/infra/config.ts`, exposed as `unsafe.config` |
| Logger, Firebase, Mongo | `src/infra/*`, exposed as `unsafe.log`, `unsafe.firebase`, `unsafe.db` |
| Pure helpers and projections | `src/lib/` |
| Constants | `src/lib/` (or `types/` for type unions) |
| Errors | `HttpError` from `@lib/httpError` |
| Retry, timeout, fallback, guard | HOAs from `@codeinkit/flows-hoa`, in the flow array |
| Maintenance scripts | repo-root `scripts/` (use `bootPorts()`) |
| Static assets | `server/static/` |

See [`docs/recipes.md`](docs/recipes.md) for step-by-step recipes and the repo-root
[`MIGRATING.md`](../MIGRATING.md) for the mapping from the previous (v3) layout.
