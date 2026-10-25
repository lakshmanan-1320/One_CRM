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
  callSchema,
  callStatusSchema,
  taskCategorySchema,
  createActivitySchema,
  followUpSchema,
  followUpStatusSchema,
  noteSchema,
  validate
} = require('./crm.validation');

const router = express.Router();

router.use(auth);

// Generic entity listings scoped by visibility & feature entitlement
router.get(
  '/leads/types',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.listLeadTypes
);

router.get(
  '/leads',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.listEntities('leads', 'owner_user_id')
);

router.get(
  '/leads/:id/timeline',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.getLeadTimeline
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

router.get('/master-data/task-categories', requirePermission('tasks.view'), crmController.listTaskCategories);
router.post('/master-data/task-categories', requirePermission('tasks.create'), validate(taskCategorySchema), crmController.createTaskCategory);
router.patch('/master-data/task-categories/:id', requirePermission('tasks.edit'), validate(taskCategorySchema), crmController.updateTaskCategory);
router.delete('/master-data/task-categories/:id', requirePermission('tasks.delete'), crmController.deleteTaskCategory);

router.get(
  '/calls',
  requirePermission('calls.view'),
  crmController.listEntities('calls', 'call_record.created_by_user_id')
);

router.get('/calls/options', requirePermission('calls.view'), crmController.listCallOptions);
router.post('/calls', requirePermission('calls.create'), validate(callSchema), crmController.createCall);
router.patch('/calls/:id/status', requirePermission('calls.edit'), validate(callStatusSchema), crmController.setCallActive);
router.patch('/calls/:id', requirePermission('calls.edit'), validate(callSchema), crmController.updateCall);
router.delete('/calls/:id', requirePermission('calls.delete'), crmController.deleteCall);

router.get('/follow-ups', requirePermission('activities.view'), crmController.listFollowUps);
router.post('/follow-ups', requirePermission('activities.create'), validate(followUpSchema), crmController.createFollowUp);
router.patch('/follow-ups/:id', requirePermission('activities.edit'), validate(followUpSchema), crmController.updateFollowUp);
router.patch('/follow-ups/:id/status', requirePermission('activities.edit'), validate(followUpStatusSchema), crmController.setFollowUpActive);
router.delete('/follow-ups/:id', requirePermission('activities.delete'), crmController.deleteFollowUp);

router.get('/notes/options', requirePermission('activities.view'), crmController.listNoteOptions);
router.get('/notes', requirePermission('activities.view'), crmController.listNotes);
router.post('/notes', requirePermission('activities.create'), validate(noteSchema), crmController.createNote);
router.patch('/notes/:id', requirePermission('activities.edit'), validate(noteSchema), crmController.updateNote);
router.patch('/notes/:id/status', requirePermission('activities.edit'), validate(callStatusSchema), crmController.setNoteActive);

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
  '/tasks/:id/status',
  requirePermission('tasks.edit'),
  validate(callStatusSchema),
  crmController.setTaskActive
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
