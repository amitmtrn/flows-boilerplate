# Recipes

Recipes that span server and client (a typed endpoint with its UI flow) are in the repo-root [`docs/recipes/`](../../docs/recipes/). This file is the server side only.

Step-by-step recipes for the common changes. Rules live in [ARCHITECTURE.md](../ARCHITECTURE.md);
agents start with [AGENTS.md](../AGENTS.md). After any recipe run `npm test`, `npm run typecheck`
and `npm run build`.

## Add an endpoint

1. Create `src/flows/<domain>/<verb>_<noun>.ts` with a FLOW MAP header (route, `ACTIONS:`, and a
   `STATE:` block if you use state). Copy `src/flows/note/create_note.ts`.
2. `export const triggers = [{ type: 'http', method: 'POST', path: '<plural>' }]`: the `/api/`
   prefix is added for you.
3. `export default [...]`: add `getIP` first if you need the client ip, `handleJson` if you read the
   body, `verifyAuthToken, getUser` if you need an account.
4. Write flow-local steps as named functions. Take only the ports you need:
   `unsafe: Pick<Unsafe, 'models' | 'state'>`.
5. End with a formatter returning `{ response: { result, success: true } }`.

No route table to update: `registerFolder` discovers the file at boot.

## Add a flow with `input` / `output` and regenerate the contracts

Models: `src/flows/note/create_note.ts` (body only) and `src/flows/note/update_note.ts` (route
parameter plus body). The snippets are from those files.

1. Export the schemas after `triggers`. Flows may import `zod`; keep shared limits as constants in
   `src/lib/` (`MAX_TITLE_LENGTH` in `lib/noteResponse.ts`).

   ```ts
   import { z } from 'zod';
   import { parseInput, shapeOutput } from '@lib/validate';

   export const triggers = [{ type: 'http', method: 'POST', path: 'notes' }];
   export const input = z.object({
       title: z.string().trim().min(1, 'is required').max(MAX_TITLE_LENGTH, `must be at most ${MAX_TITLE_LENGTH} characters`),
       body: z.string().max(MAX_BODY_LENGTH, `must be at most ${MAX_BODY_LENGTH} characters`).optional(),
   });
   export const output = z.object({ _id: z.string(), title: z.string(), body: z.string() /* … */ });
   ```

   Write each zod message without the field name: `parseInput` answers `<field>: <message>`
   (`title: is required`).

2. Validate in a flow-local step, after `handleJson` (and after auth, so an anonymous request gets
   401 before 400).

   ```ts
   function validateNoteInput(data: { body?: unknown }) {
       return { ...data, input: parseInput(input, data.body) };   // throws HttpError(400)
   }
   ```

   `input` is ONE object. When the route has a parameter, declare it in `input` next to the body
   fields and parse both together, as `update_note` does (`PUT /api/notes/:id`):

   ```ts
   const { id: _id, ...updates } = parseInput(input, { ...data.body, id: data.params?.id });
   ```

3. Shape the result in the terminal step. Unknown keys are dropped; a mismatch throws (500).

   ```ts
   function formatNote(data: { note: NoteResponse }) {
       return { status: 201, response: { result: shapeOutput(output, data.note), success: true } };
   }
   ```

4. List both steps in the FLOW MAP `ACTIONS:` block, in array order.
5. Run `npm run contracts` (here or at the repo root). It rewrites
   `client/src/infra/contracts.gen.ts` with the flow id (`note/create_note`), method, path and
   the types of `input` / `output`. Commit that file. Do not edit it by hand.
6. `npm run contracts:check` and `npm test` must pass: both fail when the generated file is stale.

Notes: a flow with no `input` / `output` gets `unknown` in the contract. Only flows with an `http`
trigger are listed. Flows never import each other, so a shape shared by two flows is repeated in
both files. The codegen throws for a zod type it cannot print instead of emitting `any`.

## Make a write idempotent

Model: `createNote` in `src/flows/note/create_note.ts`.

1. Wrap the write in the flow array. Give an explicit `scope` (the flow id) and the per-account key:

   ```ts
   withIdempotencyResponse(
       withIdempotency(createNote as Action, {
           scope: 'note/create_note',
           key: accountIdempotencyKey,            // '<accountId>:<Idempotency-Key header>'
           fingerprint: (data: any) => data.input,
           ttlMs: IDEMPOTENCY_TTL_MS,
       }),
   ),
   ```

2. Make the wrapped action return only what may be stored for 24 h: `return { note }`, not
   `{ ...data, note }` (`data.headers` holds the bearer token).
3. Copy `withIdempotencyResponse` from `create_note.ts` into your flow file. It turns an
   `IdempotencyError` into `idempotencyHttpError(error)`: the error's own status (409 / 422), its
   `description`, and a JSON body with `code`. Do not use `withFallback` for this, and never send
   the error's `message`.
4. With a retry around it: `withRetry(withIdempotency(…), { maxAttempts: 3, idempotent: 'via-key', retryOn })`.
5. The FLOW MAP bullet is the inner action name (`createNote`).
6. Test with fakes: `tests/flows/create_note.test.ts` (replay, 422, 409, no key, a failed write
   that releases the key, a result that could not be stored, keys of two accounts).

