import { useCallback, type RefObject } from 'react';
import { emit } from '@/events/emitter';
import type { UiEvents } from '@/events/events.gen';

/**
 * How an organism raises a domain event. It dispatches `flows:<name>` on the organism's ROOT
 * element (bubbles, composed, cancelable); the event bubbles to the document, where the dom
 * trigger runs the flow. The component knows the event name and its detail, nothing else.
 *
 *   const root = useRef<HTMLFormElement>(null);
 *   const emit = useEmit(root);
 *   emit('note.submit', { title, body, tags });   // typed by events.gen.ts
 *
 * Returns true when a flow handled the event (false: no listener, e.g. the route scope is not mounted).
 */
export function useEmit(ref: RefObject<Element | null>) {
  return useCallback(
    <K extends keyof UiEvents & string>(name: K, detail: UiEvents[K]): boolean =>
      (ref.current ? emit(ref.current, name, detail) : false),
    [ref],
  );
}
