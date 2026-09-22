/**
 * frontend/src/hooks/useAuth.js
 *
 * Lightweight compatibility wrapper around Zustand's useAuthStore.
 * Provides identical shape and selectors for existing components.
 */

import useAuthStore from '../store/useAuthStore';

export function useAuth() {
  const user = useAuthStore((state) => state.user);
  const panel = useAuthStore((state) => state.panel);
  const navigation = useAuthStore((state) => state.navigation);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isCheckingAuth = useAuthStore((state) => state.isCheckingAuth);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const loginSuperAdmin = useAuthStore((state) => state.loginSuperAdmin);
  const logout = useAuthStore((state) => state.logout);
  const clearError = useAuthStore((state) => state.clearError);

  const panelTitle =
    panel === 'super_admin'
      ? 'Super Admin'
      : panel === 'client_admin'
        ? 'Client Admin'
        : panel
          ? panel.charAt(0).toUpperCase() + panel.slice(1)
          : 'Workspace';

  return {
    user,
    tenant: panel === 'super_admin' ? { name: 'Platform Master' } : null,
    panel,
    panelTitle,
    navigation,
    isAuthenticated,
    isCheckingAuth,
    isLoading,
    error,
    loginSuperAdmin,
    login: loginSuperAdmin, // compatibility alias
    logout,
    clearError,
  };
}

export default useAuth;
