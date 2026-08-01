/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  MODELS/ACCOUNT/INIT.TS                                      — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • initAccountModel     compile the schema onto `ref.models.Account`   ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import defaultMongoose from 'mongoose';
import { ACCOUNT_ROLES } from '@type/account';

export default [initAccountModel];

async function initAccountModel(data: any, ref: any) {
    // Injected for testability, with a real default: init fragments merge in a non-deterministic
    // order, so this must not assume `src/flows/init.ts` already populated `ref.module`.
    const mongoose = (ref.module?.mongoose ?? defaultMongoose) as typeof defaultMongoose;
    const { Schema } = mongoose;

    if (!ref.models) ref.models = {};

    if (mongoose.models.Account) {
        ref.models.Account = mongoose.models.Account;
        return data;
    }

    const settingsSchema = new Schema({
        locale: { type: String, default: 'en' },
        theme: { type: String, enum: ['system', 'light', 'dark'], default: 'system' },
    }, { _id: false });

    const accountSchema = new Schema({
        firebaseUid: { type: String, required: true, unique: true, index: true },
        email: { type: String, default: null, lowercase: true, trim: true },
        name: { type: String, default: null, trim: true },
        photoURL: { type: String, default: null },
        role: { type: String, enum: ACCOUNT_ROLES, default: 'user', index: true },
        settings: { type: settingsSchema, default: () => ({}) },
        lastSeenAt: { type: Date, default: null },
        lastSeenIp: { type: String, default: null },
    }, { timestamps: true });

    ref.models.Account = mongoose.model('Account', accountSchema);

    return data;
}
