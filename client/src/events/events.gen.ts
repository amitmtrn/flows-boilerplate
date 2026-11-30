// GENERATED FILE - DO NOT EDIT.
// Source: the dom `triggers` and `input` exports of client/src/flows/**.
// Regenerate with `npm run events`; `npm run events:check` fails when this file is stale.

/**
 * Every UI event a flow listens to: name (without the `flows:` prefix) → detail.
 * A type alias, not an interface: dom-trigger's `createEmitter<M extends Record<string, unknown>>` needs the implicit index signature.
 */
export type UiEvents = {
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
};

export type UiEventName = keyof UiEvents;

/** Which flows run for an event. */
export const uiEventFlows: { readonly [K in UiEventName]: readonly string[] } = {
  'app.boot': ['app/init'],
  'booking.confirm': ['booking/confirm_booking'],
  'booking.confirmed': ['booking/reveal_booking'],
  'booking.created': ['booking/reveal_booking'],
  'booking.submit': ['booking/submit_booking'],
};

// Types `document.addEventListener('flows:booking.created', (e) => e.detail.id)`.
declare global {
  interface DocumentEventMap {
    'flows:app.boot': CustomEvent<UiEvents['app.boot']>;
    'flows:booking.confirm': CustomEvent<UiEvents['booking.confirm']>;
    'flows:booking.confirmed': CustomEvent<UiEvents['booking.confirmed']>;
    'flows:booking.created': CustomEvent<UiEvents['booking.created']>;
    'flows:booking.submit': CustomEvent<UiEvents['booking.submit']>;
  }
}
