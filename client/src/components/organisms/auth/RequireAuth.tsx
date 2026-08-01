import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Spinner } from '@/components/atoms/spinner';
import { useAuth } from '@/hooks/useAuth';

/**
 * Organism: route guard. It renders nothing of its own but reads the auth session, which is
 * business logic — so it belongs here rather than in molecules.
 *
 * The `initializing` branch matters: redirecting before Firebase has restored the persisted
 * session would bounce every returning user to the login page on a hard refresh.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'initializing') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
