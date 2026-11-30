import { Outlet } from 'react-router-dom';
import { Toaster } from '@/components/atoms/sonner';
import { AppInitializer } from '@/components/organisms/AppInitializer';
import { AuthProvider } from '@/providers/AuthProvider';

/**
 * Template: the root layout route. Everything that needs the router context (the auth session,
 * native setup, toasts) wraps the matched page here.
 */
export function RootLayout() {
  return (
    <AuthProvider>
      <AppInitializer>
        <Outlet />
        <Toaster />
      </AppInitializer>
    </AuthProvider>
  );
}
