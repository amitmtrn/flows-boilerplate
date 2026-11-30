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
 * ║    • revealNote             scroll to and focus the card (dom port)      ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { revealNote } from '@/actions/note/revealNote';

export const triggers = [{ type: 'dom', event: 'note.created', concurrency: 'latest' }];

export const input = z.object({ id: z.string().min(1) });

export default [
  revealNote,
];
