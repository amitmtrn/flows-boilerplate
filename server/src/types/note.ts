import type { Document, Types } from 'mongoose';

export interface INote extends Document {
    _id: Types.ObjectId;
    accountId: Types.ObjectId;
    title: string;
    body: string;
    tags: string[];
    archived: boolean;
    createdAt: Date;
    updatedAt: Date;
}

/** Shape returned to the client — never the raw document. */
export interface NoteResponse {
    _id: string;
    title: string;
    body: string;
    tags: string[];
    archived: boolean;
    createdAt: Date;
    updatedAt: Date;
}
