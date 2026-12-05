/**
 * frontend/src/api/axiosClient.js
 *
 * Central Axios instance for all API communications.
 * - Injects Bearer token directly from Zustand store
 * - Handles 401 Unauthorized via token refresh queue & automatic request replay
 */

import axios from 'axios';
import useAuthStore from '../store/useAuthStore';
import { ENDPOINTS } from './endpoints';

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const axiosClient = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// UI-only mode: answer every request with in-browser dummy data (npm run dev:mock).
export const IS_MOCK_API = import.meta.env.VITE_MOCK_API === 'true';
if (IS_MOCK_API) {
  // Lazy import keeps the mock code out of normal (non-mock) bundles.
  const mockAdapter = (config) => import('../mock/mockAdapter').then((m) => m.mockAdapter(config));
  axiosClient.defaults.adapter = mockAdapter;
  axios.defaults.adapter = mockAdapter; // covers the bare axios.post used for token refresh
  console.info('%c[mock] API mock mode is ON. No backend is used.', 'color:#ea580c;font-weight:bold');
}

// ── Request Interceptor ───────────────────────────────────────────────────────
axiosClient.interceptors.request.use(
  (config) => {
    // Read the current active accessToken from Zustand store (single source of truth).
    // Always replace a previously attached value: requests replayed after a token
    // refresh must not keep sending the expired Authorization header.
    const token = useAuthStore.getState().accessToken;
    config.headers = config.headers || {};
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    } else if (typeof config.headers.delete === 'function') {
      config.headers.delete('Authorization');
    } else {
      delete config.headers.Authorization;
    }

    // Attach active window hostname as X-Tenant-Domain for tenant resolution
    if (typeof window !== 'undefined' && window.location?.hostname) {
      config.headers['X-Tenant-Domain'] = window.location.hostname;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response Interceptor with 401 Refresh Queue ──────────────────────────────
let refreshPromise = null;

function tokenExpiresSoon(token) {
  try {
    const payloadPart = token.split('.')[1];
    const unpadded = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const base64 = unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '=');
    const payload = JSON.parse(window.atob(base64));
    return !payload.exp || payload.exp * 1000 <= Date.now() + 60_000;
  } catch {
    return true;
  }
}

function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  const { refreshToken, logout, setTokens } = useAuthStore.getState();
  if (!refreshToken) {
    logout();
    return Promise.reject(new Error('Your session expired. Please sign in again.'));
  }

  refreshPromise = axios
    .post(`${baseURL}${ENDPOINTS.AUTH.REFRESH}`, { refreshToken })
    .then((response) => {
      const data = response.data?.data || response.data;
      if (!data.accessToken) throw new Error('The session refresh did not return an access token.');
      setTokens({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken || refreshToken,
      });
      return data.accessToken;
    })
    .catch((error) => {
      logout();
      if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
        window.location.href = '/login';
      }
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

export function refreshSession() {
  return refreshAccessToken();
}

axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const url = originalRequest?.url || '';
    const errorCode = error.response?.data?.error?.code;

    // If not a 401 or no request config, propagate error immediately
    if (status !== 401 || !originalRequest) {
      return Promise.reject(error);
    }

    // Provider APIs can also return 401 (for example, a revoked Zoho token).
    // Only refresh the CRM session for errors produced by CRM authentication;
    // otherwise a provider failure incorrectly logs the user out of the client panel.
    const refreshableAuthErrors = new Set(['AUTH_REQUIRED', 'INVALID_TOKEN', 'TOKEN_EXPIRED']);
    const terminalAuthErrors = new Set([
      'ACCOUNT_INACTIVE',
      'TOKEN_REVOKED',
      'TENANT_MISMATCH',
      'MALFORMED_PLATFORM_TOKEN',
      'MALFORMED_TENANT_TOKEN',
      'UNKNOWN_TOKEN_TYPE',
    ]);

    if (!refreshableAuthErrors.has(errorCode)) {
      if (terminalAuthErrors.has(errorCode)) {
        const { logout } = useAuthStore.getState();
        logout();
        if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
          window.location.href = '/login';
        }
      }
      return Promise.reject(error);
    }

    // Do NOT attempt refresh on login or refresh endpoints themselves
    const isAuthEndpoint =
      url.includes(ENDPOINTS.AUTH.PLATFORM_LOGIN) ||
      url.includes(ENDPOINTS.AUTH.LOGIN) ||
      url.includes(ENDPOINTS.AUTH.REFRESH);

    if (isAuthEndpoint) {
      return Promise.reject(error);
    }

    if (originalRequest._retry) {
      const { logout } = useAuthStore.getState();
      logout();
      if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
        window.location.href = '/login';
      }
      return Promise.reject(error);
    }

    originalRequest._retry = true;
    try {
      const newAccessToken = await refreshAccessToken();
      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return axiosClient(originalRequest);
    } catch {
      return Promise.reject(error);
    }
  }
);

axiosClient.interceptors.request.use(async (config) => {
  const url = config.url || '';
  const isAuthEndpoint =
    url.includes(ENDPOINTS.AUTH.PLATFORM_LOGIN) ||
    url.includes(ENDPOINTS.AUTH.LOGIN) ||
    url.includes(ENDPOINTS.AUTH.REFRESH);
  const token = useAuthStore.getState().accessToken;
  if (!isAuthEndpoint && token && tokenExpiresSoon(token)) {
    await refreshAccessToken();
  }
  return config;
});

export default axiosClient;
