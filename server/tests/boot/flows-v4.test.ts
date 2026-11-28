/**
 * Documents the @codeinkit/flows v4 behaviours this boilerplate depends on, using fake ports
 * and the real engine. No network, no database.
 */
import { Flows, SupportedHooks } from '@codeinkit/flows';
import type { Action } from '@codeinkit/flows';
import { getHoaMeta, innermostAction, withRetry, withTimeout } from '@codeinkit/flows-hoa';
import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import createNote from '../../src/flows/note/create_note';
import getNote from '../../src/flows/note/get_note';
import type { Ports } from '@infra/unsafe';
import { asModels, fakeAccountDoc, fakeClock, fakeLog, fakeNoteDoc, oid } from '../support/fakes';

const firebaseUser = { uid: 'u1', email: 'a@b.c', name: null, picture: null, emailVerified: true, signInProvider: null };

function fakePorts(overrides: Partial<Record<keyof Ports, unknown>> = {}) {
    return {
        log: fakeLog(),
        clock: { ...fakeClock(), sleep: jest.fn(async () => undefined) }, // sleep: lets withRetry skip its backoff
        ids: { uuid: jest.fn(() => 'id-1') },
        config: { port: jest.fn(() => 3000) },
        firebase: { verifyIdToken: jest.fn().mockResolvedValue(firebaseUser) },
        db: { readyState: jest.fn(() => 1) },
        models: { Account: {}, Note: {} },
        ...overrides,
    } as unknown as Ports;
}

describe('Flows v4 ports', () => {
    it('deep-freezes plain ports so actions cannot reassign them', () => {
        const ports = fakePorts();
        new Flows({ ports });

        expect(Object.isFrozen(ports)).toBe(true);
        expect(Object.isFrozen(ports.config)).toBe(true);
        expect(() => { (ports as any).log = null; }).toThrow(TypeError);
        expect(() => { (ports.models as any).Note = 1; }).toThrow(TypeError);
        expect(ports.log).toBeDefined();
    });

    it('gives each execute a fresh state object', async () => {
        const seen: object[] = [];
        const flows = new Flows({ ports: fakePorts() });
        flows.register('probe', [(data: any, unsafe: any) => {
            seen.push(unsafe.state);
            unsafe.state.touched = (unsafe.state.touched ?? 0) + 1;
            return { touched: unsafe.state.touched };
        }]);

        const a = await flows.execute('probe', {}, {});
        const b = await flows.execute('probe', {}, {});

        expect(seen[0]).not.toBe(seen[1]);
        expect(a).toMatchObject({ touched: 1 });
        expect(b).toMatchObject({ touched: 1 });
    });

    it('rejects a scope that contains a port key ("collides with a port")', async () => {
        const flows = new Flows({ ports: fakePorts() });
        flows.register('noop', [(d: any) => d]);

        await expect(flows.execute('noop', {}, { models: {} })).rejects.toThrow('collides with a port');
        await expect(flows.execute('noop', {}, { log: {} })).rejects.toThrow(/unsafe key "log" collides with a port/);
    });

    it('accepts {} and request-only scopes, which is why HttpTrigger gets {} in index.ts', async () => {
        const flows = new Flows({ ports: fakePorts() });
        const reqRes = { req: { url: '/x' }, res: {} };
        flows.register('noop', [(d: any, unsafe: any) => ({ ...d, hasReq: !!unsafe.req, hasLog: !!unsafe.log })]);

        await expect(flows.execute('noop', {}, {})).resolves.toMatchObject({ hasReq: false, hasLog: true });
        await expect(flows.execute('noop', {}, reqRes)).resolves.toMatchObject({ hasReq: true, hasLog: true });
    });
});

