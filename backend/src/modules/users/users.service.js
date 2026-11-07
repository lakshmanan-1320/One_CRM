const bcrypt = require('bcryptjs');
const usersRepository = require('./users.repository');
const { audit } = require('../../common/services/audit.service');
const ApiError = require('../../common/errors/ApiError');
const { isSmsAccessItem, isSmsEnabled } = require('../sms');
const masterDb = require('../../infrastructure/masterDb');

async function isProductCatalogEnabled(tenantId) {
  if (!tenantId) return false;
  try {
    const res = await masterDb.query(
      `SELECT enabled FROM tenant_features WHERE tenant_id = $1::uuid AND feature_code = 'product_catalog' LIMIT 1`,
      [tenantId]
    );
    return Boolean(res.rows[0]?.enabled);
  } catch {
    return false;
  }
}

async function listUsers(auth) {
  const result = await usersRepository.findUsers(auth);
  return result.rows;
}

async function listRoles(auth) {
  const result = await usersRepository.findRoles(auth);
  return result.rows;
}

async function getNavigationCatalog(auth) {
  const result = await usersRepository.findNavigationCatalog(auth);
  // SMS and Catalog access can only be granted when the company has the corresponding module enabled.
  const smsEnabled = await isSmsEnabled(auth.tenantId);
  const catalogEnabled = await isProductCatalogEnabled(auth.tenantId);
  const rows = result.rows.filter((row) => {
    if (!smsEnabled && isSmsAccessItem(row.menu_key, row.submenu_key)) return false;
    if (!catalogEnabled && row.menu_key === 'catalog') return false;
    return true;
  });
  const menus = new Map();
  for (const row of rows) {
    if (!menus.has(row.menu_key)) menus.set(row.menu_key, {
      key: row.menu_key, label: row.menu_label, path: row.menu_path,
      icon: row.icon, sortOrder: row.menu_sort_order, subItems: [],
    });
    if (row.submenu_key) menus.get(row.menu_key).subItems.push({
      key: row.submenu_key, label: row.submenu_label, path: row.submenu_path,
      sortOrder: row.submenu_sort_order, actions: ['view', 'create', 'edit', 'delete'],
    });
  }
  const catalog = [...menus.values()];
  catalog.forEach((menu) => {
    if (!menu.subItems.length) menu.actions = ['view', 'create', 'edit', 'delete'];
  });
  if (auth.panel !== 'manager') return catalog;
  const ownGrants = await usersRepository.findUserNavigationGrants(auth, [auth.userId]);
  const actionsBySubmenu = new Map();
  ownGrants.rows.forEach((grant) => {
    const key = `${grant.menu_key}.${grant.submenu_key || ''}`;
    if (!actionsBySubmenu.has(key)) actionsBySubmenu.set(key, []);
    actionsBySubmenu.get(key).push(grant.action_code);
  });
  return catalog.map((menu) => ({
    ...menu,
    ...(menu.subItems.length === 0
      ? { actions: actionsBySubmenu.get(`${menu.key}.`) || [] }
      : {}),
    subItems: menu.subItems.map((subItem) => ({
      ...subItem,
      actions: actionsBySubmenu.get(`${menu.key}.${subItem.key}`) || [],
    })).filter((subItem) => subItem.actions.length > 0),
  })).filter((menu) => menu.subItems.length > 0 || menu.actions?.length > 0);
}

async function listNavigationGrants(auth) {
  const users = await usersRepository.findUsers(auth);
  if (!users.rowCount) return [];
  const grants = await usersRepository.findUserNavigationGrants(auth, users.rows.map((user) => user.id));
  return grants.rows;
}

async function saveNavigationGrants(auth, userId, grants) {
  const target = await usersRepository.findUserById(auth, userId);
  if (!target.rowCount) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  if (auth.panel === 'manager') {
    const managed = await usersRepository.findManagedUser(auth, userId);
    if (!managed.rowCount) throw ApiError.notFound('User not found in your reporting team', 'USER_NOT_FOUND');
  }
  const allowedActions = new Set(['view', 'create', 'edit', 'delete']);
  const unique = new Set();
  const seenSubmenus = new Set();
  const keys = [];
  for (const grant of grants) {
    const key = `${grant.menuKey}.${grant.submenuKey}`;
    if (!allowedActions.has(grant.action)) throw ApiError.badRequest('Invalid access action', 'INVALID_ACCESS_ACTION');
    if (!seenSubmenus.has(key)) keys.push([grant.menuKey, grant.submenuKey]);
    seenSubmenus.add(key);
    unique.add(`${key}.${grant.action}`);
  }
  if (unique.size !== grants.length) throw ApiError.badRequest('Duplicate access grants are not allowed', 'DUPLICATE_ACCESS_GRANT');
  const catalog = await usersRepository.findNavigationCatalog(auth);
  const allowed = new Set(catalog.rows.map((row) => `${row.menu_key}.${row.submenu_key || ''}`));
  if (keys.some(([menuKey, submenuKey]) => !allowed.has(`${menuKey}.${submenuKey}`))) {
    throw ApiError.badRequest('One or more selected menu items are unavailable', 'INVALID_ACCESS_MENU');
  }
  if (auth.panel === 'manager') {
    const ownGrants = await usersRepository.findUserNavigationGrants(auth, [auth.userId]);
    const ownAccess = new Set(ownGrants.rows.map((grant) => `${grant.menu_key}.${grant.submenu_key}.${grant.action_code}`));
    if (grants.some((grant) => !ownAccess.has(`${grant.menuKey}.${grant.submenuKey}.${grant.action}`))) {
      throw ApiError.forbidden('You cannot assign access that you do not have yourself', 'ACCESS_ESCALATION_FORBIDDEN');
    }
  }
  await usersRepository.saveNavigationGrants(auth, userId, grants);
  return { userId, grants };
}

