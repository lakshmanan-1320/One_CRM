import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import ProtectedRoute from './ProtectedRoute';
import AppLayout from '../layouts/AppLayout';
import AuthLayout from '../layouts/AuthLayout';

import LoginPage from '../features/auth/pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import DataPage from '../pages/DataPage';
import HealthcarePatientsPage from '../pages/HealthcarePatientsPage';
import HealthcareDepartmentsPage from '../pages/HealthcareDepartmentsPage';
import HealthcareDoctorsPage from '../pages/HealthcareDoctorsPage';
import HealthcareAppointmentsPage from '../pages/HealthcareAppointmentsPage';
import HealthcareFeedbackComplaintsPage from '../pages/HealthcareFeedbackComplaintsPage';
import HealthcareOphthalmologyPage from '../pages/HealthcareOphthalmologyPage';
import LeadTimelinePage from '../pages/LeadTimelinePage';
import LeadsPage from '../pages/leads/LeadsPage';
import TasksPage from '../pages/TasksPage';
import CallsPage from '../pages/CallsPage';
import NotesPage from '../pages/NotesPage';
import MasterDataPage from '../pages/MasterDataPage';
import CompanyProfilePage from '../features/company/pages/CompanyProfilePage';
import MyProfilePage from '../features/account/pages/MyProfilePage';
import AddTenantUserPage from '../pages/users/AddTenantUserPage';
import RolesPage from '../pages/users/RolesPage';
import AccessPoliciesPage from '../pages/users/AccessPoliciesPage';
import NotFoundPage from '../pages/NotFoundPage';
import AuditLogsPage from '../pages/AuditLogsPage';
import ClientManagementPage from '../pages/ClientManagementPage';
import CreateClientPage from '../features/clients/pages/CreateClientPage';
import CreateUser from '../pages/platform/users/CreateUser';
import OrganizationHierarchy from '../pages/platform/users/OrganizationHierarchy';
import RoleHierarchy from '../pages/platform/roles/RoleHierarchy';
import SubscriptionManagement from '../pages/platform/subscriptions/SubscriptionManagement';
import CreateSubscription from '../pages/platform/subscriptions/CreateSubscription';
import PaymentsBilling from '../pages/platform/subscriptions/PaymentsBilling';

