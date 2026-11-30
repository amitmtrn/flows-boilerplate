/**
 * Runs the REAL client flows (the files under src/flows) on the real engine and the real dom
 * trigger, in plain Node: the trigger listens on an `EventTarget` instead of the document, and
 * every port is a fake.
 */
import type { RunStatus } from '@codeinkit/dom-trigger';
import { startDomTrigger } from '@/triggers/dom';
import type { UiEvents } from '@/events/events.gen';
import type { Fakes } from './fakePorts';

export const flowModules = import.meta.glob('/src/flows/**/*.ts', { eager: true });

export function startRuntime(fakes: Fakes, options: { scope?: boolean } = {}) {
  const target = new EventTarget();
  const runtime = startDomTrigger({ ports: fakes.ports, modules: flowModules, base: '/src/flows', target });
  const statuses: RunStatus[] = [];
  runtime.trigger.onStatus((status) => statuses.push(status));

  /** Dispatches `flows:<event>` like a component would. True when a flow handled it. */
  const emit = <K extends keyof UiEvents>(event: K, detail: unknown = {}) =>
    !target.dispatchEvent(new CustomEvent(`flows:${event}`, { detail, bubbles: true, cancelable: true }));

  // Announcements made through the dom port reach the same trigger, as they do on the document.
  fakes.mocks.dom.emit.mockImplementation(((event: keyof UiEvents, detail: unknown) => emit(event, detail)) as never);

  return {
    runtime,
    emit,
    statuses,
    /** Holds the `booking/` route scope, like the Booking page does while it is mounted. */
    release: options.scope === false ? () => undefined : runtime.trigger.scope('booking/'),
    statusOf: (event: keyof UiEvents) => fakes.state().flows.byEvent[event],
    names: (event: keyof UiEvents) => statuses.filter((s) => s.event === event).map((s) => s.status),
  };
}
