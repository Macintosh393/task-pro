import { RouterProvider } from '@tanstack/react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './query-client';
import { router } from './router';
import { AuthProvider, useAuth } from '../features/auth';
import { ThemeProvider } from '../features/theme';
import { SessionLoader } from '../components/feedback/session-loader';

function InnerApp() {
  const auth = useAuth();

  if (auth.isLoading) {
    return <SessionLoader />;
  }

  return <RouterProvider router={router} context={{ queryClient }} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider>
          <InnerApp />
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
