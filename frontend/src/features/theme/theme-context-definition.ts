import { createContext } from 'react';
import type { Theme } from './theme';

export interface ThemeContextType {
  /** The theme applied to the page right now (optimistic while a save is in flight). */
  theme: Theme;
  /** Applies the theme at once and, for a signed-in user, saves it to the profile. */
  setTheme: (theme: Theme) => void;
  /** Set when saving the last choice failed and the previous theme was restored. */
  error: string | null;
  /** Dismisses the error; the next choice clears it too. */
  clearError: () => void;
}

export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
