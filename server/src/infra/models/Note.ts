import type mongoose from 'mongoose';
import type { INote } from '@type/note';

export function buildNoteModel(mongoose: typeof import('mongoose')): mongoose.Model<INote> {
    const { Schema } = mongoose;

    if (mongoose.models.Note) {
        return mongoose.models.Note as mongoose.Model<INote>;
    }

    const noteSchema = new Schema({
        accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
        title: { type: String, required: true, trim: true, maxlength: 200 },
        body: { type: String, default: '', maxlength: 20000 },
        tags: { type: [String], default: [] },
        archived: { type: Boolean, default: false, index: true },
    }, { timestamps: true });

    // Backs the default listing: an account's newest notes first.
    noteSchema.index({ accountId: 1, archived: 1, createdAt: -1 });

    return mongoose.model<INote>('Note', noteSchema);
}
