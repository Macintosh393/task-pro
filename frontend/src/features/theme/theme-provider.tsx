import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { updateTheme } from '../auth/api/profile.api';
import { AUTH_QUERY_KEY } from '../auth/context/auth-context-definition';
import { useAuth } from '../auth/hooks/use-auth';
import type { User } from '../auth/types';
import { normalizeTheme, readAppliedTheme, THEME_SAVE_ERROR, type Theme } from './theme';
import { ThemeContext } from './theme-context-definition';

/**
 * Saving state of one signed-in session. A new object is made when the account or the login changes,
 * so a request that started for a previous session can recognise that it is stale.
 */
interface SaveSession {
  query: unknown;
  userId: string;
  /** The theme the server is known to have stored. */
  confirmed: Theme;
  /** The theme the user chose last; the loop sends it until the server has it. */
  desired: Theme;
  /** True while a loop is sending choices, so only one request is ever in flight. */
  running: boolean;
}

/**
 * The single owner of `html[data-theme]`. Signed in: the profile theme is applied whenever the user
 * becomes known or changes (login, registration, reload, another account), and a choice is applied at
 * once and saved with PATCH /users/me/theme. Guests and a signed-out page keep the applied theme.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [theme, setThemeState] = useState<Theme>(readAppliedTheme);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seen, setSeen] = useState<{ key: string | null; userId: string | null }>({
    key: null,
    userId: null,
  });
  const session = useRef<SaveSession | undefined>(undefined);
  const activeLoops = useRef(0);

  // Take the stored theme from the profile whenever the user is known or changes. While this account's
  // own save is in flight the screen already shows the newer choice, so the echo of an older save is skipped.
  const userKey = user ? `${user.id}:${user.theme}` : null;
  if (userKey !== seen.key) {
    const sameAccount = seen.userId === (user?.id ?? null);
    setSeen({ key: userKey, userId: user?.id ?? null });
    if (!sameAccount) setError(null);
    if (user && !(saving && sameAccount)) setThemeState(normalizeTheme(user.theme));
  }

  useEffect(() => {
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme;
    }
  }, [theme]);

  const findAuthQuery = useCallback(
    () => queryClient.getQueryCache().find({ queryKey: AUTH_QUERY_KEY, exact: true }),
    [queryClient],
  );
  const isCurrent = useCallback(
    (saveSession: SaveSession) => {
      const currentUser = queryClient.getQueryData<User | null>(AUTH_QUERY_KEY);
      return findAuthQuery() === saveSession.query && currentUser?.id === saveSession.userId;
    },
    [queryClient, findAuthQuery],
  );

  /** Sends the latest choice and, if the user chose again meanwhile, the newer one, strictly one at a time. */
  const saveChoices = useCallback(
    async (saveSession: SaveSession) => {
      saveSession.running = true;
      activeLoops.current++;
      setSaving(true);
      try {
        while (saveSession.desired !== saveSession.confirmed) {
          const target = saveSession.desired;
          let updatedUser: User;
          try {
            updatedUser = await updateTheme(target);
          } catch {
            if (!isCurrent(saveSession)) break;
            saveSession.desired = saveSession.confirmed;
            setThemeState(saveSession.confirmed);
            setError(THEME_SAVE_ERROR);
            return;
          }
          if (!isCurrent(saveSession)) break;
          await queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
          if (!isCurrent(saveSession)) break;
          saveSession.confirmed = target;
          queryClient.setQueryData(AUTH_QUERY_KEY, updatedUser);
        }
        if (!isCurrent(saveSession)) {
          // The session ended mid-request. Whoever is signed in now owns the theme; a guest keeps the screen as is.
          const currentUser = queryClient.getQueryData<User | null>(AUTH_QUERY_KEY);
          if (currentUser && session.current === saveSession) {
            setThemeState(normalizeTheme(currentUser.theme));
          }
        }
      } finally {
        saveSession.running = false;
        activeLoops.current--;
        setSaving(activeLoops.current > 0);
      }
    },
    [isCurrent, queryClient],
  );

  const setTheme = useCallback(
    (next: Theme) => {
      setError(null);
      setThemeState(next);
      const currentUser = queryClient.getQueryData<User | null>(AUTH_QUERY_KEY);
      const query = findAuthQuery();
      if (!currentUser || !query) return;
      let current = session.current;
      if (!current || current.query !== query || current.userId !== currentUser.id) {
        const stored = normalizeTheme(currentUser.theme);
        current = session.current = {
          query,
          userId: currentUser.id,
          confirmed: stored,
          desired: stored,
          running: false,
        };
      }
      // Nothing is in flight, so the profile in the cache is the truth: it may have changed elsewhere
      // (profile or avatar response, refetch) since the last save.
      if (!current.running) current.confirmed = current.desired = normalizeTheme(currentUser.theme);
      current.desired = next;
      // A running loop sends the newest choice after the request in flight; otherwise start one.
      if (!current.running && next !== current.confirmed) void saveChoices(current);
    },
    [queryClient, findAuthQuery, saveChoices],
  );

  const clearError = useCallback(() => setError(null), []);

  return <ThemeContext value={{ theme, setTheme, error, clearError }}>{children}</ThemeContext>;
}
