import type { Document, Types } from 'mongoose';

export type AccountRole = 'user' | 'admin';

export const ACCOUNT_ROLES: AccountRole[] = ['user', 'admin'];

export interface IAccountSettings {
    locale: string;
    theme: 'system' | 'light' | 'dark';
}

export interface IAccount extends Document {
    _id: Types.ObjectId;
    firebaseUid: string;
    email: string | null;
    name: string | null;
    photoURL: string | null;
    role: AccountRole;
    settings: IAccountSettings;
    lastSeenAt: Date | null;
    lastSeenIp: string | null;
    createdAt: Date;
    updatedAt: Date;
}

/** Shape returned to the client — never the raw document. */
export interface AccountResponse {
    _id: string;
    email: string | null;
    name: string | null;
    photoURL: string | null;
    role: AccountRole;
    settings: IAccountSettings;
    createdAt: Date;
}
