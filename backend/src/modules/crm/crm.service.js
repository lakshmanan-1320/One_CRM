const { LEAD_STATUSES, isValidStatusTransition } = require('../../config/leads.lifecycle');
const crmRepository = require('./repositories');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');

const ALLOWED_TRANSITIONS = {
  new: ['assigned', 'contacted', 'qualified', 'nurturing', 'lost', 'disqualified'],
  assigned: ['contacted', 'qualified', 'nurturing', 'converted', 'lost', 'disqualified'],
  contacted: ['qualified', 'nurturing', 'converted', 'lost', 'disqualified'],
  qualified: ['nurturing', 'converted', 'lost', 'disqualified'],
  nurturing: ['contacted', 'qualified', 'converted', 'lost', 'disqualified'],
  converted: [], // terminal
  lost: ['new', 'contacted', 'qualified'], // allowed reopening
  disqualified: ['new', 'contacted', 'qualified'] // allowed reopening
};

async function listEntities(auth, table, visibleClause, visibleParams = []) {
  const r = await crmRepository.listEntities(auth, table, visibleClause, visibleParams);
  return r.rows;
}

async function listLeads(auth, filters, visibleClause, visibleParams = []) {
  return crmRepository.listLeads(auth, filters, visibleClause, visibleParams);
}

async function getLeadById(auth, id, visibleClause, visibleParams = []) {
  const lead = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!lead) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  return lead;
}

async function listLeadTypes(auth) {
  const result = await crmRepository.listLeadTypes(auth);
  return result.rows;
}

async function getLeadTimeline(auth, id, visibility) {
  const result = await crmRepository.getLeadTimeline(auth, id, visibility);
  if (!result) throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  return result;
}

async function listCallOptions(auth, contactVisibility, leadVisibility) {
  return crmRepository.listCallOptions(auth, contactVisibility, leadVisibility);
}

async function createLead(auth, data) {
  const hasSchema = await crmRepository.checkLeadsSchema(auth.tenantPool);
  if (hasSchema && data.businessType === 'B2B' && (!data.companyName || !data.companyName.trim())) {
    throw ApiError.badRequest('Company name is required for B2B leads', 'COMPANY_NAME_REQUIRED');
  }

  const r = await crmRepository.createLead(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'leads', 'lead', created.id);
  return created;
}

async function updateLead(auth, id, data, visibleClause = 'TRUE', visibleParams = []) {
  const existing = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!existing) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }

  const hasSchema = await crmRepository.checkLeadsSchema(auth.tenantPool);

  // Lifecycle state transition validation
  if (data.status && data.status !== existing.status) {
    if (existing.status === 'converted') {
      throw ApiError.badRequest('Converted leads cannot change status.', 'LEAD_ALREADY_CONVERTED');
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
    if (!allowed.includes(data.status)) {
      throw ApiError.badRequest(
        `Cannot transition lead status from '${existing.status}' to '${data.status}'.`,
        'INVALID_STATUS_TRANSITION'
      );
    }

    if (hasSchema) {
      if (data.status === 'lost' && (!data.lostReason || !data.lostReason.trim())) {
        throw ApiError.badRequest('A reason is required when marking a lead as Lost.', 'LOST_REASON_REQUIRED');
      }

      if (data.status === 'disqualified' && (!data.disqualificationReason || !data.disqualificationReason.trim())) {
        throw ApiError.badRequest('A reason is required when marking a lead as Disqualified.', 'DISQUALIFICATION_REASON_REQUIRED');
      }
    }
  }

  if (hasSchema && data.businessType === 'B2B' && data.companyName !== undefined && (!data.companyName || !data.companyName.trim())) {
    throw ApiError.badRequest('Company name is required for B2B leads', 'COMPANY_NAME_REQUIRED');
  }

  const r = await crmRepository.updateLead(auth, id, data, visibleClause, visibleParams);
  if (!r.rowCount) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  const updated = r.rows[0];
  await audit(auth, 'update', 'leads', 'lead', id);
  return updated;
}

