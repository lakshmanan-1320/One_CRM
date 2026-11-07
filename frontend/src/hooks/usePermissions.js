import { useAuth } from './useAuth';

/**
 * usePermissions hook:
 * Obtains permissions for the current authenticated user session.
 * 
 * Data Origin:
 * 1. Backend /panel/me (panel.service.js -> getPermissions/getRolePermissions)
 *    reads role_permissions joined with permissions from the tenant database.
 * 2. AuthContext hydrates 'me' upon authentication and stores permissions in session state.
 * 3. Returns { permissions, isClientAdmin, hasPermission, hasAnyPermission }.
 */
export function usePermissions() {
  const { user, panel, me, permissions: ctxPermissions } = useAuth();
  
  const permissionsList = 
    (Array.isArray(ctxPermissions) && ctxPermissions.length > 0)
      ? ctxPermissions
      : (Array.isArray(me?.permissions) && me.permissions.length > 0)
        ? me.permissions
        : (Array.isArray(user?.permissions) && user.permissions.length > 0)
          ? user.permissions
          : [];

  const isClientAdmin = panel === 'client_admin' || Boolean(user?.is_client_admin);

  const hasPermission = (permissionCode) => {
    if (isClientAdmin) return true;
    return permissionsList.includes(permissionCode);
  };

  const hasAnyPermission = (...codes) => {
    if (isClientAdmin) return true;
    return codes.some((code) => permissionsList.includes(code));
  };

  return {
    permissions: permissionsList,
    isClientAdmin,
    hasPermission,
    hasAnyPermission,
  };
}

export default usePermissions;
