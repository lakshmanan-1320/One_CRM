import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Loader from '../components/ui/Loader';

export function ProtectedRoute({ allowedPanel }) {
  const { isAuthenticated, isCheckingAuth, panel } = useAuth();
  const location = useLocation();

  if (isCheckingAuth) {
    return <Loader fullScreen message="Checking workspace session…" />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  // If a specific panel is required, redirect unauthorized panels
  if (allowedPanel && panel !== allowedPanel) {
    const destination = panel === 'super_admin' ? '/platform/clients' : '/dashboard';
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;