async function assignLead(auth, id, data, visibleClause = 'TRUE', visibleParams = []) {
  const existing = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!existing) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }

  const isClientAdmin = Boolean(auth.user?.is_client_admin);
  const assignmentScope = auth.permissionScope || auth.permission?.scope || (auth.type === 'platform' || isClientAdmin ? 'all' : 'own');
  if (assignmentScope === 'team' && data.ownerUserId && auth.tenantPool) {
    const teamCheck = await auth.tenantPool.query(
      `WITH RECURSIVE team AS (
        SELECT user_id FROM users WHERE user_id = $1
        UNION ALL
        SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id = t.user_id
      )
      SELECT 1 FROM team WHERE user_id = $2 LIMIT 1`,
      [auth.userId, data.ownerUserId]
    );
    if (!teamCheck.rowCount) {
      throw ApiError.forbidden(
        'Managers can only assign leads to users within their own team hierarchy',
        'ASSIGNEE_OUTSIDE_HIERARCHY'
      );
    }
  }

  let result;
  if (data.assignmentMethod === 'round_robin') {
    result = await crmRepository.assignLeadRoundRobin(auth, id);
  } else {
    result = await crmRepository.assignLeadManual(auth, id, data.ownerUserId, data.reason);
  }
  await audit(auth, 'assign', 'leads', 'lead', id, { method: data.assignmentMethod, target: data.ownerUserId });
  return result;
}

async function convertLead(auth, id, options = {}, visibleClause = 'TRUE', visibleParams = []) {
  const existing = await crmRepository.getLeadById(auth, id, visibleClause, visibleParams);
  if (!existing) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }

  const result = await crmRepository.convertLead(auth, id, options);
  await audit(auth, 'convert', 'leads', 'lead', id, { contactId: result.contact?.contact_id || result.contactId });
  return result;
}

async function getLeadMeta(auth) {
  return crmRepository.getLeadMeta(auth);
}

async function getLeadMetrics(auth, visibleClause, visibleParams = []) {
  return crmRepository.getLeadMetrics(auth, visibleClause, visibleParams);
}

async function getLeadSources(auth) {
  return crmRepository.getLeadSources(auth);
}

async function toggleLeadSource(auth, sourceId, active) {
  const result = await crmRepository.toggleLeadSource(auth, sourceId, active);
  await audit(auth, 'update', 'lead_sources', 'lead_source', sourceId, { active });
  return result;
}

async function getEligibleAssignees(auth) {
  return crmRepository.getEligibleAssignees(auth);
}

async function getAssignmentRules(auth) {
  return crmRepository.getAssignmentRules(auth);
}

async function updateAssignmentRule(auth, ruleId, data) {
  const result = await crmRepository.updateAssignmentRule(auth, ruleId, data);
  await audit(auth, 'update', 'lead_assignment_rules', 'rule', ruleId);
  return result;
}

async function checkDuplicates(auth, query) {
  return crmRepository.checkDuplicateLeads(auth, query);
}

async function batchImportLeads(auth, leadsList = []) {
  if (!Array.isArray(leadsList) || leadsList.length === 0) {
    throw ApiError.badRequest('An array of leads is required for import.', 'INVALID_IMPORT_PAYLOAD');
  }

  let imported = 0;
  let skipped = 0;
  const errors = [];

  for (let i = 0; i < leadsList.length; i++) {
    const item = leadsList[i];
    try {
      if (!item.name || !item.name.trim()) {
        skipped++;
        errors.push({ row: i + 1, error: 'Name is required' });
        continue;
      }

      const dup = await crmRepository.checkDuplicateLeads(auth, { email: item.email, phone: item.phone });
      const sourceDetails = {
        importRow: i + 1,
        duplicateWarning: dup.hasDuplicates
      };

      await crmRepository.createLead(auth, {
        ...item,
        captureMethod: 'import',
        sourceDetails
      });
      imported++;
    } catch (err) {
      skipped++;
      errors.push({ row: i + 1, error: err.message });
    }
  }

  await audit(auth, 'import', 'leads', 'lead', null, { imported, skipped });
  return { imported, skipped, total: leadsList.length, errors };
}

async function intakeLead(auth, data) {
  if (!data.name || !data.name.trim()) {
    throw ApiError.badRequest('Lead name is required.', 'NAME_REQUIRED');
  }

  if (data.businessType === 'B2B' && (!data.companyName || !data.companyName.trim())) {
    throw ApiError.badRequest('Company name is required for B2B leads.', 'COMPANY_NAME_REQUIRED');
  }

  const dupCheck = await crmRepository.checkDuplicateLeads(auth, { email: data.email, phone: data.phone });

  const leadPayload = {
    ...data,
    captureMethod: data.captureMethod || 'digital_intake',
    sourceDetails: {
      ...(data.sourceDetails || {}),
      duplicateWarning: dupCheck.hasDuplicates,
      duplicateCount: dupCheck.matches.length
    }
  };

  const r = await crmRepository.createLead(auth, leadPayload);
  const lead = r.rows[0];

  if (data.autoAssign) {
    try {
      await crmRepository.assignLeadRoundRobin(auth, lead.id);
    } catch (err) {
      console.warn('[intakeLead] Auto-assignment skipped:', err.message);
    }
  }

  await audit(auth, 'intake', 'leads', 'lead', lead.id);
  return {
    lead,
    duplicateWarning: dupCheck.hasDuplicates,
    duplicateMatches: dupCheck.matches
  };
}

