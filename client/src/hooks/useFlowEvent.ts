import { useEffect, useRef } from 'react';
import { listen } from '@/events/emitter';
import type { UiEvents } from '@/events/events.gen';

/**
 * Lets an organism hear a FACT a flow announced (`flows:booking.created`), typed by the event
 * map. Facts are dispatched on the document, so that is where it listens; the listener is
 * removed on unmount. The handler may change between renders without re-subscribing.
 *
 *   useFlowEvent('booking.created', ({ id }) => { … });
 *
 * For "is my command still running?" use `useFlowStatus` instead: this hook is for what happened.
 */
export function useFlowEvent<K extends keyof UiEvents & string>(name: K, handler: (detail: UiEvents[K]) => void): void {
  const latest = useRef(handler);
  latest.current = handler;

  useEffect(() => listen(document, name, (detail) => latest.current(detail)), [name]);
}
