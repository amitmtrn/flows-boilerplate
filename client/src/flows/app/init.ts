/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  APP/INIT.TS                                              — UI FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DOM  flows:app.boot         (command, emitted once by main.tsx)         ║
 * ║  concurrency: drop                                                       ║
 * ║  detail: {}                                                              ║
 * ║                                                                          ║
 * ║  Resume after a reload: when the storage port still holds the job of a   ║
 * ║  confirmation that was being watched, re-attach to it and finish what    ║
 * ║  booking/confirm_booking started. Not route-scoped: it runs wherever     ║
 * ║  the app boots.                                                          ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • readPendingJob         storage port → jobId; ends the flow if none  ║
 * ║    • rememberJob            show the booking as confirming again         ║
 * ║    • awaitServerJob         server.watch(jobId); on any error but an     ║
 * ║                             abort: explainConfirmFailure (silent when    ║
 * ║                             the job is gone or the user signed out)      ║
 * ║    • showConfirmed          cache: status confirmed, toast, invalidate   ║
 * ║    • forgetJob              clear the storage port                       ║
 * ║    • announceConfirmed      emit flows:booking.confirmed                 ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { withFallback } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows/core';
import { readPendingJob } from '@/actions/app/readPendingJob';
import { rememberJob } from '@/actions/booking/rememberJob';
import { awaitServerJob } from '@/actions/booking/awaitServerJob';
import { explainConfirmFailure } from '@/actions/booking/explainConfirmFailure';
import { showConfirmed } from '@/actions/booking/showConfirmed';
import { forgetJob } from '@/actions/booking/forgetJob';
import { announceConfirmed } from '@/actions/booking/announceConfirmed';
import { isNotAbort } from '@/lib/flowErrors';

export const triggers = [{ type: 'dom', event: 'app.boot', concurrency: 'drop' }];

export const input = z.object({});

export default [
  readPendingJob,
  rememberJob,
  withFallback(awaitServerJob as Action, explainConfirmFailure as Action, { fallbackOn: isNotAbort }),
  showConfirmed,
  forgetJob,
  announceConfirmed,
];
