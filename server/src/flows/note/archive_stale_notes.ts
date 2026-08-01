/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  NOTE/ARCHIVE_STALE_NOTES.TS                                 — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  No http trigger — invoked by src/triggers/interval.ts.                   ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • resolveStaleCutoff    turn the env config into a cutoff date        ║
 * ║    • archiveStaleNotes     bulk-archive everything older than the cutoff ║
 * ║                                                                          ║
 * ║  A flow with no `triggers` export is still registered and executable by  ║
 * ║  name — this is how background work reuses the same action pipeline.     ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { logger } from '@actions/lib/logger';
import type { Models } from '@type/common';

export default [
    resolveStaleCutoff,
    archiveStaleNotes,
];

const DEFAULT_STALE_DAYS = 90;

async function resolveStaleCutoff(data: { staleDays?: number }) {
    const staleDays = data.staleDays ?? DEFAULT_STALE_DAYS;
    const cutoff = new Date(Date.now() - staleDays * 24 * 60 * 60 * 1000).toISOString();

    return { ...data, cutoff };
}

async function archiveStaleNotes(data: { cutoff: string }, unsafe: { models: Models }) {
    const result = await unsafe.models.Note.updateMany(
        { archived: false, updatedAt: { $lt: new Date(data.cutoff) } },
        { $set: { archived: true } },
    );

    if (result.modifiedCount > 0) {
        logger.info('archived stale notes', { count: result.modifiedCount, cutoff: data.cutoff });
    }

    return { ...data, archivedCount: result.modifiedCount };
}
