/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/SUBMIT_NOTE.TS                                      — UI FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  DOM  flows:note.submit      (command, emitted by NoteForm)              ║
 * ║  concurrency: drop           a double click saves once                   ║
 * ║  detail: { id?, title, body, tags }   validated at the trigger by        ║
 * ║                              `input`; with an id it saves that note,     ║
 * ║                              without one it creates a note               ║
 * ║                                                                          ║
 * ║  THIS IS THE REFERENCE UI FLOW. Copy its shape: validate, show pending,  ║
 * ║  call the server behind timeout + retry + fallback, confirm, announce.   ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • prepareNote            tidy the detail onto data.note               ║
 * ║    • assignIdempotencyKey   one key for every attempt of this run        ║
 * ║    • showPending            store: optimistic row / busy card            ║
 * ║    • saveNoteOnServer       server flow note/create_note or              ║
 * ║                             note/update_note (timeout 8 s, retried when  ║
 * ║                             transient; on any error but an abort:        ║
 * ║                             rollbackAndExplain, which ends the flow)     ║
 * ║    • showSaved              cache, toast, back to the list               ║
 * ║    • announceCreated        emit flows:note.created (new notes only)     ║
 * ║                                                                          ║
 * ║  The server flow does all auth and validation; this flow is UX only.     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { z } from 'zod';
import { withFallback, withGuard, withRetry, withTimeout } from '@codeinkit/flows-hoa';
import type { Action } from '@codeinkit/flows/core';
import { prepareNote } from '@/actions/note/prepareNote';
import { assignIdempotencyKey } from '@/actions/note/assignIdempotencyKey';
import { showPending } from '@/actions/note/showPending';
import { saveNoteOnServer } from '@/actions/note/saveNoteOnServer';
import { rollbackAndExplain } from '@/actions/note/rollbackAndExplain';
import { showSaved } from '@/actions/note/showSaved';
import { announceCreated } from '@/actions/note/announceCreated';
import { isNotAbort } from '@/lib/flowErrors';
import { isTransient } from '@/lib/isTransient';
import { MAX_BODY_LENGTH, MAX_TITLE_LENGTH } from '@/lib/note';

export const triggers = [{ type: 'dom', event: 'note.submit', concurrency: 'drop' }];

export const input = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  body: z.string().max(MAX_BODY_LENGTH),
  tags: z.array(z.string()),
});

export default [
  prepareNote,
  assignIdempotencyKey,
  showPending,
  withFallback(
    // `idempotent: 'via-key'`: repeating the request is safe because every attempt carries the
    // Idempotency-Key assigned above, and the server replays the stored result for it (an
    // update is a PUT of the same fields, safe to repeat anyway).
    //
    // Three attempts, not two: when attempt 1 times out here while the server is still writing,
    // attempt 2 gets 409 EIDEMPOTENCY_IN_PROGRESS (transient). The growing, jitter-free backoff
    // (1 s, then 2 s) gives the server time to finish, so attempt 3 gets the replay of the stored
    // 201 instead of the flow rolling back a note that exists.
    withRetry(withTimeout(saveNoteOnServer as Action, { ms: 8000 }), {
      maxAttempts: 3,
      idempotent: 'via-key',
      backoffMs: 1000,
      factor: 2,
      maxBackoffMs: 4000,
      jitter: false,
      retryOn: isTransient,
    }),
    rollbackAndExplain as Action,
    { fallbackOn: isNotAbort },
  ),
  showSaved,
  withGuard((data: { created?: boolean }) => data.created === true, announceCreated as Action),
];
