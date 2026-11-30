import { QueryClientProvider } from '@tanstack/react-query';
import { Provider } from 'react-redux';
import { RouterProvider } from 'react-router-dom';
import { queryClient } from '@/infra/queryClient';
import { router } from '@/router';
import { store } from '@/store';

/**
 * Provider order matters:
 *   Redux → QueryClient → Router → Auth
 * AuthProvider dispatches to the store and clears the query cache on sign-out, so it must sit
 * inside both; it lives in the router's root layout (router.tsx), inside the router context.
 */
export default function App() {
  return (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
}
