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
  const permissions = useAuthStore((state) => state.permissions);
  const enabledFeatures = useAuthStore((state) => state.enabledFeatures);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isCheckingAuth = useAuthStore((state) => state.isCheckingAuth);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const loginSuperAdmin = useAuthStore((state) => state.loginSuperAdmin);
  const logout = useAuthStore((state) => state.logout);
  const clearError = useAuthStore((state) => state.clearError);

  const isSuperAdmin = user?.role === 'super_admin' || panel === 'super_admin';
  const isPlatform =
    isSuperAdmin ||
    user?.type === 'platform' ||
    panel === 'platform_user' ||
    panel === 'platform';

  const isTenant = !isPlatform;

  const panelTitle =
    isSuperAdmin
      ? 'Super Admin'
      : panel === 'client_admin'
        ? 'Client Admin'
        : isPlatform
          ? 'Platform Portal'
          : panel
            ? panel.charAt(0).toUpperCase() + panel.slice(1)
            : 'Workspace';

  return {
    user,
    tenant: isSuperAdmin
      ? { name: 'Platform Master' }
      : {
          tenant_id: user?.tenant_id || (isTenant ? 'tenant' : null),
          name: user?.tenant_name || 'Client Workspace',
        },
    panel,
    panelTitle,
    isSuperAdmin,
    isTenant,
    navigation,
    permissions,
    enabledFeatures,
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
