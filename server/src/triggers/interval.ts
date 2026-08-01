/**
 * Interval triggers — background work that is not driven by an HTTP request.
 *
 * A trigger does as little as possible: it decides WHEN to run and hands off to a flow. All the
 * actual work lives in `src/flows/note/archive_stale_notes.ts`, so the same pipeline can be run
 * from a script or an endpoint without duplication.
 *
 * Two invariants every interval trigger here follows:
 *   • opt-in via an env flag, so a fresh checkout never mutates data unexpectedly;
 *   • a re-entrancy guard, so a slow pass never overlaps with the next tick.
 *
 * For multi-instance deployments, add a database-backed lock (an atomic findOneAndUpdate on a
 * settings document) so only one instance runs the sweep per window.
 */
import { randomUUID } from 'node:crypto';
import type { Flows } from '@codeinkit/flows';
import { logger } from '@actions/lib/logger';
import type { UnsafeContext } from '@type/common';

const DEFAULT_INTERVAL_MS = 60 * 60 * 1000;

let isSweeping = false;

export function startArchiveSweep(flows: Flows, unsafe: UnsafeContext) {
    if (process.env.RUN_ARCHIVE_SWEEP !== 'true') {
        logger.info('archive sweep disabled (set RUN_ARCHIVE_SWEEP=true to enable)');
        return;
    }

    const intervalMs = Number(process.env.ARCHIVE_SWEEP_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
    logger.info('archive sweep enabled', { intervalMs });

    setInterval(async () => {
        if (isSweeping) return;
        isSweeping = true;

        try {
            await flows.execute('note/archive_stale_notes', { requestId: randomUUID() } as any, unsafe);
        } catch (error) {
            logger.error('archive sweep failed', { message: (error as Error).message });
        } finally {
            isSweeping = false;
        }
    }, intervalMs);
}
