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
    const data = await platformService.updateClientStatus(
      req.auth,
      req.params.id,
      req.body.status
    );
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

async function createModule(req, res, next) {
  try {
    const data = await platformService.createModule(req.auth, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateClientModules(req, res, next) {
  try {
    const data = await platformService.updateClientModules(
      req.auth,
      req.params.id,
      req.body.features
    );
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getClientModules(req, res, next) {
  try {
    const data = await platformService.getClientModules(
      req.auth,
      req.params.id
    );
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getClientModuleListing(req, res, next) {
  try {
    const data = await platformService.getClientModuleListing(
      req.auth,
      req.params.id
    );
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
    const data = await platformService.updateClient(
      req.auth,
      req.params.id,
      req.body
    );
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

async function listPlatformRoles(req, res, next) {
  try {
    return ok(res, await platformService.listPlatformRoles(req.auth));
  } catch (err) {
    next(err);
  }
}

async function createPlatformUser(req, res, next) {
  try {
    return created(
      res,
      await platformService.createPlatformUser(req.auth, req.body)
    );
  } catch (err) {
    next(err);
  }
}

async function updatePlatformUser(req, res, next) {
  try {
    return ok(
      res,
      await platformService.updatePlatformUser(
        req.auth,
        req.params.id,
        req.body
      )
    );
  } catch (err) {
    next(err);
  }
}

async function updatePlatformUserStatus(req, res, next) {
  try {
    return ok(
      res,
      await platformService.updatePlatformUserStatus(
        req.auth,
        req.params.id,
        req.body.status
      )
    );
  } catch (err) {
    next(err);
  }
}

async function listAccessUsers(req, res, next) {
  try {
    return ok(res, await platformService.listAccessUsers());
  } catch (err) {
    next(err);
  }
}

async function listAccessCatalog(req, res, next) {
  try {
    return ok(res, await platformService.listAccessCatalog());
  } catch (err) {
    next(err);
  }
}

async function listUserAccess(req, res, next) {
  try {
    return ok(res, await platformService.listUserAccess());
  } catch (err) {
    next(err);
  }
}

async function saveUserAccess(req, res, next) {
  try {
    return ok(res, await platformService.saveUserAccess(req.body));
  } catch (err) {
    next(err);
  }
}

async function deleteUserAccess(req, res, next) {
  try {
    return ok(
      res,
      await platformService.removeUserAccess(req.params.userId)
    );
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
  createModule,
  updateClientModules,
  getClientModules,
  getClientModuleListing,
  listUsers,
  listPlatformRoles,
  createPlatformUser,
  updatePlatformUser,
  updatePlatformUserStatus,
  listAccessUsers,
  listAccessCatalog,
  listUserAccess,
  saveUserAccess,
  deleteUserAccess,
  listAuditLogs,
};
