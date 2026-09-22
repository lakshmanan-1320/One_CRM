const platformRepository = require('./platform.repository');
const { withTransaction } = require('../../../config/db');
const ApiError = require('../../common/errors/ApiError');

const { dropDatabase } = require('../tenant/tenantProvisioning.service');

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

async function updateClient(auth, id, updateData) {
  const existing = await platformRepository.findClientById(auth, id);
  if (!existing.rowCount) {
    throw ApiError.notFound('Client not found', 'TENANT_NOT_FOUND');
  }
  const r = await platformRepository.updateClient(auth, id, updateData);
  return r.rows[0];
}

async function updateClientStatus(auth, id, status) {
  const r = await platformRepository.updateClientStatus(auth, id, status);
  if (!r.rowCount) {
    throw ApiError.notFound('Client not found', 'TENANT_NOT_FOUND');
  }
  return r.rows[0];
}

async function deleteClient(auth, id) {
  const existing = await platformRepository.findClientById(auth, id);
  if (!existing.rowCount) {
    throw ApiError.notFound('Client not found', 'TENANT_NOT_FOUND');
  }

  const result = await platformRepository.deleteClient(auth, id);
  if (result.database_name) {
    try {
      await dropDatabase(result.database_name);
    } catch (err) {
      console.warn(`[deleteClient] Warning: Failed to drop database ${result.database_name}:`, err.message);
    }
  }

  return { success: true, message: 'Client deleted successfully', tenant_id: id };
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
  updateClient,
  updateClientStatus,
  deleteClient,
  listPlans,
  createPlan,
  listModules,
  updateClientModules,
  listUsers,
  listAuditLogs
};
