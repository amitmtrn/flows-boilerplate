/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  HEALTH/GET_HEALTH.TS                                        — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/health  (no auth)                                              ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • collectHealth        read uptime + mongo connection state (ports)   ║
 * ║    • formatHealth         shape the response envelope                    ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import type { Unsafe } from '@infra/unsafe';

export const triggers = [{ type: 'http', method: 'GET', path: 'health' }];
export default [
    collectHealth,
    formatHealth,
];

const READY_STATES: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
};

async function collectHealth(data: {}, unsafe: Pick<Unsafe, 'db' | 'config' | 'clock'>) {
    const readyState = unsafe.db.readyState();

    return {
        ...data,
        health: {
            status: readyState === 1 ? 'ok' : 'degraded',
            db: READY_STATES[readyState] ?? 'unknown',
            firebase: unsafe.config.firebaseConfigured() ? 'configured' : 'not-configured',
            uptimeSeconds: unsafe.clock.uptimeSeconds(),
        },
    };
}

function formatHealth(data: { health: Record<string, unknown> }) {
    return {
        status: data.health.status === 'ok' ? 200 : 503,
        response: { result: data.health, success: data.health.status === 'ok' },
    };
}
