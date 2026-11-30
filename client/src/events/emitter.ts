/**
 * The typed emitter for UI events (dom-trigger's `createEmitter`, typed by the generated map).
 * Every event is dispatched with `bubbles: true, composed: true, cancelable: true`.
 *
 * Components do not import this: organisms use `useEmit(ref)` (hooks/useEmit.ts), which
 * dispatches on their own root element.
 */
import { createEmitter } from '@codeinkit/dom-trigger';
import type { UiEvents } from './events.gen';

export const { emit, emitOnDocument, listen } = createEmitter<UiEvents>();
