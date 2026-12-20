import type { ReactNode } from 'react';
import { ThemeContext } from '../features/theme';

/** A fixed theme context for components that only need `useTheme` to exist; the real provider has its own tests. */
export function StaticThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeContext value={{ theme: 'dark', setTheme: () => {}, error: null, clearError: () => {} }}>
      {children}
    </ThemeContext>
  );
}
