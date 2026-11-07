const platformIntegrationsService = require('./platformIntegrations.service');
const masterDb = require('../../infrastructure/masterDb');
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


async function getTenantLeadFormPermission(req, res, next) {
  try {
    const { tenantId } = req.params;

    const { rows } = await masterDb.query(
      `SELECT tenant_id, tenant_name, tenant_slug, settings
       FROM tenants
       WHERE tenant_id = $1`,
      [tenantId]
    );

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'TENANT_NOT_FOUND',
          message: 'Tenant not found'
        }
      });
    }

    const settings = rows[0].settings || {};

    return ok(res, {
      tenant_id: rows[0].tenant_id,
      name: rows[0].tenant_name,
      slug: rows[0].tenant_slug,
      can_customize_lead_form:
        settings.can_customize_lead_form !== false
    });
  } catch (err) {
    next(err);
  }
}

async function updateTenantLeadFormPermission(req, res, next) {
  try {
    const { tenantId } = req.params;
    const { can_customize_lead_form } = req.body;
    if (typeof can_customize_lead_form !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'can_customize_lead_form must be a boolean' }
      });
    }

 const { rows } = await masterDb.query(
  `UPDATE tenants
   SET settings = jsonb_set(
       COALESCE(settings, '{}'::jsonb),
       '{can_customize_lead_form}',
       to_jsonb($2::boolean)
   ),
   updated_at = NOW()
   WHERE tenant_id = $1
   RETURNING tenant_id, tenant_name, tenant_slug, settings`,
  [tenantId, can_customize_lead_form]
);

if (!rows.length) {
  return res.status(404).json({
    success: false,
    error: {
      code: 'TENANT_NOT_FOUND',
      message: 'Tenant not found'
    }
  });
}

return ok(res, {
  tenant_id: rows[0].tenant_id,
  name: rows[0].tenant_name,
  slug: rows[0].tenant_slug,
  can_customize_lead_form:
    rows[0].settings?.can_customize_lead_form !== false
});
  } catch (err) {
    next(err);
  }
}

async function getLeadFormTemplate(req, res, next) {
  try {
    const { rows } = await masterDb.query(
      "SELECT setting_value FROM platform_settings WHERE setting_key = 'lead_form_default_template'"
    );
    if (!rows.length) {
      return ok(res, { fields: [] });
    }
    return ok(res, rows[0].setting_value);
  } catch (err) {
    next(err);
  }
}

async function updateLeadFormTemplate(req, res, next) {
  try {
    const { fields } = req.body;
    if (!Array.isArray(fields)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: 'fields must be an array' } });
    }
    const templatePayload = { fields };
    await masterDb.query(
      `INSERT INTO platform_settings (setting_key, setting_value, is_encrypted, updated_at)
       VALUES ('lead_form_default_template', $1::jsonb, false, NOW())
       ON CONFLICT (setting_key) DO UPDATE
       SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`,
      [JSON.stringify(templatePayload)]
    );
    return ok(res, templatePayload);
  } catch (err) {
    next(err);
  }
}


async function listLeadProviders(req, res, next) {
  try {
    const data = await platformIntegrationsService.listProviders();
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateGlobalLeadProvider(req, res, next) {
  try {
    const enabled = req.body.default_enabled !== undefined ? req.body.default_enabled : req.body.defaultEnabled;
    const data = await platformIntegrationsService.updateGlobalProviderStatus(req.auth, req.params.providerCode, enabled);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getTenantLeadProviderOverrides(req, res, next) {
  try {
    const data = await platformIntegrationsService.getTenantProviderOverrides(req.params.tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateTenantLeadProviderOverride(req, res, next) {
  try {
    const data = await platformIntegrationsService.updateTenantProviderOverride(req.auth, req.params.tenantId, req.params.providerCode, req.body.enabled);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getTenantLeadIntegrationHealth(req, res, next) {
  try {
    const data = await platformIntegrationsService.getTenantIntegrationHealth(req.auth, req.params.tenantId);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}


async function getTenantIntegrationsMatrix(req, res, next) {
  try {
    const data = await platformIntegrationsService.getTenantIntegrationsMatrix(req.query);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateTenantMasterSwitch(req, res, next) {
  try {
    const data = await platformIntegrationsService.updateTenantMasterSwitch(req.auth, req.params.tenantId, req.body.enabled);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function bulkOverrideTenantProviders(req, res, next) {
  try {
    const data = await platformIntegrationsService.bulkOverrideTenantProviders(req.auth, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getIntegrationsPolicy(req, res, next) {
  try {
    const data = await platformIntegrationsService.getIntegrationsPolicy();
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateIntegrationsPolicy(req, res, next) {
  try {
    const data = await platformIntegrationsService.updateIntegrationsPolicy(req.auth, req.body);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listLeadProviders,
  updateGlobalLeadProvider,
  getTenantLeadProviderOverrides,
  updateTenantLeadProviderOverride,
  getTenantLeadIntegrationHealth,
  getTenantIntegrationsMatrix,
  updateTenantMasterSwitch,
  bulkOverrideTenantProviders,
  getIntegrationsPolicy,
  updateIntegrationsPolicy,
  getTenantLeadFormPermission,
  updateTenantLeadFormPermission,
  getLeadFormTemplate,
  updateLeadFormTemplate,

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
