const crmRepository = require('./repositories');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');

async function listEntities(auth, table, visibleClause, visibleParams = []) {
  const r = await crmRepository.listEntities(auth, table, visibleClause, visibleParams);
  return r.rows;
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
  const r = await crmRepository.createLead(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'leads', 'lead', created.id);
  return created;
}

async function updateLead(auth, id, data, visibleClause, visibleParams = []) {
  const r = await crmRepository.updateLead(auth, id, data, visibleClause, visibleParams);
  if (!r.rowCount) {
    throw ApiError.notFound('Lead not found or outside your visibility scope', 'LEAD_NOT_FOUND');
  }
  const updated = r.rows[0];
  await audit(auth, 'update', 'leads', 'lead', id);
  return updated;
}

async function deleteLead(auth, id, visibleClause, visibleParams = []) {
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
  listEntities,
  listLeadTypes,
  getLeadTimeline,
  listCallOptions,
  createLead,
  updateLead,
  deleteLead,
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
