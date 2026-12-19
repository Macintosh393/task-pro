// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/context/auth-context';
import { AUTH_QUERY_KEY } from '../auth/context/auth-context-definition';
import { getCurrentUser } from '../auth/api/auth.api';
import { updateTheme } from '../auth/api/profile.api';
import type { User } from '../auth/types';
import { setupDomTest } from '../../test/setupDomTest';
import { THEME_SAVE_ERROR } from './theme';
import { ThemeProvider } from './theme-provider';
import { useTheme } from './use-theme';
import type { ThemeContextType } from './theme-context-definition';

vi.mock('../auth/api/auth.api', () => ({
  getCurrentUser: vi.fn(),
  loginApi: vi.fn(),
  logoutApi: vi.fn(),
}));
vi.mock('../auth/api/profile.api', () => ({ updateTheme: vi.fn() }));
vi.mock('../../services/authService', () => ({ registerUser: vi.fn() }));

const dom = setupDomTest();
let queryClient: QueryClient;
const captured: { current?: ThemeContextType } = {};
const theme = () => captured.current!;

const userA: User = {
  id: 'a',
  username: 'A',
  email: 'a@example.com',
  avatarUrl: null,
  theme: 'dark',
};
const userB: User = {
  id: 'b',
  username: 'B',
  email: 'b@example.com',
  avatarUrl: null,
  theme: 'violet',
};

function Probe() {
  const value = useTheme();
  useEffect(() => {
    captured.current = value;
  });
  return null;
}

async function mount(user: User | null) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(AUTH_QUERY_KEY, user);
  vi.mocked(getCurrentUser).mockImplementation(() => Promise.reject(new Error('Guest')));
  await act(async () => {
    dom.root.render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider>
            <Probe />
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );
  });
}

