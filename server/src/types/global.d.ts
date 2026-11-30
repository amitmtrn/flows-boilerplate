declare namespace NodeJS {
    interface ProcessEnv {
        PORT?: string;
        NODE_ENV?: 'local' | 'development' | 'production' | string;
        LOG_LEVEL?: string;
        CORS_ORIGINS?: string;

        MONGODB_URI?: string;

        FIREBASE_PROJECT_ID?: string;
        FIREBASE_CLIENT_EMAIL?: string;
        FIREBASE_PRIVATE_KEY?: string;
        GOOGLE_APPLICATION_CREDENTIALS?: string;

        RUN_ARCHIVE_SWEEP?: string;
        ARCHIVE_SWEEP_INTERVAL_MS?: string;

        SSE_HEARTBEAT_MS?: string;
        CONFIRM_JOB_STEPS?: string;
        CONFIRM_JOB_STEP_MS?: string;
    }
}
