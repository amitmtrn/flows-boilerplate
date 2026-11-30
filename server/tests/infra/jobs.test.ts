import { createMemoryJobs } from '@infra/jobs';
import { buildIdempotencyModel, createMongoIdempotencyStore } from '@infra/idempotency';
import { clock } from '@infra/clock';
import mongoose from 'mongoose';

function build() {
    let now = 1000;
    let n = 0;
    const jobs = createMemoryJobs({ now: () => now, uuid: () => `job-${++n}` });
    return { jobs, advance: (ms: number) => { now += ms; } };
}

describe('in-memory jobs port', () => {
    it('creates a queued job and tells the queue listeners', async () => {
        const { jobs } = build();
        const queued = jest.fn();
        const off = jobs.onQueued(queued);

        const job = await jobs.create({ type: 't', accountId: 'acc', payload: { a: 1 } });
        expect(job).toMatchObject({ id: 'job-1', status: 'queued', progress: 0, events: [], payload: { a: 1 } });
        expect(queued).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));

        off();
        await jobs.create({ type: 't', accountId: 'acc' });
        expect(queued).toHaveBeenCalledTimes(1);
    });

    it('appends one numbered event per update and clamps progress', async () => {
        const { jobs } = build();
        const { id } = await jobs.create({ type: 't', accountId: 'acc' });

        await jobs.update(id, { status: 'running', progress: 150 });
        const done = await jobs.update(id, { status: 'done', progress: 100, result: { ok: true } });

        expect(done!.events).toEqual([
            { id: 1, type: 'progress', data: { status: 'running', progress: 100 } },
            { id: 2, type: 'done', data: { status: 'done', progress: 100, result: { ok: true } } },
        ]);
    });

    it('ignores updates after a terminal status and returns null for an unknown job', async () => {
        const { jobs } = build();
        const { id } = await jobs.create({ type: 't', accountId: 'acc' });
        await jobs.update(id, { status: 'failed', error: 'nope' });

        const after = await jobs.update(id, { status: 'done' });
        expect(after).toMatchObject({ status: 'failed', error: 'nope' });
        expect(after!.events).toHaveLength(1);
        expect(await jobs.update('missing', { progress: 1 })).toBeNull();
        expect(await jobs.get('missing')).toBeNull();
    });

    it('hands out copies: a caller cannot change the stored job', async () => {
        const { jobs } = build();
        const job = await jobs.create({ type: 't', accountId: 'acc' });
        job.status = 'done';
        job.events.push({ id: 9, type: 'done', data: { status: 'done', progress: 100 } });
        expect(await jobs.get(job.id)).toMatchObject({ status: 'queued', events: [] });
    });

    it('subscribe replays the events after afterEventId, then delivers live ones until unsubscribed', async () => {
        const { jobs } = build();
        const { id } = await jobs.create({ type: 't', accountId: 'acc' });
        await jobs.update(id, { progress: 10 });
        await jobs.update(id, { progress: 20 });

        const seen: number[] = [];
        const off = jobs.subscribe(id, (event) => seen.push(event.id), { afterEventId: 1 });
        expect(seen).toEqual([2]);

        await jobs.update(id, { progress: 30 });
        off();
        await jobs.update(id, { progress: 40 });
        expect(seen).toEqual([2, 3]);
    });

    it('a throwing subscriber does not break the update or the other subscribers', async () => {
        const { jobs } = build();
        const { id } = await jobs.create({ type: 't', accountId: 'acc' });
        const good = jest.fn();
        jobs.subscribe(id, () => { throw new Error('boom'); });
        jobs.subscribe(id, good);

        await expect(jobs.update(id, { progress: 5 })).resolves.toMatchObject({ progress: 5 });
        expect(good).toHaveBeenCalledTimes(1);
    });

    it('findActive returns the newest queued or running job of that type, account and payload match', async () => {
        const { jobs } = build();
        const first = await jobs.create({ type: 'booking.confirm', accountId: 'acc', payload: { bookingId: 'b1', extra: 1 } });
        await jobs.create({ type: 'booking.confirm', accountId: 'acc', payload: { bookingId: 'b2' } });
        await jobs.create({ type: 'booking.confirm', accountId: 'other', payload: { bookingId: 'b1' } });
        await jobs.create({ type: 'other.type', accountId: 'acc', payload: { bookingId: 'b1' } });

        expect((await jobs.findActive('booking.confirm', 'acc', { bookingId: 'b1' }))!.id).toBe(first.id);
        await jobs.update(first.id, { status: 'running', progress: 10 });
        expect((await jobs.findActive('booking.confirm', 'acc', { bookingId: 'b1' }))!.id).toBe(first.id);

        // Without a match: the newest active job of the type and account.
        expect((await jobs.findActive('booking.confirm', 'acc'))!.payload).toEqual({ bookingId: 'b2' });
        expect(await jobs.findActive('booking.confirm', 'acc', { bookingId: 'nope' })).toBeNull();
        expect(await jobs.findActive('booking.confirm', 'nobody', { bookingId: 'b1' })).toBeNull();
    });

    it('findActive ignores jobs that ended (done or failed), and hands out a copy', async () => {
        const { jobs } = build();
        const done = await jobs.create({ type: 't', accountId: 'acc', payload: { k: 1 } });
        const failed = await jobs.create({ type: 't', accountId: 'acc', payload: { k: 1 } });
        await jobs.update(done.id, { status: 'done' });
        await jobs.update(failed.id, { status: 'failed', error: 'x' });
        expect(await jobs.findActive('t', 'acc', { k: 1 })).toBeNull();

        const live = await jobs.create({ type: 't', accountId: 'acc', payload: { k: 1 } });
        const found = (await jobs.findActive('t', 'acc', { k: 1 }))!;
        found.status = 'done';
        expect((await jobs.findActive('t', 'acc', { k: 1 }))!.id).toBe(live.id);
    });

    it('subscribing to an unknown job is a no-op', () => {
        const { jobs } = build();
        expect(() => jobs.subscribe('missing', jest.fn())()).not.toThrow();
    });

    it('forgets finished jobs an hour after they ended, keeps running ones', async () => {
        const { jobs, advance } = build();
        const finished = await jobs.create({ type: 't', accountId: 'acc' });
        const running = await jobs.create({ type: 't', accountId: 'acc' });
        await jobs.update(finished.id, { status: 'done' });
        await jobs.update(running.id, { status: 'running' });

        advance(61 * 60 * 1000);
        await jobs.create({ type: 't', accountId: 'acc' });

        expect(await jobs.get(finished.id)).toBeNull();
        expect(await jobs.get(running.id)).not.toBeNull();
    });
});

