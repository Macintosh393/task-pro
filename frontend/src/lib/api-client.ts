import axios, { isAxiosError, type InternalAxiosRequestConfig } from 'axios';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

/**
 * Names the user this tab shows. Session cookies are shared by every tab, so after an account
 * switch in another tab the server answers 409 instead of acting under the other account.
 */
export const SESSION_USER_HEADER = 'X-Session-User';
export const SESSION_USER_MISMATCH = 'SESSION_USER_MISMATCH';

interface SessionGuard {
  getUserId: () => string | null;
  onMismatch: () => void;
}

let sessionGuard: SessionGuard | null = null;

/** Installs the session check for every request; returns a function that removes it. */
export function configureSessionGuard(guard: SessionGuard): () => void {
  sessionGuard = guard;
  return () => {
    if (sessionGuard === guard) sessionGuard = null;
  };
}

// The identity check itself must learn who the session belongs to, so it never names a user.
function isIdentityCheck(config: InternalAxiosRequestConfig): boolean {
  return config.url === '/users/me' && (config.method ?? 'get').toLowerCase() === 'get';
}

export function isSessionUserMismatch(error: unknown): boolean {
  if (!isAxiosError(error) || error.response?.status !== 409) return false;
  const data: unknown = error.response.data;
  return (
    typeof data === 'object' &&
    data !== null &&
    'error' in data &&
    data.error === SESSION_USER_MISMATCH
  );
}

apiClient.interceptors.request.use((config) => {
  const userId = sessionGuard?.getUserId() ?? null;
  if (userId !== null && !isIdentityCheck(config)) {
    config.headers.set(SESSION_USER_HEADER, userId);
  }
  return config;
});

let refreshPromise: Promise<unknown> | null = null;

// Interceptor to handle token refresh automatically on 401
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (isSessionUserMismatch(error)) {
      sessionGuard?.onMismatch();
      return Promise.reject(error);
    }

    // Endpoints that should not trigger automatic refresh
    const isAuthRoute =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/refresh') ||
      originalRequest?.url?.includes('/auth/register');

    if (error.response?.status === 401 && !originalRequest?._retry && !isAuthRoute) {
      originalRequest._retry = true;

      try {
        if (!refreshPromise) {
          refreshPromise = apiClient.post('/auth/refresh').finally(() => {
            refreshPromise = null;
          });
        }
        await refreshPromise;
        return apiClient(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);
