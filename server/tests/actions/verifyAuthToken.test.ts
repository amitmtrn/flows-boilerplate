import { verifyAuthToken } from '@actions/auth/verifyAuthToken';
import { fakeLog } from '../support/fakes';

const user = { uid: 'u1', email: 'a@b.c', name: null, picture: null, emailVerified: true, signInProvider: 'password' };

const setup = (verifyIdToken: jest.Mock) => {
    const log = fakeLog();
    return { log, unsafe: { firebase: { verifyIdToken }, log } };
};

describe('verifyAuthToken', () => {
    it('answers 401 when there is no token', async () => {
        const { unsafe } = setup(jest.fn());
        await expect(verifyAuthToken({}, unsafe)).rejects.toMatchObject({ status: 401 });
        expect(unsafe.firebase.verifyIdToken).not.toHaveBeenCalled();
    });

    it('does not accept an Authorization header without the Bearer prefix', async () => {
        const { unsafe } = setup(jest.fn());
        await expect(verifyAuthToken({ headers: { authorization: 'abc' } }, unsafe)).rejects.toMatchObject({ status: 401 });
    });

    it('reads a bearer token from the Authorization header', async () => {
        const { unsafe } = setup(jest.fn().mockResolvedValue(user));
        await verifyAuthToken({ headers: { authorization: 'Bearer  tok-1 ' } }, unsafe);
        expect(unsafe.firebase.verifyIdToken).toHaveBeenCalledWith('tok-1');
    });

    it('answers 401 for a token in the query string (?token=) without the header', async () => {
        const { unsafe } = setup(jest.fn().mockResolvedValue(user));
        const data = { query: { token: 'tok-2' } };
        await expect(verifyAuthToken(data, unsafe)).rejects.toMatchObject({ status: 401, message: 'missing authentication token' });
        expect(unsafe.firebase.verifyIdToken).not.toHaveBeenCalled();
    });

    it('uses the header and ignores ?token= when both are sent', async () => {
        const { unsafe } = setup(jest.fn().mockResolvedValue(user));
        const data = { headers: { authorization: 'Bearer tok-1' }, query: { token: 'tok-2' } };
        await verifyAuthToken(data, unsafe);
        expect(unsafe.firebase.verifyIdToken).toHaveBeenCalledTimes(1);
        expect(unsafe.firebase.verifyIdToken).toHaveBeenCalledWith('tok-1');
    });

    it('answers 401 and logs a warning when the firebase port rejects', async () => {
        const { unsafe, log } = setup(jest.fn().mockRejectedValue(new Error('expired')));
        await expect(verifyAuthToken({ headers: { authorization: 'Bearer t' } }, unsafe)).rejects.toMatchObject({ status: 401 });
        expect(log.warn).toHaveBeenCalledWith('token verification failed', { message: 'expired' });
    });

    it('returns the input data plus firebaseUser on success', async () => {
        const { unsafe } = setup(jest.fn().mockResolvedValue(user));
        const out = await verifyAuthToken({ headers: { authorization: 'Bearer t' } }, unsafe);
        expect(out.firebaseUser).toEqual(user);
        expect(out.headers).toEqual({ authorization: 'Bearer t' });
    });
});
