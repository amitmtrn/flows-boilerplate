import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { Provider } from 'react-redux';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from '@/components/atoms/sonner';
import { AppInitializer } from '@/components/organisms/AppInitializer';
import { RequireAuth } from '@/components/organisms/auth/RequireAuth';
import { AuthProvider } from '@/providers/AuthProvider';
import { queryClient } from '@/lib/queryClient';
import { store } from '@/store';
import Login from '@/pages/Login';
import NoteEditor from '@/pages/NoteEditor';
import Notes from '@/pages/Notes';
import NotFound from '@/pages/NotFound';

/**
 * Provider order matters:
 *   Redux → QueryClient → Theme → Router → Auth
 * AuthProvider dispatches to the store and clears the query cache on sign-out, so it must sit
 * inside both; it also reads the router's location, so it sits inside BrowserRouter.
 */
export default function App() {
  return (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <BrowserRouter>
            <AuthProvider>
              <AppInitializer>
                <Routes>
                  <Route path="/" element={<Navigate to="/notes" replace />} />
                  <Route path="/login" element={<Login />} />

                  <Route path="/notes" element={<RequireAuth><Notes /></RequireAuth>} />
                  <Route
                    path="/notes/archived"
                    element={<RequireAuth><Notes archived /></RequireAuth>}
                  />
                  <Route path="/notes/new" element={<RequireAuth><NoteEditor /></RequireAuth>} />
                  <Route path="/notes/:id" element={<RequireAuth><NoteEditor /></RequireAuth>} />

                  <Route path="*" element={<NotFound />} />
                </Routes>

                <Toaster />
              </AppInitializer>
            </AuthProvider>
          </BrowserRouter>
        </ThemeProvider>
      </QueryClientProvider>
    </Provider>
  );
}
