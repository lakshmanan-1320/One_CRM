const platformService = require('./platform.service');
const { createClientTenant } = require('../tenant/tenantProvisioning.service');
const { ok, created } = require('../../common/utils/http');

async function createClient(req, res, next) {
  try {
    const data = await createClientTenant(req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function listClients(req, res, next) {
  try {
    const data = await platformService.listClients(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getClient(req, res, next) {
  try {
    const data = await platformService.getClient(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateClientStatus(req, res, next) {
  try {
    const data = await platformService.updateClientStatus(req.auth, req.params.id, req.body.status);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listPlans(req, res, next) {
  try {
    const data = await platformService.listPlans(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function createPlan(req, res, next) {
  try {
    const data = await platformService.createPlan(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function listModules(req, res, next) {
  try {
    const data = await platformService.listModules(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateClientModules(req, res, next) {
  try {
    const data = await platformService.updateClientModules(req.auth, req.params.id, req.body.features);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    const data = await platformService.listUsers(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const data = await platformService.listAuditLogs(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateClient(req, res, next) {
  try {
    const data = await platformService.updateClient(req.auth, req.params.id, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deleteClient(req, res, next) {
  try {
    const data = await platformService.deleteClient(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createClient,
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
