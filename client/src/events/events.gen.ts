// GENERATED FILE - DO NOT EDIT.
// Source: the dom `triggers` and `input` exports of client/src/flows/**.
// Regenerate with `npm run events`; `npm run events:check` fails when this file is stale.

import type { DomEventMap } from '@codeinkit/dom-trigger';

/** Every UI event a flow listens to: name (without the `flows:` prefix) → detail. */
export interface UiEvents {
  /** app/init */
  'app.boot': Record<string, never>;
  /** booking/confirm_booking */
  'booking.confirm': {
    id: string;
  };
  /** booking/reveal_booking */
  'booking.confirmed': {
    id: string;
  };
  /** booking/reveal_booking */
  'booking.created': {
    id: string;
  };
  /** booking/submit_booking */
  'booking.submit': {
    date: string;
    guests: number;
    note?: string;
  };
}

export type UiEventName = keyof UiEvents;

/** Which flows run for an event. */
export const uiEventFlows: { readonly [K in UiEventName]: readonly string[] } = {
  'app.boot': ['app/init'],
  'booking.confirm': ['booking/confirm_booking'],
  'booking.confirmed': ['booking/reveal_booking'],
  'booking.created': ['booking/reveal_booking'],
  'booking.submit': ['booking/submit_booking'],
};

// Types `document.addEventListener('flows:booking.created', (e) => e.detail.id)`: one `flows:<name>` entry per event.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DocumentEventMap extends DomEventMap<UiEvents> {}
}
