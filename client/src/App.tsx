import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/features/auth/auth-context';
import { useHideAmounts } from '@/lib/privacy';
import { createQueryClient } from '@/lib/query';
import { AppRoutes } from '@/routes/app-routes';

export function App() {
  // Created once per mount so React strict mode's double-render cannot spawn two caches.
  const [queryClient] = useState(createQueryClient);
  // Subscribed here, at the root, because the formatters read the hide-amounts flag
  // directly: a toggle has to re-render every screen, not just the button that flipped it.
  useHideAmounts();

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
          <Toaster position="top-center" richColors closeButton />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