async function deleteLead(auth, id, visibleClause = 'TRUE', visibleParams = []) {
  const r = await crmRepository.deleteLead(auth, id, visibleClause, visibleParams);
  if (!r.rowCount) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  await audit(auth, 'delete', 'leads', 'lead', id);
  return { deleted: true, id };
}

async function createContact(auth, data) {
  const r = await crmRepository.createContact(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'contacts', 'contact', created.id);
  return created;
}

async function createAccount(auth, data) {
  const r = await crmRepository.createAccount(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'accounts', 'account', created.id);
  return created;
}

async function createDeal(auth, data) {
  const r = await crmRepository.createDeal(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'deals', 'deal', created.id);
  return created;
}

async function createTask(auth, data) {
  const r = await crmRepository.createTask(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'tasks', 'task', created.id);
  return created;
}

async function updateTask(auth, id, data, visibleClause, visibleParams = []) {
  const r = await crmRepository.updateTask(auth, id, data, visibleClause, visibleParams);
  if (!r.rowCount) throw ApiError.notFound('Task not found or outside your visibility scope', 'TASK_NOT_FOUND');
  await audit(auth, 'update', 'tasks', 'task', id);
  return r.rows[0];
}

async function deleteTask(auth, id, visibleClause, visibleParams = []) {
  const r = await crmRepository.deleteTask(auth, id, visibleClause, visibleParams);
  if (!r.rowCount) throw ApiError.notFound('Task not found or outside your visibility scope', 'TASK_NOT_FOUND');
  await audit(auth, 'delete', 'tasks', 'task', id);
  return { deleted: true, id };
}

