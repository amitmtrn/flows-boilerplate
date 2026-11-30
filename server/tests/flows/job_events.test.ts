/**
 * jobs/job_events (SSE through http-trigger's `httpSent`) and jobs/get_job (polling),
 * with a fake response, the in-memory jobs port and a manual clock.
 */
import { Flows } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import getJob, { output as jobOutput } from '../../src/flows/jobs/get_job';
import jobEvents, { triggers } from '../../src/flows/jobs/job_events';
import { ACCOUNT_ID, fakePorts, fakeRes, flush } from '../support/fakes';

const AUTH = { authorization: 'Bearer t' };

async function build(owner = ACCOUNT_ID) {
    const ports = fakePorts();
    const flows = new Flows({ ports });
    flows.register('jobs/job_events', jobEvents as Action[]);
    flows.register('jobs/get_job', getJob as Action[]);
    const job = await ports.jobs.create({ type: 'booking.confirm', accountId: owner, payload: { bookingId: 'b1' } });

    const open = (headers: Record<string, string> = {}, query: Record<string, string> = {}) => {
        const res = fakeRes();
        const done = flows.execute('jobs/job_events', { params: { id: job.id }, query, headers: { ...AUTH, ...headers } }, { res }) as Promise<any>;
        return { res, done };
    };
    return { ports, flows, job, open };
}

