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

New: `@infra/*` and `@lib/*` aliases, `.skuld/rules.json`, `server/jest.config.js`, `server/tests/`,
`server/AGENTS.md`, `server/docs/recipes.md`.

## Steps for an existing project

1. `npm i @codeinkit/flows@4.0.0-alpha.0 @codeinkit/flows-hoa@0.1.0-alpha.0 --save-exact` in
   `server/`. Node 16 or newer is required by flows v4 (this repo already needs 22).
2. Add the `@infra/*` and `@lib/*` aliases to `tsconfig.json` `paths` (prefixed aliases only).
3. Move I/O modules into `src/infra/`, build them into `buildPorts()`, and switch `index.ts` to
   `bootPorts()` + `new Flows({ ports })` + `new HttpTrigger(flows, {}, …)`.
4. Convert actions one domain at a time: replace imports with `unsafe` ports, move pure helpers to
   `src/lib/`, move documents to `unsafe.state` and declare them in the FLOW MAP.
5. Copy `server/tests/` and `jest.config.js`; run `npm test` and fix what the self-scan reports.

**Gotcha:** if you keep `new HttpTrigger(flows, unsafe, …)` with a populated `unsafe`, the first
request fails with `unsafe key "x" collides with a port`. Pass `{}`.