describe('Mongo idempotency store', () => {
    function fakeCollection() {
        const docs = new Map<string, any>();
        return {
            docs,
            create: jest.fn(async (doc: any) => {
                if (docs.has(doc._id)) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
                docs.set(doc._id, doc);
            }),
            findOne: jest.fn((filter: any) => ({
                lean: async () => {
                    const doc = docs.get(filter._id);
                    return doc && doc.expiresAt > filter.expiresAt.$gt ? doc : null;
                },
            })),
            replaceOne: jest.fn(async (filter: any, doc: any) => { docs.set(filter._id, { _id: filter._id, ...doc }); }),
            deleteOne: jest.fn(async (filter: any) => { docs.delete(filter._id); }),
        };
    }
    const record = { state: 'in_progress' as const, fingerprint: 'f1', createdAt: 5 };

    it('claims a key once: the second claim loses on the duplicate key error', async () => {
        const collection = fakeCollection();
        const store = createMongoIdempotencyStore(collection, () => 1000);

        expect(await store.claim('k', record, 500)).toBe(true);
        expect(await store.claim('k', record, 500)).toBe(false);
        expect(collection.docs.get('k').expiresAt).toEqual(new Date(1500));
    });

    it('rethrows any other database error from claim', async () => {
        const collection = fakeCollection();
        collection.create.mockRejectedValueOnce(new Error('network'));
        await expect(createMongoIdempotencyStore(collection).claim('k', record, 500)).rejects.toThrow('network');
    });

    it('stores, reads back and deletes a result; an expired record reads as absent', async () => {
        const collection = fakeCollection();
        let now = 1000;
        const store = createMongoIdempotencyStore(collection, () => now);

        await store.claim('k', record, 500);
        await store.set('k', { ...record, state: 'done', result: { booking: { _id: 'b1' } } }, 500);
        expect(await store.get('k')).toEqual({ state: 'done', fingerprint: 'f1', result: { booking: { _id: 'b1' } }, createdAt: 5 });

        now = 2000;
        expect(await store.get('k')).toBeUndefined();

        await store.delete('k');
        expect(collection.docs.has('k')).toBe(false);
    });

    it('compiles a model with a TTL index on expiresAt, without a connection', () => {
        const model = buildIdempotencyModel(mongoose);
        expect(model.collection.collectionName).toBe('idempotency_keys');
        expect(model.schema.indexes()).toEqual(expect.arrayContaining([[{ expiresAt: 1 }, expect.objectContaining({ expireAfterSeconds: 0 })]]));
        expect(buildIdempotencyModel(mongoose)).toBe(model);
    });
});

describe('clock port timers', () => {
    it('every() fires repeatedly until cancelled; sleep() resolves', async () => {
        jest.useFakeTimers();
        const fn = jest.fn();
        const cancel = clock.every(100, fn);
        jest.advanceTimersByTime(250);
        expect(fn).toHaveBeenCalledTimes(2);
        cancel();
        jest.advanceTimersByTime(500);
        expect(fn).toHaveBeenCalledTimes(2);

        const slept = clock.sleep(50);
        jest.advanceTimersByTime(50);
        await expect(slept).resolves.toBeUndefined();
        jest.useRealTimers();
    });
});