async function getHierarchy(auth) {
  const [hierarchy, candidates] = await Promise.all([
    usersRepository.findHierarchy(auth), usersRepository.findHierarchyCandidates(auth)
  ]);
  return { roles: hierarchy.rows, availableRoles: candidates.rows };
}

async function saveHierarchy(auth, roleIdsByLevel) {
  const levels = roleIdsByLevel[0] && typeof roleIdsByLevel[0] === 'object' && !Array.isArray(roleIdsByLevel[0])
    ? roleIdsByLevel
    : Array.isArray(roleIdsByLevel[0]) ? roleIdsByLevel.map((roleIds, index) => ({ level: index + 1, roleIds })) : [];
  const normalizedLevels = levels.length && levels[0].roleIds ? levels : roleIdsByLevel.map((id, index) => ({ level: index + 1, roleIds: [id] }));
  const roleIds = normalizedLevels.flatMap((item) => item.roleIds);
  if (normalizedLevels.some((item, index) => item.level !== index + 1) || normalizedLevels[0].roleIds.length !== 1) {
    throw ApiError.badRequest('Levels must be continuous and Admin must be the only role at level 1', 'INVALID_HIERARCHY_LEVELS');
  }
  if (new Set(roleIds).size !== roleIds.length) {
    throw ApiError.badRequest('A role can only appear once in the hierarchy', 'DUPLICATE_HIERARCHY_ROLE');
  }
  const roles = await auth.tenantPool.query(
    'SELECT role_id, role_code FROM roles WHERE role_id = ANY($1::uuid[])', [roleIds]
  );
  if (roles.rowCount !== roleIds.length) {
    throw ApiError.badRequest('One or more selected roles no longer exist', 'ROLE_NOT_FOUND');
  }
  const admin = await auth.tenantPool.query("SELECT role_id FROM roles WHERE role_code = 'client_admin'");
  if (!admin.rowCount || normalizedLevels[0].level !== 1 || normalizedLevels[0].roleIds[0] !== admin.rows[0].role_id || roles.rows.some((role) => role.role_code === 'client_admin' && role.role_id !== admin.rows[0].role_id)) {
    throw ApiError.badRequest('Admin must remain first in the hierarchy', 'ADMIN_MUST_BE_FIRST');
  }
  return (await usersRepository.saveHierarchy(auth, normalizedLevels)).rows;
}

async function createUser(auth, body) {
  if (auth.panel === 'manager' && body.reportsToUserId && body.reportsToUserId !== auth.userId) {
    throw ApiError.forbidden('Managers may create users under their own team', 'INVALID_REPORTING_MANAGER');
  }

  const role = await usersRepository.findRoleById(auth, body.roleId);
  if (!role.rowCount) throw ApiError.badRequest('Role not found', 'ROLE_NOT_FOUND');
  if (role.rows[0].hierarchy_level === 0) {
    throw ApiError.badRequest('Add this role to the hierarchy before assigning it to a user', 'ROLE_NOT_IN_HIERARCHY');
  }
  if (role.rows[0].is_client_admin && auth.panel !== 'client_admin') {
    throw ApiError.forbidden('Only Client Admin can create Client Admin users', 'ROLE_FORBIDDEN');
  }
  if (auth.panel === 'manager' && role.rows[0].hierarchy_level <= auth.hierarchyLevel) {
    throw ApiError.forbidden('You can only create users below your role', 'ROLE_FORBIDDEN');
  }

  const passwordHash = body.password ? await bcrypt.hash(body.password, 12) : null;
  const reportsToUserId = body.reportsToUserId || auth.userId;
  if (auth.panel === 'manager' && reportsToUserId !== auth.userId) {
    throw ApiError.forbidden('Managers may only add users who report directly to them', 'INVALID_REPORTING_MANAGER');
  }
  if (reportsToUserId !== auth.userId) {
    const manager = await usersRepository.findUserById(auth, reportsToUserId);
    if (!manager.rowCount) throw ApiError.badRequest('Reporting manager not found', 'USER_NOT_FOUND');
    const managerRole = await usersRepository.findRoleById(auth, manager.rows[0].role_id);
    if (managerRole.rows[0].hierarchy_level >= role.rows[0].hierarchy_level) {
      throw ApiError.badRequest('The reporting manager must be above this role', 'INVALID_REPORTING_MANAGER');
    }
  }

  let result;
  try {
    result = await usersRepository.createUser(auth, {
      roleId: body.roleId,
      reportsToUserId,
      name: body.name,
      email: body.email.trim().toLowerCase(),
      mobile: body.mobile,
      passwordHash,
      status: passwordHash ? 'active' : 'invited'
    });
  } catch (error) {
    // The database constraint is the source of truth, including concurrent
    // requests and case-insensitive duplicates caught by the unique index.
    if (error.code === '23505' && (!error.constraint || /users_email/i.test(error.constraint))) {
      throw ApiError.badRequest('A user with this email address already exists', 'DUPLICATE_USER_EMAIL');
    }
    throw error;
  }
  const created = result.rows[0];
  await audit(auth, 'create', 'users', 'user', created.id);
  return created;
}

