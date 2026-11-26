const integrationStaffService = require('./integrations/integrationStaff.service');
const providerRegistry = require('./integrations/providerRegistry');
const crmService = require('./crm.service');
const { visibleOwnerSql } = require('../../common/middlewares/permissions');
const { ok, created } = require('../../common/utils/http');

function listEntities(table, ownerColumn = 'owner_user_id') {
  return async (req, res, next) => {
    try {
      const v = visibleOwnerSql(req, ownerColumn, [], 1);
      const data = await crmService.listEntities(req.auth, table, v.clause, v.params);
      return ok(res, data);
    } catch (err) {
      next(err);
    }
  };
}

async function listLeads(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
    const pool = req.auth?.tenantPool;
    const hasSchema = pool ? await crmService.checkLeadsSchema(pool) : false;
    if (!hasSchema) {
      const data = await crmService.listEntities(req.auth, 'leads', v.clause, v.params);
      return ok(res, data);
    }
    const filters = {
      status: req.query.status,
      sourceId: req.query.sourceId,
      source: req.query.source,
      businessType: req.query.businessType,
      ownerUserId: req.query.ownerUserId,
      unassignedOnly: req.query.unassignedOnly === 'true' || req.query.unassignedOnly === true,
      search: req.query.search || req.query.q,
      page: req.query.page,
      limit: req.query.limit
    };
    const result = await crmService.listLeads(req.auth, filters, v.clause, v.params);
    // If client requested pagination explicitly (page/limit or format=paginated), return pagination envelope
    if (req.query.page !== undefined || req.query.limit !== undefined || req.query.format === 'paginated') {
      return ok(res, result);
    }
    // Backward-compatibility: if called without pagination params, return array directly
    return ok(res, result.leads);
  } catch (err) {
    next(err);
  }
}

