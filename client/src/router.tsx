import { Navigate, createBrowserRouter } from 'react-router-dom';
import { RequireAuth } from '@/components/organisms/auth/RequireAuth';
import { RootLayout } from '@/components/templates/RootLayout';
import Login from '@/pages/Login';
import NoteEditor from '@/pages/NoteEditor';
import Notes from '@/pages/Notes';
import NotesSection from '@/pages/NotesSection';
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

      {
        // One layout route for the notes section: it holds the `note/` flow scope (see NotesSection).
        element: <RequireAuth><NotesSection /></RequireAuth>,
        children: [
          { path: '/notes', element: <Notes /> },
          { path: '/notes/archived', element: <Notes archived /> },
          { path: '/notes/new', element: <NoteEditor /> },
          { path: '/notes/:id', element: <NoteEditor /> },
        ],
      },

      { path: '*', element: <NotFound /> },
    ],
  },
]);
