/**
 * Runtime configuration. The ONLY module that reads `process.env` for config
 * (the logger and the Firebase credential loader read their own settings).
 */
const DEFAULT_PORT = 3000;
const DEFAULT_INTERVAL_MS = 60 * 60 * 1000;
const DEFAULT_SSE_HEARTBEAT_MS = 20 * 1000;
const DEFAULT_CORS_ORIGINS = [
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'https://localhost',
    'capacitor://localhost',
];

export function corsOrigins(): string[] {
    const configured = process.env.CORS_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean);
    return configured?.length ? configured : [...DEFAULT_CORS_ORIGINS];
}

export function port(): number {
    return Number(process.env.PORT) || DEFAULT_PORT;
}

export function archiveSweep(): { enabled: boolean; intervalMs: number } {
    return {
        enabled: process.env.RUN_ARCHIVE_SWEEP === 'true',
        intervalMs: Number(process.env.ARCHIVE_SWEEP_INTERVAL_MS) || DEFAULT_INTERVAL_MS,
    };
}

/**
 * Interval of the SSE heartbeat comment. Heroku closes a connection that is silent for 55 s,
 * so stay well under it.
 */
export function sseHeartbeatMs(): number {
    return Number(process.env.SSE_HEARTBEAT_MS) || DEFAULT_SSE_HEARTBEAT_MS;
}

/** Shape of the demo "confirm booking" job: how many progress steps, and how long each takes. */
export function confirmJob(): { steps: number; stepMs: number } {
    return {
        steps: Number(process.env.CONFIRM_JOB_STEPS) || 4,
        stepMs: Number(process.env.CONFIRM_JOB_STEP_MS) || 700,
    };
}
