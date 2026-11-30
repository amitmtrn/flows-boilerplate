/**
 * Mongo-backed idempotency store: the `idempotency` port that `withIdempotency`
 * (@codeinkit/flows-hoa) reads. One document per key:
 *
 *   { _id: '<scope>:<accountId>:<Idempotency-Key>', state, fingerprint, result, createdAt, expiresAt }
 *
 * `claim` is atomic because `_id` is unique: of two concurrent inserts, one gets E11000.
 * The TTL index on `expiresAt` removes records after their ttl (24 h by default). The TTL monitor
 * runs about once a minute, so `get` checks `expiresAt` as well.
 *
 * No I/O happens when the store is built: the model is compiled, queries run on first use.
 */
import type mongoose from 'mongoose';
import type { IdempotencyRecord, IdempotencyStore } from '@codeinkit/flows-hoa';

interface IdempotencyDoc extends IdempotencyRecord { _id: string; expiresAt: Date }

/** The model methods the store uses, so tests can pass a fake instead of a connected model. */
export interface IdempotencyCollection {
    create(doc: IdempotencyDoc): Promise<unknown>;
    findOne(filter: Record<string, unknown>): { lean(): Promise<IdempotencyDoc | null> };
    replaceOne(filter: Record<string, unknown>, doc: Omit<IdempotencyDoc, '_id'>, options: { upsert: boolean }): Promise<unknown>;
    deleteOne(filter: Record<string, unknown>): Promise<unknown>;
}

export function buildIdempotencyModel(mongoose: typeof import('mongoose')): mongoose.Model<any> {
    if (mongoose.models.IdempotencyKey) return mongoose.models.IdempotencyKey;

    const schema = new mongoose.Schema({
        _id: { type: String, required: true },
        state: { type: String, enum: ['in_progress', 'done'], required: true },
        fingerprint: { type: String, required: true },
        result: { type: mongoose.Schema.Types.Mixed, default: undefined },
        createdAt: { type: Number, required: true },
        // TTL index: Mongo deletes the document once `expiresAt` has passed.
        expiresAt: { type: Date, required: true, expires: 0 },
    }, { versionKey: false, minimize: false, collection: 'idempotency_keys' });

    return mongoose.model('IdempotencyKey', schema);
}

export function createMongoIdempotencyStore(collection: IdempotencyCollection, now: () => number = Date.now): IdempotencyStore {
    const expiry = (ttlMs: number) => new Date(now() + ttlMs);

    return {
        async claim(key, record, ttlMs) {
            try {
                await collection.create({ _id: key, ...record, expiresAt: expiry(ttlMs) });
                return true;
            } catch (error) {
                if ((error as { code?: number }).code === 11000) return false; // duplicate key: someone else holds it
                throw error;
            }
        },
        async get(key) {
            const doc = await collection.findOne({ _id: key, expiresAt: { $gt: new Date(now()) } }).lean();
            return doc ? { state: doc.state, fingerprint: doc.fingerprint, result: doc.result, createdAt: doc.createdAt } : undefined;
        },
        async set(key, record, ttlMs) {
            await collection.replaceOne({ _id: key }, { ...record, expiresAt: expiry(ttlMs) }, { upsert: true });
        },
        async delete(key) {
            await collection.deleteOne({ _id: key });
        },
    };
}
