# CLAUDE.md — server

Guidance for Claude Code and other agents working in this package.

The architectural rules are in **[ARCHITECTURE.md](./ARCHITECTURE.md)** — the single source of
truth, mirrored to `.cursorrules`. **Read it before writing any flow or action.** This file is the
quick reference.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | ts-node with `.env` loaded, port 3000 |
| `npm run build` | compile to `dist/`, resolve path aliases, copy `static/` |
| `npm start` | run the compiled build |
| `npm run typecheck` | `tsc --noEmit` |

From the repo root: `npm run seed`, `npm run migrate`, `npm run dev` (server + client together).

## Flow skeleton

```typescript
/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/CREATE_NOTE.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║  POST /api/notes                                                         ║
 * ║  ACTIONS:                                                                ║
 * ║    • handleJson            parse the request body onto data.body         ║
 * ║    • verifyAuthToken       bearer token → data.firebaseUser              ║
 * ║    • getUser               find-or-create → unsafe.account               ║
 * ║    • createNote            persist the document                          ║
 * ║    • formatNote            shape the response envelope                   ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { handleJson, HttpError } from '@codeinkit/http-trigger/dist';
import { verifyAuthToken } from '@actions/auth';
import { getUser } from '@actions/account';
import type { Models } from '@type/common';

export const triggers = [{ type: 'http', method: 'POST', path: 'notes' }];
export default [
    handleJson,
    verifyAuthToken,
    getUser,
    createNote,
    formatNote,
];

async function createNote(data: { body: { title: string } }, unsafe: { models: Models }) {
    if (!data.body.title?.trim()) throw new HttpError(400, 'title is required');

    const note = new unsafe.models.Note({ title: data.body.title.trim() });
    await note.save();

    return { ...data, note: { _id: note._id.toString(), title: note.title } };
}

function formatNote(data: { note: unknown }) {
    return { status: 201, response: { result: data.note, success: true } };
}
```

**Reference implementation**: [`src/flows/note/create_note.ts`](src/flows/note/create_note.ts).
Copy its shape rather than inventing a new one.

## Non-negotiables

1. **Never import a model.** Always `unsafe.models.Note`. Models are created by the `init` flow
   at boot and do not exist at import time.
2. **Never put a mongoose document, `req`, `res`, or a `Date` you care about on `data`.** `data`
   is JSON-round-tripped between every action. Documents go on `unsafe`; pass plain projections
   on `data`.
3. **Add `handleJson`** to the action array whenever you read `data.body`.
4. **Add `verifyAuthToken` then `getUser`** whenever the flow needs an authenticated account.
   They are two separate steps on purpose — token verification never touches the database.
5. **`HttpError` comes from `@codeinkit/http-trigger/dist`.** There is no local error utility.
6. **One responsibility per action**, named function declarations only, and keep them short —
   if an action passes ~40 lines it is doing more than one thing.
7. **Routes are auto-prefixed with `/api/`.** Declare `path: 'notes'`, not `path: '/api/notes'`.
8. **Never put `init` in a flow's path** unless you want it merged into the boot sequence — the
   framework concatenates every `*init*` flow into one `init` flow.

## Response conventions

```typescript
{ response: { result: <payload>, success: true } }            // 200
{ status: 201, response: { result: <payload>, success: true } } // created
throw new HttpError(400, 'title is required')                  // client error
throw new HttpError(404, 'note not found')                     // also used for "not yours"
```

Ownership checks answer **404, not 403** — a 403 confirms the id exists and leaks the existence of
another account's data. See `loadOwnedNote` in [`src/actions/note.ts`](src/actions/note.ts).

## Adding a model

Create `src/flows/models/<Name>/init.ts` exporting `export default [init<Name>Model]`. It merges
into the boot `init` flow automatically — nothing else to register. Then add the model to the
`Models` interface in [`src/types/common.ts`](src/types/common.ts) so `unsafe.models.<Name>` is
typed.

Init fragments merge in a non-deterministic order, so read mongoose as
`ref.module?.mongoose ?? defaultMongoose` rather than assuming `src/flows/init.ts` ran first.

## Secrets

Credentials come from the environment only — see [`.env.example`](.env.example). Never inline a
service-account key, API token, or connection string in source.
