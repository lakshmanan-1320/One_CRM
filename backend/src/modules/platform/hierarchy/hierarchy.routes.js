/**
 * backend/src/modules/platform/hierarchy/hierarchy.routes.js
 */

const express = require('express');
const hierarchyController = require('./hierarchy.controller');
const { requirePlatformNavigationPermission } = require('../../../common/middlewares/permissions');

const router = express.Router();

// Get full nested organization hierarchy tree
router.get(
  '/',
  hierarchyController.getHierarchyTree
);

// Get upward escalation chain for a specific user
router.get(
  '/chain/:userId',
  hierarchyController.getEscalationChain
);

// Get all descendant subordinate user IDs for a manager
router.get(
  '/subordinates/:userId',
  hierarchyController.getSubordinates
);

// Quick update reporting manager
router.patch(
  '/users/:userId/reports-to',
  requirePlatformNavigationPermission([
    ['hierarchy', 'hierarchy_tree', 'edit'],
    ['hierarchy', 'hierarchy_matrix', 'edit'],
    ['users', 'create_user', 'edit'],
  ]),
  hierarchyController.updateUserReportsTo
);

module.exports = router;
