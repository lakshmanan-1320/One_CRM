const express = require('express');
const platformController = require('./platform.controller');
const { logoUploadSchema } = require('../tenant/tenant.validation');
const platformSettingsController = require('./platformSettings.controller');
const emailSettingsController = require('../email/emailSettings.controller');
const {
  saveEmailSettingsSchema,
  testConnectionSchema,
  testEmailSchema,
} = require('../email/emailSettings.validation');
const departmentsRoutes = require('./departments/departments.routes');
const departmentMembersRoutes = require('./department-members/departmentMembers.routes');
const ticketCategoriesRoutes = require('./ticket-categories/ticketCategories.routes');
const hierarchyRoutes = require('./hierarchy/hierarchy.routes');
const rolesRoutes = require('./roles/roles.routes');
const shiftsRoutes = require('./shifts/shifts.routes');
const businessHoursRoutes = require('./business-hours/businessHours.routes');
const slaRoutes = require('./sla/sla.routes');
const zoomMeetingsRoutes = require('./meetings/zoomMeetings.routes');
const meetingProviderRoutes = require('./meetings/meetingProviders.routes');
const mailRoutes = require('./mail/mail.routes');
const smsModule = require('../sms');
const whatsappRoutes = require('./whatsapp/whatsapp.routes');
const callingModule = require('../calling');
const catalogModule = require('../catalog');
const { platformTicketsRouter } = require('../tickets');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const {
  requirePlatformRoutePermission,
  requirePlatformNavigationPermission,
} = require('../../common/middlewares/permissions');

const {
  createClientSchema,
  updateClientSchema,
  updateClientStatusSchema,
  createPlanSchema,
  createModuleSchema,
  updateClientModulesSchema,
  updateModuleMetadataSchema,
  saveTenantModulesSchema,
  createPlatformUserSchema,
  updatePlatformUserSchema,
  updatePlatformUserStatusSchema,
  updateGeneralSettingsSchema,
  validate,
} = require('./platform.validation');

const router = express.Router();

// Zoom OAuth callback is public; this router protects its app management APIs itself.
router.use('/meetings/zoom', zoomMeetingsRoutes);
router.use('/meetings/providers', meetingProviderRoutes);
router.use('/mail', mailRoutes);
router.use('/whatsapp', whatsappRoutes);

router.use(auth);

// SMS setup per company (Super Admin only; guarded inside the router).
router.use('/sms', smsModule.setupRouter);
// Industry catalogue defaults (Super Admin only; guarded inside the router).
router.use('/catalog-defaults', catalogModule.defaultsRouter);
router.use('/calling', callingModule.setupRouter);

// Client endpoints are permission-based for delegated platform users.
// Remaining platform-administration endpoints are Super Admin only.

router.post(
  '/clients',
  requirePlatformRoutePermission(),
  validate(createClientSchema),
  platformController.createClient
);

router.get(
  '/clients',
  requirePlatformRoutePermission(),
  platformController.listClients
);

router.get(
  '/clients/:id',
  requirePlatformRoutePermission(),
  platformController.getClient
);

router.put(
  '/clients/:id',
  requirePlatformRoutePermission(),
  validate(updateClientSchema),
  platformController.updateClient
);

router.delete(
  '/clients/:id',
  requirePlatformRoutePermission(),
  platformController.deleteClient
);

// Company logo (PNG/JPG/WebP/SVG, max 1 MB), same permission as editing a client.
router.put(
  '/clients/:id/logo',
  requirePlatformRoutePermission(),
  validate(logoUploadSchema),
  platformController.uploadClientLogo
);

router.delete(
  '/clients/:id/logo',
  requirePlatformRoutePermission(),
  platformController.removeClientLogo
);

router.patch(
  '/clients/:id/status',
  requirePlatformRoutePermission(),
  validate(updateClientStatusSchema),
  platformController.updateClientStatus
);

router.get(
  '/plans',
  requirePlatformNavigationPermission(
    'subscription',
    'all_subscriptions',
    'view'
  ),
  platformController.listPlans
);

router.post(
  '/plans',
  requirePlatformNavigationPermission(
    'subscription',
    'create_subscription',
    'create'
  ),
  validate(createPlanSchema),
  platformController.createPlan
);

router.patch(
  '/clients/:id/modules',
  requirePlatformRoutePermission(),
  validate(updateClientModulesSchema),
  platformController.updateClientModules
);

router.get(
  '/clients/:id/modules',
  requirePlatformRoutePermission(),
  platformController.getClientModules
);

router.get(
  '/clients/:id/module-listing',
  requirePlatformRoutePermission(),
  platformController.getClientModuleListing
);

router.get(
  '/users',
  requirePlatformNavigationPermission([
    ['users', 'create_user', 'view'],
    ['hierarchy', 'hierarchy_tree', 'view'],
  ]),
  platformController.listUsers
);

router.post(
  '/users',
  requirePlatformNavigationPermission(
    'users',
    'create_user',
    'create'
  ),
  validate(createPlatformUserSchema),
  platformController.createPlatformUser
);

router.put(
  '/users/:id',
  requirePlatformNavigationPermission(
    'users',
    'create_user',
    'edit'
  ),
  validate(updatePlatformUserSchema),
  platformController.updatePlatformUser
);

router.patch(
  '/users/:id/status',
  requirePlatformNavigationPermission(
    'users',
    'create_user',
    'edit'
  ),
  validate(updatePlatformUserStatusSchema),
  platformController.updatePlatformUserStatus
);

