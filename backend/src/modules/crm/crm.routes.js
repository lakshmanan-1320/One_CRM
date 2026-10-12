const express = require('express');
const crmController = require('./crm.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const {
  requirePermission,
  requireTenantNavigationPermission
} = require('../../common/middlewares/permissions');
const { requireFeature } = require('../../common/middlewares/feature.middleware');

const {
  createLeadSchema,
  updateLeadSchema,
  createContactSchema,
  createAccountSchema,
  createDealSchema,
  createTaskSchema,
  updateTaskSchema,
  createActivitySchema,
  validate
} = require('./crm.validation');

const router = express.Router();

router.use(auth);

// Generic entity listings scoped by visibility & feature entitlement
router.get(
  '/leads',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.listEntities('leads', 'owner_user_id')
);

router.get(
  '/contacts',
  requireFeature('contacts_accounts'),
  requirePermission('contacts.view'),
  crmController.listEntities('contacts', 'owner_user_id')
);

router.get(
  '/accounts',
  requireFeature('contacts_accounts'),
  requirePermission('accounts.view'),
  crmController.listEntities('accounts', 'owner_user_id')
);

router.get(
  '/deals',
  requireFeature('opportunity_management'),
  requirePermission('deals.view'),
  crmController.listEntities('deals', 'owner_user_id')
);

// Tasks are part of the standard client workspace; keep their CRUD available
// independently from the optional Activities add-on (calls, meetings, etc.).
router.get(
  '/tasks',
  requirePermission('tasks.view'),
  crmController.listEntities('tasks', 'assigned_to')
);

router.get(
  '/calls',
  requireFeature('activities'),
  requirePermission('calls.view'),
  crmController.listEntities('calls', 'user_id')
);

// Leads CRUD
router.post(
  '/leads',
  requireFeature('lead_management'),
  requirePermission('leads.create'),
  validate(createLeadSchema),
  crmController.createLead
);

router.patch(
  '/leads/:id',
  requireFeature('lead_management'),
  requirePermission('leads.edit'),
  validate(updateLeadSchema),
  crmController.updateLead
);

router.delete(
  '/leads/:id',
  requireFeature('lead_management'),
  requirePermission('leads.delete'),
  crmController.deleteLead
);

// Entity Creation
router.post(
  '/contacts',
  requireFeature('contacts_accounts'),
  requirePermission('contacts.create'),
  validate(createContactSchema),
  crmController.createContact
);

router.post(
  '/accounts',
  requireFeature('contacts_accounts'),
  requirePermission('accounts.create'),
  validate(createAccountSchema),
  crmController.createAccount
);

router.post(
  '/deals',
  requireFeature('opportunity_management'),
  requirePermission('deals.create'),
  validate(createDealSchema),
  crmController.createDeal
);

router.post(
  '/tasks',
  requirePermission('tasks.create'),
  validate(createTaskSchema),
  crmController.createTask
);

router.patch(
  '/tasks/:id',
  requirePermission('tasks.edit'),
  validate(updateTaskSchema),
  crmController.updateTask
);

router.delete(
  '/tasks/:id',
  requirePermission('tasks.delete'),
  crmController.deleteTask
);

router.post(
  '/activities',
  requireFeature('activities'),
  requirePermission('activities.create'),
  validate(createActivitySchema),
  crmController.createActivity
);

// Team
router.get(
  '/team',
  requirePanel('client_admin', 'manager'),
  requireTenantNavigationPermission('team', 'team-members', 'view'),
  crmController.getTeam
);

module.exports = router;
