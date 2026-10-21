/**
 * backend/src/modules/platform/roles/roleRules.js
 *
 * Seniority rules for the platform role hierarchy.
 *
 *   Level 0  -> unranked: cannot be assigned to users
 *   Level 1  -> Super Admin only (locked root)
 *   Level 2+ -> configurable; lower number = more senior
 *
 * A reporting line is valid only when the manager's level is strictly lower
 * than the user's level. Existing invalid lines are preserved and flagged;
 * only changes that introduce a new violation are rejected.
 */

const ApiError = require('../../../common/errors/ApiError');
const rolesRepository = require('./roles.repository');
const hierarchyRepository = require('../hierarchy/hierarchy.repository');

const SUPER_ADMIN_ROLE = 'super_admin';
const UNRANKED_LEVEL = 0;
const ROOT_LEVEL = 1;

function isSuperAdminActor(auth) {
  return auth?.panel === 'super_admin' || auth?.user?.role === SUPER_ADMIN_ROLE;
}

function actorLevel(auth) {
  if (isSuperAdminActor(auth)) return ROOT_LEVEL;
  return Number(auth?.user?.hierarchy_level) || UNRANKED_LEVEL;
}

/** True when a user at `userLevel` reporting to a manager at `managerLevel` breaks seniority. */
function isReportingViolation(userLevel, managerLevel) {
  const u = Number(userLevel) || UNRANKED_LEVEL;
  const m = Number(managerLevel) || UNRANKED_LEVEL;
  return u === UNRANKED_LEVEL || m === UNRANKED_LEVEL || m >= u;
}

/** Non-Super-Admin actors may only act on levels strictly junior to their own. */
function isJuniorToActor(auth, level) {
  if (isSuperAdminActor(auth)) return true;
  const own = actorLevel(auth);
  const target = Number(level) || UNRANKED_LEVEL;
  return own > UNRANKED_LEVEL && target > own;
}

function levelLabel(level) {
  return Number(level) > 0 ? `L${level}` : 'Unranked';
}

/**
 * Validates assigning `roleCode` and `reportsToId` to a user (create when
 * `existingUserId` is null). Must run inside the same transaction as the write.
 *
 * @returns {Promise<{ role: object }>}
 */
