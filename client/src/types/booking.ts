import type { ServerFlows } from '@/infra/contracts.gen';

/** The booking types ARE the server contract (generated from the server flows' zod schemas). */
export type Booking = ServerFlows['booking/create_booking']['output'];
export type BookingDraft = ServerFlows['booking/create_booking']['input'];

/** An optimistic row: shown while `booking/submit_booking` is talking to the server. */
export interface PendingBooking {
  /** The idempotency key of the submit. */
  tempId: string;
  date: string;
  guests: number;
  note: string | null;
}

/** What `server.watch` reports while a job runs. */
export interface JobProgress {
  status: 'queued' | 'running' | 'done' | 'failed';
  progress: number;
}

export interface JobOutcome extends JobProgress {
  result: unknown;
}

/** Stored through the storage port while a confirmation job is being watched. */
export interface PendingConfirmation {
  jobId: string;
  bookingId: string;
}
