import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import AppLayout from '../layouts/AppLayout';
import AuthLayout from '../layouts/AuthLayout';
import LoginPage from '../features/auth/pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import DataPage from '../pages/DataPage';
import NotFoundPage from '../pages/NotFoundPage';

import ClientManagementPage from '../pages/ClientManagementPage';
import CreateClientPage from '../features/clients/pages/CreateClientPage';

import useAuthStore from '../store/useAuthStore';

function RootRedirect() {
  const panel = useAuthStore((state) => state.panel);
  return <Navigate to={panel === 'super_admin' ? '/platform/clients' : '/dashboard'} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Authentication Routes - Single Common Login Route */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/superadmin/login" element={<Navigate to="/login" replace />} />
      </Route>

      {/* Protected Application Routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/platform" element={<ClientManagementPage />} />
          <Route path="/platform/clients" element={<ClientManagementPage />} />
          <Route path="/platform/clients/create" element={<CreateClientPage />} />
          <Route path="/superadmin/clients/create" element={<CreateClientPage />} />

          {/* Module Routes for CRM & Industry Navigation */}
          <Route path="/module/:type" element={<DataPage />} />
          <Route path="/crm/:type" element={<DataPage />} />
          <Route path="/platform/:type" element={<ClientManagementPage />} />

          {/* Catch-all Not Found inside Layout */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      {/* Root Fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default AppRoutes;
