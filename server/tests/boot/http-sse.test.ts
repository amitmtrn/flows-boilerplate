/**
 * The booking example over REAL HTTP: the real `@codeinkit/http-trigger` 2.x and the real flow
 * files (registered from the folder, as index.ts does), on a loopback port, with fake ports.
 * No database, nothing leaves the machine.
 *
 * This is what proves the http-trigger upgrade: routes from `triggers`, HttpError bodies, CORS
 * for the new headers, and above all `httpSent` (the SSE flow writes the response itself).
 */
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Flows } from '@codeinkit/flows';
import HttpTrigger from '@codeinkit/http-trigger';
import { startJobWorker } from '../../src/triggers/jobs';
import { ACCOUNT_ID, BOOKING_ID, asModels, fakeAccountDoc, fakeBookingDoc, fakeBookingModel, fakePorts, oid } from '../support/fakes';

const FLOWS_DIR = path.join(__dirname, '..', '..', 'src', 'flows');
const AUTH = { Authorization: 'Bearer t', 'Content-Type': 'application/json' };

let http: HttpTrigger;
let base: string;
let ports: ReturnType<typeof fakePorts>;
let saved: Record<string, unknown>[];

beforeAll(async () => {
    const model = fakeBookingModel();
    saved = model.saved;
    model.Booking.findOne.mockResolvedValue(fakeBookingDoc());
    model.Booking.findOneAndUpdate.mockResolvedValue(fakeBookingDoc({ status: 'confirmed' }));
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(fakeAccountDoc({ _id: oid(ACCOUNT_ID) })) };
    ports = fakePorts({ models: asModels({ Account, Note: {}, Booking: model.Booking }) });

    const flows = new Flows({ ports });
    await flows.registerFolder(FLOWS_DIR);
    flows.register('not-found', [function notFound() {
        return { status: 404, response: { result: 'Not Found', success: false } };
    }]);
    startJobWorker(flows, ports);

    http = new HttpTrigger(flows, {}, {
        cors: { origin: ['http://localhost:8080'], allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Flow-Trace', 'Last-Event-ID'], credentials: true },
    });
    await http.registerFolder(FLOWS_DIR);
    const server = http.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterAll(() => http.close());

const post = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/${url}`, { method: 'POST', headers: { ...AUTH, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

describe('booking example over HTTP (http-trigger 2.x)', () => {
    it('registers the new routes from the flow files', () => {
        const routes = http.routes().map((r) => `${r.method} ${r.pattern}`);
        expect(routes).toEqual(expect.arrayContaining([
            'POST /api/bookings', 'GET /api/bookings', 'POST /api/bookings/:id/confirm', 'GET /api/jobs/:id', 'GET /api/jobs/:id/events', 'POST /api/notes',
        ]));
    });

    it('POST /api/bookings: 201, replayed for the same Idempotency-Key, 422 JSON for another body', async () => {
        const body = { date: '2030-01-15', guests: 2 };
        const before = saved.length;

        const first = await post('bookings', body, { 'Idempotency-Key': 'http-key-1' });
        const replay = await post('bookings', body, { 'Idempotency-Key': 'http-key-1' });
        const conflict = await post('bookings', { ...body, guests: 3 }, { 'Idempotency-Key': 'http-key-1' });

        expect(first.status).toBe(201);
        const created = await first.json();
        expect(created).toMatchObject({ success: true, result: { date: '2030-01-15', guests: 2, status: 'held' } });
        expect(replay.status).toBe(201);
        expect(await replay.json()).toEqual(created);
        expect(saved.length).toBe(before + 1);

        expect(conflict.status).toBe(422);
        expect(await conflict.json()).toMatchObject({ success: false, code: 'EIDEMPOTENCY_CONFLICT' });
    });

    it('answers 400 with the validation message, 401 without a token, 404 for an unknown route', async () => {
        const invalid = await post('bookings', { date: 'tomorrow', guests: 2 });
        expect(invalid.status).toBe(400);
        expect(await invalid.json()).toMatch(/date must be YYYY-MM-DD/);

        const anonymous = await fetch(`${base}/bookings`);
        expect(anonymous.status).toBe(401);

        const missing = await post('nowhere', {});
        expect(missing.status).toBe(404);
    });

    it('allows the UI-flow headers in the CORS preflight', async () => {
        const res = await fetch(`${base}/bookings`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:8080', 'Access-Control-Request-Headers': 'idempotency-key,x-flow-trace' } });
        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:8080');
        expect(res.headers.get('access-control-allow-headers')).toMatch(/Idempotency-Key.*X-Flow-Trace.*Last-Event-ID/);
    });

    it('confirm → 202 { jobId } → the SSE stream delivers progress and done, then ends; polling agrees', async () => {
        const accepted = await post(`bookings/${BOOKING_ID}/confirm`);
        expect(accepted.status).toBe(202);
        const { result: { jobId } } = await accepted.json();

        const stream = await fetch(`${base}/jobs/${jobId}/events`, { headers: { ...AUTH, Accept: 'text/event-stream' } });
        expect(stream.status).toBe(200);
        expect(stream.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
        expect(stream.headers.get('cache-control')).toContain('no-cache');

        // The body ends by itself once the job is done: `httpSent` left the response to the flow.
        const text = await stream.text();
        expect(text.startsWith(': connected\n\n')).toBe(true);
        const ids = [...text.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));
        expect(ids).toEqual(ids.map((_, i) => i + 1));
        expect(text).toContain('event: progress\n');
        expect(text).toMatch(new RegExp(`event: done\\ndata: \\{"status":"done","progress":100,"result":\\{"bookingId":"${BOOKING_ID}"\\}\\}\\n\\n$`));

        // A reconnect that already saw event 2 only gets the rest.
        const resumed = await fetch(`${base}/jobs/${jobId}/events`, { headers: { ...AUTH, 'Last-Event-ID': '2' } });
        const tail = await resumed.text();
        expect(tail).not.toMatch(/^id: [12]$/m);
        expect(tail).toContain(`id: ${ids.length}\nevent: done`);

        const polled = await fetch(`${base}/jobs/${jobId}`, { headers: AUTH });
        expect(await polled.json()).toMatchObject({ success: true, result: { id: jobId, status: 'done', progress: 100, lastEventId: ids.length } });
    });

    it('answers a normal JSON 404, not a stream, for a job that does not exist', async () => {
        const res = await fetch(`${base}/jobs/missing/events`, { headers: AUTH });
        expect(res.status).toBe(404);
        expect(res.headers.get('content-type')).toBe('application/json');
        expect(await res.json()).toBe('job not found');
    });
});