async function setTaskActive(auth, id, isActive, visibleClause, visibleParams = []) {
  const result = await crmRepository.setTaskActive(auth, id, isActive, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Task not found or outside your visibility scope', 'TASK_NOT_FOUND');
  await audit(auth, 'update', 'tasks', 'task', id);
  return result.rows[0];
}

async function listTaskCategories(auth) {
  const result = await crmRepository.listTaskCategories(auth);
  return result.rows;
}

async function createTaskCategory(auth, data) {
  const result = await crmRepository.createTaskCategory(auth, data);
  const category = result.rows[0];
  await audit(auth, 'create', 'task_categories', 'task_category', category.id);
  return category;
}

async function updateTaskCategory(auth, id, data) {
  const result = await crmRepository.updateTaskCategory(auth, id, data);
  if (!result.rowCount) throw ApiError.notFound('Task category not found', 'TASK_CATEGORY_NOT_FOUND');
  await audit(auth, 'update', 'task_categories', 'task_category', id);
  return result.rows[0];
}

async function deleteTaskCategory(auth, id) {
  const result = await crmRepository.deleteTaskCategory(auth, id);
  if (!result.rowCount) throw ApiError.notFound('Task category not found', 'TASK_CATEGORY_NOT_FOUND');
  await audit(auth, 'delete', 'task_categories', 'task_category', id);
  return { deleted: true, id };
}

function validateCallRelations(data) {
  const hasContact = Boolean(data.contactId);
  const hasLead = Boolean(data.leadId);
  if (hasContact === hasLead) {
    throw ApiError.badRequest('Choose one Contact or Lead for this call', 'INVALID_CALL_PARTICIPANT');
  }
  if (Boolean(data.entityType) !== Boolean(data.entityId)) {
    throw ApiError.badRequest('Choose both a linked record type and record', 'INVALID_CALL_LINK');
  }
}

async function createCall(auth, data) {
  validateCallRelations(data);
  const result = await crmRepository.createCall(auth, data);
  const created = result.rows[0];
  await audit(auth, 'create', 'calls', 'call', created.id);
  return created;
}

async function updateCall(auth, id, data, visibleClause, visibleParams = []) {
  validateCallRelations(data);
  const result = await crmRepository.updateCall(auth, id, data, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Call not found or outside your visibility scope', 'CALL_NOT_FOUND');
  await audit(auth, 'update', 'calls', 'call', id);
  return result.rows[0];
}

async function setCallActive(auth, id, isActive, visibleClause, visibleParams = []) {
  const result = await crmRepository.setCallActive(auth, id, isActive, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Call not found or outside your visibility scope', 'CALL_NOT_FOUND');
  await audit(auth, 'update', 'calls', 'call', id);
  return result.rows[0];
}

async function deleteCall(auth, id, visibleClause, visibleParams = []) {
  const result = await crmRepository.deleteCall(auth, id, visibleClause, visibleParams);
  if (!result.rowCount) throw ApiError.notFound('Call not found or outside your visibility scope', 'CALL_NOT_FOUND');
  await audit(auth, 'delete', 'calls', 'call', id);
  return { deleted: true, id };
}

async function createActivity(auth, data) {
  const r = await crmRepository.createActivity(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'activities', 'activity', created.id);
  return created;
}

async function listFollowUps(auth, visibility) {
  const result = await crmRepository.listFollowUps(auth, visibility);
  return result.rows;
}

async function createFollowUp(auth, data) {
  const result = await crmRepository.createFollowUp(auth, data);
  const created = result.rows[0];
  await audit(auth, 'create', 'follow_ups', 'follow_up', created.id);
  return created;
}

async function updateFollowUp(auth, id, data, visibility) {
  const result = await crmRepository.updateFollowUp(auth, id, data, visibility);
  if (!result.rowCount) throw ApiError.notFound('Follow-up not found or outside your visibility scope', 'FOLLOW_UP_NOT_FOUND');
  await audit(auth, 'update', 'follow_ups', 'follow_up', id);
  return result.rows[0];
}

async function deleteFollowUp(auth, id, visibility) {
  const result = await crmRepository.deleteFollowUp(auth, id, visibility);
  if (!result.rowCount) throw ApiError.notFound('Follow-up not found or outside your visibility scope', 'FOLLOW_UP_NOT_FOUND');
  await audit(auth, 'delete', 'follow_ups', 'follow_up', id);
  return { deleted: true, id };
}

async function setFollowUpActive(auth, id, isActive, visibility) {
  const result = await crmRepository.setFollowUpActive(auth, id, isActive, visibility);
  if (!result.rowCount) throw ApiError.notFound('Follow-up not found or outside your visibility scope', 'FOLLOW_UP_NOT_FOUND');
  await audit(auth, 'update', 'follow_ups', 'follow_up', id);
  return result.rows[0];
}

async function listNotes(auth, visibility) {
  const result = await crmRepository.listNotes(auth, visibility);
  return result.rows;
}

async function listNoteOptions(auth, contactVisibility, leadVisibility) {
  // Use the same contact/lead source and visibility rules as the Calls picker.
  // Keep author lookup independent so an author-query issue cannot hide all records.
  const [callOptions, users] = await Promise.all([
    crmRepository.listCallOptions(auth, contactVisibility, leadVisibility),
    crmRepository.listNoteAuthors(auth).catch(() => ({ rows: [] })),
  ]);
  return {
    contacts: callOptions.contacts,
    leads: callOptions.leads,
    leadTypes: callOptions.leadTypes,
    users: users.rows,
  };
}

async function validateNoteRelations(auth, data, entityVisibility) {
  const entity = await crmRepository.noteEntityExists(auth, data.entityType, data.entityId, entityVisibility);
  if (!entity.rowCount) throw ApiError.badRequest('Choose an existing lead or contact', 'INVALID_NOTE_LINK');
  const author = await crmRepository.noteAuthorExists(auth, data.authorId);
  if (!author.rowCount) throw ApiError.badRequest('Choose an active non-admin author', 'INVALID_NOTE_AUTHOR');
}

async function createNote(auth, data, entityVisibility) {
  await validateNoteRelations(auth, data, entityVisibility);
  const result = await crmRepository.createNote(auth, data);
  const created = result.rows[0];
  await audit(auth, 'create', 'notes', 'note', created.id);
  return created;
}

async function updateNote(auth, id, data, visibility, entityVisibility) {
  await validateNoteRelations(auth, data, entityVisibility);
  const result = await crmRepository.updateNote(auth, id, data, visibility);
  if (!result.rowCount) throw ApiError.notFound('Note not found or outside your visibility scope', 'NOTE_NOT_FOUND');
  await audit(auth, 'update', 'notes', 'note', id);
  return result.rows[0];
}

async function setNoteActive(auth, id, isActive, visibility) {
  const result = await crmRepository.setNoteActive(auth, id, isActive, visibility);
  if (!result.rowCount) throw ApiError.notFound('Note not found or outside your visibility scope', 'NOTE_NOT_FOUND');
  await audit(auth, 'update', 'notes', 'note', id, { isActive });
  return result.rows[0];
}

async function getTeam(auth) {
  const r = await crmRepository.findTeam(auth);
  return r.rows;
}

module.exports = {
  checkLeadsSchema: (pool) => crmRepository.checkLeadsSchema(pool),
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
  intakeLead,
  createContact,
  createAccount,
  createDeal,
  createTask,
  updateTask,
  deleteTask,
  setTaskActive,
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
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  setFollowUpActive,
  listNotes,
  listNoteOptions,
  createNote,
  updateNote,
  setNoteActive,
  getTeam
};
