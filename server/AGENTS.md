# AGENTS.md — server

**Audience: every AI agent that edits `server/` — Claude Code, Cursor, Kiro, or any other
assistant. These rules are MANDATORY.** The single source of truth is
[ARCHITECTURE.md](./ARCHITECTURE.md) (mirrored byte-for-byte to `.cursorrules`). This file is the
quick reference. `CLAUDE.md` points here. Client rules are in [`../client/AGENTS.md`](../client/AGENTS.md).

Stack: `@codeinkit/flows` v4 (ports), `@codeinkit/flows-hoa`, `@codeinkit/http-trigger`,
Mongoose, Firebase Admin, winston, Jest. Versions of the two flows packages are exact alpha pins.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | ts-node with `.env` loaded, port 3000 |
| `npm test` | offline unit tests + the architecture self-scan (no Mongo, no network) |
| `npm run typecheck` | `tsc --noEmit` on `src/` and `index.ts` |
| `npm run build` | compile to `dist/`, resolve path aliases, copy `static/` |
| `npm start` | run the compiled build |

Before you say you are done: `npm test`, `npm run typecheck` and `npm run build` must all pass.

## Where does my code go? (decision checklist)

1. A step in a pipeline (validate, load, decide, persist, respond)? → **action** in
   `src/actions/<domain>/<verb>.ts`, used by at least one flow.
2. A step used by exactly one flow? → a named function **inside that flow file**.
3. A pure function or constant (projection, calculation, validation helper)? → **`src/lib/`**.
4. Touches Mongo, Firebase, the network, the file system, env vars, the clock or randomness? →
   **`src/infra/`**, exposed to actions as a **port**.
5. Decides *when* a flow runs (interval, queue, CLI)? → **`src/triggers/`**.
6. Shared TypeScript interfaces? → **`src/types/`** (types only).
7. Retry, timeout, fallback, guard around a step? → a **HOA** in the flow array.

## Non-negotiables

1. **Actions are sealed.** An action value-imports only `@lib/*`. No npm packages, no `node:*`, no
   `@infra/*`, no other action. `import type` from anywhere is fine.
2. **I/O only through ports.** Use `unsafe.models`, `unsafe.firebase`, `unsafe.log`, `unsafe.clock`,
   `unsafe.ids`, `unsafe.config`, `unsafe.db`. Never `process.env`, `Date.now()`, `new Date()` (no
   argument) or `Math.random()` in `actions/`, `lib/` or flows. Declare the smallest
   `Pick<Unsafe, ...>` for the second parameter.
3. **Never write to a port**, or below it. Ports are frozen.
4. **`lib/` is pure.** No I/O, no clock, no randomness, no env, no module-level mutable state, no
   imports of actions, flows or infra.
5. **Mutation only through `unsafe.state`** (discouraged) and only for Mongoose documents. Declare
   each key in the flow's FLOW MAP `STATE (unsafe.state):` block; one writer per key.
6. **Prefer `data`.** Return `{ ...data, thing }`. `data` is JSON-cloned between actions: no
   Mongoose documents, no `req`/`res`, no `Date` you care about.
7. **Compose in the flow array.** Actions never call actions. Reuse = the same action in several
   flows.
8. **HOAs in the flow array only.** `withRetry` needs `idempotent` and `retryOn`; never retry a
   step that writes `unsafe.state`.
9. **`HttpError` comes from `@lib/httpError`.** There is no other error utility.
10. **`new HttpTrigger(flows, {}, …)`: the unsafe passed to HttpTrigger MUST be `{}`.** Ports live
    only on `new Flows({ ports })`; Flows v4 rejects a request scope that contains a port key.
11. **Named function declarations only**, one responsibility per action, short (~40 lines max).
12. **Routes are auto-prefixed with `/api/`.** Declare `path: 'notes'`. Add `handleJson` before
    reading `data.body`. Add `verifyAuthToken` then `getUser` for authenticated flows.
13. **Ownership checks answer 404, not 403** (see `loadOwnedNote`).
14. **Keep the FLOW MAP header true**: `ACTIONS:` equals the array, in order.
15. **Do not add folders to `src/`** beyond `flows`, `actions`, `lib`, `infra`, `triggers`, `types`.
16. **Secrets come from the environment only** (see `.env.example`), never from source. Never print
    them.
17. **Never import a model class.** Reach models through `unsafe.models`.

## Flow skeleton

```typescript
/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/CREATE_NOTE.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║  POST /api/notes                                                         ║
 * ║  ACTIONS:                                                                ║
 * ║    • getIP                 resolve client ip onto data.headers.ip        ║
 * ║    • handleJson            parse the request body onto data.body         ║
 * ║    • verifyAuthToken       token → data.firebaseUser (retry + timeout)   ║
 * ║    • getUser               find-or-create → unsafe.state.account         ║
 * ║    • createNote            persist the document                          ║
 * ║    • formatNote            shape the response envelope                   ║
 * ║                                                                          ║
 * ║  STATE (unsafe.state):                                                   ║
 * ║    • account      written by getUser                                     ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson } from '@codeinkit/http-trigger/dist';
import { withRetry, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { toNoteResponse } from '@lib/noteResponse';
import type { Unsafe } from '@infra/unsafe';

export const triggers = [{ type: 'http', method: 'POST', path: 'notes' }];
export default [
    getIP,
    handleJson,
    withRetry(withTimeout(verifyAuthToken as Action, { ms: 3000 }), {
        maxAttempts: 2, idempotent: true, backoffMs: 100, retryOn: (e: any) => e?.code === 'ETIMEOUT',
    }),
    getUser,
    createNote,
    formatNote,
];

async function createNote(data: { input: { title: string } }, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const note = new unsafe.models.Note({ accountId: unsafe.state.account!._id, title: data.input.title });
    await note.save();
    return { ...data, note: toNoteResponse(note) };
}
// formatNote (the terminal step) is omitted here: see the reference flow below.
```

**Reference implementation**: [`src/flows/note/create_note.ts`](src/flows/note/create_note.ts).
Copy its shape rather than inventing a new one. More recipes: [`docs/recipes.md`](docs/recipes.md).

## Response conventions

```typescript
{ response: { result: <payload>, success: true } }              // 200
{ status: 201, response: { result: <payload>, success: true } } // created
throw new HttpError(400, 'title is required')                    // client error
throw new HttpError(404, 'note not found')                       // also "not yours"
```

## How the rules are enforced

`npm test` runs `tests/architecture.test.ts`, which scans every file under `src/` (ARCH-001…008)
and fails with `file:line` messages. `.skuld/rules.json` (`tier: strict`) makes Skuld apply its full
FLOW-001…016 checker to this repo. Fix the code, not the test. If a rule must change, change it in
`ARCHITECTURE.md` (and `.cursorrules`) and in `tests/support/archCheck.ts` together, on purpose.

## Secrets

Credentials come from the environment only; see [`.env.example`](.env.example). Never inline a
service-account key, API token or connection string in source, tests or logs.
