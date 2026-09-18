const platformRepository = require('./platform.repository');
const { withTransaction } = require('../../../config/db');
const ApiError = require('../../common/errors/ApiError');

async function listClients(auth) {
  const r = await platformRepository.findClients(auth);
  return r.rows;
}

async function getClient(auth, id) {
  const r = await platformRepository.findClientById(auth, id);
  if (!r.rowCount) {
    throw ApiError.notFound('Client not found', 'TENANT_NOT_FOUND');
  }
  return r.rows[0];
}

async function updateClientStatus(auth, id, status) {
  const r = await platformRepository.updateClientStatus(auth, id, status);
  if (!r.rowCount) {
    throw ApiError.notFound('Client not found', 'TENANT_NOT_FOUND');
  }
  return r.rows[0];
}

async function listPlans(auth) {
  const r = await platformRepository.findPlans(auth);
  return r.rows;
}

async function createPlan(auth, data) {
  const r = await platformRepository.createPlan(auth, data);
  return r.rows[0];
}

async function listModules(auth) {
  const r = await platformRepository.findModules(auth);
  return r.rows;
}

async function updateClientModules(auth, tenantId, features) {
  await withTransaction(auth, async (client) => {
    for (const f of features) {
      await platformRepository.upsertTenantFeature(auth, tenantId, f, { client });
    }
  });
  return { updated: features.length };
}

async function listUsers(auth) {
  const r = await platformRepository.findPlatformUsers(auth);
  return r.rows;
}

async function listAuditLogs(auth) {
  const r = await platformRepository.findAuditLogs(auth);
  return r.rows;
}

module.exports = {
  listClients,
  getClient,
  updateClientStatus,
  listPlans,
  createPlan,
  listModules,
  updateClientModules,
  listUsers,
  listAuditLogs
};
