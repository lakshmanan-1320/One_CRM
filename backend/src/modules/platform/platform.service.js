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

async function requireDepartmentEditAccess(auth) {
  const isSuperAdmin = auth?.panel === 'super_admin' || auth?.user?.role === 'super_admin' || auth?.roleCode === 'super_admin';
  if (isSuperAdmin) return;
  const grant = await masterDb.query(
    `SELECT 1 FROM platform_user_navigation_permissions
     WHERE platform_user_id = $1 AND menu_key = 'departments'
       AND submenu_key = 'all_departments' AND action_code = 'edit' LIMIT 1`,
    [auth.platformUserId]
  );
  if (!grant.rowCount) {
    throw ApiError.forbidden("You don't have edit access for All Departments.", 'PERMISSION_DENIED');
  }
}

async function createPlatformUser(auth, data) {
  const isSuperAdmin = auth?.panel === 'super_admin' || auth?.user?.role === 'super_admin' || auth?.roleCode === 'super_admin';
  if (!isSuperAdmin && data.role === 'super_admin') {
    throw ApiError.forbidden('Only a Super Admin can create another Super Admin', 'ROLE_FORBIDDEN');
  }

  try {
    if (data.department_id) await requireDepartmentEditAccess(auth);
    const passwordHash = await require('bcryptjs').hash(data.password, 12);

    return (
      await platformRepository.createPlatformUser({
        ...data,
        reports_to_platform_user_id: data.reports_to_platform_user_id || auth.platformUserId,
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
        err.constraint?.includes('reports_to')
          ? 'Selected reporting manager does not exist'
          : 'Selected department does not exist',
        err.constraint?.includes('reports_to')
          ? 'REPORTING_MANAGER_NOT_FOUND'
          : 'DEPARTMENT_NOT_FOUND'
      );
    }

    throw err;
  }
}

async function updatePlatformUser(auth, id, data) {
  const isSuperAdmin = auth?.panel === 'super_admin' || auth?.user?.role === 'super_admin' || auth?.roleCode === 'super_admin';
  if (!isSuperAdmin && data.role === 'super_admin') {
    throw ApiError.forbidden('Only a Super Admin can assign the Super Admin role', 'ROLE_FORBIDDEN');
  }

  try {
    if (data.department_id) await requireDepartmentEditAccess(auth);
    const reportsTo = data.reports_to_id || data.reports_to_platform_user_id;
    if (reportsTo) {
      await hierarchyService.validateReportingCycle(id, reportsTo);
    }
    const passwordHash = data.password
      ? await require('bcryptjs').hash(data.password, 12)
      : null;

    const result = await platformRepository.updatePlatformUser(id, {
      ...data,
      reports_to_platform_user_id: data.reports_to_platform_user_id || (isSuperAdmin ? null : auth.platformUserId),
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
        err.constraint?.includes('reports_to')
          ? 'Selected reporting manager does not exist'
          : 'Selected department does not exist',
        err.constraint?.includes('reports_to')
          ? 'REPORTING_MANAGER_NOT_FOUND'
          : 'DEPARTMENT_NOT_FOUND'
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
    hierarchy.flatMap((menu) => [
      ...(menu.actions || []).map((action) => `${menu.key}..${action}`),
      ...menu.subItems.flatMap((subItem) =>
        subItem.actions.map((action) => `${menu.key}.${subItem.key}.${action}`)
      ),
    ])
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
