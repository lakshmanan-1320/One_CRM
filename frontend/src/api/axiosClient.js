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

// ── Request Interceptor ───────────────────────────────────────────────────────
axiosClient.interceptors.request.use(
  (config) => {
    // Read the current active accessToken from Zustand store (single source of truth)
    const token = useAuthStore.getState().accessToken;
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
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
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const url = originalRequest?.url || '';

    // If not a 401 or no request config, propagate error immediately
    if (status !== 401 || !originalRequest) {
      return Promise.reject(error);
    }

    // Do NOT attempt refresh on login or refresh endpoints themselves
    const isAuthEndpoint =
      url.includes(ENDPOINTS.AUTH.PLATFORM_LOGIN) ||
      url.includes(ENDPOINTS.AUTH.LOGIN) ||
      url.includes(ENDPOINTS.AUTH.REFRESH);

    if (isAuthEndpoint || originalRequest._retry) {
      return Promise.reject(error);
    }

    const { refreshToken, logout, setTokens } = useAuthStore.getState();

    // If no refreshToken exists, immediately logout and reject
    if (!refreshToken) {
      logout();
      return Promise.reject(error);
    }

    if (isRefreshing) {
      // If a refresh is already in progress, enqueue this request
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      })
        .then((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return axiosClient(originalRequest);
        })
        .catch((err) => Promise.reject(err));
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      // Request new token pair using clean unintercepted axios instance
      const response = await axios.post(`${baseURL}${ENDPOINTS.AUTH.REFRESH}`, {
        refreshToken,
      });

      const data = response.data?.data || response.data;
      const newAccessToken = data.accessToken;
      const newRefreshToken = data.refreshToken || refreshToken;

      // Update Zustand store with the fresh tokens
      setTokens({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
      });

      // Update header on the original request
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;

      // Release all queued requests with the new token
      processQueue(null, newAccessToken);

      return axiosClient(originalRequest);
    } catch (refreshErr) {
      // Refresh failed — clear session and reject queued requests
      processQueue(refreshErr, null);
      logout();

      if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
        window.location.href = '/superadmin/login';
      }

      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  }
);

export default axiosClient;
