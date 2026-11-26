const express = require('express');
const crmController = require('./crm.controller');
const { auth, requirePanel } = require('../../common/middlewares/auth');
const {
  requirePermission,
  requireLeadsPermission,
  requireTenantNavigationPermission,
  requireAssignmentInScope,
  requireTaskAssignee,
  requireTaskRespondPermission
} = require('../../common/middlewares/permissions');
const { requireFeature } = require('../../common/middlewares/feature.middleware');
const providerRegistry = require('./integrations/providerRegistry');

const requireTenantIntegrationsEnabled = async (req, res, next) => {
  try {
    const tenantId = req.tenantId || req.tenant?.tenant_id || req.auth?.tenantId;
    const enabled = await providerRegistry.isTenantIntegrationsMasterEnabled(tenantId);
    if (!enabled) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'INTEGRATIONS_DISABLED_FOR_TENANT',
          message: 'Lead integrations are disabled for this client by the administrator.'
        }
      });
    }
    next();
  } catch (err) {
    next(err);
  }
};

const {
  createLeadSchema,
  updateLeadSchema,
  assignLeadSchema,
  convertLeadSchema,
  sourceToggleSchema,
  assignmentRuleSchema,
  batchImportSchema,
  intakeLeadSchema,
  createContactSchema,
  createAccountSchema,
  createDealSchema,
  createTaskSchema,
  updateTaskSchema,
  callSchema,
  callStatusSchema,
  taskResponseSchema,
  taskCategorySchema,
  createActivitySchema,
  followUpSchema,
  followUpStatusSchema,
  noteSchema,
  validate
} = require('./crm.validation');

const router = express.Router();

router.use(auth);

// --- Leads Management Routes ---
// Lead Metadata (Single source of truth for statuses, transitions, business types, sources)
router.get(
  '/leads/meta',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.getLeadMeta
);

// Lead Types (metadata)
router.get(
  '/leads/types',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.listLeadTypes
);

// Lead Metrics / KPIs
router.get(
  '/leads/metrics',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.getLeadMetrics
);

// Configurable Lead Sources
router.get(
  '/leads/sources',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_sources'),
  crmController.getLeadSources
);

router.patch(
  '/leads/sources/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_sources'),
  validate(sourceToggleSchema),
  crmController.toggleLeadSource
);

// Round Robin Assignment Rules
router.get(
  '/leads/assignment-rules',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_rules'),
  crmController.getAssignmentRules
);

router.put(
  '/leads/assignment-rules/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_rules'),
  validate(assignmentRuleSchema),
  crmController.updateAssignmentRule
);

// Eligible Assignees
router.get(
  '/leads/eligible-assignees',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.assign'),
  crmController.getEligibleAssignees
);

// Duplicate check
router.get(
  '/leads/duplicates',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.checkDuplicates
);

// Batch CSV Import
router.post(
  '/leads/import',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.import'),
  validate(batchImportSchema),
  crmController.batchImportLeads
);

// Preview CSV Import with dynamic mapping
router.post(
  '/leads/import/preview',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.import'),
  crmController.previewCsvImport
);

// Generic Digital Intake Endpoint
router.post(
  '/leads/intake',
  requireFeature('lead_management'),
  validate(intakeLeadSchema),
  crmController.intakeLead
);

// Lead Tab Counts & Views (L2)
router.get(
  '/leads/counts',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.getLeadCounts
);

router.get(
  '/leads/team-progress',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  requirePanel('client_admin', 'manager'),
  crmController.getTeamLeadsProgress
);

// Follow-ups & Reminders (L3)
router.get(
  '/leads/my-follow-ups',
  requireFeature('lead_management'),
  requirePermission('activities.view'),
  crmController.getMyFollowUps
);

router.patch(
  '/leads/follow-ups/:id/status',
  requireFeature('lead_management'),
  requirePermission('activities.edit'),
  crmController.updateFollowUpStatus
);

