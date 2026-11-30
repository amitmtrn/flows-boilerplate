import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isFirebaseConfigured, signInWithGoogle, signOut } from '@/config/firebase';
import { AuthContext, type AuthContextValue } from '@/contexts/authContext';
import { api } from '@/infra/apiClient';
import { queryClient } from '@/infra/queryClient';
import { clearAppStorage } from '@/infra/appStorage';
import { useAppDispatch } from '@/store/hooks';
import { resetApp } from '@/store';
import { setAnonymous, setAuthenticated } from '@/store/slices/accountSlice';
import type { Account } from '@/types/account';

/**
 * Owns the auth session for the whole app.
 *
 * Firebase decides WHO the user is; the server decides which account that maps to. So every
 * transition to "signed in" is: firebase user → GET /api/account → provisioned account. The
 * server creates the account on first call, so there is no separate registration step.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthContextValue['status']>('initializing');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setStatus('anonymous');
      dispatch(setAnonymous());
      return;
    }

    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);

      if (!user) {
        setAccount(null);
        setStatus('anonymous');
        dispatch(setAnonymous());
        return;
      }

      try {
        const resolved = await api.get<Account>('account');
        setAccount(resolved);
        setStatus('authenticated');
        dispatch(setAuthenticated(resolved));
      } catch {
        // The token is valid to Firebase but the server rejected it (misconfiguration, or the
        // account was removed server-side). Treat that as signed out rather than half-signed-in.
        setAccount(null);
        setStatus('anonymous');
        dispatch(setAnonymous());
      }
    });
  }, [dispatch]);

  const handleSignIn = useCallback(async () => {
    await signInWithGoogle();
    // onAuthStateChanged above takes it from here.
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut();

    // Purge every trace of the previous session before the next one can start.
    queryClient.clear();
    clearAppStorage();
    dispatch(resetApp());
  }, [dispatch]);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    firebaseUser,
    account,
    isConfigured: isFirebaseConfigured,
    signIn: handleSignIn,
    signOut: handleSignOut,
  }), [status, firebaseUser, account, handleSignIn, handleSignOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
