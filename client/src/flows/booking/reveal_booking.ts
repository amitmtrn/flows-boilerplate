/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/REVEAL_BOOKING.TS                                — UI FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DOM  flows:booking.created, flows:booking.confirmed                     ║
 * ║       (facts, announced by submit_booking / confirm_booking / app/init)  ║
 * ║  concurrency: latest         only the newest fact matters: an older      ║
 * ║                              run is aborted                              ║
 * ║  detail: { id }                                                          ║
 * ║                                                                          ║
 * ║  A flow that reacts to another flow's announcement: the two only share   ║
 * ║  the event name.                                                         ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • revealBookingRow       scroll to and focus the row (dom port)       ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { revealBookingRow } from '@/actions/booking/revealBookingRow';

export const triggers = [
  { type: 'dom', event: 'booking.created', concurrency: 'latest' },
  { type: 'dom', event: 'booking.confirmed', concurrency: 'latest' },
];

export const input = z.object({ id: z.string().min(1) });

export default [
  revealBookingRow,
];
