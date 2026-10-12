const crmRepository = require('./repositories');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');

async function listEntities(auth, table, visibleClause, visibleParams = []) {
  const r = await crmRepository.listEntities(auth, table, visibleClause, visibleParams);
  return r.rows;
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

async function createActivity(auth, data) {
  const r = await crmRepository.createActivity(auth, data);
  const created = r.rows[0];
  await audit(auth, 'create', 'activities', 'activity', created.id);
  return created;
}

async function getTeam(auth) {
  const r = await crmRepository.findTeam(auth);
  return r.rows;
}

module.exports = {
  listEntities,
  createLead,
  updateLead,
  deleteLead,
  createContact,
  createAccount,
  createDeal,
  createTask,
  updateTask,
  deleteTask,
  createActivity,
  getTeam
};
