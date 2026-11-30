/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  BOOKING/SUBMIT_BOOKING.TS                                — UI FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DOM  flows:booking.submit   (command, emitted by BookingForm)           ║
 * ║  concurrency: drop           a double click is ignored while one runs    ║
 * ║  detail: { date, guests, note? }   validated at the trigger by `input`   ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • validateBooking        normalise; reject a date in the past         ║
 * ║    • assignIdempotencyKey   one key for every attempt of this run        ║
 * ║    • showPending            optimistic row in the store                  ║
 * ║    • createBookingOnServer  server flow booking/create_booking           ║
 * ║                             timeout 8 s per attempt, 1 retry if          ║
 * ║                             transient; on any error but an abort:        ║
 * ║                             rollbackAndExplain (undo the row, refresh    ║
 * ║                             the list, explain), which ends the flow      ║
 * ║    • showConfirmation       temp row → real booking, toast, invalidate   ║
 * ║    • announceCreated        emit flows:booking.created                   ║
 * ║                                                                          ║
 * ║  Abort is not failure: when the trigger cancels the run (page left,      ║
 * ║  trigger stopped) no fallback runs and the status is `cancelled`.        ║
 * ║  The server flow does all auth and validation; this flow is UX only.     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { withFallback, withRetry, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows/core';
import { validateBooking } from '@/actions/booking/validateBooking';
import { assignIdempotencyKey } from '@/actions/booking/assignIdempotencyKey';
import { showPending } from '@/actions/booking/showPending';
import { createBookingOnServer } from '@/actions/booking/createBookingOnServer';
import { rollbackAndExplain } from '@/actions/booking/rollbackAndExplain';
import { showConfirmation } from '@/actions/booking/showConfirmation';
import { announceCreated } from '@/actions/booking/announceCreated';
import { DATE_PATTERN, MAX_GUESTS, MAX_NOTE_LENGTH } from '@/lib/booking';
import { isNotAbort } from '@/lib/flowErrors';
import { isTransient } from '@/lib/isTransient';

export const triggers = [{ type: 'dom', event: 'booking.submit', concurrency: 'drop' }];

export const input = z.object({
  date: z.string().regex(DATE_PATTERN),
  guests: z.number().int().min(1).max(MAX_GUESTS),
  note: z.string().max(MAX_NOTE_LENGTH).optional(),
});

export default [
  validateBooking,
  assignIdempotencyKey,
  showPending,
  withFallback(
    // `idempotent: 'via-key'`: repeating the request is safe because every attempt carries the
    // Idempotency-Key assigned above, and the server replays the stored result for it.
    withRetry(withTimeout(createBookingOnServer as Action, { ms: 8000 }), {
      maxAttempts: 2,
      idempotent: 'via-key',
      backoffMs: 300,
      retryOn: isTransient,
    }),
    rollbackAndExplain as Action,
    { fallbackOn: isNotAbort },
  ),
  showConfirmation,
  announceCreated,
];
