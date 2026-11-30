/**
 * The notes API over REAL HTTP: the real `@codeinkit/http-trigger` 2.x and the real flow files
 * (registered from the folder, as index.ts does), on a loopback port, with fake ports.
 * No database, nothing leaves the machine.
 *
 * It proves what unit tests of a flow cannot: routes from `triggers`, HttpError bodies on the
 * wire (the JSON body with `code` the client reads), and CORS for the headers UI flows send.
 */
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Flows } from '@codeinkit/flows';
import HttpTrigger from '@codeinkit/http-trigger';
import { ACCOUNT_ID, asModels, fakeAccountDoc, fakeNoteModel, fakePorts, oid } from '../support/fakes';

const FLOWS_DIR = path.join(__dirname, '..', '..', 'src', 'flows');
const AUTH = { Authorization: 'Bearer t', 'Content-Type': 'application/json' };

let http: HttpTrigger;
let base: string;
let saved: Record<string, unknown>[];

beforeAll(async () => {
    const model = fakeNoteModel();
    saved = model.saved;
    const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(fakeAccountDoc({ _id: oid(ACCOUNT_ID) })) };
    const ports = fakePorts({ models: asModels({ Account, Note: model.Note }) });

    const flows = new Flows({ ports });
    await flows.registerFolder(FLOWS_DIR);
    flows.register('not-found', [function notFound() {
        return { status: 404, response: { result: 'Not Found', success: false } };
    }]);

    http = new HttpTrigger(flows, {}, {
        cors: { origin: ['http://localhost:8080'], allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Flow-Trace'], credentials: true },
    });
    await http.registerFolder(FLOWS_DIR);
    const server = http.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterAll(() => http.close());

const post = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/${url}`, { method: 'POST', headers: { ...AUTH, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

describe('notes API over HTTP (http-trigger 2.x)', () => {
    it('registers the routes from the flow files', () => {
        const routes = http.routes().map((r) => `${r.method} ${r.pattern}`);
        expect(routes).toEqual(expect.arrayContaining([
            'POST /api/notes', 'GET /api/notes', 'GET /api/notes/:id', 'PUT /api/notes/:id', 'DELETE /api/notes/:id', 'GET /api/account', 'GET /api/health',
        ]));
    });

    it('POST /api/notes: 201, replayed for the same Idempotency-Key, 422 JSON for another body', async () => {
        const body = { title: 'Groceries', tags: ['home'] };
        const before = saved.length;

        const first = await post('notes', body, { 'Idempotency-Key': 'http-key-1' });
        const replay = await post('notes', body, { 'Idempotency-Key': 'http-key-1' });
        const conflict = await post('notes', { ...body, title: 'Other' }, { 'Idempotency-Key': 'http-key-1' });

        expect(first.status).toBe(201);
        const created = await first.json();
        expect(created).toMatchObject({ success: true, result: { title: 'Groceries', body: '', tags: ['home'], archived: false } });
        expect(replay.status).toBe(201);
        expect(await replay.json()).toEqual(created);
        expect(saved.length).toBe(before + 1);

        expect(conflict.status).toBe(422);
        expect(await conflict.json()).toMatchObject({ success: false, code: 'EIDEMPOTENCY_CONFLICT' });
    });

    it('answers 400 with the validation message, 401 without a token, 404 for an unknown route', async () => {
        const invalid = await post('notes', { title: '' });
        expect(invalid.status).toBe(400);
        expect(await invalid.json()).toMatch(/title: is required/);

        const anonymous = await fetch(`${base}/notes`);
        expect(anonymous.status).toBe(401);

        // Header-only auth: a token in the URL is not a credential.
        const queryToken = await fetch(`${base}/notes?token=t`);
        expect(queryToken.status).toBe(401);
        const queryTokenAccount = await fetch(`${base}/account?token=t`);
        expect(queryTokenAccount.status).toBe(401);

        const missing = await post('nowhere', {});
        expect(missing.status).toBe(404);

        // An unmatched GET under /api is the not-found flow too (not the SPA fallback).
        const missingGet = await fetch(`${base}/nowhere`);
        expect(missingGet.status).toBe(404);
        expect(await missingGet.json()).toEqual({ result: 'Not Found', success: false });
    });

    it('allows the UI-flow headers in the CORS preflight', async () => {
        const res = await fetch(`${base}/notes`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:8080', 'Access-Control-Request-Headers': 'idempotency-key,x-flow-trace' } });
        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:8080');
        expect(res.headers.get('access-control-allow-headers')).toMatch(/Idempotency-Key.*X-Flow-Trace/);
    });
});
