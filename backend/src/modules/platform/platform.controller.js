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
    const result = await platformService.listClients(req.auth, req.query);
    return res.json({
      success: true,
      data: result.rows,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
      stats: result.stats,
    });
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
    const data = await platformService.listModules(req.auth, req.query);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getModule(req, res, next) {
  try {
    const data = await platformService.getModuleById(req.auth, req.params.id);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function activateModule(req, res, next) {
  try {
    const data = await platformService.activateModule(req.auth, req.params.id, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function deactivateModule(req, res, next) {
  try {
    const data = await platformService.deactivateModule(req.auth, req.params.id, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateModuleMetadata(req, res, next) {
  try {
    const data = await platformService.updateModuleMetadata(
      req.auth,
      req.params.id,
      req.body,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      }
    );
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

async function getTenantModuleEntitlements(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.params.id;
    const data = await platformService.getTenantModuleEntitlements(req.auth, tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function saveTenantModuleEntitlements(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.params.id;
    const modules = req.body.modules || req.body.features || [];
    const data = await platformService.saveTenantModuleEntitlements(
      req.auth,
      tenantId,
      modules,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      }
    );
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateClientModules(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.params.id;
    const features = req.body.features || req.body.modules || [];
    const data = await platformService.updateClientModules(
      req.auth,
      tenantId,
      features,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      }
    );
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getClientModules(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.params.id;
    const data = await platformService.getClientModules(req.auth, tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getClientModuleListing(req, res, next) {
  try {
    const tenantId = req.params.tenantId || req.params.id;
    const data = await platformService.getClientModuleListing(req.auth, tenantId);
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
    const result = await platformService.listAuditLogs(req.auth, req.query);
    return res.json({
      success: true,
      data: result.logs,
      pagination: result.pagination,
    });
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

async function uploadClientLogo(req, res, next) {
  try {
    return ok(res, await platformService.uploadClientLogo(req.auth, req.params.id, req.body));
  } catch (err) {
    next(err);
  }
}

async function removeClientLogo(req, res, next) {
  try {
    return ok(res, await platformService.removeClientLogo(req.auth, req.params.id));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  uploadClientLogo,
  removeClientLogo,
  createClient,
  listClients,
  getClient,
  updateClient,
  updateClientStatus,
  deleteClient,
  listPlans,
  createPlan,
  listModules,
  getModule,
  activateModule,
  deactivateModule,
  updateModuleMetadata,
  createModule,
  updateClientModules,
  getClientModules,
  getClientModuleListing,
  getTenantModuleEntitlements,
  saveTenantModuleEntitlements,
  listUsers,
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
