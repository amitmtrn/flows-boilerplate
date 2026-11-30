/**
 * The `dom` port: dom-trigger's own port, typed with the events of this app. `emit` dispatches a
 * `flows:<event>` CustomEvent on the document.
 *
 * That is all a UI flow may do to the DOM. Focus and scrolling belong to the component that
 * renders the element: a flow records WHAT should get focus in the store and the component does
 * it in an effect after render (see `note/reveal_note` and NoteList).
 */
import { createDomPort } from '@codeinkit/dom-trigger';
import type { UiEvents } from '@/events/events.gen';
import type { Ports } from './unsafe';

export function createAppDomPort(): Ports['dom'] {
  const port = createDomPort<UiEvents>();

  return {
    emit: (event, detail) => port.emit(event, detail),
  };
}
