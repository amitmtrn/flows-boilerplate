/**
 * Runtime configuration. The ONLY module that reads `process.env` for config
 * (the logger and the Firebase credential loader read their own settings).
 */
const DEFAULT_PORT = 3000;
const DEFAULT_INTERVAL_MS = 60 * 60 * 1000;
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
