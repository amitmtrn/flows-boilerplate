# Client Architecture

The client is a React app in which **everything that happens is a flow**. Components render and
raise events; UI flows (the same engine as the server, [`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows)
v4, browser entry `@codeinkit/flows/core`) react to those events, talk to the server through typed
ports and update the store and the query cache.

Pinned versions (exact, see `package.json`): `@codeinkit/flows` `4.0.0-alpha.1`,
`@codeinkit/dom-trigger` `0.2.0-alpha.0`, `@codeinkit/flows-hoa` `0.2.0-alpha.1`.

> [!CAUTION]
> The rules in this file are STRICT. `npm test` (the UI ratchet) and `npm run lint` (the layer
> boundaries) enforce most of them: see [Enforcement](#11-enforcement-the-ui-ratchet). The quick
> reference for agents is [AGENTS.md](./AGENTS.md).

## 1. The model in one screen

```
BookingForm ── flows:booking.submit ──▶ document ──▶ DomTrigger ──▶ booking/submit_booking (UI flow)
 (organism, useEmit)                                  validates `detail`      │ unsafe.server.call('booking/create_booking')
                                                      with the flow's `input` ▼
        ▲                                                        POST /api/bookings (server flow)
        │ useFlowStatus('booking.submit')                                     │
        └──────────── store.flows ◀── onStatus ◀── DomTrigger ◀───────────────┘
```

- A **component** knows an event name and its detail. It does not know which flow runs, and it
  never calls the server.
- A **UI flow** is an array of **actions**, exactly as on the server. The array IS the pipeline.
- A **UI action** is `(data, unsafe, ctx) => data`. Everything outside it (store, cache, server,
  DOM, navigation, toasts, storage, clock) is a **port** on `unsafe`.
- The **dom trigger** decides WHEN a flow runs (a `flows:*` event reached the document) and writes
  each run's status to the store.
- The server still does all auth and validation. A UI flow is UX only.

## 2. `src/` layout

| Folder | Holds | May import (value imports) |
|---|---|---|
| `components/atoms/` | Primitives: props, callbacks, tokens. shadcn/ui lives here. | atoms, `lib/utils`, UI libraries |
| `components/molecules/` | Compositions of atoms, local UI state, callbacks up. | atoms, molecules |
| `components/organisms/<feature>/` | Feature sections: `useEmit` for domain events, store selectors, read queries through `hooks/`. | molecules, atoms, `hooks/`, `store/`, `lib/` |
| `components/templates/` | Layout only: slots and structure. | organisms and below, `providers/` |
| `pages/` | Route handlers: route params, flow scoping, choose a template. | templates and below, `triggers/FlowScope`, `hooks/` |
| `flows/<domain>/` | UI flows: `triggers`, `input`, the action array, a FLOW MAP header. | `@/actions/*`, `@/lib/*`, `zod`, `@codeinkit/flows-hoa` |
| `actions/<domain>/` | UI actions, one per file. | `@/lib/*`, `@/store/slices/*` (action creators) |
| `lib/` | Pure functions and constants. | `@/lib/*`, small pure packages (`clsx`, `tailwind-merge`) |
| `infra/` | Everything with side effects: the ports, `authFetch`, `apiClient`, `queryClient`, `env`, `appStorage`, `contracts.gen.ts`. | anything except components, pages, flows, actions, hooks |
| `triggers/` | `dom.ts` (start/stop the dom trigger, status → store) and `FlowScope.tsx`. | `infra/`, `store/`, `lib/` |
| `events/` | `events.gen.ts` (generated event map) and the typed emitter. | `@codeinkit/dom-trigger` |
| `hooks/` | `useEmit`, `useFlowEvent`, `useFlowStatus`, the TanStack Query hooks, `useAuth`. | `events/`, `store/`, `infra/apiClient`, `lib/`, `contexts/` |
| `store/` | Redux Toolkit slices: `flows` (run status), `bookingUi`, `account`, `ui`. | `lib/` |
| `tokens/` | `tokens.json` and the generated `tokens.gen.css`, `tailwind.gen.ts`. | nothing |
| `storybook/` | Story support: decorators, the in-memory API fake, fixtures. | `store/`, `contexts/`, `i18n/`, never `infra/` |
| `providers/`, `contexts/`, `config/`, `i18n/`, `types/` | Auth session, native setup, Firebase, translations, shared types. | |

`import type` is always allowed, from anywhere: it is erased at build time. That is how an action
names its ports: `import type { Unsafe } from '@/infra/unsafe'`.

## 3. UI flows (`src/flows/`)

A flow file has the same shape as a server flow:

```ts
/** FLOW MAP header: the event, concurrency, detail, and an ACTIONS list that matches the array. */
export const triggers = [{ type: 'dom', event: 'booking.submit', concurrency: 'drop' }];

export const input = z.object({                       // validates event.detail at the trigger
  date: z.string().regex(DATE_PATTERN),
  guests: z.number().int().min(1).max(MAX_GUESTS),
  note: z.string().max(MAX_NOTE_LENGTH).optional(),
});

export default [
  validateBooking,
  assignIdempotencyKey,
  showPending,
  withFallback(
    withRetry(withTimeout(createBookingOnServer as Action, { ms: 8000 }), {
      maxAttempts: 3, idempotent: 'via-key', backoffMs: 1000, factor: 2, maxBackoffMs: 4000, jitter: false, retryOn: isTransient,
    }),
    rollbackAndExplain as Action,
    { fallbackOn: isNotAbort },
  ),
  showConfirmation,
  announceCreated,
];
```

- The file path is the flow id: `flows/booking/submit_booking.ts` → `booking/submit_booking`.
- `main.tsx` registers every flow from `import.meta.glob('./flows/**/*.ts', { eager: true })`.
- The first action receives `{ event, detail, runId, source: { flowId, route } }`. `detail` is the
  parsed output of `input`.
- **`input` is the gate.** A detail that fails it never starts the flow: the run's status is
  `invalid` and the monitor port is told.
- Data is `structuredClone`d between actions (`new Flows({ ports, clone: 'structured' })`), so
  `undefined` and `Date` survive. Keep it serializable: no DOM nodes, no functions.
- **Concurrency** is per (flow, event): `drop` (default: a double click is ignored), `latest`
  (the previous run is aborted), `queue`, `parallel`.
- **Abort is not failure.** Every run has an `AbortSignal` (`ctx.signal`). A run is cancelled by
  `latest`, by leaving its route scope, and by `stop()`. Its status is `cancelled`, no fallback
  runs (`fallbackOn: isNotAbort`), and whatever it still returns is ignored. Pass `ctx.signal` to
  the server port so the request really stops.
- **HOAs in the array only.** `withRetry` needs `idempotent` and `retryOn` (`isTransient` from
  `lib/`). Retry a write only behind an idempotency key (`idempotent: 'via-key'`).
- Never put `init` in a flow's path segments unless it is the boot flow: the framework
  concatenates flows whose name contains `init`.

## 4. UI actions (`src/actions/`)

- One action per file, a named function declaration, a verb: `showPending`, `awaitServerJob`.
- It value-imports only `@/lib/*` and slice action creators from `@/store/slices/*`. No React, no
  `document`, `window`, `localStorage`, `sessionStorage`, `navigator`, `fetch` (rule UIF-001).
  That is why actions and flows run in plain Node in the tests.
- It declares the smallest ports it uses: `unsafe: Pick<Unsafe, 'server' | 'store'>`.
- It returns a new object: `return { ...data, booking }`.
- User-visible text is an i18n KEY passed to `unsafe.toast.show(key)`, never a string.

## 5. Events

Events are the contract between components and flows.

- The DOM event type is `flows:` + the name. A name is `domain.verb`: lowercase segments separated
  by dots (`booking.submit`, `app.boot`).
- **Commands** are in the present tense and ask for something: `booking.submit`,
  `booking.confirm`. Components emit commands.
- **Facts** are in the past tense and say what happened: `booking.created`, `booking.confirmed`.
  Flows announce facts through the `dom` port (`unsafe.dom.emit`); another flow may have a trigger
  for a fact (`booking/reveal_booking`), and an organism may listen with `useFlowEvent`.
- **The event map is generated.** `npm run events` reads every flow's dom `triggers` and `input`
  and writes `src/events/events.gen.ts`: the `UiEvents` interface (name → detail), `uiEventFlows`
  (name → flow ids) and the `DocumentEventMap` augmentation (`DomEventMap<UiEvents>`).
  `npm run events:check` and a test fail when the file is stale. Never edit it by hand.
- How to emit, by layer:

| Who | How |
|---|---|
| organism | `const emit = useEmit(rootRef); emit('booking.submit', detail)`: dispatched on the organism's root element, bubbles to the document. Returns `true` when a flow handled it. |
| flow (action) | `unsafe.dom.emit('booking.created', { id })`: dispatched on the document. |
| boot | `emitOnDocument('app.boot', {})` in `main.tsx`. |
| atom, molecule, template | Never. They raise callbacks; the organism above emits. |

- An emitted event without a flow is an error (UI-005). A dom trigger nobody emits is a warning
  (UI-006): document an outside source in the flow's FLOW MAP with a line
  `EXTERNAL: <event>  <who dispatches it>`.

## 6. Ports (`src/infra/`)

`buildPorts()` is called once in `main.tsx`; `new Flows({ ports })` deep-freezes the result. The
contract is `infra/unsafe.ts` (types only).

| Port | What it gives actions | Built from |
|---|---|---|
| `store` | `dispatch(action)`, `select(selector)` | the Redux store |
| `cache` | `invalidate(key)`, `set(key, value \| updater)` | the TanStack `QueryClient` |
| `server` | `call(flowId, { input, idempotencyKey?, signal?, runId? })`, `watch(jobId, { signal?, onProgress? })` | `authFetch` + `contracts.gen.ts` |
| `dom` | `emit(event, detail)`, `focus(id)`, `scrollTo(id)` | dom-trigger's `createDomPort` |
| `nav` | `go(path)`, `back()` | `router.navigate` |
| `toast` | `show(i18nKey, tone?, params?)` | sonner + i18n |
| `storage` | `get(key)`, `set(key, value)`, `remove(key)`: sessionStorage, JSON, never throws | `sessionStorage` |
| `clock` | `now()`, `sleep(ms, signal?)` | timers |
| `ids` | `uuid()` | `crypto.randomUUID` |
| `log` | `debug/info/warn/error(message, meta?)` | console |
| `monitor` | `captureError(error, context?)`: a console stub, the place for Sentry | console |

Adding a port: type it in `infra/unsafe.ts`, build it in `infra/ports.ts`, add a fake to
`tests/support/fakePorts.ts`. Ports are read-only. Per-run mutable values go on `unsafe.state`.

`dom.focus(id)` / `scrollTo(id)` find an element by the runId of an active run, or by a
`data-flow-id="<id>"` attribute a component put on a row. Actions never query the DOM themselves.

### The server port and the contracts

`npm run contracts` (repo root) turns the server flows' `triggers` and zod `input` / `output`
exports into `src/infra/contracts.gen.ts`: the `ServerFlows` type and the `serverRoutes` table.

```ts
const booking = await unsafe.server.call('booking/create_booking', {
  input: { date, guests },          // typed by the server flow's `input`; `:params` of the route are taken from it
  idempotencyKey: data.idempotencyKey,
  signal: ctx.signal,
  runId: data.runId,                // sent as X-Flow-Trace, so server logs match the UI run
});                                 // typed by the server flow's `output`
```

- The flow id is the server file path; method and path come from the generated table.
- A non-2xx answer (or a network failure) throws `ServerFlowError { status, code, message,
  retriable }`. `code` is the server's `code` when the body has one (`EIDEMPOTENCY_CONFLICT`),
  else `HTTP_<status>`, `NETWORK` or `JOB_FAILED`.
- `retriable` is true for a network failure, 5xx, 408, 425, 429 and `EIDEMPOTENCY_IN_PROGRESS`.
  `isTransient` (the `retryOn` of UI flows) reads it.
- `contracts:check` and `tests/contracts/server.test.ts` fail when the file is stale.

### Long-running work: SSE watch with a polling fallback

`POST /api/bookings/:id/confirm` answers `202 { jobId }`. The UI flow continues:

```ts
const outcome = await unsafe.server.watch(jobId, { signal: ctx.signal, onProgress });
```

- It reads `GET /api/jobs/:id/events` (SSE) with `fetch` and a stream parser (`lib/sseParser`),
  not `EventSource`, because `EventSource` cannot send the `Authorization` header.
- It reconnects with `Last-Event-ID`, so progress is not replayed from zero.
- When streaming is unsupported or keeps failing, it polls `GET /api/jobs/:id` with backoff.
- 401, 403 and 404 on the stream are final. It resolves on `done`, rejects on `failed` and on abort.
- The job id is kept in the `storage` port while it is watched. After a reload, `app/init`
  (event `app.boot`) re-attaches to it.

Reads that are not part of a flow (lists, details) use TanStack Query hooks in `src/hooks/`,
which call `infra/apiClient`. Flows update that cache through the `cache` port.

## 7. Run status: the `flows` slice

The dom trigger reports every run; `triggers/dom.ts` writes it to the store:

```ts
state.flows.byEvent['booking.submit'] = { status, runId, flowId, error }
// status: 'running' | 'done' | 'error' | 'cancelled' | 'invalid'   ('dropped' is ignored)
```

An organism reads it with `useFlowStatus('booking.submit')` → `{ status, isPending, error,
runId }`. A flow never sets a "loading" flag. Feature state that a flow is in the middle of
(optimistic rows, job progress) lives in its own slice (`bookingUi`); server data lives in
TanStack Query, never mirrored into Redux.

## 8. Scoping: which flows are live

- The trigger is started **once**, in `main.tsx`, outside React, so StrictMode's double mount
  cannot abort running flows. `import.meta.hot.dispose(runtime.stop)` keeps HMR clean.
- Flows whose id starts with a prefix in `ROUTE_SCOPED` (`triggers/dom.ts`, today `booking/`) are
  registered as **scoped** (`registerModules(modules, { registerFlows: true, scoped })`, dom-trigger
  0.2). They listen only while a page holds the scope:

```tsx
export default function Booking() {
  return <FlowScope prefix="booking/">…</FlowScope>;   // useEffect(() => trigger.scope(prefix), [prefix])
}
```

- Scopes are reference-counted and the release is idempotent, so StrictMode's mount → unmount →
  mount is safe. The last release removes the listeners and aborts the running and queued runs of
  those flows (status `cancelled`).
- Flows that are not scoped (`app/init`) listen from start to stop.
- The page declares which flows are live. Organisms never do.

## 9. Atomic layers

| Layer | Is | May | May not |
|---|---|---|---|
| **atoms** | props, callbacks, tokens | render, forward refs, variants | store, queries, hooks/, events, upward imports |
| **molecules** | compose atoms | local UI state, callbacks up, i18n | store, queries, hooks/, events, organisms |
| **organisms** | feature sections | `useEmit` for domain events, store selectors, read queries via `hooks/`, navigation | `fetch`, `apiClient`, `infra/*`, `server.call`, running flows |
| **templates** | layout only | slots, structure, compose organisms | events, store, navigation |
| **pages** | route handlers | route params, flow scoping, choose a template | heavy markup, direct I/O |

Dependencies point down only: `pages > templates > organisms > molecules > atoms`. A file may
import its own layer. When unsure, classify UP (organism over molecule).

## 10. Storybook

`npm run storybook` (dev, port 6006) and `npm run build-storybook` (static build into
`storybook-static/`, ignored by git). Storybook 10 on the Vite builder.

- **Every atom, molecule and organism has a story** next to it: `button.stories.tsx`,
  `BookingForm.stories.tsx` (UI-008).
- **Stories never reach the real server or Firebase.** `.storybook/main.ts` aliases
  `@/infra/apiClient` to `src/storybook/fakeApi.ts`. The global decorator `withAppProviders`
  gives each story a fresh Redux store, a fresh `QueryClient`, a `MemoryRouter`, a fake auth
  session, i18n and the theme. Configure it per story:

```ts
parameters: { app: {
  route: '/bookings',
  auth: { status: 'anonymous', account: null },
  store: [flowStatusChanged({ event: 'booking.submit', status: 'running', … })],
  api: { 'GET bookings': [booking()], 'PUT notes/*': (request) => ({ … }), 'GET notes': PENDING },
} }
```

- **Event capture.** The global decorator `withFlowEvents` lists every `flows:*` event a story
  emits in a panel under the story, and logs it to the Actions panel.
- **Play functions assert events.** `capturedFlowEvents(canvasElement)` returns the events of the
  story: `expect(…).toEqual([{ name: 'booking.submit', detail: { … } }])`.
- **Stories run in Vitest.** `tests/stories/stories.test.tsx` runs every story with
  `composeStories` in jsdom (no browser), including its play function.
- **Event contract test.** In that same run, every captured event must pass the exported zod
  `input` of each flow that listens to it. A component cannot drift from its flow unnoticed.
- The toolbar switches the theme (system / light / dark) and the language (en / he, RTL).

## 11. Enforcement: the UI ratchet

| Rule | Checks |
|---|---|
| UI-001 | Imports only point down the layers: pages > templates > organisms > molecules > atoms. Code outside the UI layers never imports a component or a page; actions, flows and `lib/` keep to their own imports. |
| UI-002 | No `CustomEvent` or `dispatchEvent` (or event hooks) in atoms, molecules or templates. |
| UI-003 | No store, query or infra imports in atoms and molecules. Templates: no store, no navigation. |
| UI-004 | No `fetch`, `apiClient`, `infra/*`, `server.call` or flows runtime in any component (`components/**`, `pages/**`, stories). Pages may import `triggers/FlowScope`. |
| UI-005 | Every emitted event has a dom-trigger flow. An orphan event is an error. |
| UI-006 | Every dom trigger has an emitter or a documented external source. Warning: reported, not failing. |
| UI-007 | No hex colours, colour functions or inline `style=` in components. Tokens and Tailwind theme classes only. |
| UI-008 | Every atom, molecule and organism has a story. |
| UIF-001 | Flows code is browser-free: `actions/`, `lib/` and `flows/` use no `document`, `window`, `localStorage`, `sessionStorage`, `navigator`, `fetch` or React. |

| Where | What |
|---|---|
| `scripts/uiLayers.mjs` | The ONE layer table: denied imports and checks per layer. |
| `npm run lint` | `eslint.config.js` generates `no-restricted-imports`, `no-restricted-globals` and `no-restricted-syntax` per layer from that table. Fast feedback for UI-001…004, UI-007, UIF-001. Must stay at 0 errors, 0 warnings. |
| `npm test` → `tests/architecture.test.ts` | The scanner `tests/support/uiCheck.ts` (TypeScript AST) checks all nine rules over `src/`, plus negative fixtures that prove each rule fires. |
| `tests/architecture.baseline.json` | The ratchet. Each entry tolerates `count` violations of a `rule` in a `file`, with a `reason`. |

**The baseline can only go down.** The test fails when a violation appears that is not in the
baseline, AND when a baselined violation was fixed but its entry was not lowered or removed. The
baseline is currently empty: keep it that way. Fix the code, not the test. If a rule must change,
change it in this file, in `scripts/uiLayers.mjs` and in `tests/support/uiCheck.ts` together, on
purpose.

## 12. Design tokens (Norn Thread)

- **Source:** `src/tokens/tokens.json`, in the W3C Design Tokens format (`$value`, `$type`,
  groups). A colour's `$value` is the light value; its dark value is
  `$extensions["com.codeinkit.modes"].dark`.
- **Generated:** `npm run tokens` writes `src/tokens/tokens.gen.css` (the CSS variables) and
  `src/tokens/tailwind.gen.ts` (the Tailwind theme extension). `npm run tokens:check` and a test
  fail when they are stale. Never edit the generated files.
- **Themes:** `:root` is light. Dark applies for `prefers-color-scheme: dark` unless
  `data-theme="light"`, and for `data-theme="dark"`. The two dark blocks are identical (tested).
  `next-themes` sets `data-theme` on `<html>`; `ThemeToggle` switches it.
- **Two groups of colours:**

| Group | Variables | Tailwind classes |
|---|---|---|
| `color` (the palette) | `--bg`, `--panel`, `--panel-2`, `--line`, `--text`, `--dim`, `--gold`, `--gold-text`, `--added`, `--changed`, `--error` (+ `-text`, `-tint`), `--on-error`, `--moved-text`, `--focus`, `--halo`, `--shadow`, `--scrim` | `norn-*`: `text-norn-gold-text`, `bg-norn-added-tint`, `border-norn-line` |
| `shadcn` (aliases of the palette) | `--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive` (+ `-foreground`), `--border`, `--input`, `--ring` | `bg-background`, `text-muted-foreground`, `bg-primary/90` |

- The shadcn variables are emitted as RGB channels, so opacity modifiers work (`bg-primary/90`).
  The `norn-*` classes take no opacity modifier: use the `-tint` tokens.
- **`*-text` shades are for text** and thin lines (4.5:1). The plain shade is for fills, icons and
  strokes (3:1). Error text is `text-norn-error-text`, not `text-destructive`.
- **Contrast is tested.** `tests/tokens/contrast.test.ts` parses the generated CSS and checks, in
  both themes: text colours 4.5:1 on `--bg`, `--panel`, `--panel-2`; graphics 3:1; `--on-error`
  on `--error` 4.5:1; chips on tints; the focus ring; and every shadcn foreground/background pair.
- No colour is written anywhere else: not in `index.css`, not in a component (UI-007).

## 13. Tests

`npm test` runs offline: no server, no Firebase, no database.

| Folder | Runs in | What |
|---|---|---|
| `tests/lib`, `tests/actions`, `tests/flows`, `tests/infra`, `tests/triggers` | Node | Real flows on the real engine and the real dom trigger (listening on an `EventTarget`), with fake ports (`tests/support/fakePorts.ts`). |
| `tests/contracts` | Node | `contracts.gen.ts` and `events.gen.ts` are fresh; schemas and types agree. |
| `tests/tokens` | Node | Generator output is fresh; contrast; the dark blocks match. |
| `tests/architecture.test.ts` | Node | The UI ratchet. |
| `tests/stories`, `tests/components`, `tests/boot` | jsdom | Every story with its play function and the event contract; one organism against the real trigger; the boot wiring. |

Recipes: [`../docs/recipes/`](../docs/recipes/).
