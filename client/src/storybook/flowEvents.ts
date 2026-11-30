/**
 * The record of `flows:*` events stories emit, filled by the event-capture decorator
 * (decorators.tsx). Two readers:
 *   • play functions:  `capturedFlowEvents(canvasElement)` → what THIS story emitted
 *   • the contract test (tests/stories): `flowEventLog` → everything, to check each detail
 *     against the `input` schema of the flow that listens
 */
import { uiEventFlows, type UiEventName } from '@/events/events.gen';

export interface CapturedFlowEvent {
  /** Without the `flows:` prefix: `booking.submit`. */
  name: UiEventName;
  detail: unknown;
}

export const FLOW_EVENT_PREFIX = 'flows:';
export const CAPTURE_ATTRIBUTE = 'data-flow-capture';

/** Every event name a flow listens to (from the generated event map). */
export const FLOW_EVENT_NAMES = Object.keys(uiEventFlows) as UiEventName[];

const byRoot = new WeakMap<Element, CapturedFlowEvent[]>();

/** Everything captured since the last `resetFlowEventLog()`, across stories. */
export const flowEventLog: Array<CapturedFlowEvent & { storyId: string }> = [];

export function resetFlowEventLog(): void {
  flowEventLog.length = 0;
}

export function recordFlowEvent(root: Element, storyId: string, event: CapturedFlowEvent): void {
  byRoot.set(root, [...(byRoot.get(root) ?? []), event]);
  flowEventLog.push({ ...event, storyId });
}

export function clearFlowEvents(root: Element): void {
  byRoot.delete(root);
}

/** The events the story rendered in `canvasElement` has emitted so far, in order. */
export function capturedFlowEvents(canvasElement: Element): CapturedFlowEvent[] {
  const root = canvasElement.matches(`[${CAPTURE_ATTRIBUTE}]`) ? canvasElement : canvasElement.querySelector(`[${CAPTURE_ATTRIBUTE}]`);
  return root ? [...(byRoot.get(root) ?? [])] : [];
}
