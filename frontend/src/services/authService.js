/**
 * frontend/src/services/authService.js
 *
 * Authentication service functions invoking the central axiosClient.
 */

import axiosClient from '../api/axiosClient';
import { ENDPOINTS } from '../api/endpoints';

export const authService = {
  /**
   * Unified login that automatically routes between Tenant login and Super Admin platform login
   * based on the active domain/subdomain.
   */
  login: async ({ email, password }) => {
    const hostname = typeof window !== 'undefined' ? (window.location?.hostname || '').toLowerCase() : '';
    const isTenant =
      (hostname.endsWith('.localhost') && hostname !== 'localhost') ||
      (hostname.includes('.') && !['localhost', '127.0.0.1', 'admin.yourcrm.com', 'platform.yourcrm.com'].includes(hostname));

    const endpoint = isTenant ? ENDPOINTS.AUTH.LOGIN : ENDPOINTS.AUTH.PLATFORM_LOGIN;
    const response = await axiosClient.post(endpoint, {
      email,
      password,
    });
    return response.data?.data ?? response.data;
  },

  /**
   * Super Admin login (direct to Master Database).
   * @param {object} credentials
   * @param {string} credentials.email
   * @param {string} credentials.password
   * @returns {Promise<{ accessToken, refreshToken, panel, user }>}
   */
  loginPlatform: async ({ email, password }) => {
    const response = await axiosClient.post(ENDPOINTS.AUTH.PLATFORM_LOGIN, {
      email,
      password,
    });
    return response.data?.data ?? response.data;
  },

  /**
   * Tenant user / Client Admin login (Tenant Database via tenant resolution).
   * @param {object} credentials
   * @param {string} credentials.email
   * @param {string} credentials.password
   * @returns {Promise<{ accessToken, refreshToken, panel, user }>}
   */
  loginTenant: async ({ email, password }) => {
    const response = await axiosClient.post(ENDPOINTS.AUTH.LOGIN, {
      email,
      password,
    });
    return response.data?.data ?? response.data;
  },

  /**
   * Fetch current session profile and dynamic navigation items.
   * @returns {Promise<{ panel, navigation, user }>}
   */
  getMe: async () => {
    const response = await axiosClient.get(ENDPOINTS.PANEL.ME);
    return response.data?.data ?? response.data;
  },

  /**
   * Explicitly refresh the access token.
   * @param {string} refreshToken
   * @returns {Promise<{ accessToken, refreshToken }>}
   */
  refreshToken: async (refreshToken) => {
    const response = await axiosClient.post(ENDPOINTS.AUTH.REFRESH, {
      refreshToken,
    });
    return response.data?.data ?? response.data;
  },
};

export default authService;
