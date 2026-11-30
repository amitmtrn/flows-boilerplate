import type { ActionContext } from '@codeinkit/flows/core';
import type { DomTriggerData } from '@codeinkit/dom-trigger';

/** The data a UI flow starts with: `{ event, detail, runId, source }` from the dom trigger. */
export type TriggerData<D = unknown> = DomTriggerData<D>;

/** The 3rd parameter of an action: `ctx.signal` aborts when the trigger cancels the run. */
export type Ctx = ActionContext | undefined;

/** What `withFallback` adds to the input of a fallback action. */
export interface FallbackFrom {
  fallbackFrom?: { action: string; message: string; code: string };
}
