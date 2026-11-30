# Add a UI flow and an event

Goal: a button on a note card duplicates the note. The component emits a **command**; a **UI
flow** does the work and announces a **fact**. Reference:
[`client/src/flows/note/submit_note.ts`](../../client/src/flows/note/submit_note.ts), the flow
behind the note form. Read it first: this recipe has the same steps.

Rules: [`client/ARCHITECTURE.md`](../../client/ARCHITECTURE.md) sections 3 to 8.

## 1. Name the events

- Command (present tense, asks): `note.duplicate`, detail `{ id }`.
- Fact (past tense, happened): `note.created`, detail `{ id }`. It exists already, and
  `note/reveal_note` listens to it, so the card of the copy gets focused for free (the flow records
  the id in the store, the list focuses the card when it renders it). Add a new fact only when
  somebody listens to it: a dom trigger nobody emits is reported as a warning (UI-006).

## 2. Write the actions

One file per action in `client/src/actions/note/`. An action imports only `@/lib/*` and slice
action creators; everything else is a port.

```ts
// client/src/actions/note/duplicateOnServer.ts
import { signalOf } from '@/lib/flowErrors';
import type { Unsafe } from '@/infra/unsafe';
import type { Ctx, TriggerData } from '@/types/flow';

export async function duplicateOnServer<T extends TriggerData<{ id: string }> & { idempotencyKey: string }>(
  data: T,
  unsafe: Pick<Unsafe, 'server'>,
  ctx?: Ctx,
) {
  const saved = await unsafe.server.call('note/duplicate_note', {
    input: { id: data.detail.id },
    idempotencyKey: data.idempotencyKey,
    signal: signalOf(ctx),
    runId: data.runId,
  });
  return { ...data, saved };
}
```

`'note/duplicate_note'` must exist in the contract: see
[Add a server flow with `input` / `output`](./add-server-flow-with-contracts.md).

The other steps exist already and can be reused as they are, because a flow shares actions, not
code: `assignIdempotencyKey`, `announceCreated`. Write `explainDuplicateFailure` after the model
of [`rollbackAndExplain`](../../client/src/actions/note/rollbackAndExplain.ts): tell the user with
`unsafe.toast.show('notes.duplicateFailed', 'error')` (an i18n KEY, added to `en.json` and
`he.json`), report to `unsafe.monitor`, and return `{ ...data, $$: { done: true } }` so the
success steps do not run. `showDuplicated` invalidates `queryKeys.notes.lists()` through
`unsafe.cache` and toasts.

No `document`, `window`, `fetch`, storage or React in an action (UIF-001).

## 3. Write the flow

```ts
// client/src/flows/note/duplicate_note.ts
/**
 * FLOW MAP
 *   DOM  flows:note.duplicate   (command, emitted by NoteList)
 *   concurrency: drop
 *   detail: { id }
 *
 *   ACTIONS:
 *     • assignIdempotencyKey      one key for every attempt of this run
 *     • duplicateOnServer         server flow note/duplicate_note (timeout 8 s, retried when
 *                                 transient; on any error but an abort: explainDuplicateFailure)
 *     • showDuplicated            cache: refresh the lists, toast
 *     • announceCreated           emit flows:note.created
 */
import { z } from 'zod';
import { withFallback, withRetry, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows/core';
import { assignIdempotencyKey } from '@/actions/note/assignIdempotencyKey';
import { duplicateOnServer } from '@/actions/note/duplicateOnServer';
import { explainDuplicateFailure } from '@/actions/note/explainDuplicateFailure';
import { showDuplicated } from '@/actions/note/showDuplicated';
import { announceCreated } from '@/actions/note/announceCreated';
import { isNotAbort } from '@/lib/flowErrors';
import { isTransient } from '@/lib/isTransient';

export const triggers = [{ type: 'dom', event: 'note.duplicate', concurrency: 'drop' }];

export const input = z.object({ id: z.string().min(1) });

export default [
  assignIdempotencyKey,
  withFallback(
    withRetry(withTimeout(duplicateOnServer as Action, { ms: 8000 }), {
      maxAttempts: 3, idempotent: 'via-key', backoffMs: 1000, factor: 2, jitter: false, retryOn: isTransient,
    }),
    explainDuplicateFailure as Action,
    { fallbackOn: isNotAbort },
  ),
  showDuplicated,
  announceCreated,
];
```

- The file path is the flow id. `main.tsx` picks the file up from its glob: nothing to register.
- `input` validates the detail before the flow starts. Always export one.
- **Retry a write only behind an idempotency key** (`idempotent: 'via-key'`), and only when the
  server flow honours it (`withIdempotency`). Without a key, do not wrap a write in `withRetry`:
  a timeout does not tell you whether the server wrote.
- `fallbackOn: isNotAbort`: leaving the section aborts the run, and an abort is not a failure.
- Under `flows/note/` the flow is route-scoped already (`ROUTE_SCOPED` in
  `client/src/triggers/dom.ts`; the scope is held by `pages/NotesSection.tsx`). For a new domain,
  add its prefix there and wrap its page in `<FlowScope prefix="<domain>/">`. If the flow navigates
  between pages while it runs, hold the scope in their shared layout route. Leave a flow unscoped
  only if it must run everywhere.

## 4. Regenerate the event map

```bash
npm run events          # writes client/src/events/events.gen.ts
```

Now `emit('note.duplicate', { id })` type-checks, and a typo in the name or the detail does not.

## 5. Emit from the organism

Only organisms emit. `NoteCard` is a molecule: give it an `onDuplicate` callback, and let
`NoteList` (the organism) turn it into the event.

```tsx
// NoteList.tsx
const root = useRef<HTMLDivElement>(null);
const emit = useEmit(root);
const duplicate = useFlowStatus('note.duplicate');
…
<div ref={root} className="space-y-3">
  <NoteCard … isBusy={duplicate.isPending} onDuplicate={(note) => emit('note.duplicate', { id: note._id })} />
</div>
```

Pending and error states come from `useFlowStatus`: the flow sets no loading flag.

## 6. Test it

- **Flow test** (Node, `client/tests/flows/`): run the real flow with `fakePorts()` and
  `startRuntime()` from `client/tests/support/`. Cover what
  [`submit_note.test.ts`](../../client/tests/flows/submit_note.test.ts) covers: the happy path,
  the fallback, the retry with the same key, the abort.
- **Story** with a play function, next to the organism:

```ts
export const Duplicate: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: 'Duplicate' }))[0]!);
    await expect(capturedFlowEvents(canvasElement)).toEqual([{ name: 'note.duplicate', detail: { id: 'n1' } }]);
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
