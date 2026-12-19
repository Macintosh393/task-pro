// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import { getCurrentUser } from '../api/auth.api';
import { configureSessionGuard } from '../../../lib/api-client';
import { AUTH_MUTATION_KEY, AUTH_QUERY_KEY } from '../context/auth-context-definition';
import type { User } from '../types';
import { reloadPage } from './reload-page';
import {
  SESSION_CHANNEL_NAME,
  SIGNED_OUT_CONFIRM_DELAY_MS,
  useSessionSync,
} from './use-session-sync';

vi.mock('../api/auth.api', () => ({ getCurrentUser: vi.fn() }));
vi.mock('./reload-page', () => ({ reloadPage: vi.fn() }));
vi.mock('../../../lib/api-client', () => ({ configureSessionGuard: vi.fn() }));

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  closed = false;
  readonly posted: unknown[] = [];
  readonly name: string;
  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.instances.push(this);
  }
  postMessage(message: unknown) {
    this.posted.push(message);
  }
  close() {
    this.closed = true;
  }
  receive() {
    this.onmessage?.(new MessageEvent('message', { data: 'session-changed' }));
  }
}

const dom = setupDomTest();
let queryClient: QueryClient;
const hook: { announce: () => void } = { announce: () => {} };

function user(id: string): User {
  return { id, username: id, email: `${id}@example.com`, avatarUrl: null, theme: 'dark' };
}

function unauthorized() {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  return new AxiosError('Unauthorized', '401', config, null, {
    data: {},
    status: 401,
    statusText: 'Unauthorized',
    headers: new AxiosHeaders(),
    config,
  });
}

function Harness() {
  const announce = useSessionSync(queryClient);
  useEffect(() => {
    hook.announce = announce;
  });
  return null;
}

async function mount() {
  await act(async () => dom.root.render(<Harness />));
}

function channel() {
  const instance = FakeBroadcastChannel.instances.at(-1);
  if (!instance) throw new Error('No channel was opened');
  return instance;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(configureSessionGuard).mockReturnValue(vi.fn());
  FakeBroadcastChannel.instances = [];
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(AUTH_QUERY_KEY, user('user-a'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

describe('useSessionSync', () => {
  it('reloads when another tab signed in as a different account', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    await mount();

    expect(channel().name).toBe(SESSION_CHANNEL_NAME);
    channel().receive();
    await settle();

    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('stays when the session still belongs to the shown account', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-a'));
    await mount();

    channel().receive();
    await settle();

    expect(getCurrentUser).toHaveBeenCalledOnce();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('reloads when another tab signed out, once a second check confirms it', async () => {
    vi.useFakeTimers();
    vi.mocked(getCurrentUser).mockRejectedValue(unauthorized());
    await mount();

    channel().receive();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SIGNED_OUT_CONFIRM_DELAY_MS - 1);
    });
    expect(reloadPage).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(getCurrentUser).toHaveBeenCalledTimes(2);
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('stays when a 401 came from a refresh another tab won', async () => {
    vi.useFakeTimers();
    vi.mocked(getCurrentUser)
      .mockRejectedValueOnce(unauthorized())
      .mockResolvedValueOnce(user('user-a'));
    await mount();

    channel().receive();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SIGNED_OUT_CONFIRM_DELAY_MS);
    });

    expect(getCurrentUser).toHaveBeenCalledTimes(2);
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('reloads a signed-out tab once another tab signs in', async () => {
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    await mount();

    channel().receive();
    await settle();

    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('keeps the page when the check fails for a reason other than the session', async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('Network Error'));
    await mount();

    channel().receive();
    await settle();

    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('checks the session when a signed-in tab becomes visible again', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    await mount();

    setVisibility('hidden');
    await settle();
    expect(getCurrentUser).not.toHaveBeenCalled();

    setVisibility('visible');
    await settle();
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('does not poll the session from a signed-out tab that becomes visible', async () => {
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    await mount();

    setVisibility('visible');
    await settle();

    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('checks the session when a page returns from the back/forward cache', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    await mount();

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await settle();
    expect(getCurrentUser).not.toHaveBeenCalled();

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await settle();
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('names the shown user to the API client and checks the session on a server mismatch', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    await mount();

    const guard = vi.mocked(configureSessionGuard).mock.calls[0]?.[0];
    expect(guard?.getUserId()).toBe('user-a');
    guard?.onMismatch();
    await settle();

    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('leaves the session to a login, registration or logout running in this tab', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    let finishLogin: () => void = () => {};
    const login = queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: AUTH_MUTATION_KEY,
        mutationFn: () => new Promise<void>((resolve) => (finishLogin = resolve)),
      })
      .execute(undefined);
    await mount();

    channel().receive();
    await settle();

    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
    finishLogin();
    await login;
  });

  it('runs one more check when the session changes during a check', async () => {
    let answer: (value: User) => void = () => {};
    vi.mocked(getCurrentUser)
      .mockImplementationOnce(() => new Promise<User>((resolve) => (answer = resolve)))
      .mockResolvedValueOnce(user('user-b'));
    await mount();

    channel().receive();
    channel().receive();
    channel().receive();
    answer(user('user-a'));
    await settle();

    expect(getCurrentUser).toHaveBeenCalledTimes(2);
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('announces a session change to the other tabs', async () => {
    await mount();

    hook.announce();

    expect(channel().posted).toEqual(['session-changed']);
  });

  it('stops listening once unmounted', async () => {
    const removeGuard = vi.fn();
    vi.mocked(configureSessionGuard).mockReturnValue(removeGuard);
    vi.mocked(getCurrentUser).mockResolvedValue(user('user-b'));
    await mount();
    const opened = channel();

    act(() => dom.root.unmount());
    setVisibility('visible');
    await settle();

    expect(opened.closed).toBe(true);
    expect(removeGuard).toHaveBeenCalledOnce();
    expect(getCurrentUser).not.toHaveBeenCalled();
  });
});
