/** Mirrors the server's `NoteResponse` (server/src/types/note.ts). */
export interface Note {
  _id: string;
  title: string;
  body: string;
  tags: string[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteInput {
  title: string;
  body?: string;
  tags?: string[];
}

export interface UpdateNoteInput {
  title?: string;
  body?: string;
  tags?: string[];
  archived?: boolean;
}
