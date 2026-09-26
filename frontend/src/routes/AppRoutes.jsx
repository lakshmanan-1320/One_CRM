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
import UserManagement from '../pages/platform/users/UserManagement';
import CreateUser from '../pages/platform/users/CreateUser';
import SubscriptionManagement from '../pages/platform/subscriptions/SubscriptionManagement';
import CreateSubscription from '../pages/platform/subscriptions/CreateSubscription';
import PaymentsBilling from '../pages/platform/subscriptions/PaymentsBilling';


function RootRedirect() {
  return <Navigate to="/dashboard" replace />;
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
          <Route path="/platform/users" element={<UserManagement />} />
          <Route path="/platform/users/create" element={<CreateUser />} />
          <Route path="/platform/subscriptions" element={<SubscriptionManagement />} />
          <Route path="/platform/subscriptions/create" element={<CreateSubscription />} />
          <Route path="/platform/subscriptions/billing" element={<PaymentsBilling />} />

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
