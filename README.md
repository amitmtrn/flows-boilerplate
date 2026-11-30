# flows-boilerplate

A monorepo starter for an action-oriented API server plus a React/Capacitor client.

| Package | Stack |
|---|---|
| [`server/`](./server) | Node + TypeScript, [`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows) v4 action pipelines with ports, [`@codeinkit/flows-hoa`](https://www.npmjs.com/package/@codeinkit/flows-hoa), `@codeinkit/http-trigger`, MongoDB/Mongoose, Firebase Admin, Jest |
| [`client/`](./client) | React + Vite + TypeScript, Tailwind + shadcn/ui (atomic design), Redux Toolkit, TanStack Query, react-i18next (en/he + RTL), Firebase auth, Capacitor |
| [`scripts/`](./scripts) | Monorepo tooling: setup, dev, build, mobile sync, DB seed/migrate |

It ships one complete vertical slice — Google sign-in plus `Note` CRUD — so every convention is
demonstrated by working code rather than described in prose.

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
| `npm run lint` | eslint the client |
| `npm test` | server tests (Jest, incl. the architecture self-scan) then client tests (Vitest); offline, no database |
| `npm run typecheck` | `tsc --noEmit` on the server and the client |
| `npm run contracts` / `contracts:check` | generate `client/src/infra/contracts.gen.ts` from the server flows / fail when it is stale |
| `npm run events` / `events:check` | generate `client/src/events/events.gen.ts` from the client flows / fail when it is stale |
| `npm run size` | build the client in memory and check the gzip budget of the UI-flows runtime chunk |
| `npm run seed` | insert a demo account and notes |
| `npm run migrate` | run pending migrations (recorded in the `migrations` collection) |
| `npm run mobile -- android\|ios [--prod]` | build the web bundle and `cap sync` |

## Layout

```
flows-boilerplate/
├── package.json          thin orchestrator — delegates with `npm --prefix`
├── AGENTS.md             index of the agent rules (server + client)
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
│   ├── docs/recipes.md   step-by-step recipes (add endpoint / action / port / model / HOA)
│   └── static/           the client build lands here
└── client/
    ├── src/components/{atoms,molecules,organisms,templates}, pages, hooks, lib, store, i18n
    ├── src/flows/        UI flows, run by DOM events (flows:domain.verb)
    ├── src/actions/      UI actions — I/O only through `unsafe` ports
    ├── src/infra/        ports (server, store, cache, dom, …) + contracts.gen.ts
    ├── src/triggers/     dom trigger: start/stop, route scoping
    ├── src/events/       events.gen.ts (generated) + the typed emitter
    └── tests/            vitest: lib, infra, actions, flows, trigger, contracts, one organism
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
downward, so a component's layer tells you exactly what it is allowed to touch. Server data lives
in TanStack Query, never mirrored into Redux. All API traffic goes through one client that attaches
the Firebase token and retries once on 401. Rules in [client/AGENTS.md](./client/AGENTS.md).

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
| Trigger: started once in `main.tsx`, route scoping (`<FlowScope prefix="booking/">`), run status → `flows` slice | `client/src/triggers/` |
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
- **Safe retries.** The UI flow assigns an idempotency key, then
  `withFallback(withRetry(withTimeout(createBookingOnServer)), rollbackAndExplain)`; the server
  wraps the write in `withIdempotency` (Mongo store, 24 h TTL), so a retry never books twice.
- **Long-running work.** `POST /api/bookings/:id/confirm` answers `202 { jobId }`; the UI flow
  follows the job on `GET /api/jobs/:id/events` (SSE read with `fetch`, so the `Authorization`
  header is sent; `Last-Event-ID` resume; polling `GET /api/jobs/:id` as fallback), and `app/init`
  re-attaches to it after a reload. The job store is in memory: one server process only (see
  `server/src/infra/jobs.ts` for what several instances need).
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
5. The API hosts in `getApiBaseUrl()` in `client/src/lib/config.ts`
6. Replace the `Note` slice with your own domain: a model in `server/src/infra/models/`, the CRUD
   flows, the client hook and the components (recipes in [server/docs/recipes.md](./server/docs/recipes.md))

## Dependencies and status

The server and the client depend on `@codeinkit/flows@4.0.0-alpha.1` and
`@codeinkit/flows-hoa@0.2.0-alpha.0`, the client also on `@codeinkit/dom-trigger@0.1.0-alpha.0`,
all pinned exactly (alpha releases published under the `next` tag). The server uses
`@codeinkit/http-trigger@2.0.0`. Upgrade them on purpose:
alpha versions may change.

## Tests

`npm test` runs the server's Jest suite, then the client's Vitest suite. Neither needs a database,
the network or Firebase: actions are tested with plain fakes for the ports they declare, flows are
executed with `new Flows({ ports })` and fake ports, and `tests/architecture.test.ts` scans
`server/src` for rule violations. On the client, flows, actions, lib and infra run in plain Node
(the dom trigger listens on an `EventTarget`); only the organism and boot tests use jsdom. One
server test talks real HTTP, on a loopback port, to prove the SSE route.
