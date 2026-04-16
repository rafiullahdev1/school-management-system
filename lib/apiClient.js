/**
 * lib/apiClient.js
 *
 * Pre-configured Axios instance with transparent JWT refresh.
 *
 * Token storage strategy
 * ──────────────────────
 * Access tokens live in module-level memory (not localStorage, not a cookie).
 * - Survives React re-renders and component unmounts.
 * - Lost on hard page refresh → the interceptor silently restores it by
 *   calling /api/auth/refresh on the first 401, before any UI flicker.
 * - Never accessible to XSS (unlike localStorage).
 *
 * Refresh-token cookie
 * ────────────────────
 * The server sets an httpOnly, SameSite=Lax cookie named `sms_refresh`.
 * `withCredentials: true` ensures the browser sends it on every request to
 * the same origin — including the /api/auth/refresh call inside this file.
 *
 * Refresh race condition guard
 * ────────────────────────────
 * If multiple requests fail with 401 simultaneously (e.g. initial page load),
 * only ONE /api/auth/refresh call is made.  All others are queued and replayed
 * once the single refresh resolves.
 *
 * Usage
 * ─────
 *   import apiClient, { setAccessToken, clearAccessToken } from '@/lib/apiClient';
 *
 *   // after login:
 *   setAccessToken(res.data.accessToken);
 *
 *   // making an authenticated request:
 *   const { data } = await apiClient.get('/schools');
 *
 *   // after logout:
 *   clearAccessToken();
 */
import axios from 'axios';

// ─── In-memory token store ────────────────────────────────────────────────────

let _accessToken = null;

export const setAccessToken = (token) => {
  _accessToken = token;
};
export const getAccessToken = () => _accessToken;
export const clearAccessToken = () => {
  _accessToken = null;
};

// ─── Axios instance ───────────────────────────────────────────────────────────

const apiClient = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  // Send the httpOnly refresh-token cookie on every same-origin request
  withCredentials: true,
});

// ─── Request interceptor: attach access token ────────────────────────────────

apiClient.interceptors.request.use((config) => {
  if (_accessToken) {
    config.headers.Authorization = `Bearer ${_accessToken}`;
  }
  return config;
});

// ─── Response interceptor: transparent token refresh ─────────────────────────

let _isRefreshing = false;
let _waitQueue = []; // { resolve, reject }[]

/** Drain the queue once a refresh attempt completes. */
function flushQueue(error, newToken) {
  _waitQueue.forEach((p) => (error ? p.reject(error) : p.resolve(newToken)));
  _waitQueue = [];
}

apiClient.interceptors.response.use(
  // Pass through all successful responses
  (response) => response,

  async (error) => {
    const original = error.config;

    const code = error.response?.data?.code;
    const isTokenExpired =
      error.response?.status === 401 && (code === 'TOKEN_EXPIRED' || code === 'TOKEN_MISSING');

    // Not a token error, or we've already retried → propagate
    if (!isTokenExpired || original._retry) {
      return Promise.reject(error);
    }

    // ── Concurrent 401s: queue them while one refresh is in-flight ───────────
    if (_isRefreshing) {
      return new Promise((resolve, reject) => {
        _waitQueue.push({ resolve, reject });
      }).then((token) => {
        original.headers.Authorization = `Bearer ${token}`;
        return apiClient(original);
      });
    }

    // ── First 401: kick off the refresh ──────────────────────────────────────
    original._retry = true;
    _isRefreshing = true;

    try {
      // Use a raw axios call (NOT apiClient) to avoid re-triggering this interceptor
      const { data } = await axios.post('/api/auth/refresh', {}, { withCredentials: true });

      setAccessToken(data.accessToken);
      flushQueue(null, data.accessToken);

      // Replay the original failed request with the new token
      original.headers.Authorization = `Bearer ${data.accessToken}`;
      return apiClient(original);
    } catch (refreshError) {
      // Refresh failed (expired / revoked) → user must log in again
      flushQueue(refreshError, null);
      clearAccessToken();

      if (typeof window !== 'undefined') {
        window.location.replace('/auth/login');
      }

      return Promise.reject(refreshError);
    } finally {
      _isRefreshing = false;
    }
  }
);

export default apiClient;