import ModuleManagementPage from '../pages/ModuleManagementPage';
import SystemSettingsPage from '../pages/SystemSettingsPage';
import ReportsPage from '../pages/ReportsPage';
import CampaignReportsPage from '../pages/CampaignReportsPage';
import DepartmentManagement from '../pages/platform/departments/DepartmentManagement';
import ShiftManagement from '../pages/platform/shifts/ShiftManagement';
import TicketCategoryManagement from '../pages/platform/ticket-categories/TicketCategoryManagement';
import SlaPoliciesPage from '../pages/platform/sla/SlaPoliciesPage';
import SupportHoursPage from '../pages/platform/sla/SupportHoursPage';
import PlatformMeetingsPage from '../pages/platform/meetings/PlatformMeetingsPage';
import PlatformMailPage from '../pages/platform/mail/PlatformMailPage';
import PlatformSmsPage from '../features/sms/pages/PlatformSmsPage';
import PlatformCallingPage from '../features/calling/pages/PlatformCallingPage';
import SmsMessagesPage from '../features/sms/pages/SmsMessagesPage';
import AutoDialerPage from '../features/calling/pages/AutoDialerPage';
import SuperAdminTicketsPage from '../pages/platform/tickets/SuperAdminTicketsPage';
import ClientTicketsPage from '../pages/support/ClientTicketsPage';
import CreateTicketPage from '../pages/support/CreateTicketPage';
import TenantIntegrationsPage from '../pages/TenantIntegrationsPage';
import TenantMeetingsPage from '../pages/TenantMeetingsPage';
import CalendarPage from '../pages/CalendarPage';
import MailInboxPage from '../pages/MailInboxPage';
import WhatsAppPage from '../pages/WhatsAppPage';
import CatalogPage from '../features/catalog/pages/CatalogPage';
import CatalogSettingsPage from '../features/catalog/pages/CatalogSettingsPage';
import CatalogCategoriesPage from '../features/catalog/pages/CatalogCategoriesPage';
import ProductDetailPage from '../features/catalog/pages/ProductDetailPage';
import AllDocumentsPage from '../pages/documents/AllDocumentsPage';
import DocumentBuilderPage from '../pages/documents/DocumentBuilderPage';
import FieldForcePage from '../features/fieldForce/pages/FieldForcePage';
import FieldForceCustomersPage from '../features/fieldForce/pages/FieldForceCustomersPage';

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

          {/* Platform â€” Client Management */}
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

          {/* Platform â€” Module Management */}
          <Route
            path="/platform/modules"
            element={<ModuleManagementPage />}
          />

          {/* Platform â€” User Management */}
          <Route path="/platform/users" element={<CreateUser />} />
          <Route path="/platform/users/create" element={<CreateUser />} />
          <Route path="/platform/users/hierarchy" element={<Navigate to="/platform/hierarchy/tree" replace />} />

          {/* Platform — Department Management */}
          <Route path="/platform/departments" element={<DepartmentManagement />} />

          {/* Platform — Shift Management */}
          <Route path="/platform/shifts" element={<ShiftManagement />} />

          {/* Platform — Communication */}
          <Route path="/platform/meetings" element={<PlatformMeetingsPage />} />
          <Route path="/platform/mail" element={<PlatformMailPage />} />
          <Route path="/platform/sms" element={<PlatformSmsPage />} />
          <Route path="/platform/calling" element={<PlatformCallingPage />} />
          <Route path="/platform/whatsapp" element={<WhatsAppPage panel="platform" />} />

          {/* Platform — Organization Hierarchy */}
          {/* Sibling paths so each page is gated by its own permission in ProtectedRoute. */}
          <Route path="/platform/hierarchy" element={<Navigate to="/platform/hierarchy/tree" replace />} />
          <Route path="/platform/hierarchy/tree" element={<OrganizationHierarchy />} />
          {/* Matrix is a tab inside Hierarchy Tree; keep old links working. */}
          <Route path="/platform/hierarchy/matrix" element={<Navigate to="/platform/hierarchy/tree?view=matrix" replace />} />
          <Route path="/platform/hierarchy/roles" element={<RoleHierarchy />} />

          {/* Platform — Ticket Management */}
          <Route path="/platform/tickets" element={<SuperAdminTicketsPage />} />
          <Route path="/platform/ticket-categories" element={<TicketCategoryManagement />} />
          <Route path="/platform/sla" element={<SlaPoliciesPage />} />
          <Route path="/platform/support-hours" element={<SupportHoursPage />} />

          {/* Client Admin — Support Tickets */}
          <Route path="/support/tickets" element={<ClientTicketsPage />} />
          <Route path="/support/tickets/create" element={<CreateTicketPage />} />
          <Route path="/module/support" element={<Navigate to="/support/tickets" replace />} />

          {/* Platform — Subscriptions */}
          {/* Platform â€” Subscriptions */}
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

          {/* Super Admin â€” Platform Management */}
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

          {/* Dedicated Leads Management Workspace */}
          <Route path="/module/leads" element={<LeadsPage />} />
          <Route path="/module/leads/:id" element={<LeadsPage />} />

          {/* CRM Core Modules */}
          <Route path="/crm/calls" element={<CallsPage />} />
          <Route path="/crm/leads/:id/timeline" element={<LeadTimelinePage />} />
          <Route path="/module/leads/:id/timeline" element={<LeadTimelinePage />} />
          <Route path="/crm/:type" element={<DataPage />} />
          <Route path="/module/tasks" element={<TasksPage />} />
          <Route path="/module/calls" element={<CallsPage />} />
          <Route path="/module/notes" element={<NotesPage />} />
          <Route path="/module/settings/master-data" element={<MasterDataPage />} />
          <Route path="/module/settings/company" element={<CompanyProfilePage />} />
          <Route path="/module/profile" element={<MyProfilePage />} />
          <Route path="/module/settings/integrations" element={<TenantIntegrationsPage />} />
          <Route path="/module/meetings" element={<TenantMeetingsPage />} />
          <Route path="/module/calendar" element={<CalendarPage />} />
          <Route path="/module/mail-inbox" element={<MailInboxPage />} />
          <Route path="/module/documents" element={<AllDocumentsPage />} />
          <Route path="/module/documents/builder" element={<DocumentBuilderPage />} />
          <Route path="/module/documents/:id/edit" element={<DocumentBuilderPage />} />
          <Route path="/module/sms" element={<SmsMessagesPage />} />
          <Route path="/module/auto-dialer" element={<AutoDialerPage />} />
          <Route path="/module/whatsapp" element={<WhatsAppPage panel="workspace" />} />
          <Route path="/module/reports/campaigns" element={<CampaignReportsPage />} />
          
          {/* Dynamic Products & Services / Catalogue */}
          <Route path="/module/catalog" element={<CatalogPage />} />
          <Route path="/module/catalog/settings" element={<CatalogSettingsPage />} />
          <Route path="/module/catalog/categories" element={<CatalogCategoriesPage />} />
          <Route path="/module/catalog/products/:id" element={<ProductDetailPage />} />

          {/* Client Panel ï¿½ User Management */}
          <Route path="/module/users/add" element={<AddTenantUserPage />} />
          <Route path="/module/users/roles" element={<RolesPage />} />
          <Route path="/module/users/access-policies" element={<AccessPoliciesPage />} />
          <Route path="/module/users/all" element={<AddTenantUserPage />} />

          {/* Industry Modules — Education (Redirects courses to unified catalogue) */}
          <Route path="/module/education/courses" element={<CatalogPage />} />
          <Route path="/module/education/applications" element={<DataPage />} />
          <Route path="/module/education/students" element={<DataPage />} />
          <Route path="/module/education/counseling" element={<DataPage />} />

          {/* Industry Modules â€” Banking / BFSI */}
          <Route path="/module/banking/customers" element={<DataPage />} />
          <Route path="/module/banking/kyc" element={<DataPage />} />
          <Route path="/module/banking/loans" element={<DataPage />} />
          <Route path="/module/banking/accounts" element={<DataPage />} />

          {/* Industry Modules â€” FMCG / Field Sales */}
          <Route path="/module/field-sales/dashboard" element={<FieldForcePage section="dashboard" />} />
          <Route path="/module/field-sales/customers" element={<FieldForceCustomersPage />} />
          <Route path="/module/field-sales/team" element={<FieldForcePage section="team" />} />
          <Route path="/module/field-sales/gps" element={<FieldForcePage section="gps" />} />
          <Route path="/module/field-sales/visits" element={<FieldForcePage section="visits" />} />
          <Route path="/module/field-sales/routes" element={<Navigate to="/module/field-sales/visits" replace />} />
          <Route path="/module/field-sales/attendance" element={<FieldForcePage section="attendance" />} />
          <Route path="/module/field-sales/expenses" element={<FieldForcePage section="expenses" />} />
          <Route path="/module/field-sales/reports" element={<FieldForcePage section="reports" />} />
          <Route path="/module/field-sales/settings" element={<FieldForcePage section="settings" />} />
          {/* Legacy route retained for existing bookmarks. */}
          <Route path="/module/field-sales/orders" element={<DataPage />} />
          <Route path="/module/field-sales/targets" element={<DataPage />} />

          {/* Healthcare CRM */}
          <Route path="/module/healthcare" element={<Navigate to="/module/healthcare/patients" replace />} />
          <Route path="/module/healthcare/patients" element={<HealthcarePatientsPage />} />
          <Route path="/module/healthcare/appointments" element={<HealthcareAppointmentsPage />} />
          <Route path="/module/healthcare/doctors" element={<Navigate to="/module/healthcare/doctors/registration" replace />} />
          <Route path="/module/healthcare/doctors/registration" element={<HealthcareDoctorsPage />} />
          <Route path="/module/healthcare/doctors/profile" element={<Navigate to="/module/healthcare/doctors/registration" replace />} />
          <Route path="/module/healthcare/doctors/profile/:doctorId" element={<HealthcareDoctorsPage />} />
          <Route path="/module/healthcare/doctors/roster" element={<HealthcareDoctorsPage />} />
          <Route path="/module/healthcare/doctors/availability" element={<HealthcareDoctorsPage />} />
          <Route path="/module/healthcare/doctors/leaves" element={<Navigate to="/module/healthcare/doctors/registration" replace />} />
          <Route path="/module/healthcare/doctors/performance" element={<HealthcareDoctorsPage />} />
          <Route path="/module/healthcare/doctors/reports" element={<HealthcareDoctorsPage />} />
          <Route path="/module/healthcare/departments" element={<HealthcareDepartmentsPage />} />
          <Route path="/module/healthcare/settings" element={<Navigate to="/module/healthcare/departments" replace />} />
          <Route path="/module/healthcare/corporate-tieups" element={<DataPage type="healthcare/corporate-tieups" title="Corporate / Insurance Tie-ups" subtitle="Manage corporate wellness and insurer agreements." />} />
          <Route path="/module/healthcare/insurance" element={<DataPage type="healthcare/insurance" title="Insurance / TPA" subtitle="Manage insurers, TPAs, and cashless claim workflows." />} />
          <Route path="/module/healthcare/feedback" element={<HealthcareFeedbackComplaintsPage />} />
          <Route path="/module/healthcare/ophthalmology/:feature" element={<HealthcareOphthalmologyPage />} />

          {/* Industry Module â€” Helpdesk */}
          <Route path="/module/helpdesk/tickets" element={<DataPage />} />

          {/* Generic Module Route */}
          <Route path="/module/:type" element={<DataPage />} />

          {/* Platform Fallback â€” keep after specific platform routes */}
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
