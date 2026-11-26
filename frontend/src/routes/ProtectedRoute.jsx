import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Loader from '../components/ui/Loader';

const ACTIVITY_SUBMENU_ROUTES = {
  '/module/tasks': new Set(['task']),
  '/module/notes': new Set(['notes']),
  '/module/follow-ups': new Set(['follow-ups', 'followups']),
};

const collectNavigationPaths = (items = []) => items.flatMap((item) => [
  item.path,
  ...collectNavigationPaths(item.subItems || []),
]).filter(Boolean);

export function ProtectedRoute({ allowedPanel }) {
  const { isAuthenticated, isCheckingAuth, panel, navigation, user } = useAuth();
  const location = useLocation();

  if (isCheckingAuth) {
    return <Loader fullScreen message="Checking workspace session…" />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  // If a specific panel is required, redirect unauthorized panels
  if (allowedPanel && panel !== allowedPanel) {
    return <Navigate to="/dashboard" replace />;
  }

  // Platform users only receive navigation entries for pages with view access.
  // Keep the router in sync so restricted page components never make a batch of
  // API calls that each return a separate 403 toast.
  const isPlatformUser = panel === 'platform_user' || user?.type === 'platform';
  const isSuperAdmin = panel === 'super_admin' || user?.role === 'super_admin';
  if (isPlatformUser && !isSuperAdmin) {
    const allowedPaths = collectNavigationPaths(navigation || []);
    const currentPath = location.pathname;
    const hasPageAccess = allowedPaths.some((path) =>
      currentPath === path || currentPath.startsWith(`${path}/`)
    );

    if (!hasPageAccess) {
      const firstAllowedPath = allowedPaths[0];
      if (firstAllowedPath && currentPath !== firstAllowedPath) {
        return <Navigate to={firstAllowedPath} replace />;
      }
      if (firstAllowedPath) return null;

      return (
        <div role="status" style={{ padding: 32, textAlign: 'center' }}>
          <h2>Access not assigned</h2>
          <p>Contact your Super Admin to request access to a platform page.</p>
        </div>
      );
    }
  }

  if (panel !== 'super_admin' && location.pathname.startsWith('/module/')) {
    // Client Admin's sidebar contains core fallback entries that can be absent
    // from older tenants' server navigation catalog until their migrations run.
    // Keep the Documents routes in sync with that visible Client Admin menu.
    const isClientAdmin = panel === 'client_admin' || user?.is_client_admin || user?.role === 'client_admin';
    const isClientAdminDocumentsRoute = isClientAdmin && (
      location.pathname === '/module/documents' || location.pathname.startsWith('/module/documents/')
    );
    // Client Admin's fallback Activities menu keeps these core links available
    // even when an older tenant has no Activities entry in /panel/me yet.
    const isClientAdminActivityRoute = isClientAdmin && Object.hasOwn(ACTIVITY_SUBMENU_ROUTES, location.pathname);
    const hasActivitySubmenuAccess = (navigation || []).some((item) =>
      item.key === 'activities' && (item.subItems || []).some((subItem) => {
        const label = typeof subItem === 'string' ? subItem : subItem.label;
        const key = String(typeof subItem === 'object' && subItem.key ? subItem.key : label || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        const path = typeof subItem === 'object' ? subItem.path : null;
        return path?.split('?')[0] === location.pathname
          || ACTIVITY_SUBMENU_ROUTES[location.pathname]?.has(key);
      })
    );
    const isAllowedActivitySubmenuRoute = Object.hasOwn(ACTIVITY_SUBMENU_ROUTES, location.pathname)
      && (isClientAdminActivityRoute || hasActivitySubmenuAccess);
    const isActivitiesCalendarRoute = ['/module/calendar', '/module/meetings'].includes(location.pathname)
      && (isClientAdmin || (navigation || []).some((item) => item.key === 'activities'));
    if (isClientAdminDocumentsRoute || isAllowedActivitySubmenuRoute || isActivitiesCalendarRoute) return <Outlet />;

    const isAlwaysAllowed = (navigation || []).some((item) => {
      if (!(item.alwaysAllowed || item.isAlwaysAllowed)) return false;
      const paths = [
        item.path,
        ...(item.subItems || []).map((subItem) =>
          typeof subItem === 'string' ? null : subItem.path
        ),
      ].filter(Boolean);
      return paths.some((path) => {
        const [pathName] = path.split('?');
        return location.pathname === pathName || location.pathname.startsWith(`${pathName}/`);
      });
    });

    if (isAlwaysAllowed) {
      return <Outlet />;
    }
    const current = `${location.pathname}${location.search}`;
    const allowedPaths = collectNavigationPaths(navigation || []);
    const dashboardGranted = (navigation || []).some((item) => item.key === 'dashboard');
    const allowed = (current === '/dashboard' && dashboardGranted) || allowedPaths.some((path) => {
      const [pathName, query] = path.split('?');
      if (pathName === location.pathname) return !query || `?${query}` === location.search;
      // A navigation entry grants its nested pages too (for example,
      // /module/leads also grants /module/leads/:id/timeline).
      return !query && location.pathname.startsWith(`${pathName}/`);
    });
    if (!allowed) {
      const firstAllowedPath = allowedPaths.find((path) => path && path !== '/');
      if (firstAllowedPath && firstAllowedPath !== location.pathname) {
        return <Navigate to={firstAllowedPath} replace />;
      }
      return (
        <div role="status" style={{ padding: 32, textAlign: 'center' }}>
          <h2>Access not assigned</h2>
          <p>Contact your Client Admin to request access to this page.</p>
        </div>
      );
    }
  }

  return <Outlet />;
}

export default ProtectedRoute;
