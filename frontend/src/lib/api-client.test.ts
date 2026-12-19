import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  configureSessionGuard,
  SESSION_USER_HEADER,
  SESSION_USER_MISMATCH,
} from './api-client';

let sent: InternalAxiosRequestConfig[];
let respond: (config: InternalAxiosRequestConfig) => Promise<never> | ReturnType<AxiosAdapter>;
let removeGuard: (() => void) | null = null;

function ok(config: InternalAxiosRequestConfig) {
  return Promise.resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config });
}

function fail(config: InternalAxiosRequestConfig, status: number, data: unknown) {
  const response = { data, status, statusText: '', headers: new AxiosHeaders(), config };
  return Promise.reject(new AxiosError('failed', String(status), config, null, response));
}

beforeEach(() => {
  sent = [];
  respond = ok;
  apiClient.defaults.adapter = (config) => {
    sent.push(config);
    return respond(config);
  };
});

afterEach(() => {
  removeGuard?.();
  removeGuard = null;
});

describe('apiClient session guard', () => {
  it('names the shown user on requests, but not on the identity check', async () => {
    removeGuard = configureSessionGuard({ getUserId: () => 'user-a', onMismatch: vi.fn() });

    await apiClient.post('/boards', {});
    await apiClient.patch('/users/me', {});
    await apiClient.get('/users/me');

    expect(sent.map((config) => config.headers.get(SESSION_USER_HEADER))).toEqual([
      'user-a',
      'user-a',
      undefined,
    ]);
  });

  it('sends no session header when no user is shown or no guard is installed', async () => {
    await apiClient.get('/boards');
    removeGuard = configureSessionGuard({ getUserId: () => null, onMismatch: vi.fn() });
    await apiClient.get('/boards');

    expect(sent.map((config) => config.headers.has(SESSION_USER_HEADER))).toEqual([false, false]);
  });

  it('reports a session mismatch and still rejects the request', async () => {
    const onMismatch = vi.fn();
    removeGuard = configureSessionGuard({ getUserId: () => 'user-a', onMismatch });
    respond = (config) => fail(config, 409, { statusCode: 409, error: SESSION_USER_MISMATCH });

    await expect(apiClient.post('/boards', {})).rejects.toMatchObject({
      response: { status: 409 },
    });
    expect(onMismatch).toHaveBeenCalledOnce();
  });

  it('leaves other conflicts to the caller', async () => {
    const onMismatch = vi.fn();
    removeGuard = configureSessionGuard({ getUserId: () => 'user-a', onMismatch });
    respond = (config) => fail(config, 409, { statusCode: 409, error: 'Conflict' });

    await expect(apiClient.post('/boards', {})).rejects.toMatchObject({
      response: { status: 409 },
    });
    expect(onMismatch).not.toHaveBeenCalled();
  });

  it('keeps the shown user on a request retried after a token refresh', async () => {
    removeGuard = configureSessionGuard({ getUserId: () => 'user-a', onMismatch: vi.fn() });
    let boardsCalls = 0;
    respond = (config) => {
      if (config.url === '/boards' && boardsCalls++ === 0) return fail(config, 401, {});
      return ok(config);
    };

    await apiClient.post('/boards', {});

    const retried = sent.filter((config) => config.url === '/boards');
    expect(retried).toHaveLength(2);
    expect(retried[1]?.headers.get(SESSION_USER_HEADER)).toBe('user-a');
  });

  it('only removes the guard it installed', async () => {
    const removeFirst = configureSessionGuard({ getUserId: () => 'user-a', onMismatch: vi.fn() });
    removeGuard = configureSessionGuard({ getUserId: () => 'user-b', onMismatch: vi.fn() });
    removeFirst();

    await apiClient.get('/boards');

    expect(sent[0]?.headers.get(SESSION_USER_HEADER)).toBe('user-b');
  });
});
