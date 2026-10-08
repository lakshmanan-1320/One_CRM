const express = require('express');
const crmController = require('./crm.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const { requirePermission, requireTenantNavigationPermission } = require('../../common/middlewares/permissions');
const {
  createLeadSchema,
  updateLeadSchema,
  createContactSchema,
  createAccountSchema,
  createDealSchema,
  createTaskSchema,
  createActivitySchema,
  validate
} = require('./crm.validation');

const router = express.Router();

router.use(auth);

// Generic entity listings scoped by visibility
router.get('/leads', requirePermission('leads.view'), crmController.listEntities('leads', 'owner_user_id'));
router.get('/contacts', requirePermission('contacts.view'), crmController.listEntities('contacts', 'owner_user_id'));
router.get('/accounts', requirePermission('accounts.view'), crmController.listEntities('accounts', 'owner_user_id'));
router.get('/deals', requirePermission('deals.view'), crmController.listEntities('deals', 'owner_user_id'));
router.get('/tasks', requirePermission('tasks.view'), crmController.listEntities('tasks', 'assigned_to'));
router.get('/calls', requirePermission('calls.view'), crmController.listEntities('calls', 'user_id'));

// Leads CRUD
router.post('/leads', requirePermission('leads.create'), validate(createLeadSchema), crmController.createLead);
router.patch('/leads/:id', requirePermission('leads.edit'), validate(updateLeadSchema), crmController.updateLead);
router.delete('/leads/:id', requirePermission('leads.delete'), crmController.deleteLead);

// Entity Creation
router.post('/contacts', requirePermission('contacts.create'), validate(createContactSchema), crmController.createContact);
router.post('/accounts', requirePermission('accounts.create'), validate(createAccountSchema), crmController.createAccount);
router.post('/deals', requirePermission('deals.create'), validate(createDealSchema), crmController.createDeal);
router.post('/tasks', requirePermission('tasks.create'), validate(createTaskSchema), crmController.createTask);
router.post('/activities', requirePermission('activities.create'), validate(createActivitySchema), crmController.createActivity);

// Team
router.get('/team', requirePanel('client_admin', 'manager'), requireTenantNavigationPermission('team', 'team-members', 'view'), crmController.getTeam);

module.exports = router;
