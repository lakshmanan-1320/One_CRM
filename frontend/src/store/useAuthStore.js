/**
 * frontend/src/store/useAuthStore.js
 *
 * Central Zustand Authentication Store.
 * Single source of truth for platform & tenant authentication state.
 * Uses Zustand's persist middleware for automatic hydration on page refresh.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import authService from '../services/authService';

export const useAuthStore = create(
  persist(
    (set, get) => ({
      // --- Persisted State ---
      accessToken: null,
      refreshToken: null,
      user: null,
      panel: null,
      navigation: [],
      permissions: [],
      enabledFeatures: [],
      isAuthenticated: false,

      // --- Volatile UI State ---
      isLoading: false,
      isCheckingAuth: true,
      error: null,

      // --- Actions ---

      /**
       * Unified login (automatically routes based on workspace domain/subdomain).
       */
      login: async ({ email, password }) => {
        set({ isLoading: true, error: null });
        try {
          const loginData = await authService.login({ email, password });
          const { accessToken, refreshToken } = loginData;

          set({
            accessToken,
            refreshToken,
            panel: loginData.panel || 'client_admin',
            user: loginData.user || null,
            navigation: [],
            permissions: [],
            enabledFeatures: [],
            isAuthenticated: true,
          });

          // Fetch active navigation and permissions
          try {
            const meData = await authService.getMe();
            set({
              navigation: meData.navigation || [],
              permissions: meData.permissions || [],
              enabledFeatures: meData.enabledFeatures || [],
              panel: meData.panel || loginData.panel || 'client_admin',
              user: meData.user || loginData.user,
              isLoading: false,
              isCheckingAuth: false,
              error: null,
            });
          } catch (meErr) {
            console.warn('[useAuthStore] /panel/me call warning after login:', meErr);
            set({ isLoading: false, isCheckingAuth: false });
          }

          return { success: true, panel: loginData.panel || 'client_admin' };
        } catch (err) {
          const message =
            err.response?.data?.error?.message ||
            err.response?.data?.message ||
            err.message ||
            'Authentication failed. Please check your credentials.';

          set({
            error: message,
            isLoading: false,
            isAuthenticated: false,
            accessToken: null,
            refreshToken: null,
            user: null,
            panel: null,
            navigation: [],
            permissions: [],
            enabledFeatures: [],
          });

          return { success: false, error: message };
        }
      },

      /**
       * Super Admin platform login.
       * Authenticates against Master Database, stores tokens, fetches panel/navigation.
       */
      loginSuperAdmin: async ({ email, password }) => {
        set({ isLoading: true, error: null });
        try {
          // 1. Authenticate with platform login endpoint
          const loginData = await authService.loginPlatform({ email, password });
          const { accessToken, refreshToken } = loginData;

          // Save tokens first so subsequent API calls include the Bearer token
          set({
            accessToken,
            refreshToken,
            panel: loginData.panel || (loginData.user?.role === 'super_admin' ? 'super_admin' : 'platform_user'),
            user: loginData.user || null,
            navigation: [],
            permissions: [],
            enabledFeatures: [],
            isAuthenticated: true,
          });

          // 2. Immediately fetch /panel/me to get complete platform navigation
          try {
            const meData = await authService.getMe();
            set({
              navigation: meData.navigation || [],
              permissions: meData.permissions || [],
              enabledFeatures: meData.enabledFeatures || [],
              panel: meData.panel || (meData.user?.role === 'super_admin' ? 'super_admin' : 'platform_user'),
              user: meData.user || loginData.user,
              isLoading: false,
              isCheckingAuth: false,
              error: null,
            });
          } catch (meErr) {
            console.warn('[useAuthStore] /panel/me call warning after login:', meErr);
            set({ isLoading: false, isCheckingAuth: false });
          }

          return { success: true, panel: loginData.panel || (loginData.user?.role === 'super_admin' ? 'super_admin' : 'platform_user') };
        } catch (err) {
          const message =
            err.response?.data?.error?.message ||
            err.response?.data?.message ||
            err.message ||
            'Authentication failed. Please check your credentials.';

          set({
            error: message,
            isLoading: false,
            isAuthenticated: false,
            accessToken: null,
            refreshToken: null,
            user: null,
            panel: null,
            navigation: [],
            enabledFeatures: [],
          });

          return { success: false, error: message };
        }
      },

      /**
       * Initialize and verify session upon application startup / page refresh.
       */
      initializeAuth: async () => {
        const { accessToken } = get();
        if (!accessToken) {
          set({ isCheckingAuth: false, isAuthenticated: false });
          return;
        }

        set({ isCheckingAuth: true });
        try {
          const meData = await authService.getMe();
          set({
            navigation: meData.navigation || [],
            permissions: meData.permissions || [],
            enabledFeatures: meData.enabledFeatures || [],
            panel: meData.panel || 'super_admin',
            user: meData.user || get().user,
            isAuthenticated: true,
            isCheckingAuth: false,
            error: null,
          });
        } catch (err) {
          console.warn('[useAuthStore] Stored token verification failed on init:', err);
          get().logout();
        } finally {
          set({ isCheckingAuth: false });
        }
      },

      /**
       * Update accessToken in store (used by 401 response interceptor retry queue).
       */
      setAccessToken: (accessToken) => {
        set({ accessToken });
      },

      /**
       * Update token pair in store.
       */
      setTokens: ({ accessToken, refreshToken }) => {
        set({ accessToken, refreshToken });
      },

      /**
       * Clear all authentication state and logout.
       */
      logout: () => {
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          panel: null,
          navigation: [],
          permissions: [],
          enabledFeatures: [],
          isAuthenticated: false,
          isCheckingAuth: false,
          isLoading: false,
          error: null,
        });
        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem('crm_auth_store');
            localStorage.removeItem('crm_session');
            localStorage.removeItem('crm_access_token');
            sessionStorage.clear();
          } catch (e) {}
        }
      },

      /**
       * Clear current error message.
       */
      clearError: () => set({ error: null }),
    }),
    {
      name: 'crm_auth_store', // Key used in storage
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
        panel: state.panel,
        navigation: state.navigation,
        permissions: state.permissions,
        enabledFeatures: state.enabledFeatures,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

export default useAuthStore;
