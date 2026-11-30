# server

An action-oriented API server built on [`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows) v4
(ports), [`@codeinkit/flows-hoa`](https://www.npmjs.com/package/@codeinkit/flows-hoa) and
[`@codeinkit/http-trigger`](https://www.npmjs.com/package/@codeinkit/http-trigger), with MongoDB via
Mongoose and Firebase ID-token authentication. Flows declare their request and response as zod
schemas, from which the client's typed contract is generated.

- **Architecture rules**: [ARCHITECTURE.md](./ARCHITECTURE.md) (mirrored to `.cursorrules`)
- **Agent quick reference**: [AGENTS.md](./AGENTS.md) (`CLAUDE.md` points to it)
- **Recipes**: [docs/recipes.md](./docs/recipes.md) (server), [../docs/recipes/](../docs/recipes/)
  (server and client together)

## Quick start

```bash
npm install
cp .env.example .env    # then fill in MONGODB_URI and the FIREBASE_* values
npm run dev             # http://localhost:3000
curl localhost:3000/api/health
```

`/api/health` answers without Firebase configured, so you can verify the database wiring before
setting up auth.

## Layout

```
index.ts              boot: bootPorts → new Flows({ ports }) → hooks → registerFolder → triggers → listen
src/
  flows/              one file per process; the array IS the pipeline
    health/ account/
    note/                     create_note: input/output schemas, idempotent create (the reference)
  actions/            sealed steps, one per file (import only @lib/*; I/O through `unsafe` ports)
    auth/verifyAuthToken.ts   token → data.firebaseUser
    account/getUser.ts        data.firebaseUser → unsafe.state.account
    note/loadOwnedNote.ts     ownership-scoped loading → unsafe.state.note
    ip/getIP.ts
  lib/                PURE: httpError, roles, noteResponse, accountResponse,
                      validate (parseInput / shapeOutput), idempotency
  infra/              side effects, built once into frozen ports
    unsafe.ts           the typed ports contract (types only)
    ports.ts boot.ts    buildPorts() / bootPorts()
    mongo.ts firebase.ts logger.ts config.ts clock.ts models/
    idempotency.ts      Mongo store for withIdempotency (TTL index)
  triggers/           interval.ts — archive sweep, opt-in via env
  types/              shared interfaces (type-only)
tests/                jest: actions, lib, infra (ports, the Account model), flows with fake ports,
                      real HTTP on loopback, architecture self-scan, contracts check
docs/recipes.md       how to add an endpoint, schemas, action, port, model, HOA, trigger
static/               placeholder index.html, served while there is no client build (the root
                      `npm run build` copies the client to dist/spa; nothing writes here)
```

## Endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/health` | — | uptime, mongo state, firebase state |
| `GET` | `/api/account` | ✔ | current account |
| `PATCH` | `/api/account` | ✔ | `name`, `settings.locale` |
| `GET` | `/api/notes` | ✔ | `?page&limit&archived&tag` |
| `POST` | `/api/notes` | ✔ | `{ title, body?, tags? }` → 201; optional `Idempotency-Key` header |
| `GET` | `/api/notes/:id` | ✔ | 404 when not yours |
| `PUT` | `/api/notes/:id` | ✔ | `{ title?, body?, tags?, archived? }` |
| `DELETE` | `/api/notes/:id` | ✔ | |

Authenticated requests send `Authorization: Bearer <firebase-id-token>`. The header is the only
place a token is read from: a token in the URL (`?token=`) is ignored and the request answers 401.
An account is provisioned automatically on first sign-in.

## Contracts

The `triggers`, `input` and `output` exports of the flows are the API contract.
`npm run contracts` writes them to `../client/src/infra/contracts.gen.ts`; `npm run contracts:check`
(and `npm test`) fail when that file is stale. Run it and commit the result whenever a schema or a
route changes.

## Environment

See [.env.example](./.env.example). The server boots once it can reach MongoDB at `MONGODB_URI`
(read in `src/infra/mongo.ts`; default `mongodb://localhost:27017/flows-boilerplate`).
`FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` (or
`GOOGLE_APPLICATION_CREDENTIALS`), read in `src/infra/firebase.ts`, are needed before any
authenticated endpoint will work.

`src/infra/config.ts` reads `PORT` (default 3000), `CORS_ORIGINS` (comma-separated; default: the
four local origins listed in `.env.example`), `RUN_ARCHIVE_SWEEP` (exactly `true` starts the archive
sweep) and `ARCHIVE_SWEEP_INTERVAL_MS` (default one hour). `src/infra/logger.ts` reads `LOG_LEVEL`
(default `debug`, `info` in production) and `NODE_ENV` (`production` switches to JSON log lines).

## Tests

`npm test` runs offline (no Mongo, no network, no Firebase). It includes the architecture self-scan
and the contracts check.

## Adding an endpoint

1. Create `src/flows/<domain>/<verb>_<noun>.ts` with a Flow Map doc block.
2. `export const triggers = [{ type: 'http', method: 'POST', path: '<domain-plural>' }]` — the
   `/api/` prefix is added for you.
3. `export default [...]` listing the actions in order. Add `handleJson` if you read the body,
   and `verifyAuthToken, getUser` if you need an account.
4. Write each local action as a named function doing one thing, taking only the ports it needs
   (`unsafe: Pick<Unsafe, 'models' | 'state'>`).
5. End with a formatter returning `{ response: { result, success: true } }`.
6. To type the endpoint for the client, export `input` / `output` zod schemas and run
   `npm run contracts` (see [docs/recipes.md](./docs/recipes.md)).

No route table to update — `registerFolder` discovers the file at boot.
