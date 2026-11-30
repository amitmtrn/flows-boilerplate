# flows-boilerplate

A monorepo starter for an action-oriented API server plus a React/Capacitor client.

| Package | Stack |
|---|---|
| [`server/`](./server) | Node + TypeScript, [`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows) v4 action pipelines with ports, [`@codeinkit/flows-hoa`](https://www.npmjs.com/package/@codeinkit/flows-hoa), `@codeinkit/http-trigger`, MongoDB/Mongoose, Firebase Admin, Jest |
| [`client/`](./client) | React + Vite + TypeScript, UI flows on [`@codeinkit/dom-trigger`](https://www.npmjs.com/package/@codeinkit/dom-trigger), Tailwind + shadcn/ui (atomic design), design tokens (Norn Thread), Storybook, Redux Toolkit, TanStack Query, react-i18next (en/he + RTL), Firebase auth, Capacitor |
| [`scripts/`](./scripts) | Monorepo tooling: setup, dev, build, mobile sync, DB seed/migrate, contracts and events codegen |
| [`docs/recipes/`](./docs/recipes) | Step-by-step recipes for the common changes |

It ships two complete vertical slices, so every convention is demonstrated by working code rather
than described in prose: Google sign-in plus `Note` CRUD, and a `Booking` example driven by UI
flows (idempotent create, a long-running confirm job followed over SSE).

## Quick start

```bash
npm run setup            # installs both packages, creates .env files from the examples
# fill in server/.env (MONGODB_URI) and client/.env (VITE_FIREBASE_*)
npm run dev              # server on :3000, client on :8080
```

Check it is alive:

```bash
curl localhost:3000/api/health
# {"result":{"status":"ok","db":"connected",...},"success":true}
```

`/api/health` answers without Firebase configured, so you can verify the database wiring first.
Authenticated endpoints need the `FIREBASE_*` variables on both sides.

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | install both packages, seed `.env` files |
| `npm run dev` | run server and client together, prefixed output |
| `npm run dev:server` / `dev:client` | run just one |
| `npm run build` | build the client into `server/static`, then compile the server |
| `npm start` | run the production build — SPA and API on one origin, port 3000 |
| `npm run lint` | eslint the client, including the layer boundaries (0 errors, 0 warnings) |
| `npm test` | server tests (Jest, incl. the architecture self-scan) then client tests (Vitest, incl. the UI ratchet, every story and the contrast test); offline, no database |
| `npm run typecheck` | `tsc --noEmit` on the server and the client |
| `npm run contracts` / `contracts:check` | generate `client/src/infra/contracts.gen.ts` from the server flows / fail when it is stale |
| `npm run events` / `events:check` | generate `client/src/events/events.gen.ts` from the client flows / fail when it is stale |
| `npm run tokens` / `tokens:check` | generate the CSS variables and the Tailwind theme from `client/src/tokens/tokens.json` / fail when they are stale |
| `npm run size` | build the client in memory and check the gzip budget of the UI-flows runtime chunk |
| `npm --prefix client run storybook` / `build-storybook` | Storybook on :6006 / static build into `client/storybook-static` (not committed) |
| `npm run seed` | insert a demo account and notes |
| `npm run migrate` | run pending migrations (recorded in the `migrations` collection) |
| `npm run mobile -- android\|ios [--prod]` | build the web bundle and `cap sync` |

## Layout

```
flows-boilerplate/
├── package.json          thin orchestrator — delegates with `npm --prefix`
├── AGENTS.md             index of the agent rules (server + client) and the commands to run
├── docs/recipes/         step-by-step: UI flow + event, server flow + contracts, job + SSE, component + story, token
├── MIGRATING.md          mapping from the previous (flows v3) layout
├── .skuld/rules.json     tier: strict — Skuld applies the full FLOW rules to this repo
├── scripts/
│   ├── setup.mjs  dev.mjs  build.mjs  mobile.mjs
│   ├── run-in-server.mjs  runs a db script inside the server's module context
│   └── db/seed.ts  db/migrate.ts   (boot with `bootPorts()`)
├── server/
│   ├── index.ts          boot: bootPorts → new Flows({ ports }) → hooks → registerFolder → listen
│   ├── src/flows/        one file per process; the array IS the pipeline
│   ├── src/actions/      sealed steps — import only lib/, everything else via `unsafe` ports
│   ├── src/lib/          PURE functions and constants
│   ├── src/infra/        side effects, built once into frozen ports (mongo, firebase, logger, config, models)
│   ├── src/triggers/     background work
│   ├── src/types/        type-only
│   ├── tests/            jest: action tests, flow tests with fake ports, architecture self-scan
│   ├── docs/recipes.md   server-only recipes (add endpoint / action / port / model / HOA)
│   └── static/           the client build lands here
└── client/
    ├── ARCHITECTURE.md   UI flows, events, ports, scoping, layers, the UI ratchet, Storybook, tokens
    ├── src/components/{atoms,molecules,organisms,templates}   each with its *.stories.tsx
    ├── src/pages, hooks, lib (pure), store, i18n
    ├── src/flows/        UI flows, run by DOM events (flows:domain.verb)
    ├── src/actions/      UI actions — I/O only through `unsafe` ports
    ├── src/infra/        ports (server, store, cache, dom, …), apiClient, env + contracts.gen.ts
    ├── src/triggers/     dom trigger: start/stop, FlowScope (route scoping)
    ├── src/events/       events.gen.ts (generated) + the typed emitter
    ├── src/tokens/       tokens.json → tokens.gen.css + tailwind.gen.ts
    ├── src/storybook/    story decorators, in-memory API fake, fixtures
    ├── .storybook/       Storybook config (Vite builder)
    ├── scripts/          uiLayers.mjs (the layer table), tokens.mjs, size.mjs
    └── tests/            vitest: lib, infra, actions, flows, trigger, contracts, tokens, stories, UI ratchet
```

## Architecture in one paragraph each

**Server.** Every endpoint is an array of small named functions (a flow). The framework threads a
`data` object through them and hands the last one's return value to the HTTP layer. Actions are
sealed: they import only pure `lib/` code, and everything with side effects (database, Firebase,
logger, config, clock) reaches them as typed, frozen **ports** on the second parameter, `unsafe`,
built once at boot from `src/infra/`. The only mutable part is `unsafe.state`, declared in each
flow's header. Retry, timeout, fallback and guard are higher-order actions from
`@codeinkit/flows-hoa`, applied in the flow array. `src/` may only contain `flows`, `actions`,
`lib`, `infra`, `triggers` and `types`, and `npm test` fails when the layout drifts. The full rules,
including the gotchas that will bite you (`data` is JSON-cloned between actions; routes are
auto-prefixed with `/api/`; **HttpTrigger must be given `{}` as its unsafe**) are in
[server/ARCHITECTURE.md](./server/ARCHITECTURE.md), with a quick reference for agents in
[server/AGENTS.md](./server/AGENTS.md).

**Client.** Components are placed in one of four atomic layers and dependencies point strictly
downward, so a component's layer tells you exactly what it is allowed to touch. Components emit DOM
events and UI flows act on them: the same engine as the server, with the store, the query cache,
the server and the DOM as typed ports. Server data lives in TanStack Query, never mirrored into
Redux. All API traffic goes through one authenticated fetch that attaches the Firebase token and
retries once on 401. Colours are design tokens, generated into CSS variables and the Tailwind
theme. Every atom, molecule and organism has a Storybook story that runs in the test suite. The
layer rules are a ratchet (`npm test`) with matching ESLint boundaries (`npm run lint`). The full
rules are in [client/ARCHITECTURE.md](./client/ARCHITECTURE.md), with a quick reference for agents
in [client/AGENTS.md](./client/AGENTS.md).

## The UI ratchet, Storybook and tokens

| What | Where | Enforced by |
|---|---|---|
| Layer rules UI-001…008 and UIF-001 (imports point down, no events below organisms, no I/O in components, every event has a flow, tokens only, a story per component, browser-free flows code) | `client/scripts/uiLayers.mjs` (one table) | `npm run lint` (ESLint boundaries) and `npm test` (`client/tests/architecture.test.ts`, baseline `architecture.baseline.json`: it can only go down, and it is empty) |
| Storybook 10 (Vite builder): a story per atom, molecule and organism, in-memory fakes only, a panel listing the `flows:*` events each story emits | `client/.storybook`, `client/src/storybook`, `*.stories.tsx` | `npm test` runs every story and the event contract; `build-storybook` |
| Norn Thread design tokens, light and dark | `client/src/tokens/tokens.json` → `tokens.gen.css`, `tailwind.gen.ts` | `tokens:check`, the contrast test (4.5:1 text, 3:1 graphics) |

## UI flows: the booking example

The client runs flows too. A component dispatches a DOM event, a UI flow (same engine, the browser
entry `@codeinkit/flows/core`) reacts, calls a server flow through a typed port, and continues.

```
BookingForm ── flows:booking.submit ──▶ document ──▶ DomTrigger ──▶ booking/submit_booking (UI flow)
                                                                        │ unsafe.server.call('booking/create_booking')
                                                                        ▼
                                                     POST /api/bookings ──▶ booking/create_booking (server flow)
```

| Piece | Where |
|---|---|
| UI flows (FLOW MAP header on each) | `client/src/flows/`: `booking/submit_booking`, `booking/confirm_booking`, `booking/reveal_booking`, `app/init` |
| UI actions: I/O only through `unsafe` ports | `client/src/actions/` |
| Ports, frozen on `new Flows({ ports })` | `client/src/infra/` (`store`, `cache`, `server`, `dom`, `nav`, `toast`, `storage`, `clock`, `ids`, `log`, `monitor`) |
| Trigger: started once in `main.tsx`, route scoping (dom-trigger's `trigger.scope`, held by `<FlowScope prefix="booking/">`), run status → `flows` slice | `client/src/triggers/` |
| Components: organisms emit with `useEmit`, read status with `useFlowStatus` | `client/src/components/`, `client/src/pages/Booking.tsx` (`/bookings`) |
| Server flows with zod `input` / `output` exports | `server/src/flows/booking/`, `server/src/flows/jobs/` |

What it shows:

- **Events are the contract.** `flows:` + `domain.verb`; commands in the present tense
  (`booking.submit`), facts in the past tense (`booking.created`). The detail is validated at the
  trigger by the flow's `input` schema; a bad detail never starts the flow.
- **Typed end to end.** `npm run contracts` turns the server flows' `triggers` + zod schemas into
  `contracts.gen.ts` (`server.call('booking/create_booking', { input })` is typed and routed by it);
  `npm run events` turns the client flows' dom triggers into `events.gen.ts` (`UiEvents`,
  `DocumentEventMap`). Both have a `:check` script and a test that fail when the file is stale.
- **Stories are tests.** Every story runs in Vitest with its play function; each `flows:*` event a
  story emits must pass the `input` schema of the flow that listens to it.
- **Safe retries.** The UI flow assigns an idempotency key, then
  `withFallback(withRetry(withTimeout(createBookingOnServer)), rollbackAndExplain)`; the server
  wraps the write in `withIdempotency` (Mongo store, 24 h TTL), so a retry never books twice. An
  idempotency error answers with its own status (409 in progress, 422 conflict) and a JSON body
  that carries `code`.
- **Long-running work.** `POST /api/bookings/:id/confirm` answers `202 { jobId }`; the UI flow
  follows the job on `GET /api/jobs/:id/events` (SSE read with `fetch`, so the `Authorization`
  header is sent; `Last-Event-ID` resume; polling `GET /api/jobs/:id` as fallback), and `app/init`
  re-attaches to it after a reload. The job store is in memory: one server process only (see
  `server/src/infra/jobs.ts`; several instances need a shared store, which is not decided yet).
- **Abort is not failure.** Leaving the page aborts the route's flows: the run is `cancelled`, no
  fallback runs.

The server flows still do all auth and validation; a UI flow is UX only.

## Environment

Copy `server/.env.example` → `server/.env` and `client/.env.example` → `client/.env`
(`npm run setup` does this). Both files list every variable with a comment.

| Where | Needed for |
|---|---|
| `server`: `MONGODB_URI` | booting at all |
| `server`: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | verifying ID tokens (or `GOOGLE_APPLICATION_CREDENTIALS`) |
| `client`: `VITE_FIREBASE_*` | signing in |
| `client`: `VITE_API_BASE_URL` | overriding the derived API host |

No secret is committed anywhere in this repo. The server reads its service-account credentials from
the environment; the `VITE_FIREBASE_*` values are publishable identifiers that ship in the bundle
by design.

## Renaming for a new project

1. `name` in `package.json`, `server/package.json`, `client/package.json`
2. `appId` / `appName` in `client/capacitor.config.ts` — **before** running `npx cap add`
3. `<title>` in `client/index.html` and `app.name` in `client/src/i18n/locales/*.json`
4. The default database name in `server/.env`
5. The API hosts in `getApiBaseUrl()` in `client/src/infra/env.ts`
6. Replace the `Note` and `Booking` slices with your own domain: a model in
   `server/src/infra/models/`, the server flows, the UI flows, the hooks and the components
   (recipes in [docs/recipes/](./docs/recipes/) and [server/docs/recipes.md](./server/docs/recipes.md))
7. The palette in `client/src/tokens/tokens.json` (then `npm run tokens`)

## Dependencies and status

The server and the client depend on `@codeinkit/flows@4.0.0-alpha.1` and
`@codeinkit/flows-hoa@0.2.0-alpha.1`, the client also on `@codeinkit/dom-trigger@0.2.0-alpha.0`,
all pinned exactly (alpha releases). The server uses `@codeinkit/http-trigger@2.0.0`. Storybook
(`storybook`, `@storybook/react-vite`) is pinned exactly at `10.6.9`. Upgrade them on purpose:
alpha versions may change.

## Tests

`npm test` runs the server's Jest suite, then the client's Vitest suite. Neither needs a database,
the network or Firebase: actions are tested with plain fakes for the ports they declare, flows are
executed with `new Flows({ ports })` and fake ports, and `tests/architecture.test.ts` scans
`server/src` for rule violations. On the client, flows, actions, lib and infra run in plain Node
(the dom trigger listens on an `EventTarget`); the story, organism and boot tests use jsdom. Every
Storybook story runs there with its play function, no browser needed. One server test talks real
HTTP, on a loopback port, to prove the SSE route.

Run them without a database configured: `env -u MONGODB_URI -u MONGODB_DB npm test`.
