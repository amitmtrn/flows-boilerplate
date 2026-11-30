/**
 * The `dom` port. `emit` is dom-trigger's own port (a `flows:<event>` CustomEvent on the
 * document). `focus` and `scrollTo` find an element WITHOUT the action knowing the DOM: by the
 * runId of an active run (the element that dispatched its event), or by a `data-flow-id`
 * attribute a component put on a row.
 */
import { createDomPort } from '@codeinkit/dom-trigger';
import type { UiEvents } from '@/events/events.gen';
import type { Ports } from './unsafe';

export interface DomPortOptions {
  /** `trigger.getTarget`: the element whose event started the run, while the run is active. */
  getRunTarget?: (runId: string) => EventTarget | null;
}

export function createAppDomPort(options: DomPortOptions = {}): Ports['dom'] {
  const port = createDomPort<UiEvents>();

  function find(id: string): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    const target = options.getRunTarget?.(id);
    if (target instanceof HTMLElement) return target;
    // Compared as a string, so the id never has to be escaped into a selector.
    return Array.from(document.querySelectorAll<HTMLElement>('[data-flow-id]')).find((el) => el.dataset.flowId === id) ?? null;
  }

  return {
    emit: (event, detail) => port.emit(event, detail),
    focus(id) {
      const element = find(id);
      element?.focus({ preventScroll: true });
      return element !== null;
    },
    scrollTo(id) {
      const element = find(id);
      element?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      return element !== null;
    },
  };
}
