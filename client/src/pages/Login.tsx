import { Navigate } from 'react-router-dom';
import { Spinner } from '@/components/atoms/spinner';
import { LoginForm } from '@/components/organisms/auth/LoginForm';
import { useAuth } from '@/hooks/useAuth';

/** Page: route handler. It decides where to go; the markup lives below it. */
export default function Login() {
  const { status } = useAuth();

  if (status === 'initializing') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to="/notes" replace />;
  }

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <LoginForm />
    </div>
  );
}
