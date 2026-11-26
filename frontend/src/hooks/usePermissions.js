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
  const { user, panel, permissions: ctxPermissions, navigation = [] } = useAuth();
  
  const permissionsList = [...new Set([
    ...(Array.isArray(ctxPermissions) ? ctxPermissions : []),
    ...(Array.isArray(user?.permissions) ? user.permissions : []),
  ])];

  const isClientAdmin = panel === 'client_admin' || Boolean(user?.is_client_admin);

  const hasNavigationAction = (permissionCode) => {
    const parts = String(permissionCode || '').split('.');
    if (parts.length < 2) return false;
    const action = parts.pop();
    const menuKey = parts.shift();
    const submenuKey = parts.join('.');
    const menu = navigation.find((item) => (item.key || item.module) === menuKey);
    if (!menu) return false;
    const page = submenuKey
      ? (menu.subItems || []).find((item) => item.key === submenuKey)
      : menu;
    return Boolean(page?.actions?.includes(action));
  };

  const hasPermission = (permissionCode) => {
    if (isClientAdmin) return true;
    return permissionsList.includes(permissionCode) || hasNavigationAction(permissionCode);
  };

  const hasAnyPermission = (...codes) => {
    if (isClientAdmin) return true;
    return codes.some((code) => permissionsList.includes(code) || hasNavigationAction(code));
  };

  return {
    permissions: permissionsList,
    isClientAdmin,
    hasPermission,
    hasAnyPermission,
  };
}

export default usePermissions;
