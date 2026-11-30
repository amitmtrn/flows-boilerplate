# Migrating from the previous layout (flows v3) to the ports / infra layout

If you started a project from the earlier boilerplate (`@codeinkit/flows` ^3, `src/actions/lib`,
model `init` flows, `unsafe.models`/`unsafe.account` set at boot), this is the mapping. The rules
are in [`server/ARCHITECTURE.md`](server/ARCHITECTURE.md).

## What changed and why

- **Flows v4 ports.** Dependencies are passed once, `new Flows({ ports })`, deep-frozen, and every
  action gets them in its second argument. Actions no longer import SDKs, loggers or config.
- **Sealed actions, pure `lib/`, side effects in `infra/`.** An action value-imports only `@lib/*`.
- **State is explicit.** Mongoose documents live on `unsafe.state`, declared in each flow's FLOW MAP.
- **HOAs** (`@codeinkit/flows-hoa`) for retry, timeout, fallback and guard.
- **Tests and a self-scan** (`npm test`) enforce the layout.

## Path mapping

| Before | After |
|---|---|
| `src/actions/lib/logger.ts` | `src/infra/logger.ts`, used as `unsafe.log` |
| `src/actions/config/firebase.ts` | `src/infra/firebase.ts`, used as `unsafe.firebase.verifyIdToken` / `unsafe.config.firebaseConfigured()` |
| env reads in code | `src/infra/config.ts`, used as `unsafe.config` |
| `src/actions/constants/roles.ts` (getter actions) | `src/lib/roles.ts` (plain constant) |
| `src/actions/account.ts`, `auth.ts`, `note.ts`, `ip.ts` | `src/actions/account/getUser.ts`, `auth/verifyAuthToken.ts`, `note/loadOwnedNote.ts`, `ip/getIP.ts` |
| `toNoteResponse`, `toAccountResponse` (in action modules) | `src/lib/noteResponse.ts`, `src/lib/accountResponse.ts` |
| `HttpError` from `@codeinkit/http-trigger/dist` | `HttpError` from `@lib/httpError` |
| `src/flows/init.ts`, `src/flows/models/<Name>/init.ts` | removed. Models are compiled in `src/infra/models/` and exposed as `unsafe.models`; Mongo connects in `src/infra/mongo.ts` via `bootPorts()` |
| `UnsafeContext` type | `Unsafe` / `Ports` in `src/infra/unsafe.ts`; `State` in `src/types/common.ts` |
| `unsafe.account`, `unsafe.note` | `unsafe.state.account`, `unsafe.state.note` |
| `unsafe.module.mongoose`, `unsafe.services` | removed (add a port instead) |
| `new Flows()` + `execute('init')` + `new HttpTrigger(flows, unsafe, …)` | `new Flows({ ports })` + `new HttpTrigger(flows, {}, …)` |
| `startArchiveSweep(flows, unsafe)` | `startArchiveSweep(flows, ports)` |
| `scripts/db/*` booting a `Flows` and running `init` | `const ports = await bootPorts()` |
| `getOptionalUser`, `requireAdmin`, `verifyOptionalAuthToken`, `getRoles`, `getAdminRole` | deleted (unused). Re-add as a flow-referenced action when you need them |

New: `@infra/*` and `@lib/*` aliases, `server/jest.config.js`, `server/tests/`,
`server/AGENTS.md`, `server/docs/recipes.md`.

## Steps for an existing project

1. `npm i @codeinkit/flows@4.0.0-alpha.1 @codeinkit/flows-hoa@0.2.0-alpha.1 --save-exact` in
   `server/`. Node 16 or newer is required by flows v4 (this repo already needs 22).
2. Add the `@infra/*` and `@lib/*` aliases to `tsconfig.json` `paths` (prefixed aliases only).
3. Move I/O modules into `src/infra/`, build them into `buildPorts()`, and switch `index.ts` to
   `bootPorts()` + `new Flows({ ports })` + `new HttpTrigger(flows, {}, …)`.
4. Convert actions one domain at a time: replace imports with `unsafe` ports, move pure helpers to
   `src/lib/`, move documents to `unsafe.state` and declare them in the FLOW MAP.
5. Copy `server/tests/` and `jest.config.js`; run `npm test` and fix what the self-scan reports.

**Gotcha:** if you keep `new HttpTrigger(flows, unsafe, …)` with a populated `unsafe`, the first
request fails with `unsafe key "x" collides with a port`. Pass `{}`.

## Phase 5: a generic starter with a UI ratchet

For a project that was forked from the phase 4 layout (a booking example, a job store with SSE,
its own route scoping, `lib/apiClient`).

