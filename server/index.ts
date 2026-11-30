/**
 * Application entry point.
 *
 * Boot sequence:
 *   1. `bootPorts()` connects Mongo and builds the ports (log, clock, ids, config, firebase,
 *      db, models, idempotency). Ports are the only way actions reach I/O.
 *   2. `new Flows({ ports })` — the framework deep-freezes the ports and gives each execution
 *      a fresh `unsafe.state`. Hooks attach timing/logging.
 *   3. `registerFolder(src/flows)` — every *.ts under src/flows becomes a flow named after its
 *      path (`note/create_note`).
 *   4. Start background triggers (the interval sweep).
 *   5. Register HTTP routes and listen. http-trigger prefixes every route with /api/ and falls
 *      back to index.html for unmatched GETs, so the SPA and the API share one origin. The folder
 *      it serves is the built SPA (`spa/`, copied next to the compiled server by the root
 *      `npm run build`) when there is one, and the committed placeholder (`static/`) otherwise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Flows, SupportedHooks } from '@codeinkit/flows';
import HttpTrigger from '@codeinkit/http-trigger';
import { bootPorts } from '@infra/boot';
import { logger } from '@infra/logger';
import { disconnectMongo } from '@infra/mongo';
import { pickStaticRoot } from '@lib/staticRoot';
import { startArchiveSweep } from './src/triggers/interval';

(async () => {
    const ports = await bootPorts();
    const flows = new Flows({ ports });
    const actionStartTimes = new Map<string, number>();

    const actionKey = (data: any): string =>
        `${data.runId}:${data.i}:${data.actionFn?.name}`;

    flows.hook(SupportedHooks.EXCEPTION, (data: any) => {
        ports.log.error('flow action threw', {
            flowName: data.flowName,
            actionName: data.actionFn?.name,
            message: data.error?.message,
            status: (data.error as any)?.status,
            // Set by the client's server port: the runId of the UI flow that made the call.
            trace: data.input?.headers?.['x-flow-trace'],
        });
    });

    flows.hook(SupportedHooks.PRE_ACTION, (data: any) => {
        actionStartTimes.set(actionKey(data), ports.clock.now());
    });

    flows.hook(SupportedHooks.POST_ACTION, (data: any) => {
        const key = actionKey(data);
        const startedAt = actionStartTimes.get(key);
        if (startedAt === undefined) return;

        actionStartTimes.delete(key);
        ports.log.debug('action complete', {
            flowName: data.flowName,
            actionName: data.actionFn?.name,
            requestId: data.output?.requestId,
            durationMs: ports.clock.now() - startedAt,
        });
    });

    // Fires for every attempt made by a higher-order action (retry, timeout, fallback, ...).
    flows.hook(SupportedHooks.ACTION_ATTEMPT, (data: any) => {
        ports.log.debug('action attempt', {
            flowName: data.flowName,
            wrapper: data.wrapper,
            attempt: data.attempt,
            outcome: data.outcome,
            durationMs: data.durationMs,
        });
    });

    const flowsDir = path.join(__dirname, 'src', 'flows');
    await flows.registerFolder(flowsDir);

    flows.register('not-found', [function notFound() {
        return { status: 404, response: { result: 'Not Found', success: false } };
    }]);

    startArchiveSweep(flows, ports);

    const corsOptions = {
        origin: ports.config.corsOrigins(),
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
            'Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'Locale',
            // UI flows: idempotent writes and run tracing (see client/src/infra/serverPort.ts).
            'Idempotency-Key', 'X-Flow-Trace',
        ],
        credentials: true,
        maxAge: 86400,
    };

    // The unsafe passed to HttpTrigger MUST be `{}`. HttpTrigger runs every request as
    // `flows.execute(name, data, { ...unsafe, req, res })`, and Flows v4 throws
    // `unsafe key "x" collides with a port` when that scope contains a port key. Ports belong
    // only on `new Flows({ ports })`.
    // http-trigger 2.x takes an options object (the positional 1.x form is deprecated).
    // `spa/` exists only in a root `npm run build` (dist/spa); `static/` is the tracked placeholder,
    // which no build writes to. In dev (`__dirname` = server/) there is no spa/, so the placeholder shows.
    const staticPath = pickStaticRoot(
        [path.join(__dirname, 'spa'), path.join(__dirname, 'static')],
        (dir) => fs.existsSync(path.join(dir, 'index.html')),
    );
    const httpTrigger = new HttpTrigger(flows, {}, { cors: corsOptions, staticPath });
    await httpTrigger.registerFolder(flowsDir);

    const port = ports.config.port();
    httpTrigger.listen(port);
    ports.log.info(`listening on :${port}`, { corsOrigins: corsOptions.origin, staticPath });

    const shutdown = (signal: string) => {
        ports.log.info(`${signal} received, shutting down`);
        disconnectMongo().catch(() => undefined).finally(() => process.exit(0));
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
})().catch((error) => {
    logger.error('failed to start', { message: (error as Error).message, stack: (error as Error).stack });
    process.exit(1);
});
