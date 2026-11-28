/**
 * Interval triggers — background work that is not driven by an HTTP request.
 *
 * A trigger does as little as possible: it decides WHEN to run and hands off to a flow. All the
 * actual work lives in `src/flows/note/archive_stale_notes.ts`, so the same pipeline can be run
 * from a script or an endpoint without duplication.
 *
 * Two invariants every interval trigger here follows:
 *   • opt-in via an env flag (read by `ports.config`), so a fresh checkout never mutates data
 *     unexpectedly;
 *   • a re-entrancy guard, so a slow pass never overlaps with the next tick.
 *
 * For multi-instance deployments, add a database-backed lock (an atomic findOneAndUpdate on a
 * settings document) so only one instance runs the sweep per window.
 */
import type { Flows } from '@codeinkit/flows';
import type { Ports } from '@infra/unsafe';

export function startArchiveSweep(flows: Flows, ports: Readonly<Ports>) {
    const { enabled, intervalMs } = ports.config.archiveSweep();

    if (!enabled) {
        ports.log.info('archive sweep disabled (set RUN_ARCHIVE_SWEEP=true to enable)');
        return;
    }

    ports.log.info('archive sweep enabled', { intervalMs });

    let isSweeping = false;

    setInterval(async () => {
        if (isSweeping) return;
        isSweeping = true;

        try {
            // Scope is `{}`: ports live on the Flows instance, never in the per-execution scope.
            await flows.execute('note/archive_stale_notes', { requestId: ports.ids.uuid() } as any, {});
        } catch (error) {
            ports.log.error('archive sweep failed', { message: (error as Error).message });
        } finally {
            isSweeping = false;
        }
    }, intervalMs);
}
