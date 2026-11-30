import { loadOwnedJob } from '@actions/job/loadOwnedJob';

const job = { id: 'j1', accountId: 'acc-1', status: 'running' };
const unsafe = (found: unknown) => ({ jobs: { get: jest.fn().mockResolvedValue(found) } }) as any;

describe('loadOwnedJob', () => {
    it('puts the job of the signed-in account on data.job', async () => {
        const ports = unsafe(job);
        const out = await loadOwnedJob({ params: { id: 'j1' }, account: { _id: 'acc-1' } }, ports);
        expect(out.job).toBe(job);
        expect(ports.jobs.get).toHaveBeenCalledWith('j1');
    });

    it('answers 404 for an unknown job, for a job of another account and without an account', async () => {
        await expect(loadOwnedJob({ params: { id: 'j1' }, account: { _id: 'acc-1' } }, unsafe(null))).rejects.toMatchObject({ status: 404 });
        await expect(loadOwnedJob({ params: { id: 'j1' }, account: { _id: 'acc-2' } }, unsafe(job))).rejects.toMatchObject({ status: 404 });
        await expect(loadOwnedJob({ params: { id: 'j1' } }, unsafe(job))).rejects.toMatchObject({ status: 404 });
    });

    it('answers 400 without an id, before touching the port', async () => {
        const ports = unsafe(job);
        await expect(loadOwnedJob({ account: { _id: 'acc-1' } }, ports)).rejects.toMatchObject({ status: 400 });
        expect(ports.jobs.get).not.toHaveBeenCalled();
    });
});
