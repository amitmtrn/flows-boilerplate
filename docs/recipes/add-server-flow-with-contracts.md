# Add a server flow with `input` / `output` and regenerate the contracts

Goal: `DELETE /api/bookings/:id`, callable from a UI flow as
`unsafe.server.call('booking/cancel_booking', { input: { id } })` with full types.
Reference: `server/src/flows/booking/create_booking.ts`.

Rules: [`server/ARCHITECTURE.md`](../../server/ARCHITECTURE.md).

## 1. Write the flow

```ts
// server/src/flows/booking/cancel_booking.ts
/**
 * FLOW MAP header: the route, an ACTIONS list that matches the array in order,
 * and a STATE block (account, written by getUser). Copy the box of create_booking.ts.
 */
import { z } from 'zod';
import { getIP } from '@actions/ip/getIP';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { getUser } from '@actions/account/getUser';
import { HttpError } from '@lib/httpError';
import { parseInput, shapeOutput } from '@lib/validate';
import type { Unsafe } from '@infra/unsafe';

export const triggers = [{ type: 'http', method: 'DELETE', path: 'bookings/:id' }];

export const input = z.object({ id: z.string().min(1) });

export const output = z.object({ _id: z.string(), cancelled: z.boolean() });

export default [getIP, verifyAuthToken, getUser, validateCancelInput, cancelBooking, formatCancelled];

function validateCancelInput(data: { params?: Record<string, string> }) {
    return { ...data, input: parseInput(input, data.params) };
}

async function cancelBooking(data: { input: { id: string } }, unsafe: Pick<Unsafe, 'models' | 'state'>) {
    const result = await unsafe.models.Booking.deleteOne({ _id: data.input.id, accountId: unsafe.state.account!._id });
    // Somebody else's booking answers 404, not 403.
    if (result.deletedCount === 0) throw new HttpError(404, 'booking not found');
    return { ...data, cancelled: { _id: data.input.id, cancelled: true } };
}

function formatCancelled(data: { cancelled: unknown }) {
    return { response: { result: shapeOutput(output, data.cancelled), success: true } };
}
```

- `input` is THE validation: `parseInput(input, …)` answers 400 with the first issues. Validate
  `data.params` for route parameters, `data.body` (after `handleJson`) for a body, or both merged.
  The client sends one `input` object: `:params` of the path are taken from it, the rest is the
  body (or the query string for a GET).
- `output` is THE response shape: `shapeOutput(output, …)` drops unknown keys, so nothing leaks
  that the contract does not name.
- The schemas live in the flow file. `lib/` stays free of zod (`lib/validate.ts` is structural).
- Flows never import each other. If two flows return the same shape, repeat the schema.

## 2. Make a repeatable write safe (when the client may retry it)

Wrap the write step with `withIdempotency` as `create_booking.ts` does (key namespaced per
account, Mongo store, 24 h TTL), and keep `withIdempotencyResponse` around it so the client gets
the JSON body with `code`. A delete by id is naturally idempotent and needs none of this.

## 3. Test it

`server/tests/flows/<name>.test.ts`: execute the flow with `new Flows({ ports })` and the fake
ports of `server/tests/support/fakes.ts`. Cover the happy path, a bad input (400) and "not yours"
(404).

## 4. Regenerate the contracts

```bash
npm run contracts        # from the repo root: writes client/src/infra/contracts.gen.ts
```

Commit the generated file. It now has:

```ts
'booking/cancel_booking': { method: 'DELETE'; path: 'bookings/:id'; input: { id: string }; output: { _id: string; cancelled: boolean } };
```

A flow without `input` / `output` still appears, typed `unknown`.

## 5. Check

```bash
env -u MONGODB_URI -u MONGODB_DB npm test    # includes the architecture scan and the stale-contract tests
npm run typecheck && npm run build
npm run contracts:check                      # fails when contracts.gen.ts is stale
```

Then call it from the client: [Add a UI flow and an event](./add-ui-flow-and-event.md).
