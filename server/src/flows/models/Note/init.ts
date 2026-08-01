/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  MODELS/NOTE/INIT.TS                                         — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • initNoteModel        compile the schema onto `ref.models.Note`      ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import defaultMongoose from 'mongoose';

export default [initNoteModel];

async function initNoteModel(data: any, ref: any) {
    // Injected for testability, with a real default: init fragments merge in a non-deterministic
    // order, so this must not assume `src/flows/init.ts` already populated `ref.module`.
    const mongoose = (ref.module?.mongoose ?? defaultMongoose) as typeof defaultMongoose;
    const { Schema } = mongoose;

    if (!ref.models) ref.models = {};

    if (mongoose.models.Note) {
        ref.models.Note = mongoose.models.Note;
        return data;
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

    ref.models.Note = mongoose.model('Note', noteSchema);

    return data;
}