## Add a reusable action

1. Create `src/actions/<domain>/<verb>.ts` exporting one named `async function`.
2. Import only `@lib/*` (values) and types. Everything else comes from `unsafe`.
3. Use the action in at least one flow (an unused export fails `npm test`).
4. Add `tests/actions/<verb>.test.ts` with a plain fake of the ports you declared, no module mocks.

## Add a pure helper

Put it in `src/lib/<name>.ts`. No I/O, no clock, no env, no randomness, no module state. If you need
the time or a random value, take it as a parameter and let the action pass `unsafe.clock.now()` or
`unsafe.ids.uuid()`.

## Add a port (a new dependency, for example a mailer)

An example: this starter has no `mail` port and no `src/infra/mail.ts`.

1. Add it to `Ports` in `src/infra/unsafe.ts` with a narrow, typed surface:
   `readonly mail: { readonly send: (to: string, subject: string, body: string) => Promise<void> }`.
2. Implement it in `src/infra/mail.ts` (SDK imports and env reads live here).
3. Build it in `buildPorts()` (`src/infra/ports.ts`). Do no I/O at build time.
4. If it needs a setting, add a getter to `src/infra/config.ts`, add it to `config` in `Ports`
   (`src/infra/unsafe.ts`) and to `buildPorts()`.
5. Actions declare `Pick<Unsafe, 'mail'>`. Tests pass `{ mail: { send: jest.fn() } }`.

## Add a model

1. Add the interface to `src/types/<name>.ts` and the model to `Models` in `src/types/common.ts`.
2. Create `src/infra/models/<Name>.ts` exporting `build<Name>Model(mongoose)`; reuse
   `mongoose.models.<Name>` if it is already compiled (see `Note.ts`).
3. Register it in `buildModels()` (`src/infra/models/index.ts`).
4. Actions use `unsafe.models.<Name>`. Never import the model class.

## Use `unsafe.state` (only when you must)

1. Add the key to `State` in `src/types/common.ts`.
2. One action writes it: `unsafe.state.thing = doc`. Declare `Pick<Unsafe, 'state'>`.
3. Declare it in every flow that uses that action: a `STATE (unsafe.state):` block listing
   `• thing      written by <action>` (the header block of `create_note.ts` shows the format).
4. Keep documents here and a plain projection on `data`.

## Wrap a step with a HOA

```ts
import { withRetry, withTimeout, withFallback, withGuard } from '@codeinkit/flows-hoa'; // 0.2.0-alpha.1
import type { Action } from '@codeinkit/flows';

withRetry(withTimeout(fetchRate as Action, { ms: 2000 }), {
    maxAttempts: 3, idempotent: true, backoffMs: 200, retryOn: (e: any) => e?.code === 'ETIMEOUT',
}),
withFallback(fetchLive as Action, fetchCached as Action),
withGuard((data: any) => data.amount > 0, chargeCard as Action),
```

These four lines are an illustration (`fetchRate`, `fetchLive`, `fetchCached` and `chargeCard` do
not exist in this repo); the real uses are in `src/flows/note/create_note.ts`.

Only inside a flow array. `idempotent: true` is a promise that repeating the step is safe: only for
reads. For a write behind an idempotency key use `idempotent: 'via-key'` with `withIdempotency`
inside (see "Make a write idempotent"). The FLOW MAP bullet uses the innermost action name. See
section 6 of ARCHITECTURE.md for the ordering rules.

## Add an interval trigger

Model: `src/triggers/interval.ts` (`startArchiveSweep`).

1. Create `src/triggers/<name>.ts` exporting `start<Name>(flows, ports)`. Read settings through
   `ports.config`, log through `ports.log`.
2. Run flows with `flows.execute(name, data, {})`: the scope is `{}`, never the ports.
3. Keep a re-entrancy guard in a closure variable, not module state.
4. Start it from `index.ts` after `registerFolder`.

## Add or change a script (seed, migrate)

Scripts live in the repo-root `scripts/`, run through `scripts/run-in-server.mjs`, and boot with
`const ports = await bootPorts()` from `@infra/boot`. Use `ports.models`. Disconnect with
`disconnectMongo()` (from `@infra/mongo`) or `mongoose.disconnect()` when done.

## Test an action

```ts
const unsafe = { models: { Note: { findOne: jest.fn().mockResolvedValue(null), base: { isValidObjectId: () => true } } },
                 state: { account: { _id: 'a1' } } } as any;
await expect(loadOwnedNote({ params: { id: 'n1' } }, unsafe)).rejects.toMatchObject({ status: 404 });
```

Tests under `tests/actions/` pass plain fakes for the ports an action declares.
`tests/infra/` builds the real ports and the real Mongoose models without a connection. Flow-level tests
(`tests/boot/flows-v4.test.ts`, `tests/flows/*.test.ts`) build `new Flows({ ports })` with fake
ports (`tests/support/fakes.ts`) and execute the real flow arrays. `tests/boot/http.test.ts`
runs them over real HTTP on loopback with `HttpTrigger`. Nothing here needs a database.
