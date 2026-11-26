const { audit } = require('../../common/services/audit.service');
const platformRepository = require('./platform.repository');
const { isSuperAdminActor, validateUserPlacement } = require('./roles/roleRules');
const { withTransaction } = require('../../../config/db');
const ApiError = require('../../common/errors/ApiError');
const masterDb = require('../../infrastructure/masterDb');
const brandingService = require('../tenant/branding.service');

const { dropDatabase } = require('../tenant/tenantProvisioning.service');

async function listClients(auth, query = {}) {
  const result = await platformRepository.findClients(auth, query);
  return result;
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

/** Super Admin: set or replace a client's company logo. */
async function uploadClientLogo(auth, id, upload) {
  const result = await brandingService.saveTenantLogo(id, upload);
  await audit({ auth }, 'CLIENT_LOGO_UPDATED', 'CLIENT_MANAGEMENT', 'TENANT', id, { file_name: upload.file_name });
  return result;
}

/** Super Admin: remove a client's company logo. */
async function removeClientLogo(auth, id) {
  const result = await brandingService.removeTenantLogo(id);
  await audit({ auth }, 'CLIENT_LOGO_REMOVED', 'CLIENT_MANAGEMENT', 'TENANT', id, {});
  return result;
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

async function listModules(auth, query = {}) {
  const result = await platformRepository.findModulesWithUsage(auth);
  const rows = result.rows || [];
  // Exclude LEGACY records from commercial catalogue
  const commercialRows = rows.filter((m) => m.category_code !== 'LEGACY');

  // 1. Calculate platform metrics across active commercial catalogue modules
  const metrics = {
    totalModules: commercialRows.length,
    baseModules: commercialRows.filter((m) => m.category_code === 'BASE').length,
    commonModules: commercialRows.filter((m) => m.category_code === 'COMMON').length,
    industryModules: commercialRows.filter((m) => m.category_code === 'INDUSTRY').length,
    activeModules: commercialRows.filter((m) => m.active).length,
    inactiveModules: commercialRows.filter((m) => !m.active).length,
  };

  // 2. Filter rows if query params provided
  let filtered = [...commercialRows];

  if (query.category && query.category !== 'ALL') {
    const cat = String(query.category).toUpperCase();
    filtered = filtered.filter((m) => m.category_code === cat);
  }

  if (query.status && query.status !== 'ALL') {
    const isActive = query.status.toLowerCase() === 'active';
    filtered = filtered.filter((m) => Boolean(m.active) === isActive);
  }

  if (query.isCore !== undefined && query.isCore !== 'ALL') {
    const isCoreBool = String(query.isCore).toLowerCase() === 'true';
    filtered = filtered.filter((m) => Boolean(m.is_core) === isCoreBool);
  }

  if (query.industry && query.industry !== 'ALL') {
    const targetInd = String(query.industry).toLowerCase().trim();
    // Build set of parent codes or ids that match the target industry
    filtered = filtered.filter((m) => {
      // If module is itself an industry parent matching target
      if (m.code === targetInd || m.code.includes(targetInd)) return true;
      const indList = m.configuration?.industries;
      if (Array.isArray(indList) && indList.some((ind) => String(ind).toLowerCase() === targetInd || targetInd.includes(String(ind).toLowerCase()))) {
        return true;
      }
      // If module has parent_code or parent_name matching target
      if (m.parent_code && (m.parent_code === targetInd || m.parent_code.includes(targetInd))) return true;
      return false;
    });
  }

  if (query.search && query.search.trim()) {
    const term = query.search.toLowerCase().trim();
    filtered = filtered.filter(
      (m) =>
        m.name.toLowerCase().includes(term) ||
        m.code.toLowerCase().includes(term) ||
        (m.description && m.description.toLowerCase().includes(term))
    );
  }

  // 3. Build the full hierarchy, including provider capabilities under Meetings.
  const nodeMap = new Map(filtered.map((mod) => [mod.id, { ...mod, children: [] }]));
  const roots = [];
  for (const mod of filtered) {
    const node = nodeMap.get(mod.id);
    const parent = nodeMap.get(mod.parent_id);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  return {
    metrics,
    modules: roots,
    allModules: filtered,
  };
}

async function getModuleById(auth, id) {
  const moduleData = await platformRepository.findModuleByIdWithDetails(auth, id);
  if (!moduleData) {
    throw ApiError.notFound('Module not found', 'MODULE_NOT_FOUND');
  }

  return moduleData;
}

async function activateModule(auth, id, context = {}) {
  const existing = await platformRepository.findModuleByIdWithDetails(auth, id);
  if (!existing) {
    throw ApiError.notFound('Module not found', 'MODULE_NOT_FOUND');
  }

  if (existing.parent_id) {
    const parent = await platformRepository.findModuleByIdWithDetails(auth, existing.parent_id);
    if (parent && !parent.active) {
      throw ApiError.badRequest(
        `Cannot activate child feature '${existing.name}' while parent module '${parent.name}' is inactive`,
        'PARENT_MODULE_INACTIVE'
      );
    }
  }

  const result = await platformRepository.updateModuleStatus(auth, id, true);
  const updatedModule = result.rows[0];

  await audit(
    { auth, ipAddress: context.ipAddress, userAgent: context.userAgent },
    'MODULE_STATUS_CHANGED',
    'MODULE_MANAGEMENT',
    'MODULE',
    id,
    {
      code: existing.code,
      name: existing.name,
      previous_status: existing.active,
      new_status: true,
    }
  );

  return updatedModule;
}

async function deactivateModule(auth, id, context = {}) {
  const existing = await platformRepository.findModuleByIdWithDetails(auth, id);
  if (!existing) {
    throw ApiError.notFound('Module not found', 'MODULE_NOT_FOUND');
  }

  if (existing.is_core) {
    throw ApiError.badRequest(
      `Core module '${existing.name}' is required and cannot be deactivated`,
      'CANNOT_DEACTIVATE_CORE_MODULE'
    );
  }

  // Check if parent has active child features currently assigned to any tenant
  if (existing.children && existing.children.length > 0) {
    const activeChildrenAssigned = existing.children.filter((c) => c.active);
    if (activeChildrenAssigned.length > 0 && Number(existing.tenant_count) > 0) {
      throw ApiError.badRequest(
        `Cannot deactivate module '${existing.name}' because it has active child features currently assigned to tenants. Deactivate or reassign them first.`,
        'MODULE_HAS_ACTIVE_DEPENDENTS'
      );
    }
  }

  const result = await platformRepository.updateModuleStatus(auth, id, false);
  const updatedModule = result.rows[0];

  await audit(
    { auth, ipAddress: context.ipAddress, userAgent: context.userAgent },
    'MODULE_STATUS_CHANGED',
    'MODULE_MANAGEMENT',
    'MODULE',
    id,
    {
      code: existing.code,
      name: existing.name,
      previous_status: existing.active,
      new_status: false,
    }
  );

  return updatedModule;
}

async function updateModuleMetadata(auth, id, data, context = {}) {
  const existing = await platformRepository.findModuleByIdWithDetails(auth, id);
  if (!existing) {
    throw ApiError.notFound('Module not found', 'MODULE_NOT_FOUND');
  }

  const result = await platformRepository.updateModuleMetadata(auth, id, data);
  const updatedModule = result.rows[0];

  await audit(
    { auth, ipAddress: context.ipAddress, userAgent: context.userAgent },
    'MODULE_METADATA_UPDATED',
    'MODULE_MANAGEMENT',
    'MODULE',
    id,
    {
      code: existing.code,
      previous_data: {
        name: existing.name,
        description: existing.description,
        sort_order: existing.sort_order,
      },
      new_data: {
        name: updatedModule.name,
        description: updatedModule.description,
        sort_order: updatedModule.sort_order,
      },
    }
  );

  return updatedModule;
}

async function getTenantModuleEntitlements(auth, tenantId) {
  const data = await platformRepository.findTenantModuleEntitlements(auth, tenantId);
  if (!data) {
    throw ApiError.notFound('Client tenant not found', 'TENANT_NOT_FOUND');
  }

  const { tenant, modules } = data;
  const tenantIndustry = String(tenant.industry_type || '').toLowerCase().trim();
  const healthcareEnabled = Boolean(modules.find((module) => module.code === 'healthcare_crm')?.enabled);
  const eligibleModules = modules.filter((module) => {
    const requiredIndustry = String(module.configuration?.specialty_industry || '').toLowerCase().trim();
    return !requiredIndustry
      || requiredIndustry === tenantIndustry
      || (requiredIndustry === 'healthcare' && healthcareEnabled);
  });

  // Organize modules into categories and build parent-child hierarchy
  const moduleMap = new Map();
  const rootModules = [];
  const childModules = [];

  for (const m of eligibleModules) {
    const isCore = Boolean(m.is_core);
    const isRequired = isCore;
    const item = {
      ...m,
      isCore,
      required: isRequired,
      // Only platform-required modules are always enabled for active tenants.
      enabled: isRequired ? true : Boolean(m.enabled),
      source: isRequired && !m.source ? 'PACKAGE' : (m.source || 'CUSTOM'),
      children: [],
    };
    moduleMap.set(m.id, item);
    if (!m.parent_id) {
      rootModules.push(item);
    } else {
      childModules.push(item);
    }
  }

  // Link children to parents
  for (const child of childModules) {
    if (moduleMap.has(child.parent_id)) {
      moduleMap.get(child.parent_id).children.push(child);
    } else {
      rootModules.push(child);
    }
  }

  // Organize into categories: BASE, COMMON, and all INDUSTRY capability modules
  const categories = {
    BASE: rootModules.filter((m) => m.category_code === 'BASE'),
    COMMON: rootModules.filter((m) => m.category_code === 'COMMON'),
    INDUSTRY: rootModules.filter((m) => m.category_code === 'INDUSTRY'),
  };

  const summary = {
    totalAvailable: rootModules.length,
    enabledCount: modules.filter((m) => m.enabled || m.is_core).length,
    baseCount: categories.BASE.length,
    commonCount: categories.COMMON.length,
    industryCount: categories.INDUSTRY.length,
  };

  return {
    tenant: {
      id: tenant.tenant_id,
      name: tenant.tenant_name,
      companyCode: tenant.company_code,
      slug: tenant.tenant_slug,
      industry: tenant.industry_type,
      status: tenant.tenant_status,
      plan: tenant.plan_name ? {
        id: tenant.plan_id,
        name: tenant.plan_name,
        code: tenant.plan_code,
        moduleAccess: tenant.plan_module_access || [],
        subscriptionStatus: tenant.subscription_status,
      } : null,
    },
    summary,
    categories,
    modules: rootModules,
  };
}

async function saveTenantModuleEntitlements(auth, tenantId, modulesToUpdate, context = {}) {
  const existingData = await platformRepository.findTenantModuleEntitlements(auth, tenantId);
  if (!existingData) {
    throw ApiError.notFound('Client tenant not found', 'TENANT_NOT_FOUND');
  }

  const { tenant, modules: existingModules } = existingData;
  const existingMap = new Map(existingModules.map((m) => [m.code, m]));

  // Validation 0: Reject any attempt to assign or enable a LEGACY or non-active module
  for (const item of modulesToUpdate) {
    const existing = existingMap.get(item.code);
    if (!existing || existing.category_code === 'LEGACY' || !existing.active) {
      throw ApiError.badRequest(
        `Module '${item.code}' is not an assignable active commercial capability in the catalogue`,
        'LEGACY_MODULE_NOT_ASSIGNABLE'
      );
    }
  }

  // Validation 1: Platform-required modules cannot be disabled.
  for (const item of modulesToUpdate) {
    const existing = existingMap.get(item.code);
    const isCore = Boolean(existing?.is_core);
    if (isCore && item.enabled === false) {
      throw ApiError.badRequest(
        `Required core module '${existing?.name || item.code}' cannot be disabled for a tenant`,
        'CANNOT_DISABLE_CORE_MODULE'
      );
    }
  }

  // Validation 2: Parent-child dependencies
  // If a child is being enabled, its parent must be enabled
  const updateMap = new Map(modulesToUpdate.map((m) => [m.code, Boolean(m.enabled)]));
  for (const item of modulesToUpdate) {
    if (item.enabled) {
      let parentId = existingMap.get(item.code)?.parent_id;
      while (parentId) {
        const parentModule = existingModules.find((module) => module.id === parentId);
        if (!parentModule) break;
        const parentWillBeEnabled = updateMap.has(parentModule.code)
          ? updateMap.get(parentModule.code)
          : Boolean(parentModule.enabled);
        if (!parentWillBeEnabled) {
          throw ApiError.badRequest(
            `Cannot enable child feature '${existingMap.get(item.code)?.name || item.code}' when its parent module '${parentModule.name}' is disabled`,
            'PARENT_MODULE_REQUIRED'
          );
        }
        parentId = parentModule.parent_id;
      }
    }
  }

  // Validation 3: If a parent is disabled, disable every descendant automatically.
  const finalModulesToSave = [...modulesToUpdate];
  const disableDescendants = (parentId, source) => {
    const children = existingModules.filter((m) => m.parent_id === parentId);
    for (const child of children) {
      if (!updateMap.has(child.code) || updateMap.get(child.code) !== false) {
        finalModulesToSave.push({
          code: child.code,
          enabled: false,
          source: source || 'CUSTOM',
          configuration: child.configuration || {},
        });
        updateMap.set(child.code, false);
      }
      disableDescendants(child.id, source);
    }
  };
  for (const item of modulesToUpdate) {
    if (item.enabled === false) {
      const existing = existingMap.get(item.code);
      if (existing) disableDescendants(existing.id, item.source);
    }
  }

  // Validation 4: SMS provider exclusivity (only ONE active SMS provider allowed per client)
  const smsModule = existingModules.find((m) => m.code === 'comm_sms');
  const smsProviderCodes = existingModules
    .filter((m) => m.code.startsWith('comm_sms_') || (smsModule && m.parent_id === smsModule.id))
    .map((m) => m.code);

  const enabledSmsProviders = smsProviderCodes.filter((code) => {
    return updateMap.has(code) ? updateMap.get(code) : Boolean(existingMap.get(code)?.enabled);
  });

  if (enabledSmsProviders.length > 1) {
    throw ApiError.badRequest(
      'A client can have only one active SMS provider (MSG91 or BulkSMS) at a time.',
      'MULTIPLE_SMS_PROVIDERS_NOT_ALLOWED'
    );
  }

  // Execute database updates inside a transaction
  const auditEvents = [];
  await masterDb.withTransaction(async (client) => {
    for (const item of finalModulesToSave) {
      const existing = existingMap.get(item.code);
      const prevEnabled = existing ? Boolean(existing.enabled) : false;
      const newEnabled = Boolean(item.enabled);

      await platformRepository.upsertTenantFeatureWithSource(
        auth,
        tenantId,
        {
          code: item.code,
          enabled: newEnabled,
          source: item.source || (item.enabled ? 'CUSTOM' : (existing?.source || 'CUSTOM')),
          configuration: item.configuration || existing?.configuration || {},
        },
        { client }
      );

      if (prevEnabled !== newEnabled) {
        auditEvents.push({
          action: newEnabled ? 'MODULE_ENABLED_FOR_TENANT' : 'MODULE_DISABLED_FOR_TENANT',
          moduleCode: item.code,
          moduleName: existing?.name || item.code,
          prevEnabled,
          newEnabled,
          source: item.source || 'CUSTOM',
        });
      }
    }
  });

  // Record audit logs
  for (const ev of auditEvents) {
    await audit(
      { auth, ipAddress: context.ipAddress, userAgent: context.userAgent },
      ev.action,
      'MODULE_ASSIGNMENT',
      'TENANT_FEATURE',
      tenantId,
      {
        tenant_name: tenant.tenant_name,
        company_code: tenant.company_code,
        module_code: ev.moduleCode,
        module_name: ev.moduleName,
        previous_state: { enabled: ev.prevEnabled },
        new_state: { enabled: ev.newEnabled, source: ev.source },
      }
    );
  }

  return {
    success: true,
    tenant_id: tenantId,
    updated_count: finalModulesToSave.length,
    changes_count: auditEvents.length,
  };
}

async function createModule(auth, module) {
  const result = await platformRepository.createModule(auth, module);
  return result.rows[0];
}

async function updateClientModules(auth, tenantId, features, context = {}) {
  // Delegate to saveTenantModuleEntitlements for unified validation and audit
  const formatted = features.map((f) => ({
    code: f.featureCode || f.code,
    enabled: Boolean(f.enabled),
    source: f.source || 'CUSTOM',
    configuration: f.configuration || {},
  }));

  return saveTenantModuleEntitlements(auth, tenantId, formatted, context);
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

// async function listAuditLogs(auth) {
//   const r = await platformRepository.findAuditLogs(auth);
//   return r.rows;
// }
async function listAuditLogs(auth, query = {}) {
  const r = await platformRepository.findAuditLogs(auth, query);

  const actionMap = {
    PLATFORM_USER_CREATED: {
      message: 'Created a new user',
      category: 'CREATE',
    },

    PLATFORM_USER_UPDATED: {
      message: 'Updated user details',
      category: 'UPDATE',
    },

    PLATFORM_USER_STATUS_CHANGED: {
      message: 'Changed user status',
      category: 'UPDATE',
    },

    CLIENT_UPDATED: {
      message: 'Updated client details',
      category: 'UPDATE',
    },

    CLIENT_STATUS_CHANGED: {
      message: 'Changed client status',
      category: 'UPDATE',
    },

    CLIENT_DELETED: {
      message: 'Deleted a client',
      category: 'DELETE',
    },

    PLATFORM_SETTING_UPDATED: {
      message: 'Updated platform settings',
      category: 'UPDATE',
    },
  };

  const logs = (r.rows || []).map((log) => {
    const actionInfo = actionMap[log.action] || {
      message: log.action
        ? log.action
            .toLowerCase()
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase())
        : 'System activity',
      category: 'OTHER',
    };

    const data = log.new_data || {};

    const user = data.user || data.platform_user || null;

    /*
     * IMPORTANT:
     * Keep the original snake_case fields because
     * the existing React Audit Logs page uses them.
     *
     * Also provide the new readable fields for the
     * production-ready UI we will build next.
     */
    return {
      // Existing frontend fields
      platform_audit_log_id: log.platform_audit_log_id,
      platform_user_id: log.platform_user_id,
      action: log.action,
      module: log.module,
      entity_type: log.entity_type,
      entity_id: log.entity_id,
      old_data: log.old_data,
      new_data: log.new_data,
      ip_address: log.ip_address,
      user_agent: log.user_agent,
      created_at: log.created_at,

      // New readable fields
      id: log.platform_audit_log_id,

      message: actionInfo.message,

      category: actionInfo.category,

      performedBy: {
        id: log.platform_user_id,
      },

      target: user
        ? {
            name: user.name || null,
            email: user.email || null,
            role: user.role || null,
            status: user.status || null,
          }
        : null,

      oldData: log.old_data || null,

      newData: log.new_data || null,

      ipAddress: log.ip_address || null,

      userAgent: log.user_agent || null,

      createdAt: log.created_at,
    };
  });

  return {
    logs,
    pagination: {
      page: r.page,
      limit: r.limit,
      total: r.total,
      totalPages: r.totalPages,
    },
  };
}

/**
 * Check whether a platform user has permission to edit
 * the All Departments section.
 *
 * Super Admins are always allowed.
 */
async function requireDepartmentEditAccess(auth) {
  const isSuperAdmin =
    auth?.panel === 'super_admin' ||
    auth?.user?.role === 'super_admin' ||
    auth?.roleCode === 'super_admin';

  if (isSuperAdmin) return;

  const grant = await masterDb.query(
    `SELECT 1
       FROM platform_user_navigation_permissions
      WHERE platform_user_id = $1
        AND menu_key = 'departments'
        AND submenu_key = 'all_departments'
        AND action_code = 'edit'
      LIMIT 1`,
    [auth.platformUserId]
  );

  if (!grant.rowCount) {
    throw ApiError.forbidden(
      "You don't have edit access for All Departments.",
      'PERMISSION_DENIED'
    );
  }
}

/**
 * Create a platform user.
 *
 * Audit event:
 * PLATFORM_USER_CREATED
 */

async function createPlatformUser(auth, data) {
  const isSuperAdmin = isSuperAdminActor(auth);

  try {
    if (data.department_id) {
      await requireDepartmentEditAccess(auth);
    }

    const passwordHash = await require('bcryptjs').hash(
      data.password,
      12
    );

    // Preserve the existing hierarchy behavior:
    // non-Super-Admin users report to the authenticated platform user
    // unless an explicit manager was provided.
    const reportsToId =
      data.reports_to_id ||
      data.reports_to_platform_user_id ||
      (isSuperAdmin ? null : auth.platformUserId);

    const result = await masterDb.withTransaction(async (client) => {
      await validateUserPlacement(client, { auth, roleCode: data.role, reportsToId });
      return platformRepository.createPlatformUser(
        { ...data, reports_to_id: reportsToId, reports_to_platform_user_id: reportsToId, passwordHash },
        client
      );
    });

    const createdUser = result.rows[0];

    /*
     * Do NOT store password or passwordHash
     * inside audit data.
     *
     * The repository uses platform_* field names,
     * so map them into the audit-friendly structure here.
     */
    await audit(
      { auth },
      'PLATFORM_USER_CREATED',
      'USER_MANAGEMENT',
      'PLATFORM_USER',
      createdUser.platform_user_id,
      {
        user: {
          name:
            createdUser.platform_user_name ||
            createdUser.name ||
            null,

          email:
            createdUser.platform_user_email ||
            createdUser.email ||
            null,

          role: createdUser.role || null,

          status:
            createdUser.platform_user_status ||
            createdUser.status ||
            null,
        },
      }
    );

    return createdUser;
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

/**
 * Update a platform user.
 *
 * Audit event:
 * PLATFORM_USER_UPDATED
 */
async function updatePlatformUser(auth, id, data) {
  const isSuperAdmin = isSuperAdminActor(auth);

  try {
    if (data.department_id) await requireDepartmentEditAccess(auth);
    const reportsToId =
      data.reports_to_id ||
      data.reports_to_platform_user_id ||
      (isSuperAdmin ? null : auth.platformUserId);
    const passwordHash = data.password
      ? await require('bcryptjs').hash(data.password, 12)
      : null;

    // Role existence/level, actor seniority, manager seniority, cycles and
    // existing direct reports are validated in the same transaction as the write.
    const result = await masterDb.withTransaction(async (client) => {
      await validateUserPlacement(client, { auth, existingUserId: id, roleCode: data.role, reportsToId });
      return platformRepository.updatePlatformUser(
        id,
        { ...data, reports_to_id: reportsToId, reports_to_platform_user_id: reportsToId, passwordHash },
        client
      );
    });

    if (!result.rowCount) {
      throw ApiError.notFound(
        'Platform user not found',
        'PLATFORM_USER_NOT_FOUND'
      );
    }

    const updatedUser = result.rows[0];

    /*
     * Record which fields were changed.
     *
     * Never store the password or passwordHash
     * in audit data.
     */
    const updatedFields = Object.keys(data || {}).filter(
      (field) =>
        field !== 'password' &&
        field !== 'passwordHash'
    );

    await audit(
      { auth },
      'PLATFORM_USER_UPDATED',
      'USER_MANAGEMENT',
      'PLATFORM_USER',
      id,
      {
        updated_fields: updatedFields,
        user: {
          name: updatedUser.name,
          email: updatedUser.email,
          role: updatedUser.role,
          status: updatedUser.status,
        },
      }
    );

    return updatedUser;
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

/**
 * Activate / deactivate a platform user.
 *
 * Audit event:
 * PLATFORM_USER_STATUS_CHANGED
 */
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

  const updatedUser = result.rows[0];

  await audit(
    { auth },
    'PLATFORM_USER_STATUS_CHANGED',
    'USER_MANAGEMENT',
    'PLATFORM_USER',
    id,
    {
      status: updatedUser.status,
    }
  );

  return updatedUser;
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
    const key = `${grant.menuKey}.${grant.submenuKey || ''}.${grant.action}`;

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
    // The platform permissions table requires submenu_key to be non-null.
    // An empty string represents a grant attached directly to a menu.
    submenu_key: grant.submenuKey || '',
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
  uploadClientLogo,
  removeClientLogo,
  listClients,
  getClient,
  updateClient,
  updateClientStatus,
  deleteClient,
  listPlans,
  createPlan,
  listModules,
  getModuleById,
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
  removeUserAccess,
  listAuditLogs,
};