async function getLeadById(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 2);
    const data = await crmService.getLeadById(req.auth, req.params.id, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createLead(req, res, next) {
  try {
    const data = await crmService.createLead(req.auth, { ...req.body, ownerUserId: req.auth.userId });
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateLead(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 10);
    const data = await crmService.updateLead(req.auth, req.params.id, req.body, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function assignLead(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 2);
    const authWithScope = { ...req.auth, permissionScope: req.permission?.scope };
    const data = await crmService.assignLead(authWithScope, req.params.id, req.body, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function convertLead(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 2);
    const data = await crmService.convertLead(req.auth, req.params.id, req.body, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLeadMeta(req, res, next) {
  try {
    const data = await crmService.getLeadMeta(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLeadMetrics(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
    const data = await crmService.getLeadMetrics(req.auth, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLeadSources(req, res, next) {
  try {
    const data = await crmService.getLeadSources(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function toggleLeadSource(req, res, next) {
  try {
    const data = await crmService.toggleLeadSource(req.auth, req.params.id, req.body.active);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getEligibleAssignees(req, res, next) {
  try {
    const data = await crmService.getEligibleAssignees(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getAssignmentRules(req, res, next) {
  try {
    const data = await crmService.getAssignmentRules(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateAssignmentRule(req, res, next) {
  try {
    const data = await crmService.updateAssignmentRule(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function checkDuplicates(req, res, next) {
  try {
    const data = await crmService.checkDuplicates(req.auth, req.query);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function batchImportLeads(req, res, next) {
  try {
    const leads = req.body.leads || (Array.isArray(req.body) ? req.body : []);
    const mapping = req.body.mapping || null;
    const data = await crmService.batchImportLeads(req.auth, leads, mapping);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function previewCsvImport(req, res, next) {
  try {
    const data = await crmService.previewCsvImport(req.auth, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

// ── Lead Integrations (Staff Client Admin) ───────────────────────────────────
async function listIntegrations(req, res, next) {
  try {
    const data = await integrationStaffService.listIntegrations(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listIntegrationProviders(req, res, next) {
  try {
    const data = await providerRegistry.listProviders(req.auth.tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getIntegrationById(req, res, next) {
  try {
    const data = await integrationStaffService.getIntegrationById(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createIntegration(req, res, next) {
  try {
    const data = await integrationStaffService.createIntegration(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateIntegration(req, res, next) {
  try {
    const data = await integrationStaffService.updateIntegration(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function connectIntegration(req, res, next) {
  try {
    const data = await integrationStaffService.connectExternalAccount(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteIntegration(req, res, next) {
  try {
    const data = await integrationStaffService.deleteIntegration(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function rotateIntegrationSecret(req, res, next) {
  try {
    const data = await integrationStaffService.rotateSecret(req.auth, req.params.id, req.body?.gracePeriodMinutes);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function revokeIntegrationKey(req, res, next) {
  try {
    const data = await integrationStaffService.revokeKey(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function regenerateIntegrationKey(req, res, next) {
  try {
    const data = await integrationStaffService.regenerateKey(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function testIntegration(req, res, next) {
  try {
    const data = await integrationStaffService.sendTestEvent(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getIntegrationSnippet(req, res, next) {
  try {
    const data = await integrationStaffService.getSnippet(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listIntegrationEvents(req, res, next) {
  try {
    const data = await integrationStaffService.listEvents(req.auth, req.params.id, req.query);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function retryIntegrationEvent(req, res, next) {
  try {
    const data = await integrationStaffService.retryEvent(req.auth, req.params.eventId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function intakeLead(req, res, next) {
  try {
    const data = await crmService.intakeLead(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function listLeadTypes(req, res, next) {
  try {
    const data = await crmService.listLeadTypes(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getLeadTimeline(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'l.owner_user_id', [], 2);
    return ok(res, await crmService.getLeadTimeline(req.auth, req.params.id, visibility));
  } catch (err) {
    next(err);
  }
}

async function listCallOptions(req, res, next) {
  try {
    const contacts = visibleOwnerSql(req, 'contact.owner_user_id', [], 1);
    const leads = visibleOwnerSql(req, 'lead.owner_user_id', [], 1);
    const data = await crmService.listCallOptions(req.auth, contacts, leads);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteLead(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 3);
    const data = await crmService.deleteLead(req.auth, req.params.id, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createContact(req, res, next) {
  try {
    const data = await crmService.createContact(req.auth, { ...req.body, ownerUserId: req.auth.userId });
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createAccount(req, res, next) {
  try {
    const data = await crmService.createAccount(req.auth, { ...req.body, ownerUserId: req.auth.userId });
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createDeal(req, res, next) {
  try {
    const data = await crmService.createDeal(req.auth, { ...req.body, ownerUserId: req.auth.userId });
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createTask(req, res, next) {
  try {
    const data = await crmService.createTask(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateTask(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'assigned_to', [], 10);
    const data = await crmService.updateTask(req.auth, req.params.id, req.body, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteTask(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'assigned_to', [], 3);
    const data = await crmService.deleteTask(req.auth, req.params.id, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function setTaskActive(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'assigned_to', [], 3);
    const data = await crmService.setTaskActive(req.auth, req.params.id, req.body.isActive, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function respondToTask(req, res, next) {
  try {
    const data = await crmService.respondToTask(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) { next(err); }
}

async function listTaskAssignees(req, res, next) {
  try {
    const data = await crmService.listTaskAssignees(req.auth, req.permission?.scope || 'own');
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listTaskCategories(req, res, next) {
  try {
    const data = await crmService.listTaskCategories(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createTaskCategory(req, res, next) {
  try {
    const data = await crmService.createTaskCategory(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateTaskCategory(req, res, next) {
  try {
    const data = await crmService.updateTaskCategory(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteTaskCategory(req, res, next) {
  try {
    const data = await crmService.deleteTaskCategory(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createCall(req, res, next) {
  try {
    const data = await crmService.createCall(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateCall(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'user_id', [], 16);
    const data = await crmService.updateCall(req.auth, req.params.id, req.body, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function setCallActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'user_id', [], 3);
    const data = await crmService.setCallActive(req.auth, req.params.id, req.body.isActive, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteCall(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'user_id', [], 2);
    const data = await crmService.deleteCall(req.auth, req.params.id, visibility.clause, visibility.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createActivity(req, res, next) {
  try {
    const data = await crmService.createActivity(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function listFollowUps(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 1);
    return ok(res, await crmService.listFollowUps(req.auth, visibility));
  } catch (err) { next(err); }
}

async function listNotes(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'n.owner_user_id', [], 1);
    return ok(res, await crmService.listNotes(req.auth, visibility));
  } catch (err) { next(err); }
}

async function listNoteOptions(req, res, next) {
  try {
    const contacts = visibleOwnerSql(req, 'contact.owner_user_id', [], 1);
    const leads = visibleOwnerSql(req, 'lead.owner_user_id', [], 1);
    return ok(res, await crmService.listNoteOptions(req.auth, contacts, leads));
  } catch (err) { next(err); }
}

async function createNote(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, `${req.body.entityType}.owner_user_id`, [], 2);
    return created(res, await crmService.createNote(req.auth, req.body, visibility));
  }
  catch (err) { next(err); }
}

async function updateNote(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'note.owner_user_id', [], 5);
    const entityVisibility = visibleOwnerSql(req, `${req.body.entityType}.owner_user_id`, [], 2);
    return ok(res, await crmService.updateNote(req.auth, req.params.id, req.body, visibility, entityVisibility));
  } catch (err) { next(err); }
}

async function setNoteActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'note.owner_user_id', [], 2);
    return ok(res, await crmService.setNoteActive(req.auth, req.params.id, req.body.isActive, visibility));
  } catch (err) { next(err); }
}

async function createFollowUp(req, res, next) {
  try {
    return created(res, await crmService.createFollowUp(req.auth, req.body));
  } catch (err) { next(err); }
}

async function updateFollowUp(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 10);
    return ok(res, await crmService.updateFollowUp(req.auth, req.params.id, req.body, visibility));
  } catch (err) { next(err); }
}

async function deleteFollowUp(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 3);
    return ok(res, await crmService.deleteFollowUp(req.auth, req.params.id, visibility));
  } catch (err) { next(err); }
}

async function setFollowUpActive(req, res, next) {
  try {
    const visibility = visibleOwnerSql(req, 'f.owner_user_id', [], 3);
    return ok(res, await crmService.setFollowUpActive(req.auth, req.params.id, req.body.isActive, visibility));
  } catch (err) { next(err); }
}

async function getTeam(req, res, next) {
  try {
    const data = await crmService.getTeam(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}


async function getFormSchema(req, res, next) {
  try {
    const data = await crmService.getFormSchema(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getFormFields(req, res, next) {
  try {
    const data = await crmService.getFormFields(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createFormField(req, res, next) {
  try {
    const data = await crmService.createFormField(req.auth, req.body);
    return ok(res, data, 201);
  } catch (err) {
    next(err);
  }
}

async function updateFormField(req, res, next) {
  try {
    const data = await crmService.updateFormField(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteFormField(req, res, next) {
  try {
    const data = await crmService.deleteFormField(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function reorderFormFields(req, res, next) {
  try {
    const data = await crmService.reorderFormFields(req.auth, req.body.order || []);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getFormSettings(req, res, next) {
  try {
    const data = await crmService.getFormSettings(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateFormSettings(req, res, next) {
  try {
    const data = await crmService.updateFormSettings(req.auth, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}


// ─── LEAD MANAGEMENT FEATURES CONTROLLER (L2 - L6) ──────────────────────────

async function getLeadCounts(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
    const data = await crmService.getLeadCounts(req.auth, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getTeamLeadsProgress(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
    const data = await crmService.getTeamLeadsProgress(req.auth, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getMyFollowUps(req, res, next) {
  try {
    const filter = req.query.filter || 'all';
    const data = await crmService.getMyFollowUps(req.auth, filter);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createLeadFollowUp(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 2);
    const data = await crmService.createLeadFollowUp(req.auth, req.params.id, req.body, v.clause, v.params);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateFollowUpStatus(req, res, next) {
  try {
    const data = await crmService.updateFollowUpStatus(
      req.auth,
      req.params.id,
      req.body.status
    );
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function snoozeFollowUp(req, res, next) {
  try {
    const data = await crmService.snoozeFollowUp(
      req.auth,
      req.params.id,
      req.body.scheduledAt || req.body.scheduled_at,
      req.body.reason
    );
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}
async function createLeadNote(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 2);
    const body = req.body.body || req.body.note || req.body.notes;
    const data = await crmService.createLeadNote(req.auth, req.params.id, body, v.clause, v.params);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function createLeadCall(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 2);
    const data = await crmService.createLeadCall(req.auth, req.params.id, req.body, v.clause, v.params);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function bulkAssignLeads(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
    const { leadIds, userId, reason } = req.body;
    const data = await crmService.bulkAssignLeads(req.auth, leadIds, userId, reason, v.clause, v.params);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function exportLeadsCsv(req, res, next) {
  try {
    const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
    const csvData = await crmService.exportLeadsCsv(req.auth, req.query, v.clause, v.params);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="leads_export_${Date.now()}.csv"`);
    return res.status(200).send(csvData);
  } catch (err) {
    next(err);
  }
}

async function getRecycleBinLeads(req, res, next) {
  try {
    const data = await crmService.getRecycleBinLeads(req.auth, req.query);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function restoreLead(req, res, next) {
  try {
    const data = await crmService.restoreLead(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function permanentlyDeleteLead(req, res, next) {
  try {
    const data = await crmService.permanentlyDeleteLead(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getLeadCounts,
  getTeamLeadsProgress,
  getMyFollowUps,
  createLeadFollowUp,
  updateFollowUpStatus,
  snoozeFollowUp,
  createLeadNote,
  createLeadCall,
  bulkAssignLeads,
  exportLeadsCsv,
  getRecycleBinLeads,
  restoreLead,
  permanentlyDeleteLead,
  getFormSchema,
  getFormFields,
  getFormSettings,
  updateFormSettings,
  createFormField,
  updateFormField,
  deleteFormField,
  reorderFormFields,

  listEntities,
  listLeads,
  getLeadById,
  listLeadTypes,
  getLeadTimeline,
  listCallOptions,
  createLead,
  updateLead,
  deleteLead,
  assignLead,
  convertLead,
  getLeadMeta,
  getLeadMetrics,
  getLeadSources,
  toggleLeadSource,
  getEligibleAssignees,
  getAssignmentRules,
  updateAssignmentRule,
  checkDuplicates,
  batchImportLeads,
  previewCsvImport,
  listIntegrations,
  listIntegrationProviders,
  getIntegrationById,
  createIntegration,
  updateIntegration,
  connectIntegration,
  deleteIntegration,
  rotateIntegrationSecret,
  revokeIntegrationKey,
  regenerateIntegrationKey,
  testIntegration,
  getIntegrationSnippet,
  listIntegrationEvents,
  retryIntegrationEvent,
  intakeLead,
  createContact,
  createAccount,
  createDeal,
  createTask,
  updateTask,
  deleteTask,
  setTaskActive,
  respondToTask,
  listTaskAssignees,
  listTaskCategories,
  createTaskCategory,
  updateTaskCategory,
  deleteTaskCategory,
  createCall,
  updateCall,
  setCallActive,
  deleteCall,
  createActivity,
  listFollowUps,
  listNotes,
  listNoteOptions,
  createNote,
  updateNote,
  setNoteActive,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  setFollowUpActive,
  getTeam
};
