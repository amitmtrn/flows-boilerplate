/**
 * Application entry point.
 *
 * Boot sequence:
 *   1. Create the Flows registry and attach timing/logging hooks.
 *   2. `registerFolder(src/flows)` — every *.ts under src/flows becomes a flow named after its
 *      path (`note/create_note`). Anything whose name contains "init" is CONCATENATED into a
 *      single `init` flow, which is how src/flows/models/<Name>/init.ts registers models.
 *   3. `execute('init')` — connects Mongo, fills `unsafe.module` / `unsafe.services`, and
 *      registers every model onto `unsafe.models`.
 *   4. Start background interval triggers.
 *   5. Register HTTP routes and listen. http-trigger prefixes every route with /api/ and falls
 *      back to static/index.html for unmatched GETs, so the SPA and the API share one origin.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Flows, SupportedHooks } from '@codeinkit/flows';
import HttpTrigger from '@codeinkit/http-trigger';
import { logger } from '@actions/lib/logger';
import { startArchiveSweep } from './src/triggers/interval';
import type { UnsafeContext } from '@type/common';

const DEFAULT_PORT = 3000;
const DEFAULT_CORS_ORIGINS = [
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'https://localhost',
    'capacitor://localhost',
];

const flows = new Flows();
const actionStartTimes = new Map<string, number>();

function actionKey(data: any): string {
    return `${data.actionFn?.name}:${data.input?.requestId ?? data.output?.requestId}`;
}

flows.hook(SupportedHooks.EXCEPTION, (data: any) => {
    logger.error('flow action threw', {
        flowName: data.flowName,
        actionName: data.actionFn?.name,
        message: data.error?.message,
        status: (data.error as any)?.status,
    });
});

flows.hook(SupportedHooks.PRE_ACTION, (data: any) => {
    actionStartTimes.set(actionKey(data), Date.now());
});

flows.hook(SupportedHooks.POST_ACTION, (data: any) => {
    const key = actionKey(data);
    const startedAt = actionStartTimes.get(key);
    if (startedAt === undefined) return;

    actionStartTimes.delete(key);
    logger.debug('action complete', {
        flowName: data.flowName,
        actionName: data.actionFn?.name,
        requestId: data.output?.requestId,
        durationMs: Date.now() - startedAt,
    });
});

function getCorsOrigins(): string[] {
    const configured = process.env.CORS_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean);
    return configured?.length ? configured : DEFAULT_CORS_ORIGINS;
}

(async () => {
    const flowsDir = path.join(__dirname, 'src', 'flows');
    await flows.registerFolder(flowsDir);

    const unsafe = {} as UnsafeContext;
    await flows.execute('init', { requestId: randomUUID() } as any, unsafe);

    flows.register('not-found', [function notFound() {
        return { status: 404, response: { result: 'Not Found', success: false } };
    }]);

    startArchiveSweep(flows, unsafe);

    const corsOptions = {
        origin: getCorsOrigins(),
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'Locale'],
        credentials: true,
        maxAge: 86400,
    };

    const httpTrigger = new HttpTrigger(flows, unsafe, corsOptions, path.join(__dirname, 'static'));
    await httpTrigger.registerFolder(flowsDir);

    const port = Number(process.env.PORT) || DEFAULT_PORT;
    httpTrigger.listen(port);
    logger.info(`listening on :${port}`, { corsOrigins: corsOptions.origin });

    const shutdown = (signal: string) => {
        logger.info(`${signal} received, shutting down`);
        process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
})().catch((error) => {
    logger.error('failed to start', { message: (error as Error).message, stack: (error as Error).stack });
    process.exit(1);
});