async function updateStatus(auth, userId, status) {
  if (auth.panel === 'manager') {
    const managed = await usersRepository.findManagedUser(auth, userId);
    if (!managed.rowCount) throw ApiError.notFound('User not found in your reporting team', 'USER_NOT_FOUND');
  }
  const result = await usersRepository.updateUserStatus(auth, userId, status);
  if (!result.rowCount) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  const updated = result.rows[0];
  await audit(auth, 'update', 'users', 'user', userId, { status });
  return updated;
}

async function assertCanManageUser(auth, userId) {
  if (userId === auth.userId) throw ApiError.badRequest('You cannot manage your own account here', 'CANNOT_MANAGE_SELF');
  if (auth.panel === 'manager') {
    const managed = await usersRepository.findManagedUser(auth, userId);
    if (!managed.rowCount) throw ApiError.notFound('User not found in your reporting team', 'USER_NOT_FOUND');
  }
}

async function updateUser(auth, userId, body) {
  await assertCanManageUser(auth, userId);
  const role = await usersRepository.findRoleById(auth, body.roleId);
  if (!role.rowCount || role.rows[0].hierarchy_level === 0) throw ApiError.badRequest('Role not found in the active hierarchy', 'ROLE_NOT_FOUND');
  if (role.rows[0].is_client_admin && auth.panel !== 'client_admin') throw ApiError.forbidden('Only Client Admin can assign Client Admin role', 'ROLE_FORBIDDEN');
  if (auth.panel === 'manager' && role.rows[0].hierarchy_level <= auth.hierarchyLevel) throw ApiError.forbidden('You can only assign users below your role', 'ROLE_FORBIDDEN');
  const reportsToUserId = body.reportsToUserId || auth.userId;
  if (auth.panel === 'manager' && reportsToUserId !== auth.userId) throw ApiError.forbidden('Managers may only assign users to their own team', 'INVALID_REPORTING_MANAGER');
  if (reportsToUserId !== auth.userId) {
    const manager = await usersRepository.findUserById(auth, reportsToUserId);
    if (!manager.rowCount) throw ApiError.badRequest('Reporting manager not found', 'USER_NOT_FOUND');
    const managerRole = await usersRepository.findRoleById(auth, manager.rows[0].role_id);
    if (managerRole.rows[0].hierarchy_level >= role.rows[0].hierarchy_level) throw ApiError.badRequest('The reporting manager must be above this role', 'INVALID_REPORTING_MANAGER');
  }
  let result;
  try {
    result = await usersRepository.updateUser(auth, userId, {
      ...body, name: body.name.trim(), email: body.email.trim().toLowerCase(), reportsToUserId,
      passwordHash: body.password ? await bcrypt.hash(body.password, 12) : null,
    });
  } catch (error) {
    if (error.code === '23505') throw ApiError.badRequest('A user with this email address already exists', 'DUPLICATE_USER_EMAIL');
    throw error;
  }
  if (!result.rowCount) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  await audit(auth, 'update', 'users', 'user', userId);
  return result.rows[0];
}

async function deleteUser(auth, userId) {
  await assertCanManageUser(auth, userId);
  const result = await usersRepository.deleteUser(auth, userId);
  if (!result.rowCount) throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  await audit(auth, 'delete', 'users', 'user', userId);
  return { id: userId };
}

async function createRole(auth, body) {
  const name = body.name.trim();
  const code = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 100);
  if (!code) throw ApiError.badRequest('Enter a valid role name', 'INVALID_ROLE_NAME');
  try {
    const result = await usersRepository.addRole(auth, { name, code });
    return result.rows[0];
  } catch (error) {
    if (error.code === '23505') throw ApiError.badRequest('A role with this name already exists', 'DUPLICATE_ROLE');
    throw error;
  }
}

async function removeRole(auth, roleId) {
  const result = await usersRepository.deleteRole(auth, roleId);
  if (!result.rowCount) {
    throw ApiError.badRequest(
      'Default roles are protected. Remove custom roles from the saved hierarchy and reassign their users before deleting them.',
      'ROLE_IN_USE'
    );
  }
  return { id: roleId };
}

module.exports = { listUsers, listRoles, getNavigationCatalog, listNavigationGrants, saveNavigationGrants, getHierarchy, saveHierarchy, createUser, updateUser, deleteUser, updateStatus, createRole, removeRole };
