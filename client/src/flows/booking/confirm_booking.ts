/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/CONFIRM_BOOKING.TS                               — UI FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DOM  flows:booking.confirm  (command, emitted by BookingList)           ║
 * ║  concurrency: drop           one confirmation at a time                  ║
 * ║  detail: { id }              validated at the trigger by `input`         ║
 * ║                                                                          ║
 * ║  The long-running example: the server answers 202 { jobId } and the      ║
 * ║  flow CONTINUES, following the job over SSE (polling fallback).          ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • requestConfirmation    server flow booking/confirm_booking → jobId  ║
 * ║                             (timeout 8 s; not retried: it is not         ║
 * ║                             idempotent, a retry would queue a 2nd job)   ║
 * ║    • rememberJob            storage port (resume after reload) + store   ║
 * ║    • awaitServerJob         server.watch(jobId): progress → store        ║
 * ║    • showConfirmed          cache: status confirmed, toast, invalidate   ║
 * ║    • forgetJob              clear the storage port                       ║
 * ║    • announceConfirmed      emit flows:booking.confirmed                 ║
 * ║                                                                          ║
 * ║  On any error but an abort, both server steps fall back to               ║
 * ║  explainConfirmFailure, which ends the flow. An abort leaves the job in  ║
 * ║  storage on purpose: app/init re-attaches to it on the next boot.        ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { withFallback, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows/core';
import { requestConfirmation } from '@/actions/booking/requestConfirmation';
import { rememberJob } from '@/actions/booking/rememberJob';
import { awaitServerJob } from '@/actions/booking/awaitServerJob';
import { explainConfirmFailure } from '@/actions/booking/explainConfirmFailure';
import { showConfirmed } from '@/actions/booking/showConfirmed';
import { forgetJob } from '@/actions/booking/forgetJob';
import { announceConfirmed } from '@/actions/booking/announceConfirmed';
import { isNotAbort } from '@/lib/flowErrors';

export const triggers = [{ type: 'dom', event: 'booking.confirm', concurrency: 'drop' }];

export const input = z.object({ id: z.string().min(1) });

export default [
  withFallback(withTimeout(requestConfirmation as Action, { ms: 8000 }), explainConfirmFailure as Action, { fallbackOn: isNotAbort }),
  rememberJob,
  withFallback(awaitServerJob as Action, explainConfirmFailure as Action, { fallbackOn: isNotAbort }),
  showConfirmed,
  forgetJob,
  announceConfirmed,
];
