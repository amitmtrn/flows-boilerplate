# Server Architecture Guidelines

This server adheres strictly to an **Action-Oriented Architecture** built on
[`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows).

> [!CAUTION]
> The architectural rules in this file are STRICT and MUST be followed without exception by all
> developers and AI agents.

## The One Golden Rule

The `src/` directory is exclusively reserved for four primitives:

1. `flows/`
2. `actions/`
3. `triggers/`
4. `types/`

**NO OTHER DIRECTORIES ARE ALLOWED IN `src/`.**

- There are no `services`, `utils`, `lib`, `config`, `constants`, `models` or `scripts` in `src`.
- If you need a helper function, it is an **action**.
- If you need configuration, it is a **getter action** (`src/actions/config/`).
- If you need constants, they are **getter actions** (`src/actions/constants/`).
- If you need database models, they are initialised inside **flows**
  (`src/flows/models/<Name>/init.ts`).
- If you need a script, it lives outside `src` — in this repo, at the root `scripts/` folder.

### The one documented exception: `src/actions/lib/`

Some things genuinely are not actions: a logger singleton, a third-party SDK wrapper, a pure
projection function. These live in `src/actions/lib/`. The test for admitting a module here is
strict — it must be a dependency **of** actions, never a step in a pipeline. If it reads or writes
application state, it is an action and belongs in a flow's array.

---

## 1. Flows (`src/flows/`)

A **Flow** is a sequence of actions representing one complete process (`create_note`,
`update_account`). Flows are arrays of functions; the framework runs them in order, threading the
returned object into the next action.

### Flow file rules

- **Doc block**: every flow file MUST open with a Flow Map block comment listing its actions and
  its HTTP route. See [`src/flows/note/create_note.ts`](src/flows/note/create_note.ts).
- **File order**: 1) doc block, 2) imports, 3) `export const triggers` (if any),
  4) `export default [...]`, 5) local action functions.
- **No other exports**: a flow file exports `triggers` and `default` — nothing else. Helper
  functions stay local and unexported. If something needs to be shared, it is an action and moves
  to `src/actions/`.
- **Actions are named function declarations** — never arrow functions, never anonymous. The
  framework logs `actionFn.name`, and an anonymous action is invisible in traces.
- **A flow with no `triggers` export is still valid** — it is registered by path and executed by
  name from a trigger or a script. See
  [`src/flows/note/archive_stale_notes.ts`](src/flows/note/archive_stale_notes.ts).

## 2. Actions (`src/actions/`)

An **Action** is a single, stateless function that does exactly ONE thing.

- **Single responsibility.** One action, one job. If you catch yourself writing "and" in the name,
  split it.
- **Strict sequential rule.** NEVER call an action from inside another action, and never hide a
  data fetch in a helper when it could be its own step. Every step must be visible in the flow's
  array. (Sharing a private, non-exported helper between two actions in the same file is fine —
  see `findOrCreateAccount` in [`src/actions/account.ts`](src/actions/account.ts).)
- **Prefer `data` over `unsafe`.** Use at most ONE `unsafe` parameter per action; actions that
  only touch `data` are trivially testable.
- **Named as verbs**: `getUser`, `verifyAuthToken`, `archiveStaleNotes`.
- **Location**: reusable actions go in `src/actions/` (grouped into subfolders by domain);
  actions used by exactly one flow stay local to that flow file.
- **Never import a model directly.** Always reach them through `unsafe.models.<Name>` — the model
  classes do not exist until the `init` flow has run.
- **Errors are `HttpError`.** Import it from `@codeinkit/http-trigger/dist`; there is no local
  error utility. `throw new HttpError(404, 'note not found')`.

## 3. Triggers (`src/triggers/`)

A **Trigger** is an entry point that kicks off a flow: an interval, a queue consumer, a CLI
command. Triggers do as little as possible — decide *when*, assemble the initial payload, call
`flows.execute(name, data, unsafe)`.

HTTP endpoints are the exception: they are declared by the `triggers` export on the flow file
itself and wired up by `@codeinkit/http-trigger`, so they need nothing in this folder.

## 4. Types (`src/types/`)

Shared TypeScript interfaces and `.d.ts` files. No runtime code.

---

## 5. Framework behaviour you MUST know

These are properties of `@codeinkit/flows` and `@codeinkit/http-trigger`, not of this codebase.
Violating them produces bugs that look inexplicable.

### 5.1 `data` is JSON-serialized between EVERY action

The executor runs `JSON.parse(JSON.stringify(data))` before each action. Consequences:

- Mongoose documents put on `data` arrive at the next action as plain objects with no `.save()`,
  and `ObjectId`s become strings. **Put documents on `unsafe`**, and pass a plain projection on
  `data` (see `toNoteResponse` in [`src/actions/note.ts`](src/actions/note.ts)).
- `Date` becomes an ISO string. `Map`, `Set`, `undefined` values and class instances do not
  survive. `req` / `res` must never touch `data`.
- This is exactly why `unsafe` exists. It is not "the escape hatch for laziness" — it is the
  channel for everything that cannot be serialized.

### 5.2 Every flow named `*init*` is merged into ONE `init` flow

`Flows.register()` checks whether the flow name contains `init`; if so it **appends** that flow's
actions to the existing `init` flow instead of registering a separate one. This is the entire
mechanism behind model registration — `src/flows/models/Account/init.ts` is never referenced by
any code, it simply merges into `init`, which `index.ts` executes once at boot.

Two consequences:

- **Never name a non-init flow with `init` in its path.** `flows/user/reinit_cache.ts` would be
  silently absorbed into the boot sequence and run on every startup.
- **The merge order is NOT deterministic.** `registerFolder` recurses with `Promise.all`, so no
  init fragment may assume another has already run. Model init actions therefore fall back to a
  real import — `ref.module?.mongoose ?? defaultMongoose` — rather than trusting that
  `src/flows/init.ts` populated `ref.module` first.

### 5.3 Routing

- Every HTTP route is automatically prefixed with `/api/`. `{ path: 'notes' }` registers
  `/api/notes`; `{ path: 'notes/:id' }` registers `/api/notes/:id` and puts `id` in `data.params`.
- The initial `data` for an HTTP flow is `{ params, query, headers }`. **The body is not parsed
  for you** — add `handleJson` to the action array to get `data.body`.
- Any GET with no matching route falls back to `static/index.html` (SPA routing). If that file is
  missing the request hangs rather than 404s, which is why a placeholder `static/index.html` is
  committed.
- Non-GET requests with no match run the `not-found` flow registered in `index.ts`.

### 5.4 A terminal action returns the HTTP response

The last action returns `{ status?, response?, redirect?, headers?, httpSent? }` rather than
threaded data. The convention here is `{ response: { result, success: true } }`, with `status`
added only when it is not 200.

### 5.5 `tsconfig` paths must stay prefixed

`tsconfig-paths` patches Node's resolver **process-wide**, including requires made from inside
`node_modules`. A `"*": ["node_modules/*", "src/*"]` catch-all therefore collapses nested
dependency versions onto whichever copy is hoisted, breaking packages that pin their own. Only
prefixed aliases (`@actions/*`, `@type/*`) belong in `paths`.

---

## Where did everything else go?

| Concern | Location |
|---|---|
| Database models | `src/flows/models/<Name>/init.ts` |
| Config & constants | getter actions in `src/actions/config/`, `src/actions/constants/` |
| Logger, SDK wrappers, pure helpers | `src/actions/lib/` |
| Errors | `HttpError` from `@codeinkit/http-trigger/dist` |
| Maintenance scripts | the repo-root `scripts/` folder |
| Static assets | `server/static/` |
