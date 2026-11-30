# Add a UI flow and an event

Goal: a button in an organism cancels a booking. The component emits a **command**; a **UI flow**
does the work and announces a **fact**. Reference: `client/src/flows/booking/submit_booking.ts`.

Rules: [`client/ARCHITECTURE.md`](../../client/ARCHITECTURE.md) sections 3 to 8.

## 1. Name the events

- Command (present tense, asks): `booking.cancel`, detail `{ id }`.
- Fact (past tense, happened): `booking.cancelled`, detail `{ id }`. Only add a fact when somebody
  listens to it: a dom trigger nobody emits is reported as a warning (UI-006).

## 2. Write the actions

One file per action in `client/src/actions/booking/`. An action imports only `@/lib/*` and slice
action creators; everything else is a port.

```ts
// client/src/actions/booking/cancelOnServer.ts
import { signalOf } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { Ctx, TriggerData } from '@/types/flow';

export async function cancelOnServer(data: TriggerData<{ id: string }>, unsafe: Pick<Unsafe, 'server'>, ctx?: Ctx) {
  await unsafe.server.call('booking/cancel_booking', { input: { id: data.detail.id }, signal: signalOf(ctx), runId: data.runId });
  return { ...data, bookingId: data.detail.id };
}
```

`'booking/cancel_booking'` must exist in the contract: see
[Add a server flow with `input` / `output`](./add-server-flow-with-contracts.md).

Other steps follow the same shape: update the list through `unsafe.cache.set(queryKeys.bookings.list(), …)`,
tell the user with `unsafe.toast.show('booking.cancelled', 'success')` (an i18n KEY, added to
`en.json` and `he.json`), announce with `unsafe.dom.emit('booking.cancelled', { id })`.

No `document`, `window`, `fetch`, storage or React in an action (UIF-001).

## 3. Write the flow

```ts
// client/src/flows/booking/cancel_booking.ts
/**
 * FLOW MAP
 *   DOM  flows:booking.cancel   (command, emitted by BookingList)
 *   concurrency: drop
 *   detail: { id }
 *
 *   ACTIONS:
 *     • cancelOnServer        server flow booking/cancel_booking (timeout 8 s)
 *     • removeFromList        cache: drop the row
 *     • announceCancelled     emit flows:booking.cancelled
 */
import { z } from 'zod';
import { withFallback, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows/core';
import { cancelOnServer } from '@/actions/booking/cancelOnServer';
import { removeFromList } from '@/actions/booking/removeFromList';
import { announceCancelled } from '@/actions/booking/announceCancelled';
import { explainCancelFailure } from '@/actions/booking/explainCancelFailure';
import { isNotAbort } from '@/lib/flowErrors';

export const triggers = [{ type: 'dom', event: 'booking.cancel', concurrency: 'drop' }];

export const input = z.object({ id: z.string().min(1) });

export default [
  withFallback(withTimeout(cancelOnServer as Action, { ms: 8000 }), explainCancelFailure as Action, { fallbackOn: isNotAbort }),
  removeFromList,
  announceCancelled,
];
```

- The file path is the flow id. `main.tsx` picks the file up from its glob: nothing to register.
- `input` validates the detail before the flow starts. Always export one.
- Retry a write only with an idempotency key (`withRetry(…, { idempotent: 'via-key', retryOn: isTransient })`).
- `fallbackOn: isNotAbort`: leaving the page aborts the run, and an abort is not a failure.
- Under `flows/booking/` the flow is route-scoped already (`ROUTE_SCOPED` in
  `client/src/triggers/dom.ts`). For a new domain, add its prefix there and wrap the page in
  `<FlowScope prefix="<domain>/">`, or leave it unscoped if it must run everywhere.

## 4. Regenerate the event map

```bash
npm run events          # writes client/src/events/events.gen.ts
```

Now `emit('booking.cancel', { id })` type-checks, and a typo in the name or the detail does not.

## 5. Emit from the organism

```tsx
const root = useRef<HTMLDivElement>(null);
const emit = useEmit(root);
const cancel = useFlowStatus('booking.cancel');
…
<div ref={root}>
  <Button disabled={cancel.isPending} onClick={() => emit('booking.cancel', { id: booking._id })}>{t('booking.cancel')}</Button>
</div>
```

Only organisms emit. A molecule gets an `onCancel` callback or an `action` slot instead.
Pending and error states come from `useFlowStatus`: the flow sets no loading flag.

## 6. Test it

- **Flow test** (Node, `client/tests/flows/`): run the real flow with `fakePorts()` and
  `startRuntime()` from `client/tests/support/`. Assert the server call, the cache, the fact.
- **Story** with a play function, next to the organism:

```ts
export const Cancel: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cancel' }));
    await expect(capturedFlowEvents(canvasElement)).toEqual([{ name: 'booking.cancel', detail: { id: 'b1' } }]);
  },
};
```

`npm test` runs the story and checks the captured event against the flow's `input` (the event
contract test). Add the new command to the list in `client/tests/stories/stories.test.tsx`
("the commands the organisms raise are exercised by a story").

## 7. Check

```bash
npm run events:check && npm --prefix client run typecheck && npm --prefix client run lint && npm --prefix client test
```
