import type { ServerFlows } from '@/infra/contracts.gen';

/** The note type IS the server contract (generated from the `output` schema of note/create_note). */
export type Note = ServerFlows['note/create_note']['output'];

/** The detail of `flows:note.submit`: with an `id` it saves an existing note, without one it creates. */
export interface NoteDraft {
  id?: string;
  title: string;
  body: string;
  tags: string[];
}

/** A save in flight, shown by the list while `note/submit_note` is talking to the server. */
export interface PendingNote {
  /** The idempotency key of the submit. */
  tempId: string;
  /** The note being edited; null while a new note is being created. */
  id: string | null;
  title: string;
  tags: string[];
}

export interface UpdateNoteInput {
  title?: string;
  body?: string;
  tags?: string[];
  archived?: boolean;
}
