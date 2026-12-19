import { useEffect, useRef } from 'react';
import { isAxiosError } from 'axios';
import type { QueryClient } from '@tanstack/react-query';
import { configureSessionGuard } from '../../../lib/api-client';
import { getCurrentUser } from '../api/auth.api';
import { AUTH_MUTATION_KEY, AUTH_QUERY_KEY } from '../context/auth-context-definition';
import type { User } from '../types';
import { reloadPage } from './reload-page';

export const SESSION_CHANNEL_NAME = 'task-pro:session';

/**
 * How long to wait before confirming a 401. Refresh tokens rotate, so when two tabs refresh
 * with the same cookie at once the slower one gets 401 while the winner's new cookies arrive.
 */
export const SIGNED_OUT_CONFIRM_DELAY_MS = 1000;

type SessionUser = { id: string | null } | 'unknown';

/** Who the session cookies belong to: a user id, null when nobody, or unknown on failure. */
async function readSessionUser(): Promise<SessionUser> {
  try {
    return { id: (await getCurrentUser()).id };
  } catch (error) {
    // Offline or a server error says nothing about who is signed in.
    return isAxiosError(error) && error.response?.status === 401 ? { id: null } : 'unknown';
  }
}

function knownUserId(queryClient: QueryClient): string | null {
  return queryClient.getQueryData<User | null>(AUTH_QUERY_KEY)?.id ?? null;
}

function isSwitchingAccount(queryClient: QueryClient): boolean {
  return queryClient.isMutating({ mutationKey: AUTH_MUTATION_KEY }) > 0;
}

/**
 * Keeps this tab on the account its session cookies belong to. Cookies are shared by every
 * tab, so a login, registration or logout in one tab silently changes who the others act as.
 * When the session no longer matches the user this tab shows, the page reloads and starts
 * over as the current account, or at the login page when nobody is signed in.
 *
 * Returns a function that tells the other tabs this tab just changed the session.
 */
export function useSessionSync(queryClient: QueryClient): () => void {
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    let disposed = false;
    let running = false;
    let checkAgain = false;

    const check = async () => {
      // This tab is changing the session itself: its own result settles the cache.
      if (isSwitchingAccount(queryClient)) return;

      let session = await readSessionUser();
      if (session !== 'unknown' && session.id === null && knownUserId(queryClient) !== null) {
        // A lost refresh race also answers 401: only a second 401 means signed out.
        await new Promise((resolve) => setTimeout(resolve, SIGNED_OUT_CONFIRM_DELAY_MS));
        if (disposed || isSwitchingAccount(queryClient)) return;
        session = await readSessionUser();
      }

      if (session === 'unknown' || disposed || isSwitchingAccount(queryClient)) return;
      if (session.id !== knownUserId(queryClient)) {
        disposed = true;
        reloadPage();
      }
    };

    // One check at a time; a signal during a check runs one more, so a session change that
    // lands after the request was sent is never missed.
    const verify = async () => {
      if (running) {
        checkAgain = true;
        return;
      }
      running = true;
      try {
        do {
          checkAgain = false;
          await check();
        } while (checkAgain && !disposed);
      } finally {
        running = false;
      }
    };

    const verifyIfSignedIn = () => {
      if (knownUserId(queryClient) !== null) void verify();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') verifyIfSignedIn();
    };

    // A page restored from the back/forward cache missed every message sent while it slept.
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) verifyIfSignedIn();
    };

    const removeSessionGuard = configureSessionGuard({
      getUserId: () => knownUserId(queryClient),
      onMismatch: () => void verify(),
    });

    const channel =
      typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(SESSION_CHANNEL_NAME);
    if (channel) channel.onmessage = () => void verify();
    channelRef.current = channel;

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      disposed = true;
      removeSessionGuard();
      channel?.close();
      if (channelRef.current === channel) channelRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [queryClient]);

  return () => channelRef.current?.postMessage('session-changed');
}