describe('higher-order actions on create_note', () => {
    it('wraps the token check as withRetry(withTimeout(verifyAuthToken))', () => {
        const step = (createNote as Action[])[2]!;
        expect(getHoaMeta(step)?.wrapper).toBe('withRetry');
        expect(getHoaMeta(getHoaMeta(step)!.inner[0])?.wrapper).toBe('withTimeout');
        expect(innermostAction(step)).toBe(verifyAuthToken);
    });

    it('reports ACTION_ATTEMPT events and retries when the firebase port is slower than the timeout', async () => {
        // Same wrapper shape as create_note, with millisecond values so the test is quick.
        const step = withRetry(withTimeout(verifyAuthToken as Action, { ms: 10 }), {
            maxAttempts: 2, idempotent: true, backoffMs: 1, retryOn: (e: any) => e?.code === 'ETIMEOUT',
        });
        const verifyIdToken = jest.fn(() => new Promise((resolve) => setTimeout(() => resolve(firebaseUser), 60)));
        const flows = new Flows({ ports: fakePorts({ firebase: { verifyIdToken } }) });
        const attempts: any[] = [];
        flows.hook(SupportedHooks.ACTION_ATTEMPT, (ev) => attempts.push(ev));
        flows.register('slow', [step]);

        const error = await flows.execute('slow', { headers: { authorization: 'Bearer t' } }, {}).catch((e) => e);

        expect(error).toMatchObject({ code: 'ETIMEOUT', name: 'ActionTimeoutError' });
        expect(verifyIdToken).toHaveBeenCalledTimes(2);
        expect(attempts.map((a) => [a.wrapper, a.attempt, a.outcome])).toEqual([
            ['withTimeout', 1, 'timeout'],
            ['withRetry', 1, 'error'],
            ['withTimeout', 1, 'timeout'],
            ['withRetry', 2, 'error'],
        ]);
        expect(attempts.every((a) => a.flowName === 'slow' && typeof a.durationMs === 'number')).toBe(true);
    });

    it('does not retry a rejected token (401 is final)', async () => {
        const step = withRetry(withTimeout(verifyAuthToken as Action, { ms: 50 }), {
            maxAttempts: 3, idempotent: true, backoffMs: 1, retryOn: (e: any) => e?.code === 'ETIMEOUT',
        });
        const verifyIdToken = jest.fn().mockRejectedValue(new Error('bad token'));
        const flows = new Flows({ ports: fakePorts({ firebase: { verifyIdToken } }) });
        flows.register('rejected', [step]);

        await expect(flows.execute('rejected', { headers: { authorization: 'Bearer t' } }, {})).rejects.toMatchObject({ status: 401 });
        expect(verifyIdToken).toHaveBeenCalledTimes(1);
    });
});

describe('note/get_note, end to end with fake ports', () => {
    const ID = 'c'.repeat(24);
    const input = { params: { id: ID }, headers: { authorization: 'Bearer t' } };

    function build(note: unknown) {
        const account = fakeAccountDoc({ _id: oid('d'.repeat(24)) });
        const Note = { findOne: jest.fn().mockResolvedValue(note), base: { isValidObjectId: jest.fn(() => true) } };
        const Account = { findOneAndUpdate: jest.fn().mockResolvedValue(account) };
        const ports = fakePorts({ models: asModels({ Account, Note }) });
        const flows = new Flows({ ports });
        flows.register('note/get_note', getNote as Action[]);
        return { flows, Note, Account, account, ports };
    }

    it('returns the note for its owner', async () => {
        const { flows, Note, account, ports } = build(fakeNoteDoc({ _id: oid(ID) }));
        const out = await flows.execute('note/get_note', input, {});

        expect(out).toMatchObject({ response: { result: { _id: ID, title: 'Hello' }, success: true } });
        expect(ports.firebase.verifyIdToken).toHaveBeenCalledWith('t');
        expect(Note.findOne).toHaveBeenCalledWith({ _id: ID, accountId: account._id });
    });

    it('answers 404 when the note is not owned by the caller', async () => {
        const { flows } = build(null);
        await expect(flows.execute('note/get_note', input, {})).rejects.toMatchObject({ status: 404 });
    });

    it('answers 401 without a token', async () => {
        const { flows, Account } = build(null);
        await expect(flows.execute('note/get_note', { params: { id: ID } }, {})).rejects.toMatchObject({ status: 401 });
        expect(Account.findOneAndUpdate).not.toHaveBeenCalled();
    });
});
