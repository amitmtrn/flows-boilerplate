# Recipes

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

1. Add it to `Ports` in `src/infra/unsafe.ts` with a narrow, typed surface:
   `readonly mail: { readonly send: (to: string, subject: string, body: string) => Promise<void> }`.
2. Implement it in `src/infra/mail.ts` (SDK imports and env reads live here).
3. Build it in `buildPorts()` (`src/infra/ports.ts`). Do no I/O at build time.
4. If it needs a setting, add a getter to `src/infra/config.ts` and expose it on the `config` port.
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
import { withRetry, withTimeout, withFallback, withGuard } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows';

withRetry(withTimeout(fetchRate as Action, { ms: 2000 }), {
    maxAttempts: 3, idempotent: true, backoffMs: 200, retryOn: (e: any) => e?.code === 'ETIMEOUT',
}),
withFallback(fetchLive as Action, fetchCached as Action),
withGuard((data: any) => data.amount > 0, chargeCard as Action),
```

Only inside a flow array. `idempotent: true` is a promise that repeating the step is safe: only for
reads, or writes behind an idempotency key. The FLOW MAP bullet uses the inner action name. See
section 6 of ARCHITECTURE.md for the ordering rules.

## Add an interval trigger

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

Tests under `tests/actions/` pass plain fakes for the ports an action declares. Flow-level tests
(`tests/boot/flows-v4.test.ts`) build `new Flows({ ports })` with fake ports and execute the real
flow arrays. Nothing here needs a database.
