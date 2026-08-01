# server

An action-oriented API server built on [`@codeinkit/flows`](https://www.npmjs.com/package/@codeinkit/flows)
and [`@codeinkit/http-trigger`](https://www.npmjs.com/package/@codeinkit/http-trigger), with
MongoDB via Mongoose and Firebase ID-token authentication.

- **Architecture rules**: [ARCHITECTURE.md](./ARCHITECTURE.md) (mirrored to `.cursorrules`)
- **Agent quick reference**: [CLAUDE.md](./CLAUDE.md)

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
index.ts              boot: hooks → registerFolder → execute('init') → triggers → listen
src/
  flows/              one file per process; the array IS the pipeline
    init.ts             db connection + shared modules (merged with every models/*/init.ts)
    models/<Name>/      schema registration → unsafe.models.<Name>
    health/ account/ note/
  actions/            reusable single-responsibility steps
    auth.ts             token → data.firebaseUser
    account.ts          data.firebaseUser → unsafe.account
    note.ts             ownership-scoped loading + projection
    ip.ts
    config/firebase.ts  env-driven Firebase Admin
    constants/roles.ts  constants as getter actions
    lib/logger.ts       winston (the one non-action module location)
  triggers/           interval.ts — background work, opt-in via env
  types/              shared interfaces
static/               SPA assets; the client build lands here
```

## Endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| `GET` | `/api/health` | — | uptime, mongo state, firebase state |
| `GET` | `/api/account` | ✔ | current account |
| `PATCH` | `/api/account` | ✔ | `name`, `settings.locale`, `settings.theme` |
| `GET` | `/api/notes` | ✔ | `?page&limit&archived&tag` |
| `POST` | `/api/notes` | ✔ | `{ title, body?, tags? }` → 201 |
| `GET` | `/api/notes/:id` | ✔ | 404 when not yours |
| `PUT` | `/api/notes/:id` | ✔ | `{ title?, body?, tags?, archived? }` |
| `DELETE` | `/api/notes/:id` | ✔ | |

Authenticated requests send `Authorization: Bearer <firebase-id-token>`. An account is provisioned
automatically on first sign-in.

## Environment

See [.env.example](./.env.example). `MONGODB_URI` is the only variable needed to boot;
`FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` (or
`GOOGLE_APPLICATION_CREDENTIALS`) are needed before any authenticated endpoint will work.

## Adding an endpoint

1. Create `src/flows/<domain>/<verb>_<noun>.ts` with a Flow Map doc block.
2. `export const triggers = [{ type: 'http', method: 'POST', path: '<domain-plural>' }]` — the
   `/api/` prefix is added for you.
3. `export default [...]` listing the actions in order. Add `handleJson` if you read the body,
   and `verifyAuthToken, getUser` if you need an account.
4. Write each local action as a named function doing one thing.
5. End with a formatter returning `{ response: { result, success: true } }`.

No route table to update — `registerFolder` discovers the file at boot.