| Before | Now |
|---|---|
| `@codeinkit/dom-trigger@0.1.0-alpha.0`, `@codeinkit/flows-hoa@0.2.0-alpha.0` | `0.2.0-alpha.0` and `0.2.0-alpha.1`, exact pins |
| Holder counting and `toFlowId` in `src/triggers/dom.ts`, `runtime.scope(prefix)` | **dom-trigger scope:** `trigger.registerModules(modules, { registerFlows: true, scoped })` and `trigger.scope(prefix)`; `<FlowScope>` is unchanged for pages. Hold a scope in a layout route when a flow navigates between pages while it runs (`pages/NotesSection.tsx`) |
| The booking example on both sides (`flows/booking/*`, the Booking model, `BookingForm`, `BookingList`, the `bookingUi` slice, `useBookings`, `/bookings`) | **Removed.** The notes feature is the example: `NoteForm` → `flows:note.submit` → `note/submit_note` → `note/create_note` / `note/update_note` |
| Jobs and SSE: `flows/jobs/*`, `infra/jobs.ts`, the `jobs` port, `triggers/jobs.ts`, `lib/sse.ts`, `server.watch()`, the SSE parser, `app/init`, the `storage` port | **Removed** (see "Long-running work" below) |
| Server: `isIdempotencyError`, `IDEMPOTENCY_STATUS` in `lib/idempotency.ts`, `withFallback(withIdempotency(…))` | **IdempotencyError:** flows-hoa's `isIdempotencyError`; `withIdempotencyResponse(withIdempotency(…))` answers with the error's own `status` and `description`, in a JSON body with `code`. Used by `note/create_note` |
| Hand-written validation in the note flows | zod `input` / `output` exports on `note/create_note` and `note/update_note`; 400 texts read `<field>: <message>` |
| `src/lib/apiClient.ts`, `src/lib/queryClient.ts` | `src/infra/apiClient.ts`, `src/infra/queryClient.ts` |
| `isMobile`, `getApiBaseUrl`, `config` in `src/lib/config.ts` | `src/infra/env.ts` (`lib/config.ts` keeps the language constants) |
| `readStorage`, `writeStorage`, `clearAppStorage` in `src/lib/storageKeys.ts` | `src/infra/appStorage.ts` (`lib/storageKeys.ts` keeps the keys) |
| `components/organisms/AppInitializer.tsx` | `providers/AppInitializer.tsx` |
| Colours as HSL variables in `src/index.css` | **Neutral tokens:** `src/tokens/tokens.json` (greys, one accent, a destructive colour, system fonts, spacing and radius scales) → `npm run tokens` writes `tokens.gen.css` and `tailwind.gen.ts` |
| `next-themes`, a theme provider, `.dark` variables | **No theme toggle:** one light theme, `next-themes` removed. `darkMode: ['class']` only keeps `dark:` utilities inert |
| `export type UiEvents = { … }` in `events.gen.ts` | `export interface UiEvents { … }` (regenerate with `npm run events`) |

Steps:

1. Bump the three pins, move the files of the table, fix the imports (`npm run typecheck` lists them).
2. Copy `client/scripts/uiLayers.mjs`, `client/tests/architecture.test.ts`,
   `client/tests/support/uiCheck.ts` and the `eslintLayerConfigs()` block of `client/eslint.config.js`.
3. Run `npm test`. Fix what you can; put the rest in `client/tests/architecture.baseline.json`, one
   entry per rule and file with a `reason`. From then on the baseline only goes down.
4. Add stories for the components UI-008 lists (`client/src/storybook/` has the decorators and fakes).
5. Copy `client/scripts/tokens.mjs` and `client/src/tokens/tokens.json`, put your own values in,
   run `npm run tokens`, and import `tokens.gen.css` / `tailwind.gen.ts` as `src/index.css` and
   `tailwind.config.ts` do.

### Long-running work

The starter no longer ships a job store or an SSE stream. If a request starts work that outlives
it, do not block the request: answer `202` with a job id from a flow that only queues the work,
run the work from a trigger outside the HTTP request, and let the client follow the job by
polling a status flow (or a stream, if you need live progress). Keep the job records in a store
every server instance can reach (a database collection or a queue service), not in process
memory: an in-memory store loses its jobs on restart and breaks as soon as there are two
instances. Expose that store to actions as a port, like any other dependency.

## After phase 5: cleanup

| Before | Now |
|---|---|
| `verifyAuthToken` also accepted `?token=<id-token>` in the URL (for `EventSource` / `<img>`) | **Header only:** `Authorization: Bearer <token>`. A `?token=` request without the header answers 401. If you stream to a browser, use `fetch` (it can send the header), not `EventSource` |
| `settings.theme` on the account (`system` / `light` / `dark`) | **Removed** from the schema, the types on both sides and `PATCH /api/account`. `settings` keeps `locale`. No data migration is needed: stored documents may keep the old field, mongoose strict mode does not read, validate or write it, and `toAccountResponse` copies `settings` field by field so it is never sent |
| `note/reveal_note` polled `unsafe.dom.scrollTo(id)` / `dom.focus(id)` for about 3 s; `NoteCard` had `flowId` (`data-flow-id`) | **Focus after render:** the flow dispatches `revealRequested(id)` (`noteUi.revealId`); `NoteList` passes `reveal` to that `NoteCard`, which focuses itself in an effect, then the list dispatches `revealCleared(id)`. `dom.focus`, `dom.scrollTo`, `getRunTarget` and `data-flow-id` are gone: the `dom` port is `emit` only |
| `npm run build` built the client into `server/static`, overwriting the tracked placeholder `index.html` (a dirty tree after every build) | **A build changes no tracked file.** Client `build:prod` emits into `client/dist` (the same folder the Capacitor `webDir` uses); the root `npm run build` copies it to `server/dist/spa`. `server/index.ts` serves `spa/` when it has an `index.html` and the placeholder `static/` otherwise (`pickStaticRoot` in `src/lib/staticRoot.ts`). If your deploy script built with `build:prod` and expected files in `server/static`, run the root `npm run build` (or copy `client/dist` to `server/dist/spa` yourself); delete any old build output left in `server/static` except `index.html`, since it is no longer gitignored |