router.patch(
  '/leads/follow-ups/:id/snooze',
  requireFeature('lead_management'),
  requirePermission('activities.edit'),
  crmController.snoozeFollowUp
);

// Bulk Tools (L5)
router.post(
  '/leads/bulk-assign',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.assign'),
  crmController.bulkAssignLeads
);

router.get(
  '/leads/export',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.exportLeadsCsv
);

// Recycle Bin & Soft Deletes (L6)
router.get(
  '/leads/recycle-bin',
  requireFeature('lead_management'),
  requirePermission('leads.delete'),
  crmController.getRecycleBinLeads
);

router.post(
  '/leads/recycle-bin/:id/restore',
  requireFeature('lead_management'),
  requirePermission('leads.delete'),
  crmController.restoreLead
);

router.delete(
  '/leads/recycle-bin/:id',
  requireFeature('lead_management'),
  requirePermission('leads.delete'),
  crmController.permanentlyDeleteLead
);


// ── Lead Integrations (Staff Client Admin) ───────────────────────────────────
router.use('/leads/integrations', requireTenantIntegrationsEnabled);
router.get(
  '/leads/integrations',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.listIntegrations
);

router.get(
  '/leads/integrations/providers',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.listIntegrationProviders
);

router.get(
  '/leads/integrations/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.getIntegrationById
);

router.post(
  '/leads/integrations',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.createIntegration
);

router.put(
  '/leads/integrations/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.updateIntegration
);

router.post(
  '/leads/integrations/:id/connect',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.connectIntegration
);

router.delete(
  '/leads/integrations/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.deleteIntegration
);

router.post(
  '/leads/integrations/:id/rotate-secret',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.rotateIntegrationSecret
);

router.post(
  '/leads/integrations/:id/revoke-key',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.revokeIntegrationKey
);

router.post(
  '/leads/integrations/:id/regenerate-key',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.regenerateIntegrationKey
);

router.post(
  '/leads/integrations/:id/test',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.testIntegration
);

router.get(
  '/leads/integrations/:id/snippet',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.getIntegrationSnippet
);

router.get(
  '/leads/integrations/:id/events',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view_integration_events'),
  crmController.listIntegrationEvents
);

router.post(
  '/leads/integrations/:id/events/:eventId/retry',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_integrations'),
  crmController.retryIntegrationEvent
);

// --- Manual Lead Form Configuration & Schema ---
router.get(
  '/leads/form/schema',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.getFormSchema
);

router.get(
  '/leads/form/settings',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.view'),
  crmController.getFormSettings
);

router.patch(
  '/leads/form/settings',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_forms'),
  crmController.updateFormSettings
);

router.get(
  '/leads/form/fields',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_forms'),
  crmController.getFormFields
);

router.post(
  '/leads/form/fields',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_forms'),
  crmController.createFormField
);

router.put(
  '/leads/form/fields/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_forms'),
  crmController.updateFormField
);

router.delete(
  '/leads/form/fields/:id',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_forms'),
  crmController.deleteFormField
);

router.patch(
  '/leads/form/reorder',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.manage_forms'),
  crmController.reorderFormFields
);

// Leads List (Supports search, filter, pagination, backwards compatible)
router.get(
  '/leads',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.listLeads
);

// Lead Quick Actions (Follow-up, Note, Call)
router.post(
  '/leads/:id/follow-ups',
  requireFeature('lead_management'),
  requirePermission('activities.create'),
  crmController.createLeadFollowUp
);

router.post(
  '/leads/:id/notes',
  requireFeature('lead_management'),
  requirePermission('activities.create'),
  crmController.createLeadNote
);

router.post(
  '/leads/:id/calls',
  requireFeature('lead_management'),
  requirePermission('calls.create'),
  crmController.createLeadCall
);

// Lead Single Details
router.get(
  '/leads/:id',
  requireFeature('lead_management'),
  requirePermission('leads.view'),
  crmController.getLeadById
);

