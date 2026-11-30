# Add a server flow with `input` / `output` and regenerate the contracts

Goal: `POST /api/notes/:id/duplicate`, callable from a UI flow as
`unsafe.server.call('note/duplicate_note', { input: { id } })` with full types.
Reference: [`server/src/flows/note/create_note.ts`](../../server/src/flows/note/create_note.ts).

Rules: [`server/ARCHITECTURE.md`](../../server/ARCHITECTURE.md).

## 1. Write the flow

```ts
// server/src/flows/note/duplicate_note.ts
/**
 * FLOW MAP header: the route, an ACTIONS list that matches the array in order, and a STATE block
 * (account written by getUser, note written by loadOwnedNote). Copy the box of create_note.ts.
 */
import { z } from 'zod';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { loadOwnedNote } from '@actions/note/loadOwnedNote';
import { toNoteResponse } from '@lib/noteResponse';
import { parseInput, shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';
import type { NoteResponse } from '@type/note';

export const triggers = [{ type: 'http', method: 'POST', path: 'notes/:id/duplicate' }];

export const input = z.object({ id: z.string().min(1) });

// The Note shape is repeated on purpose: flows never import each other.
export const output = z.object({
    _id: z.string(), title: z.string(), body: z.string(), tags: z.array(z.string()),
    archived: z.boolean(), createdAt: z.string(), updatedAt: z.string(),
});

export default [getIP, verifyAuthToken, getUser, validateDuplicateInput, loadOwnedNote, duplicateNote, formatNote];

function validateDuplicateInput(data: { params?: Record<string, string> }) {
    return { ...data, input: parseInput(input, data.params) };
}

async function duplicateNote(data: object, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const source = unsafe.state.note!;
    const copy = new unsafe.models.Note({ accountId: unsafe.state.account!._id, title: source.title, body: source.body, tags: source.tags });
    await copy.save();
    return { ...data, copy: toNoteResponse(copy) };
}

function formatNote(data: { copy: NoteResponse }) {
    return { status: 201, response: { result: shapeOutput(output, data.copy), success: true } };
}
```

- `input` is THE validation: `parseInput(input, …)` answers 400 with the first issues, as
  `<field>: <message>`. Validate `data.params` for route parameters, `data.body` (after
  `handleJson`) for a body, or both merged into one object, as
  [`update_note.ts`](../../server/src/flows/note/update_note.ts) does. The client sends one
  `input` object: `:params` of the path are taken from it, the rest is the body (or the query
  string for a GET).
- `output` is THE response shape: `shapeOutput(output, …)` drops unknown keys, so nothing leaks
  that the contract does not name.
- The schemas live in the flow file. `lib/` stays free of zod (`lib/validate.ts` is structural).
- Ownership answers 404, not 403 (`loadOwnedNote`).

## 2. Make the write safe to retry

A UI flow that wraps this call in `withRetry` sends an `Idempotency-Key`. Honour it, or a retry
after a timeout creates a second copy. Wrap the write exactly as `create_note.ts` does:

```ts
withIdempotencyResponse(
    withIdempotency(duplicateNote as Action, {
        scope: 'note/duplicate_note',
        key: accountIdempotencyKey,                   // <accountId>:<Idempotency-Key>
        fingerprint: (data: any) => data.input,
        ttlMs: IDEMPOTENCY_TTL_MS,
    }),
),
```

The wrapped action must then return ONLY what may be stored for 24 h (`{ copy }`, not
`{ ...data, copy }`: `data` carries the request headers). `withIdempotencyResponse` is the small
flow-local HOA of `create_note.ts`: copy it with the flow. A write that is naturally repeatable (a
`PUT` of the same fields, a delete by id) needs none of this.

## 3. Test it

`server/tests/flows/<name>.test.ts`: execute the flow with `new Flows({ ports })` and the fake
ports of `server/tests/support/fakes.ts`. Cover the happy path, a bad input (400), "not yours"
(404) and, when the write is idempotent, the replay and the conflict. See
[`create_note.test.ts`](../../server/tests/flows/create_note.test.ts).

## 4. Regenerate the contracts

```bash
npm run contracts        # from the repo root: writes client/src/infra/contracts.gen.ts
```

Commit the generated file. It now has:

```ts
'note/duplicate_note': { method: 'POST'; path: 'notes/:id/duplicate'; input: { id: string }; output: { _id: string; title: string; … } };
```

A flow without `input` / `output` still appears, typed `unknown`.

## 5. Check

```bash
env -u MONGODB_URI -u MONGODB_DB npm test    # includes the architecture scan and the stale-contract tests
npm run typecheck && npm run build
npm run contracts:check                      # fails when contracts.gen.ts is stale
```

Then call it from the client: [Add a UI flow and an event](./add-ui-flow-and-event.md).
