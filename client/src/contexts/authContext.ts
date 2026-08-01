import { createContext } from 'react';
import type { User } from 'firebase/auth';
import type { Account } from '@/types/account';

export interface AuthContextValue {
  status: 'initializing' | 'authenticated' | 'anonymous';
  firebaseUser: User | null;
  account: Account | null;
  isConfigured: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

/**
 * The context object lives apart from its provider so that
 * `providers/AuthProvider.tsx` exports a component and nothing else — which is what keeps
 * React Fast Refresh working for it.
 */
export const AuthContext = createContext<AuthContextValue | null>(null);
