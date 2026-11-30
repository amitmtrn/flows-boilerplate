import { Navigate, createBrowserRouter } from 'react-router-dom';
import { RequireAuth } from '@/components/organisms/auth/RequireAuth';
import { RootLayout } from '@/components/templates/RootLayout';
import Booking from '@/pages/Booking';
import Login from '@/pages/Login';
import NoteEditor from '@/pages/NoteEditor';
import Notes from '@/pages/Notes';
import NotFound from '@/pages/NotFound';

/**
 * A data router, so navigation also works OUTSIDE React: `router.navigate` backs the `nav` port
 * that UI flows use (see main.tsx and infra/navPort.ts).
 */
export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: '/', element: <Navigate to="/notes" replace /> },
      { path: '/login', element: <Login /> },

      { path: '/notes', element: <RequireAuth><Notes /></RequireAuth> },
      { path: '/notes/archived', element: <RequireAuth><Notes archived /></RequireAuth> },
      { path: '/notes/new', element: <RequireAuth><NoteEditor /></RequireAuth> },
      { path: '/notes/:id', element: <RequireAuth><NoteEditor /></RequireAuth> },

      { path: '/bookings', element: <RequireAuth><Booking /></RequireAuth> },

      { path: '*', element: <NotFound /> },
    ],
  },
]);
