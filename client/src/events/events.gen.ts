// GENERATED FILE - DO NOT EDIT.
// Source: the dom `triggers` and `input` exports of client/src/flows/**.
// Regenerate with `npm run events`; `npm run events:check` fails when this file is stale.

import type { DomEventMap } from '@codeinkit/dom-trigger';

/** Every UI event a flow listens to: name (without the `flows:` prefix) → detail. */
export interface UiEvents {
  /** note/reveal_note */
  'note.created': {
    id: string;
  };
  /** note/submit_note */
  'note.submit': {
    id?: string;
    title: string;
    body: string;
    tags: string[];
  };
}

export type UiEventName = keyof UiEvents;

/** Which flows run for an event. */
export const uiEventFlows: { readonly [K in UiEventName]: readonly string[] } = {
  'note.created': ['note/reveal_note'],
  'note.submit': ['note/submit_note'],
};

// Types `document.addEventListener('flows:note.created', (e) => e.detail.id)`: one `flows:<name>` entry per event.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DocumentEventMap extends DomEventMap<UiEvents> {}
}
