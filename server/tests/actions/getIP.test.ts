import { getIP } from '@actions/ip/getIP';

describe('getIP', () => {
    it('uses the left-most x-forwarded-for entry', async () => {
        const out = await getIP({ headers: { 'x-forwarded-for': ' 1.1.1.1 , 2.2.2.2' } });
        expect(out.headers.ip).toBe('1.1.1.1');
    });

    it('falls back to x-real-ip', async () => {
        expect((await getIP({ headers: { 'x-real-ip': '3.3.3.3' } })).headers.ip).toBe('3.3.3.3');
    });

    it('sets ip to null when no header is present, even without headers', async () => {
        expect((await getIP({})).headers.ip).toBeNull();
    });

    it('keeps the other headers and data untouched', async () => {
        const out = await getIP({ headers: { accept: 'json' }, extra: 1 } as any);
        expect(out).toEqual({ headers: { accept: 'json', ip: null }, extra: 1 });
    });
});
