import axios, { type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/authStore.js';

export const api = axios.create({
  baseURL: '/api',
});

type SessionRequest = InternalAxiosRequestConfig & { retried?: boolean; sessionKey?: string | null };

api.interceptors.request.use((config) => {
  const { token, refreshToken } = useAuthStore.getState();
  (config as SessionRequest).sessionKey = refreshToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// A separate client prevents recursive refresh requests.
export const sessionApi = axios.create({ baseURL: '/api' });
const refreshing = new Map<string, Promise<string>>();

function endSession() {
  useAuthStore.getState().logout();
  if (window.location.pathname !== '/login') window.location.assign('/login');
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config as SessionRequest | undefined;
    if (error.response?.status !== 401 || !request || request.url?.startsWith('/auth/')) {
      return Promise.reject(error);
    }
    const session = useAuthStore.getState();
    // Never replay an old user's action under a different signed-in account.
    if (request.sessionKey !== session.refreshToken) return Promise.reject(error);
    if (request.retried || !session.refreshToken) {
      endSession();
      return Promise.reject(error);
    }
    request.retried = true;
    try {
      // A delayed 401 may belong to an access token already replaced.
      if (request.headers.Authorization === `Bearer ${session.token}`) {
        const expectedRefreshToken = session.refreshToken;
        if (!refreshing.has(expectedRefreshToken)) {
          const pending = sessionApi.post('/auth/refresh', { refreshToken: expectedRefreshToken })
            .then(({ data }) => {
              if (useAuthStore.getState().refreshToken !== expectedRefreshToken) {
                throw new Error('Сесію завершено');
              }
              useAuthStore.getState().refreshSession(data.accessToken, data.user);
              return data.accessToken as string;
            })
            .finally(() => { refreshing.delete(expectedRefreshToken); });
          refreshing.set(expectedRefreshToken, pending);
        }
        await refreshing.get(expectedRefreshToken);
      }
      if (!useAuthStore.getState().token || useAuthStore.getState().refreshToken !== session.refreshToken) return Promise.reject(error);
      return api.request(request);
    } catch (refreshError) {
      // Keep the session when the server or connection is temporarily unavailable.
      if (axios.isAxiosError(refreshError) && refreshError.response?.status === 401 &&
          useAuthStore.getState().refreshToken === session.refreshToken) endSession();
      return Promise.reject(refreshError);
    }
  }
);
