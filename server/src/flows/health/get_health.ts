/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  HEALTH/GET_HEALTH.TS                                        — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  GET /api/health  (no auth)                                              ║
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • collectHealth        read uptime + mongo connection state           ║
 * ║    • formatHealth         shape the response envelope                    ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import { isFirebaseConfigured } from '@actions/config/firebase';
import type { UnsafeContext } from '@type/common';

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

async function collectHealth(data: {}, unsafe: UnsafeContext) {
    const readyState = unsafe.module?.mongoose?.connection?.readyState ?? 0;

    return {
        ...data,
        health: {
            status: readyState === 1 ? 'ok' : 'degraded',
            db: READY_STATES[readyState] ?? 'unknown',
            firebase: isFirebaseConfigured() ? 'configured' : 'not-configured',
            uptimeSeconds: Math.round(process.uptime()),
        },
    };
}

function formatHealth(data: { health: Record<string, unknown> }) {
    return {
        status: data.health.status === 'ok' ? 200 : 503,
        response: { result: data.health, success: data.health.status === 'ok' },
    };
}