describe('jobs/job_events (SSE)', () => {
    it('declares GET /api/jobs/:id/events', () => {
        expect(triggers).toEqual([{ type: 'http', method: 'GET', path: 'jobs/:id/events' }]);
    });

    it('sends the SSE headers and a first byte at once, before any job event', async () => {
        const { open } = await build();
        const { res } = open();
        await flush();

        expect(res.status).toBe(200);
        expect(res.headers['Content-Type']).toBe('text/event-stream; charset=utf-8');
        expect(res.headers['Cache-Control']).toContain('no-cache');
        expect(res.headers['X-Accel-Buffering']).toBe('no');
        expect(res.chunks).toEqual([': connected\n\n']);
        expect(res.ended).toBe(false);
        res.emit('close');
    });

    it('streams every event with an id, then closes on done and resolves with httpSent', async () => {
        const { open, ports, job } = await build();
        const { res, done } = open();
        await flush();

        await ports.jobs.update(job.id, { status: 'running', progress: 0 });
        await ports.jobs.update(job.id, { progress: 50 });
        expect(res.ended).toBe(false);
        await ports.jobs.update(job.id, { status: 'done', progress: 100, result: { bookingId: 'b1' } });

        expect(res.chunks.slice(1)).toEqual([
            'id: 1\nevent: progress\ndata: {"status":"running","progress":0}\n\n',
            'id: 2\nevent: progress\ndata: {"status":"running","progress":50}\n\n',
            'id: 3\nevent: done\ndata: {"status":"done","progress":100,"result":{"bookingId":"b1"}}\n\n',
        ]);
        expect(res.ended).toBe(true);
        await expect(done).resolves.toMatchObject({ httpSent: true });

        // Nothing is written after the stream has ended, and the heartbeat is stopped.
        const written = res.chunks.length;
        ports.clock.tick();
        expect(res.chunks).toHaveLength(written);
    });

    it('closes on failed', async () => {
        const { open, ports, job } = await build();
        const { res, done } = open();
        await flush();
        await ports.jobs.update(job.id, { status: 'failed', error: 'the job failed' });

        expect(res.text()).toContain('event: failed\ndata: {"status":"failed","progress":0,"error":"the job failed"}');
        expect(res.ended).toBe(true);
        await done;
    });

    it('replays only the events after Last-Event-ID, then continues live', async () => {
        const { open, ports, job } = await build();
        await ports.jobs.update(job.id, { status: 'running', progress: 10 });
        await ports.jobs.update(job.id, { progress: 40 });
        await ports.jobs.update(job.id, { progress: 70 });

        const { res } = open({ 'last-event-id': '1' });
        await flush();
        expect(res.text()).not.toContain('id: 1\n');
        expect(res.chunks.slice(1).map((c) => c.split('\n')[0])).toEqual(['id: 2', 'id: 3']);

        await ports.jobs.update(job.id, { status: 'done', progress: 100 });
        expect(res.chunks[res.chunks.length - 1]).toMatch(/^id: 4\nevent: done/);
        expect(res.ended).toBe(true);
    });

    it('replays a finished job from the start and closes; also accepts ?lastEventId=', async () => {
        const { open, ports, job } = await build();
        await ports.jobs.update(job.id, { progress: 50 });
        await ports.jobs.update(job.id, { status: 'done', progress: 100 });

        const all = open();
        await all.done;
        expect(all.res.chunks.slice(1).map((c) => c.split('\n')[0])).toEqual(['id: 1', 'id: 2']);
        expect(all.res.ended).toBe(true);

        const tail = open({}, { lastEventId: '1' });
        await tail.done;
        expect(tail.res.chunks.slice(1).map((c) => c.split('\n')[0])).toEqual(['id: 2']);
    });

    it('closes at once when the client has already seen the last event of a finished job', async () => {
        const { open, ports, job } = await build();
        await ports.jobs.update(job.id, { status: 'done', progress: 100 });

        const { res, done } = open({ 'last-event-id': '1' });
        await done;
        expect(res.chunks).toEqual([': connected\n\n']);
        expect(res.ended).toBe(true);
    });

    it('sends a heartbeat comment on every tick of the configured interval', async () => {
        const { open, ports } = await build();
        const { res } = open();
        await flush();

        expect(ports.clock.every).toHaveBeenCalledWith(20000, expect.any(Function));
        expect(ports.config.sseHeartbeatMs()).toBeLessThan(55000); // Heroku's idle window
        ports.clock.tick();
        ports.clock.tick();
        expect(res.chunks).toEqual([': connected\n\n', ': ping\n\n', ': ping\n\n']);
        res.emit('close');
    });

    it('stops the heartbeat and the subscription when the client disconnects', async () => {
        const { open, ports, job } = await build();
        const { res, done } = open();
        await flush();

        res.emit('close');
        await expect(done).resolves.toMatchObject({ httpSent: true });
        expect(ports.clock.activeTimers()).toBe(0);

        const written = res.chunks.length;
        await ports.jobs.update(job.id, { progress: 50 });
        ports.clock.tick();
        expect(res.chunks).toHaveLength(written);
    });

    it('answers 401 without a token and 404 for a job of another account, writing nothing', async () => {
        const mine = await build();
        const res = fakeRes();
        await expect(mine.flows.execute('jobs/job_events', { params: { id: mine.job.id }, headers: {} }, { res })).rejects.toMatchObject({ status: 401 });

        const theirs = await build('f'.repeat(24));
        const stream = theirs.open();
        await expect(stream.done).rejects.toMatchObject({ status: 404 });
        expect(stream.res.writeHead).not.toHaveBeenCalled();
        expect(res.writeHead).not.toHaveBeenCalled();
    });
});

describe('jobs/get_job (polling)', () => {
    it('returns the job in the shape of `output`, without its payload or owner', async () => {
        const { flows, ports, job } = await build();
        await ports.jobs.update(job.id, { status: 'running', progress: 30 });

        const out: any = await flows.execute('jobs/get_job', { params: { id: job.id }, headers: AUTH }, {});

        expect(jobOutput.safeParse(out.response.result).success).toBe(true);
        expect(out.response.result).toEqual({ id: job.id, type: 'booking.confirm', status: 'running', progress: 30, result: null, error: null, lastEventId: 1 });
    });

    it('answers 404 for an unknown job and for a job of another account, 401 without a token', async () => {
        const { flows, job } = await build('f'.repeat(24));
        await expect(flows.execute('jobs/get_job', { params: { id: job.id }, headers: AUTH }, {})).rejects.toMatchObject({ status: 404 });
        await expect(flows.execute('jobs/get_job', { params: { id: 'missing' }, headers: AUTH }, {})).rejects.toMatchObject({ status: 404 });
        await expect(flows.execute('jobs/get_job', { params: { id: job.id }, headers: {} }, {})).rejects.toMatchObject({ status: 401 });
    });
});
