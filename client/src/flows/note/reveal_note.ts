/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/REVEAL_NOTE.TS                                      — UI FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DOM  flows:note.created     (fact, announced by note/submit_note)       ║
 * ║  concurrency: latest         only the newest fact matters: an older      ║
 * ║                              run is aborted                              ║
 * ║  detail: { id }                                                          ║
 * ║                                                                          ║
 * ║  A flow that reacts to another flow's announcement: the two only share   ║
 * ║  the event name.                                                         ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • requestReveal          store: the id of the note to focus           ║
 * ║                                                                          ║
 * ║  The flow never touches the DOM. NoteList reads the request and the      ║
 * ║  card of that note focuses itself in an effect of the render that shows  ║
 * ║  it, then the list clears the request.                                   ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { requestReveal } from '@/actions/note/requestReveal';

export const triggers = [{ type: 'dom', event: 'note.created', concurrency: 'latest' }];

export const input = z.object({ id: z.string().min(1) });

export default [
  requestReveal,
];
