import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import ProtectedRoute from './ProtectedRoute';
import AppLayout from '../layouts/AppLayout';
import AuthLayout from '../layouts/AuthLayout';

import LoginPage from '../features/auth/pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import DataPage from '../pages/DataPage';
import NotFoundPage from '../pages/NotFoundPage';
import AuditLogsPage from '../pages/AuditLogsPage';
import ClientManagementPage from '../pages/ClientManagementPage';
import CreateClientPage from '../features/clients/pages/CreateClientPage';

import UserManagement from '../pages/platform/users/UserManagement';
import CreateUser from '../pages/platform/users/CreateUser';
import OrganizationHierarchy from '../pages/platform/users/OrganizationHierarchy';
import SubscriptionManagement from '../pages/platform/subscriptions/SubscriptionManagement';
import CreateSubscription from '../pages/platform/subscriptions/CreateSubscription';
import PaymentsBilling from '../pages/platform/subscriptions/PaymentsBilling';

import ModuleManagementPage from '../pages/ModuleManagementPage';
import SystemSettingsPage from '../pages/SystemSettingsPage';
import ReportsPage from '../pages/ReportsPage';
import DepartmentManagement from '../pages/platform/departments/DepartmentManagement';
import ShiftManagement from '../pages/platform/shifts/ShiftManagement';
import TicketCategoryManagement from '../pages/platform/ticket-categories/TicketCategoryManagement';
import SuperAdminTicketsPage from '../pages/platform/tickets/SuperAdminTicketsPage';
import ClientTicketsPage from '../pages/support/ClientTicketsPage';
import CreateTicketPage from '../pages/support/CreateTicketPage';

function RootRedirect() {
  return <Navigate to="/dashboard" replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/superadmin/login"
          element={<Navigate to="/login" replace />}
        />
      </Route>

      {/* Protected Application Routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/dashboard" element={<DashboardPage />} />

          {/* Platform — Client Management */}
          <Route path="/platform" element={<ClientManagementPage />} />
          <Route path="/platform/clients" element={<ClientManagementPage />} />
          <Route
            path="/platform/clients/create"
            element={<CreateClientPage />}
          />
          <Route
            path="/superadmin/clients/create"
            element={<CreateClientPage />}
          />

          {/* Platform — Module Management */}
          <Route
            path="/platform/modules"
            element={<ModuleManagementPage />}
          />

          {/* Platform — User Management */}
          <Route path="/platform/users" element={<UserManagement />} />
          <Route path="/platform/users/create" element={<CreateUser />} />
          <Route path="/platform/users/hierarchy" element={<OrganizationHierarchy />} />

          {/* Platform — Department Management */}
          <Route path="/platform/departments" element={<DepartmentManagement />} />

          {/* Platform — Shift Management */}
          <Route path="/platform/shifts" element={<ShiftManagement />} />

          {/* Platform — Organization Hierarchy */}
          <Route path="/platform/hierarchy" element={<OrganizationHierarchy />} />

          {/* Platform — Ticket Management */}
          <Route path="/platform/tickets" element={<SuperAdminTicketsPage />} />
          <Route path="/platform/ticket-categories" element={<TicketCategoryManagement />} />

          {/* Client Admin — Support Tickets */}
          <Route path="/support/tickets" element={<ClientTicketsPage />} />
          <Route path="/support/tickets/create" element={<CreateTicketPage />} />
          <Route path="/module/support" element={<Navigate to="/support/tickets" replace />} />

          {/* Platform — Subscriptions */}
          <Route
            path="/platform/subscriptions"
            element={<SubscriptionManagement />}
          />
          <Route
            path="/platform/subscriptions/create"
            element={<CreateSubscription />}
          />
          <Route
            path="/platform/subscriptions/billing"
            element={<PaymentsBilling />}
          />

          {/* Super Admin — Platform Management */}
          <Route
            path="/platform/audit-logs"
            element={<AuditLogsPage />}
          />
          <Route
            path="/platform/settings"
            element={<SystemSettingsPage />}
          />
          <Route
            path="/platform/reports"
            element={<ReportsPage />}
          />

          {/* CRM Core Modules */}
          <Route path="/crm/:type" element={<DataPage />} />

          {/* Industry Modules — Education */}
          <Route path="/module/education/courses" element={<DataPage />} />
          <Route path="/module/education/applications" element={<DataPage />} />
          <Route path="/module/education/students" element={<DataPage />} />
          <Route path="/module/education/counseling" element={<DataPage />} />

          {/* Industry Modules — Banking / BFSI */}
          <Route path="/module/banking/customers" element={<DataPage />} />
          <Route path="/module/banking/kyc" element={<DataPage />} />
          <Route path="/module/banking/loans" element={<DataPage />} />
          <Route path="/module/banking/accounts" element={<DataPage />} />

          {/* Industry Modules — FMCG / Field Sales */}
          <Route path="/module/field-sales/visits" element={<DataPage />} />
          <Route path="/module/field-sales/orders" element={<DataPage />} />
          <Route path="/module/field-sales/targets" element={<DataPage />} />

          {/* Industry Module — Helpdesk */}
          <Route path="/module/helpdesk/tickets" element={<DataPage />} />

          {/* Generic Module Route */}
          <Route path="/module/:type" element={<DataPage />} />

          {/* Platform Fallback — keep after specific platform routes */}
          <Route
            path="/platform/:type"
            element={<ClientManagementPage />}
          />

          {/* Not Found */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      {/* Root Fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default AppRoutes;