import type mongoose from 'mongoose';
import { ACCOUNT_ROLES } from '@lib/roles';
import type { IAccount } from '@type/account';

export function buildAccountModel(mongoose: typeof import('mongoose')): mongoose.Model<IAccount> {
    const { Schema } = mongoose;

    if (mongoose.models.Account) {
        return mongoose.models.Account as mongoose.Model<IAccount>;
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

    return mongoose.model<IAccount>('Account', accountSchema);
}
