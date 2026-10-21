/**
 * backend/src/modules/platform/hierarchy/hierarchy.service.js
 *
 * Dynamic Organization Hierarchy Engine.
 * Supports arbitrary reporting depth, cycle detection,
 * recursive escalation chains, and subordinate subtree lookups.
 * Super Admin is the single root executive; unassigned members report directly to root.
 */

const hierarchyRepository = require('./hierarchy.repository');
const rolesRepository = require('../roles/roles.repository');
const { validateUserPlacement } = require('../roles/roleRules');
const masterDb = require('../../../infrastructure/masterDb');
const ApiError = require('../../../common/errors/ApiError');

/**
 * Validates that setting `targetReportsToId` for `userId` does not create
 * a self-loop or an indirect circular loop in the reporting tree.
 *
 * @param {string} userId - UUID of the user being edited
 * @param {string|null} targetReportsToId - UUID of the proposed manager (or null)
 */
async function validateReportingCycle(userId, targetReportsToId) {
  if (!targetReportsToId || !userId) return;

  // 1. Cannot report to oneself
  if (userId.toLowerCase() === targetReportsToId.toLowerCase()) {
    throw ApiError.badRequest(
      'A user cannot report to themselves.',
      'INVALID_REPORTING_HIERARCHY'
    );
  }

  // 2. Check if userId is already an ancestor of targetReportsToId
  const isCycle = await hierarchyRepository.checkReportingCycle(userId, targetReportsToId);
  if (isCycle) {
    throw ApiError.badRequest(
      'Circular reporting hierarchy detected. A manager cannot report to their own subordinate.',
      'CIRCULAR_REPORTING_HIERARCHY'
    );
  }
}

/**
 * Returns the ordered chain of ancestors for a user up the hierarchy tree.
 * [ DirectManager, NextManager, ..., SuperAdmin/Root ]
 *
 * @param {string} userId
 * @returns {Promise<Array<object>>}
 */
async function getEscalationChain(userId) {
  if (!userId) return [];
  return hierarchyRepository.findEscalationChain(userId);
}

/**
 * Returns all direct and indirect subordinate user IDs for a given manager.
 * Useful for filtering "My Team's Tickets" and team-wide oversight.
 *
 * @param {string} managerId
 * @returns {Promise<Array<string>>} List of subordinate platform_user_ids
 */
async function getSubordinateUserIds(managerId) {
  if (!managerId) return [];
  return hierarchyRepository.findSubordinateUserIds(managerId);
}

/**
 * Updates a user's reporting manager with seniority, cycle and actor validation.
 *
 * @param {object} auth
 * @param {string} userId
 * @param {string|null} reportsToId
 * @returns {Promise<object>}
 */
async function updateReportsTo(auth, userId, reportsToId) {
  const normalizedReportsTo = reportsToId || null;

  return masterDb.withTransaction(async (client) => {
    const user = await rolesRepository.findUserWithLevel(userId, client);
    if (!user) {
      throw ApiError.notFound('Platform user not found.', 'USER_NOT_FOUND');
    }

    await validateUserPlacement(client, {
      auth,
      existingUserId: userId,
      roleCode: user.role,
      reportsToId: normalizedReportsTo,
    });

    const updated = await hierarchyRepository.updateUserReportsTo(userId, normalizedReportsTo, client);
    if (!updated) {
      throw ApiError.notFound('Platform user not found.', 'USER_NOT_FOUND');
    }
    return updated;
  });
}

/**
 * Returns the entire organization hierarchy as a nested tree structure.
 * Super Admin is the single primary root.
 * Any user who does not yet have a designated manager is placed under Super Admin
 * so they don't incorrectly render as an executive root.
 *
 * @returns {Promise<Array<object>>}
 */
async function getHierarchyTree() {
  const users = await hierarchyRepository.findActivePlatformUsersWithDepartments();

  const userMap = new Map();
  let superAdminNode = null;

  users.forEach((u) => {
    const node = {
      ...u,
      children: [],
      subordinate_count: 0,
    };
    userMap.set(u.platform_user_id, node);
    if (u.role === 'super_admin' && !superAdminNode) {
      superAdminNode = node;
    }
  });

  const roots = [];

  userMap.forEach((node) => {
    if (node.platform_user_id === superAdminNode?.platform_user_id) {
      // Super Admin is always the primary root
      roots.push(node);
      return;
    }

    if (node.reports_to_id && userMap.has(node.reports_to_id)) {
      // Attached to designated reporting manager
      const parent = userMap.get(node.reports_to_id);
      parent.children.push(node);
    } else {
      // No manager specified: Attach under Super Admin as direct report
      if (superAdminNode) {
        superAdminNode.children.push(node);
      } else {
        roots.push(node);
      }
    }
  });

  // Calculate subordinate counts recursively
  function calculateSubordinates(node) {
    let count = node.children.length;
    for (const child of node.children) {
      count += calculateSubordinates(child);
    }
    node.subordinate_count = count;
    return count;
  }

  roots.forEach(calculateSubordinates);

  return roots;
}

module.exports = {
  validateReportingCycle,
  getEscalationChain,
  getSubordinateUserIds,
  updateReportsTo,
  getHierarchyTree,
};
