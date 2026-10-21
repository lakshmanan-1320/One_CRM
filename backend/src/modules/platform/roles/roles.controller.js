/**
 * backend/src/modules/platform/roles/roles.controller.js
 */

const rolesService = require('./roles.service');
const { ok, created } = require('../../../common/utils/http');

async function listRoles(req, res, next) {
  try {
    const includeInactive = String(req.query.includeInactive || '').toLowerCase() === 'true';
    return ok(res, await rolesService.listRoles({ includeInactive }));
  } catch (err) {
    next(err);
  }
}

async function createRole(req, res, next) {
  try {
    return created(res, await rolesService.createRole(req.auth, req.body));
  } catch (err) {
    next(err);
  }
}

async function updateRole(req, res, next) {
  try {
    return ok(res, await rolesService.updateRole(req.auth, req.params.roleCode, req.body));
  } catch (err) {
    next(err);
  }
}

async function deleteRole(req, res, next) {
  try {
    return ok(res, await rolesService.deleteRole(req.auth, req.params.roleCode));
  } catch (err) {
    next(err);
  }
}

async function previewLevelChange(req, res, next) {
  try {
    return ok(
      res,
      await rolesService.previewLevelChange(req.auth, req.params.roleCode, req.body.hierarchy_level)
    );
  } catch (err) {
    next(err);
  }
}

async function changeRoleLevel(req, res, next) {
  try {
    return ok(
      res,
      await rolesService.changeRoleLevel(req.auth, req.params.roleCode, req.body.hierarchy_level)
    );
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listRoles,
  createRole,
  updateRole,
  deleteRole,
  previewLevelChange,
  changeRoleLevel,
};