async function validateUserPlacement(client, { auth, existingUserId = null, roleCode, reportsToId = null }) {
  const existingUser = existingUserId
    ? await rolesRepository.findUserWithLevel(existingUserId, client, true)
    : null;

  if (existingUserId && !existingUser) {
    throw ApiError.notFound('Platform user not found', 'PLATFORM_USER_NOT_FOUND');
  }

  const manager = reportsToId
    ? await rolesRepository.findUserWithLevel(reportsToId, client, true)
    : null;

  // Lock every role involved so a concurrent level change waits for this write.
  await rolesRepository.lockRolesForShare([roleCode, existingUser?.role, manager?.role], client);

  const role = await rolesRepository.findRoleByCode(roleCode, client);
  if (!role) {
    throw ApiError.badRequest('Selected role does not exist.', 'ROLE_NOT_FOUND');
  }

  const roleChanged = !existingUser || existingUser.role !== role.role_code;
  const previousLevel = existingUser ? Number(existingUser.hierarchy_level) : null;
  const newLevel = Number(role.hierarchy_level);

  if (roleChanged) {
    if (!role.is_active) {
      throw ApiError.badRequest(`Role "${role.role_name}" is inactive and cannot be assigned.`, 'ROLE_INACTIVE');
    }
    if (newLevel === UNRANKED_LEVEL) {
      throw ApiError.badRequest(
        `Role "${role.role_name}" is unranked. Place it in the Role Hierarchy before assigning it to users.`,
        'ROLE_UNRANKED'
      );
    }
    if (role.role_code === SUPER_ADMIN_ROLE && !isSuperAdminActor(auth)) {
      throw ApiError.forbidden('Only a Super Admin can assign the Super Admin role', 'ROLE_FORBIDDEN');
    }
  }

  if (!isJuniorToActor(auth, newLevel) || (existingUser && !isJuniorToActor(auth, previousLevel))) {
    throw ApiError.forbidden(
      'You can only manage users in roles junior to your own.',
      'ROLE_FORBIDDEN'
    );
  }

  // Never leave the platform without an active Super Admin.
  if (existingUser && existingUser.role === SUPER_ADMIN_ROLE && roleChanged) {
    const others = await rolesRepository.countActiveSuperAdmins(client, existingUser.platform_user_id);
    if (others === 0) {
      throw ApiError.conflict('The last active Super Admin cannot be moved to another role.', 'LAST_SUPER_ADMIN');
    }
  }

  // ── Reporting manager ──────────────────────────────────────────────────────
  if (role.role_code === SUPER_ADMIN_ROLE) {
    if (reportsToId) {
      throw ApiError.badRequest(
        'Super Admin is the root of the hierarchy and cannot report to anyone.',
        'SUPER_ADMIN_NO_MANAGER'
      );
    }
  } else if (reportsToId) {
    if (!manager) {
      throw ApiError.badRequest('Selected reporting manager does not exist', 'REPORTING_MANAGER_NOT_FOUND');
    }

    const managerChanged = !existingUser || (existingUser.reports_to_id || null) !== reportsToId;

    if (existingUser && manager.platform_user_id === existingUser.platform_user_id) {
      throw ApiError.badRequest('A user cannot report to themselves.', 'INVALID_REPORTING_HIERARCHY');
    }

    if (managerChanged && manager.platform_user_status !== 'active') {
      throw ApiError.badRequest(
        `${manager.platform_user_name} is inactive and cannot be a reporting manager.`,
        'REPORTING_MANAGER_INACTIVE'
      );
    }

    const violatesNow = isReportingViolation(newLevel, manager.hierarchy_level);
    const violatedBefore =
      !managerChanged && existingUser && isReportingViolation(previousLevel, manager.hierarchy_level);

    if ((managerChanged || roleChanged) && violatesNow && !violatedBefore) {
      throw ApiError.badRequest(
        `${manager.platform_user_name} (${manager.role_name || manager.role}, ${levelLabel(manager.hierarchy_level)}) ` +
          `must be more senior than the ${role.role_name} role (${levelLabel(newLevel)}).`,
        'REPORTING_MANAGER_NOT_SENIOR'
      );
    }

    if (existingUser && managerChanged) {
      const isCycle = await hierarchyRepository.checkReportingCycle(existingUser.platform_user_id, reportsToId);
      if (isCycle) {
        throw ApiError.badRequest(
          'Circular reporting hierarchy detected. A manager cannot report to their own subordinate.',
          'CIRCULAR_REPORTING_HIERARCHY'
        );
      }
    }
  }

  // ── Existing direct reports must stay junior after a role change ──────────
  if (existingUser && roleChanged) {
    const reports = await rolesRepository.findDirectReportsWithLevel(existingUser.platform_user_id, client);
    const conflicts = reports
      .filter(
        (r) => isReportingViolation(r.user_level, newLevel) && !isReportingViolation(r.user_level, previousLevel)
      )
      .map((r) => ({
        user_id: r.user_id,
        user_name: r.user_name,
        user_role_name: r.user_role_name,
        user_level: r.user_level,
        manager_id: existingUser.platform_user_id,
        manager_name: existingUser.platform_user_name,
        manager_level: newLevel,
      }));

    if (conflicts.length) {
      throw ApiError.conflict(
        `${conflicts.length} direct report(s) of ${existingUser.platform_user_name} would no longer be junior to ` +
          `the ${role.role_name} role (${levelLabel(newLevel)}). Reassign them first.`,
        'HIERARCHY_CONFLICT',
        { conflicts }
      );
    }
  }

  return { role };
}

module.exports = {
  SUPER_ADMIN_ROLE,
  UNRANKED_LEVEL,
  ROOT_LEVEL,
  isSuperAdminActor,
  actorLevel,
  isReportingViolation,
  isJuniorToActor,
  levelLabel,
  validateUserPlacement,
};