async function setAuthUser(user: User | null) {
  await act(async () => {
    queryClient.setQueryData(AUTH_QUERY_KEY, user);
    // React Query notifies its observers on the next macrotask.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const applied = () => document.documentElement.dataset.theme;
const cachedUser = () => queryClient.getQueryData<User | null>(AUTH_QUERY_KEY);

function deferred() {
  let resolve!: (user: User) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<User>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.documentElement.dataset.theme = 'dark';
  });

  it.each(['violet', 'light'] as const)(
    'applies the %s theme of the signed-in user',
    async (value) => {
      await mount({ ...userA, theme: value });

      expect(applied()).toBe(value);
      expect(theme().theme).toBe(value);
      expect(updateTheme).not.toHaveBeenCalled();
    },
  );

  it.each(['blue', '', 'VIOLET'])(
    'falls back to dark for the unknown stored theme %j',
    async (value) => {
      document.documentElement.dataset.theme = 'light';
      await mount({ ...userA, theme: value });

      expect(applied()).toBe('dark');
      expect(theme().theme).toBe('dark');
    },
  );

  it('keeps the applied theme for a guest and does not call the API when a guest picks one', async () => {
    document.documentElement.dataset.theme = 'light';
    await mount(null);
    expect(applied()).toBe('light');

    await act(async () => theme().setTheme('violet'));

    expect(applied()).toBe('violet');
    expect(updateTheme).not.toHaveBeenCalled();
  });

  it('applies the theme of a user who signs in after being a guest', async () => {
    await mount(null);

    await setAuthUser({ ...userA, theme: 'violet' });

    expect(applied()).toBe('violet');
  });

  it('keeps the applied theme after logout', async () => {
    await mount({ ...userA, theme: 'violet' });

    await setAuthUser(null);

    expect(applied()).toBe('violet');
    expect(theme().theme).toBe('violet');
  });

  it('applies the choice at once, saves it, and stores the updated user', async () => {
    await mount(userA);
    const request = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(request.promise);

    await act(async () => theme().setTheme('light'));

    expect(applied()).toBe('light');
    expect(updateTheme).toHaveBeenCalledExactlyOnceWith('light');
    await act(async () => request.resolve({ ...userA, theme: 'light', username: 'Server name' }));
    expect(applied()).toBe('light');
    expect(cachedUser()).toMatchObject({ theme: 'light', username: 'Server name' });
    expect(theme().error).toBeNull();
  });

  it('does not call the API when the chosen theme is already stored', async () => {
    await mount(userA);

    await act(async () => theme().setTheme('dark'));

    expect(updateTheme).not.toHaveBeenCalled();
  });

  it('restores the previous theme and reports the failure', async () => {
    await mount({ ...userA, theme: 'violet' });
    const request = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(request.promise);
    await act(async () => theme().setTheme('light'));
    expect(applied()).toBe('light');

    await act(async () => request.reject(new Error('Network Error')));

    expect(applied()).toBe('violet');
    expect(theme().theme).toBe('violet');
    expect(theme().error).toBe(THEME_SAVE_ERROR);
    expect(cachedUser()).toMatchObject({ theme: 'violet' });
  });

  it('clears the error on the next choice', async () => {
    await mount(userA);
    vi.mocked(updateTheme).mockRejectedValueOnce(new Error('Network Error'));
    await act(async () => theme().setTheme('light'));
    expect(theme().error).toBe(THEME_SAVE_ERROR);
    vi.mocked(updateTheme).mockResolvedValueOnce({ ...userA, theme: 'violet' });

    await act(async () => theme().setTheme('violet'));

    expect(theme().error).toBeNull();
    expect(applied()).toBe('violet');
  });

  it('sends one request at a time, ignores the stale answer and ends in the last choice', async () => {
    await mount(userA);
    const first = deferred();
    const second = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    await act(async () => theme().setTheme('light'));
    await act(async () => theme().setTheme('violet'));
    await act(async () => theme().setTheme('light'));
    await act(async () => theme().setTheme('violet'));

    expect(applied()).toBe('violet');
    expect(updateTheme).toHaveBeenCalledTimes(1);

    await act(async () => first.resolve({ ...userA, theme: 'light' }));

    expect(applied()).toBe('violet');
    expect(vi.mocked(updateTheme).mock.calls).toEqual([['light'], ['violet']]);

    await act(async () => second.resolve({ ...userA, theme: 'violet' }));

    expect(applied()).toBe('violet');
    expect(cachedUser()).toMatchObject({ theme: 'violet' });
    expect(updateTheme).toHaveBeenCalledTimes(2);
    expect(theme().error).toBeNull();
  });

  it('goes back to the stored theme when the user returns to it during a save', async () => {
    await mount(userA);
    const first = deferred();
    const second = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    await act(async () => theme().setTheme('light'));
    await act(async () => theme().setTheme('dark'));
    await act(async () => first.resolve({ ...userA, theme: 'light' }));

    expect(applied()).toBe('dark');
    expect(vi.mocked(updateTheme).mock.calls).toEqual([['light'], ['dark']]);
    await act(async () => second.resolve({ ...userA, theme: 'dark' }));
    expect(applied()).toBe('dark');
    expect(cachedUser()).toMatchObject({ theme: 'dark' });
  });

  it('saves a choice again when the profile theme changed elsewhere after the last save', async () => {
    await mount(userA);
    vi.mocked(updateTheme).mockResolvedValueOnce({ ...userA, theme: 'light' });
    await act(async () => theme().setTheme('light'));
    expect(cachedUser()).toMatchObject({ theme: 'light' });

    // Another response (profile, avatar, refetch, another tab) brings a different stored theme.
    await setAuthUser({ ...userA, theme: 'violet' });
    expect(applied()).toBe('violet');
    vi.mocked(updateTheme).mockResolvedValueOnce({ ...userA, theme: 'light' });

    await act(async () => theme().setTheme('light'));

    expect(vi.mocked(updateTheme).mock.calls).toEqual([['light'], ['light']]);
    expect(applied()).toBe('light');
    expect(cachedUser()).toMatchObject({ theme: 'light' });
  });

  it('dismisses the error with clearError', async () => {
    await mount(userA);
    vi.mocked(updateTheme).mockRejectedValueOnce(new Error('Network Error'));
    await act(async () => theme().setTheme('light'));
    expect(theme().error).toBe(THEME_SAVE_ERROR);

    await act(async () => theme().clearError());

    expect(theme().error).toBeNull();
    expect(applied()).toBe('dark');
  });

  it('restores the last stored theme when a later save fails', async () => {
    await mount(userA);
    const first = deferred();
    const second = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await act(async () => theme().setTheme('light'));
    await act(async () => theme().setTheme('violet'));
    await act(async () => first.resolve({ ...userA, theme: 'light' }));

    await act(async () => second.reject(new Error('Network Error')));

    expect(applied()).toBe('light');
    expect(theme().error).toBe(THEME_SAVE_ERROR);
  });

  it('does not let the answer for a previous account change the new session', async () => {
    await mount(userA);
    const request = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(request.promise);
    await act(async () => theme().setTheme('light'));
    expect(applied()).toBe('light');

    await setAuthUser(userB);
    expect(applied()).toBe('violet');
    await act(async () => request.resolve({ ...userA, theme: 'light' }));

    expect(applied()).toBe('violet');
    expect(cachedUser()).toEqual(userB);
    expect(theme().error).toBeNull();
  });

  it('does not restore the previous account theme or show its error after the account changed', async () => {
    await mount(userA);
    const request = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(request.promise);
    await act(async () => theme().setTheme('light'));
    await setAuthUser(userB);

    await act(async () => request.reject(new Error('Network Error')));

    expect(applied()).toBe('violet');
    expect(theme().error).toBeNull();
  });

  it('saves the first choice of the new account on its own, not through the old request', async () => {
    await mount(userA);
    const stale = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(stale.promise);
    await act(async () => theme().setTheme('light'));
    await setAuthUser(userB);
    vi.mocked(updateTheme).mockResolvedValueOnce({ ...userB, theme: 'dark' });

    await act(async () => theme().setTheme('dark'));

    expect(vi.mocked(updateTheme).mock.calls).toEqual([['light'], ['dark']]);
    expect(cachedUser()).toEqual({ ...userB, theme: 'dark' });
    await act(async () => stale.resolve({ ...userA, theme: 'light' }));
    expect(cachedUser()).toEqual({ ...userB, theme: 'dark' });
    expect(applied()).toBe('dark');
  });

  it('ignores the answer when the user logged out during the save and keeps the screen as is', async () => {
    await mount(userA);
    const request = deferred();
    vi.mocked(updateTheme).mockReturnValueOnce(request.promise);
    await act(async () => theme().setTheme('light'));

    await setAuthUser(null);
    await act(async () => request.resolve({ ...userA, theme: 'light' }));

    expect(cachedUser()).toBeNull();
    expect(applied()).toBe('light');
  });

  it('throws a clear error outside the provider', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Orphan() {
      useTheme();
      return null;
    }

    expect(() => act(() => dom.root.render(<Orphan />))).toThrow(
      'useTheme must be used within a ThemeProvider',
    );
    error.mockRestore();
  });
});
