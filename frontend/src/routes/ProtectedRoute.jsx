import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Loader from '../components/ui/Loader';

export function ProtectedRoute({ allowedPanel }) {
  const { isAuthenticated, isCheckingAuth, panel, navigation } = useAuth();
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

  if (panel !== 'client_admin' && panel !== 'super_admin' && location.pathname.startsWith('/module/')) {
    const current = `${location.pathname}${location.search}`;
    const allowedPaths = (navigation || []).flatMap((item) =>
      (item.subItems || []).map((subItem) => typeof subItem === 'string' ? null : subItem.path),
    ).filter(Boolean);
    const allowed = current === '/dashboard' || allowedPaths.some((path) => {
      const [pathName, query] = path.split('?');
      if (pathName !== location.pathname) return false;
      return !query || `?${query}` === location.search;
    });
    if (!allowed) return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;
