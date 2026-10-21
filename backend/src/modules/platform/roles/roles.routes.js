/**
 * backend/src/modules/platform/roles/roles.routes.js
 *
 * Mounted at /api/platform/roles. Role configuration is governed by the
 * Organization Hierarchy -> Role Hierarchy permission; the Add Users page
 * may read the catalog to assign roles.
 */

const express = require('express');
const rolesController = require('./roles.controller');
const { createRoleSchema, updateRoleSchema, roleLevelSchema } = require('./roles.validation');
const { validate } = require('../platform.validation');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');

const router = express.Router();

const roleHierarchy = (action) => requirePlatformNavigationPermission('hierarchy', 'role_hierarchy', action);

router.get(
  '/',
  requirePlatformNavigationPermission([
    ['hierarchy', 'role_hierarchy', 'view'],
    ['users', 'create_user', 'view'],
  ]),
  rolesController.listRoles
);

router.post('/', roleHierarchy('create'), validate(createRoleSchema), rolesController.createRole);

router.put('/:roleCode', roleHierarchy('edit'), validate(updateRoleSchema), rolesController.updateRole);

router.delete('/:roleCode', roleHierarchy('delete'), rolesController.deleteRole);

// Dry run: reports which reporting relationships a level change would break.
router.post(
  '/:roleCode/level/preview',
  roleHierarchy('edit'),
  validate(roleLevelSchema),
  rolesController.previewLevelChange
);

// Applies a level change after re-validating inside a serialised transaction.
router.patch(
  '/:roleCode/level',
  roleHierarchy('edit'),
  validate(roleLevelSchema),
  rolesController.changeRoleLevel
);

module.exports = router;
