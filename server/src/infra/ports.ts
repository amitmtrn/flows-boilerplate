/**
 * Builds the ports object. Pure construction: NO I/O happens here (the database is read lazily
 * through `db.readyState()`), so it is unit-testable without a database.
 */
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { logger } from './logger';
import { clock } from './clock';
import * as config from './config';
import { verifyFirebaseToken, isFirebaseConfigured } from './firebase';
import { buildModels } from './models';
import { buildIdempotencyModel, createMongoIdempotencyStore } from './idempotency';
import { createMemoryJobs } from './jobs';
import type { Ports } from './unsafe';

export function buildPorts(): Readonly<Ports> {
    return {
        log: {
            debug: (message, meta) => { logger.debug(message, meta); },
            info: (message, meta) => { logger.info(message, meta); },
            warn: (message, meta) => { logger.warn(message, meta); },
            error: (message, meta) => { logger.error(message, meta); },
        },
        clock: { ...clock },
        ids: { uuid: () => randomUUID() },
        config: {
            firebaseConfigured: isFirebaseConfigured,
            archiveSweep: config.archiveSweep,
            corsOrigins: config.corsOrigins,
            port: config.port,
            sseHeartbeatMs: config.sseHeartbeatMs,
            confirmJob: config.confirmJob,
        },
        firebase: { verifyIdToken: verifyFirebaseToken },
        db: { readyState: () => mongoose.connection.readyState },
        models: buildModels(mongoose),
        // The store `withIdempotency` reads from `unsafe.idempotency` (Mongo, TTL index).
        idempotency: createMongoIdempotencyStore(buildIdempotencyModel(mongoose) as any, clock.now),
        // In memory: single process only. See infra/jobs.ts for what a multi-dyno setup needs.
        jobs: createMemoryJobs({ now: clock.now, uuid: () => randomUUID() }),
    };
}