router.get(
  '/access/users',
  requirePanel('super_admin'),
  platformController.listAccessUsers
);

router.get(
  '/access/catalog',
  requirePlatformNavigationPermission(
    'users',
    'create_user',
    'view'
  ),
  platformController.listAccessCatalog
);

router.get(
  '/access',
  requirePanel('super_admin'),
  platformController.listUserAccess
);

router.put(
  '/access',
  requirePanel('super_admin'),
  platformController.saveUserAccess
);

router.delete(
  '/access/:userId',
  requirePlatformNavigationPermission(
    'users',
    'create_user',
    'delete'
  ),
  platformController.deleteUserAccess
);

// Platform departments (read allowed for platform users,
// mutations restricted to Super Admin)
router.use('/departments', departmentsRoutes);

// Platform organization hierarchy
router.use('/hierarchy', hierarchyRoutes);

// Dynamic platform roles and L1..Ln role hierarchy
router.use('/roles', rolesRoutes);

// Platform tickets (read allowed with ticket_management
// navigation permission, admin actions restricted to Super Admin)
router.use('/tickets', platformTicketsRouter);

// Ticket category access is controlled by its own
// platform navigation grants.
router.use('/ticket-categories', ticketCategoriesRoutes);

// Platform shifts (Dynamic Shift Master and Assignments)
router.use('/shifts', shiftsRoutes);

// Support-hours calendars (SLA clock per department; writes are Super Admin only)
router.use('/business-hours', businessHoursRoutes);

// All routes registered after this middleware require Super Admin.
router.use(requirePanel('super_admin'));

// Module catalog and tenant module assignments.
router.get('/modules', platformController.listModules);

router.get(
  '/modules/:id',
  platformController.getModule
);

router.post(
  '/modules/:id/activate',
  platformController.activateModule
);

router.post(
  '/modules/:id/deactivate',
  platformController.deactivateModule
);

router.patch(
  '/modules/:id',
  validate(updateModuleMetadataSchema),
  platformController.updateModuleMetadata
);

router.post(
  '/modules',
  validate(createModuleSchema),
  platformController.createModule
);

// Module Assignment endpoints.
// Standard tenant-scoped endpoints used by Module Management.
router.get(
  '/tenants/:tenantId/modules',
  platformController.getTenantModuleEntitlements
);

router.put(
  '/tenants/:tenantId/modules',
  validate(saveTenantModulesSchema),
  platformController.saveTenantModuleEntitlements
);


// Lead form customization permission per tenant (Super Admin only)
router.get(
  '/tenants/:tenantId/lead-form-permission',
  platformController.getTenantLeadFormPermission
);

router.patch(
  '/tenants/:tenantId/lead-form-permission',
  platformController.updateTenantLeadFormPermission
);

// Platform Lead form default template (Super Admin only)
router.get(
  '/lead-form-template',
  platformController.getLeadFormTemplate
);

router.put(
  '/lead-form-template',
  platformController.updateLeadFormTemplate
);

// Platform Lead Integrations & Providers (Super Admin only)
router.get(
  '/lead-integrations/providers',
  platformController.listLeadProviders
);

router.patch(
  '/lead-integrations/providers/:providerCode',
  platformController.updateGlobalLeadProvider
);

router.get(
  '/tenants/:tenantId/lead-integrations/overrides',
  platformController.getTenantLeadProviderOverrides
);

router.patch(
  '/tenants/:tenantId/lead-integrations/overrides/:providerCode',
  platformController.updateTenantLeadProviderOverride
);

router.get(
  '/tenants/:tenantId/lead-integrations/health',
  platformController.getTenantLeadIntegrationHealth
);

// Lead Integrations Matrix, Policy & Bulk Governance (Super Admin only)
router.get(
  '/integrations/matrix',
  platformController.getTenantIntegrationsMatrix
);

router.patch(
  '/clients/:tenantId/master-switch',
  platformController.updateTenantMasterSwitch
);

router.post(
  '/integrations/bulk-override',
  platformController.bulkOverrideTenantProviders
);

router.get(
  '/integrations/default-policy',
  platformController.getIntegrationsPolicy
);

router.put(
  '/integrations/default-policy',
  platformController.updateIntegrationsPolicy
);

// Audit logs.
router.get(
  '/audit-logs',
  platformController.listAuditLogs
);

// Platform settings.
router.get(
  '/settings',
  platformSettingsController.getSettings
);

router.put(
  '/settings/general',
  validate(updateGeneralSettingsSchema),
  platformSettingsController.updateGeneralSettings
);

// Email settings (registered before /settings/:key; reserved keys are not
// reachable through the generic settings endpoints).
router.get('/settings/email', emailSettingsController.getEmailSettings);
router.put('/settings/email', validate(saveEmailSettingsSchema), emailSettingsController.saveEmailSettings);
router.get('/settings/email/stats', emailSettingsController.getEmailStats);
router.post('/settings/email/test-connection', validate(testConnectionSchema), emailSettingsController.testConnection);
router.post('/settings/email/test-email', validate(testEmailSchema), emailSettingsController.sendTestEmail);

router.get(
  '/settings/:key',
  platformSettingsController.getSetting
);

router.put(
  '/settings/:key',
  platformSettingsController.updateSetting
);

// Platform department members (Super Admin only).
router.use('/departments', departmentMembersRoutes);

// Platform dynamic SLA configuration (Super Admin only).
router.use('/sla', slaRoutes);

module.exports = router;
