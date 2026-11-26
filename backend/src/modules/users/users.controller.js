const usersService = require('./users.service');
const { ok, created } = require('../../common/utils/http');

async function listUsers(req, res, next) {
  try {
    const data = await usersService.listUsers(req.auth, req.permission?.scope || 'all');
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function listRoles(req, res, next) {
  try {
    const data = await usersService.listRoles(req.auth);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function getNavigationCatalog(req, res, next) {
  try { return ok(res, await usersService.getNavigationCatalog(req.auth)); } catch (err) { next(err); }
}

async function listNavigationGrants(req, res, next) {
  try { return ok(res, await usersService.listNavigationGrants(req.auth)); } catch (err) { next(err); }
}

async function saveNavigationGrants(req, res, next) {
  try { return ok(res, await usersService.saveNavigationGrants(req.auth, req.body.userId, req.body.grants)); } catch (err) { next(err); }
}

async function getAccessPolicyCatalog(req, res, next) {
  try { return ok(res, await usersService.getAccessPolicyCatalog(req.auth)); } catch (err) { next(err); }
}
async function saveAccessHierarchyPreference(req, res, next) {
  try { return ok(res, await usersService.saveAccessHierarchyPreference(req.auth, req.body.mode)); } catch (err) { next(err); }
}
async function getRoleAccessPolicy(req, res, next) {
  try { return ok(res, await usersService.getRoleAccessPolicy(req.auth, req.params.roleId)); } catch (err) { next(err); }
}
async function saveRoleAccessPolicy(req, res, next) {
  try { return ok(res, await usersService.saveRoleAccessPolicy(req.auth, req.params.roleId, req.body)); } catch (err) { next(err); }
}
async function getUserAccessPolicy(req, res, next) {
  try { return ok(res, await usersService.getUserAccessPolicy(req.auth, req.params.userId)); } catch (err) { next(err); }
}
async function saveUserAccessPolicy(req, res, next) {
  try { return ok(res, await usersService.saveUserAccessPolicy(req.auth, req.params.userId, req.body)); } catch (err) { next(err); }
}

async function getHierarchy(req, res, next) {
  try { return ok(res, await usersService.getHierarchy(req.auth)); } catch (err) { next(err); }
}

async function saveHierarchy(req, res, next) {
  try { return ok(res, await usersService.saveHierarchy(req.auth, req.body.roleIdsByLevel || req.body.roleIds)); } catch (err) { next(err); }
}

async function createUser(req, res, next) {
  try {
    const data = await usersService.createUser(req.auth, req.body);
    return created(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const data = await usersService.updateStatus(req.auth, req.params.id, req.body.status);
    return ok(res, data);
  } catch (err) {
    next(err);
  }
}

async function updateUser(req, res, next) {
  try { return ok(res, await usersService.updateUser(req.auth, req.params.id, req.body)); } catch (err) { next(err); }
}

async function deleteUser(req, res, next) {
  try { return ok(res, await usersService.deleteUser(req.auth, req.params.id)); } catch (err) { next(err); }
}

async function createRole(req, res, next) {
  try { return created(res, await usersService.createRole(req.auth, req.body)); } catch (err) { next(err); }
}
async function deleteRole(req, res, next) {
  try { return ok(res, await usersService.removeRole(req.auth, req.params.id)); } catch (err) { next(err); }
}
module.exports = {
  listUsers,
  listRoles,
  getNavigationCatalog,
  listNavigationGrants,
  saveNavigationGrants,
  getAccessPolicyCatalog,
  saveAccessHierarchyPreference,
  getRoleAccessPolicy,
  saveRoleAccessPolicy,
  getUserAccessPolicy,
  saveUserAccessPolicy,
  getHierarchy,
  saveHierarchy,
  createUser,
  updateStatus,
  updateUser,
  deleteUser,
  createRole,
  deleteRole,
};
