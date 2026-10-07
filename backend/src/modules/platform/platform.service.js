const { audit } = require('../../common/services/audit.service');
const platformRepository = require('./platform.repository');
const hierarchyService = require('./hierarchy/hierarchy.service');
const { withTransaction } = require('../../../config/db');
const ApiError = require('../../common/errors/ApiError');
const masterDb = require('../../infrastructure/masterDb');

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
  const updatedClient = r.rows[0];

  await audit(
    { auth },
    'CLIENT_UPDATED',
    'CLIENT_MANAGEMENT',
    'TENANT',
    id,
    {
      updated_fields: Object.keys(updateData || {}),
      client: updatedClient,
    }
  );

  return updatedClient;
}

async function updateClientStatus(auth, id, status) {
  const statusMap = {
    active: 'ACTIVE',
    suspended: 'SUSPENDED',
    inactive: 'DISABLED',
  };

  const dbStatus = statusMap[status];

  if (!dbStatus) {
    throw ApiError.badRequest(
      'Invalid client status',
      'INVALID_CLIENT_STATUS'
    );
  }

  const r = await platformRepository.updateClientStatus(
    auth,
    id,
    dbStatus
  );

  if (!r.rowCount) {
    throw ApiError.notFound(
      'Client not found',
      'TENANT_NOT_FOUND'
    );
  }

  const updatedClient = r.rows[0];

  await audit(
    { auth },
    'CLIENT_STATUS_CHANGED',
    'CLIENT_MANAGEMENT',
    'TENANT',
    id,
    {
      status: dbStatus,
    }
  );

  return updatedClient;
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
      console.warn(
        `[deleteClient] Warning: Failed to drop database ${result.database_name}:`,
        err.message
      );
    }
  }

  await audit(
    { auth },
    'CLIENT_DELETED',
    'CLIENT_MANAGEMENT',
    'TENANT',
    id,
    {
      client: existing.rows[0],
    }
  );

  return {
    success: true,
    message: 'Client deleted successfully',
    tenant_id: id,
  };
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

async function createModule(auth, module) {
  const result = await platformRepository.createModule(auth, module);
  return result.rows[0];
}

async function updateClientModules(auth, tenantId, features) {
  await withTransaction(auth, async (client) => {
    for (const feature of features) {
      await platformRepository.upsertTenantFeature(
        auth,
        tenantId,
        feature,
        { client }
      );
    }
  });

  return { updated: features.length };
}

async function getClientModules(auth, tenantId) {
  const result = await platformRepository.findTenantFeatures(auth, tenantId);
  return result.rows;
}

async function getClientModuleListing(auth, tenantId) {
  const result = await platformRepository.findClientModuleListing(
    auth,
    tenantId
  );

  return {
    common: result.rows.filter(
      (module) => module.module_type === 'common'
    ),
    industrySpecific: result.rows.filter(
      (module) => module.module_type === 'industry'
    ),
  };
}

async function listUsers(auth) {
  const r = await platformRepository.findPlatformUsers(auth);
  return r.rows;
}

async function listAuditLogs(auth) {
  const r = await platformRepository.findAuditLogs(auth);
  return r.rows;
}

async function listPlatformRoles() {
  return (await platformRepository.findPlatformRoles()).rows;
}

async function createPlatformUser(auth, data) {
  try {
    const passwordHash = await require('bcryptjs').hash(data.password, 12);

    return (
      await platformRepository.createPlatformUser({
        ...data,
        passwordHash,
      })
    ).rows[0];
  } catch (err) {
    if (err.code === '23505') {
      throw ApiError.conflict(
        'A user with this email already exists',
        'PLATFORM_USER_EMAIL_EXISTS'
      );
    }
    if (err.code === '23503') {
      throw ApiError.badRequest(
        'Selected department does not exist',
        'DEPARTMENT_NOT_FOUND'
      );
    }

    throw err;
  }
}

async function updatePlatformUser(auth, id, data) {
  try {
    if (data.reports_to_id) {
      await hierarchyService.validateReportingCycle(id, data.reports_to_id);
    }

    const passwordHash = data.password
      ? await require('bcryptjs').hash(data.password, 12)
      : null;

    const result = await platformRepository.updatePlatformUser(id, {
      ...data,
      passwordHash,
    });

    if (!result.rowCount) {
      throw ApiError.notFound(
        'Platform user not found',
        'PLATFORM_USER_NOT_FOUND'
      );
    }

    return result.rows[0];
  } catch (err) {
    if (err.code === '23505') {
      throw ApiError.conflict(
        'A user with this email already exists',
        'PLATFORM_USER_EMAIL_EXISTS'
      );
    }
    if (err.code === '23503') {
      throw ApiError.badRequest(
        'Selected department does not exist',
        'DEPARTMENT_NOT_FOUND'
      );
    }

    throw err;
  }
}

async function updatePlatformUserStatus(auth, id, status) {
  if (auth.platformUserId === id && status !== 'active') {
    throw ApiError.badRequest(
      'You cannot deactivate your own account',
      'CANNOT_DEACTIVATE_SELF'
    );
  }

  const result = await platformRepository.updatePlatformUserStatus(
    id,
    status
  );

  if (!result.rowCount) {
    throw ApiError.notFound(
      'Platform user not found',
      'PLATFORM_USER_NOT_FOUND'
    );
  }

  return result.rows[0];
}

async function listAccessUsers() {
  return (await platformRepository.findAccessUsers()).rows;
}

async function listAccessCatalog() {
  return platformRepository.findAccessCatalog();
}

async function listUserAccess() {
  return (await platformRepository.findUserAccess()).rows;
}

async function saveUserAccess(data) {
  const user = await masterDb.query(
    `
      SELECT 1
      FROM platform_users
      WHERE platform_user_id = $1
        AND role <> 'super_admin'
    `,
    [data.userId]
  );

  if (!user.rowCount) {
    throw ApiError.badRequest(
      'Select a non-Super Admin platform user',
      'INVALID_ACCESS_USER'
    );
  }

  if (!Array.isArray(data.grants)) {
    throw ApiError.badRequest(
      'Access grants must be a list',
      'INVALID_ACCESS_GRANTS'
    );
  }

  const hierarchy = await platformRepository.findAccessCatalog();

  const allowed = new Set(
    hierarchy.flatMap((menu) =>
      menu.subItems.flatMap((subItem) =>
        subItem.actions.map(
          (action) => `${menu.key}.${subItem.key}.${action}`
        )
      )
    )
  );

  const seen = new Set();

  for (const grant of data.grants) {
    const key = `${grant.menuKey}.${grant.submenuKey}.${grant.action}`;

    if (!allowed.has(key) || seen.has(key)) {
      throw ApiError.badRequest(
        'One or more access grants are invalid',
        'INVALID_ACCESS_GRANTS'
      );
    }

    seen.add(key);
  }

  const rows = data.grants.map((grant) => ({
    menu_key: grant.menuKey,
    submenu_key: grant.submenuKey,
    action_code: grant.action,
  }));

  await platformRepository.replaceUserNavigationAccess(
    data.userId,
    rows
  );

  return { success: true };
}

async function removeUserAccess(userId) {
  await platformRepository.deleteUserNavigationAccess(userId);
  return { success: true };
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
  removeUserAccess,
  listAuditLogs,
};