// Create Lead
router.post(
  '/leads',
  requireFeature('lead_management'),
  requirePermission('leads.create'),
  validate(createLeadSchema),
  crmController.createLead
);

// Update Lead
router.patch(
  '/leads/:id',
  requireFeature('lead_management'),
  requirePermission('leads.edit'),
  validate(updateLeadSchema),
  crmController.updateLead
);

// Assign Lead (manual or round-robin, restricted via leads.assign permission)
router.post(
  '/leads/:id/assign',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.assign'),
  validate(assignLeadSchema),
  requireAssignmentInScope('leads.assign', 'ownerUserId'),
  crmController.assignLead
);

// Convert Lead to Contact (restricted via leads.convert permission)
router.post(
  '/leads/:id/convert',
  requireFeature('lead_management'),
  requireLeadsPermission('leads.convert'),
  validate(convertLeadSchema),
  crmController.convertLead
);

// Delete Lead
router.delete(
  '/leads/:id',
  requireFeature('lead_management'),
  requirePermission('leads.delete'),
  crmController.deleteLead
);

// --- Generic entity listings scoped by visibility & feature entitlement ---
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
  '/tasks/assignees',
  requirePermission('tasks.view'),
  crmController.listTaskAssignees
);

router.get(
  '/tasks',
  requirePermission('tasks.view'),
  crmController.listEntities('tasks', 'assigned_to')
);

// Categories are read-only lookup data for the task form. Any role granted
// view, create, or edit access to this page can load them; writes remain gated
// by the matching task create/edit/delete permissions below.
router.get(
  '/master-data/task-categories',
  requireTenantNavigationPermission('settings', 'master-data', 'view'),
  crmController.listTaskCategories
);
router.post('/master-data/task-categories', requireTenantNavigationPermission('settings', 'master-data', 'create'), requirePermission('tasks.create'), validate(taskCategorySchema), crmController.createTaskCategory);
router.patch('/master-data/task-categories/:id', requireTenantNavigationPermission('settings', 'master-data', 'edit'), requirePermission('tasks.edit'), validate(taskCategorySchema), crmController.updateTaskCategory);
router.delete('/master-data/task-categories/:id', requireTenantNavigationPermission('settings', 'master-data', 'delete'), requirePermission('tasks.delete'), crmController.deleteTaskCategory);

router.get(
  '/calls',
  requirePermission('calls.view'),
  crmController.listEntities('calls', 'call_record.user_id')
);

router.get('/calls/options', requirePermission('calls.view'), crmController.listCallOptions);
router.post('/calls', requirePermission('calls.create'), validate(callSchema), crmController.createCall);
router.patch('/calls/:id/status', requirePermission('calls.edit'), validate(callStatusSchema), crmController.setCallActive);
router.patch('/calls/:id', requirePermission('calls.edit'), validate(callSchema), crmController.updateCall);
router.delete('/calls/:id', requirePermission('calls.delete'), crmController.deleteCall);

router.get('/follow-ups', requirePermission('activities.view'), crmController.listFollowUps);
router.post('/follow-ups', requirePermission('activities.create'), validate(followUpSchema), requireAssignmentInScope('activities.assign'), crmController.createFollowUp);
router.patch('/follow-ups/:id', requirePermission('activities.edit'), validate(followUpSchema), requireAssignmentInScope('activities.assign', 'assignedTo', { table: 'follow_ups', idParam: 'id', primaryKey: 'follow_up_id', column: 'owner_user_id' }), crmController.updateFollowUp);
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
  requireTaskAssignee(),
  crmController.createTask
);

router.patch(
  '/tasks/:id/status',
  requirePermission('tasks.edit'),
  validate(callStatusSchema),
  crmController.setTaskActive
);

router.post('/tasks/:id/respond', requireTaskRespondPermission, validate(taskResponseSchema), crmController.respondToTask);

router.patch(
  '/tasks/:id',
  requirePermission('tasks.edit'),
  validate(updateTaskSchema),
  requireTaskAssignee(),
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
