/**
 * backend/src/modules/platform/roles/roles.service.js
 *
 * Dynamic platform role catalog and L1..Ln hierarchy management.
 * Level changes are previewed (dry run) and applied in a serialised
 * transaction that re-validates every affected reporting line.
 */

const masterDb = require('../../../infrastructure/masterDb');
const ApiError = require('../../../common/errors/ApiError');
const { audit } = require('../../../common/services/audit.service');
const rolesRepository = require('./roles.repository');
const {
  SUPER_ADMIN_ROLE,
  UNRANKED_LEVEL,
  ROOT_LEVEL,
  isReportingViolation,
  isJuniorToActor,
  levelLabel,
} = require('./roleRules');

async function listRoles({ includeInactive = false } = {}) {
  return (await rolesRepository.listRoles({ includeInactive })).rows;
}

async function getRoleOrThrow(roleCode, db, lock) {
  const role = await rolesRepository.findRoleByCode(roleCode, db, lock);
  if (!role) throw ApiError.notFound('Role not found.', 'ROLE_NOT_FOUND');
  return role;
}

function assertRoleEditable(auth, role) {
  if (role.is_locked) {
    throw ApiError.forbidden(`${role.role_name} is a locked role and cannot be changed.`, 'ROLE_LOCKED');
  }
  if (role.hierarchy_level !== UNRANKED_LEVEL && !isJuniorToActor(auth, role.hierarchy_level)) {
    throw ApiError.forbidden('You can only manage roles junior to your own.', 'ROLE_FORBIDDEN');
  }
}

async function assertLevelInRange(auth, level, db, excludeRoleCode = null) {
  if (level === ROOT_LEVEL) {
    throw ApiError.badRequest('Level 1 is reserved exclusively for Super Admin.', 'LEVEL_RESERVED');
  }
  if (level === UNRANKED_LEVEL) return;

  const maxLevel = await rolesRepository.findMaxLevel(db, excludeRoleCode);
  if (level > maxLevel + 1) {
    throw ApiError.badRequest(
      `Level must be between L2 and L${maxLevel + 1}, or 0 for unranked.`,
      'LEVEL_OUT_OF_RANGE'
    );
  }
  if (!isJuniorToActor(auth, level)) {
    throw ApiError.forbidden('You can only place roles at levels junior to your own.', 'ROLE_FORBIDDEN');
  }
}

function slugifyRoleCode(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'role';
}

async function generateRoleCode(name, db) {
  const base = slugifyRoleCode(name);
  let code = base;
  for (let i = 2; await rolesRepository.roleCodeExists(code, db); i += 1) {
    code = `${base}_${i}`;
  }
  return code;
}

async function createRole(auth, data) {
  const level = data.hierarchy_level ?? UNRANKED_LEVEL;

  const role = await masterDb.withTransaction(async (client) => {
    await rolesRepository.acquireHierarchyLock(client);
    await assertLevelInRange(auth, level, client);

    const roleCode = await generateRoleCode(data.role_name, client);
    await rolesRepository.insertRole(
      {
        role_code: roleCode,
        role_name: data.role_name,
        description: data.description,
        hierarchy_level: level,
        is_supervisory: Boolean(data.is_supervisory),
      },
      client
    );
    return rolesRepository.findRoleByCode(roleCode, client);
  });

  await audit({ auth }, 'PLATFORM_ROLE_CREATED', 'ROLE_HIERARCHY', 'PLATFORM_ROLE', role.role_id, {
    role: {
      code: role.role_code,
      name: role.role_name,
      level: role.hierarchy_level,
      is_supervisory: role.is_supervisory,
    },
  });

  return role;
}

async function updateRole(auth, roleCode, data) {
  const { before, after } = await masterDb.withTransaction(async (client) => {
    const existing = await getRoleOrThrow(roleCode, client, 'update');
    assertRoleEditable(auth, existing);

    if (data.is_active === false && existing.is_active) {
      const userCount = await rolesRepository.countUsersWithRole(roleCode, client);
      if (userCount > 0) {
        throw ApiError.conflict(
          `${existing.role_name} is assigned to ${userCount} user(s). Reassign them before deactivating the role.`,
          'ROLE_IN_USE',
          { user_count: userCount }
        );
      }
    }

    await rolesRepository.updateRoleDetails(roleCode, data, client);
    return { before: existing, after: await rolesRepository.findRoleByCode(roleCode, client) };
  });

  await audit({ auth }, 'PLATFORM_ROLE_UPDATED', 'ROLE_HIERARCHY', 'PLATFORM_ROLE', after.role_id, {
    role_code: roleCode,
    updated_fields: Object.keys(data),
    before: {
      name: before.role_name,
      description: before.description,
      is_supervisory: before.is_supervisory,
      is_active: before.is_active,
    },
    after: {
      name: after.role_name,
      description: after.description,
      is_supervisory: after.is_supervisory,
      is_active: after.is_active,
    },
  });

  return after;
}

async function deleteRole(auth, roleCode) {
  const role = await masterDb.withTransaction(async (client) => {
    const existing = await getRoleOrThrow(roleCode, client, 'update');
    assertRoleEditable(auth, existing);

    if (existing.is_system) {
      throw ApiError.forbidden(`${existing.role_name} is a built-in role and cannot be deleted.`, 'ROLE_SYSTEM');
    }

    const userCount = await rolesRepository.countUsersWithRole(roleCode, client);
    if (userCount > 0) {
      throw ApiError.conflict(
        `${existing.role_name} is assigned to ${userCount} user(s) and cannot be deleted.`,
        'ROLE_IN_USE',
        { user_count: userCount }
      );
    }

    await rolesRepository.deleteRole(roleCode, client);
    return existing;
  });

  await audit({ auth }, 'PLATFORM_ROLE_DELETED', 'ROLE_HIERARCHY', 'PLATFORM_ROLE', role.role_id, {
    role: { code: role.role_code, name: role.role_name, level: role.hierarchy_level },
  });

  return { role_code: roleCode, deleted: true };
}

/**
 * Evaluates moving `role` to `newLevel` without writing anything.
 * Only reporting lines that become invalid (and were valid before) are
 * conflicts; already-invalid legacy lines are reported but never block.
 */
async function evaluateLevelChange(auth, role, newLevel, db) {
  const errors = [];
  const pushError = (err) => errors.push({ code: err.code, message: err.message });

  try {
    assertRoleEditable(auth, role);
  } catch (err) {
    pushError(err);
  }

  if (newLevel === role.hierarchy_level) {
    errors.push({ code: 'LEVEL_UNCHANGED', message: `${role.role_name} is already at ${levelLabel(newLevel)}.` });
  }

  try {
    await assertLevelInRange(auth, newLevel, db, role.role_code);
  } catch (err) {
    pushError(err);
  }

  const userCount = await rolesRepository.countUsersWithRole(role.role_code, db);
  if (newLevel === UNRANKED_LEVEL && userCount > 0) {
    errors.push({
      code: 'ROLE_IN_USE',
      message: `${role.role_name} is assigned to ${userCount} user(s); assigned roles cannot be unranked.`,
    });
  }

  const pairs = await rolesRepository.findReportingPairsForRole(role.role_code, db);
  const conflicts = [];
  let preservedViolations = 0;

  for (const pair of pairs) {
    const userLevelAfter = pair.user_role === role.role_code ? newLevel : pair.user_level;
    const managerLevelAfter = pair.manager_role === role.role_code ? newLevel : pair.manager_level;
    const violatesBefore = isReportingViolation(pair.user_level, pair.manager_level);
    const violatesAfter = isReportingViolation(userLevelAfter, managerLevelAfter);

    if (violatesAfter && !violatesBefore) {
      conflicts.push({
        user_id: pair.user_id,
        user_name: pair.user_name,
        user_status: pair.user_status,
        user_role_name: pair.user_role_name,
        user_level: userLevelAfter,
        manager_id: pair.manager_id,
        manager_name: pair.manager_name,
        manager_status: pair.manager_status,
        manager_role_name: pair.manager_role_name,
        manager_level: managerLevelAfter,
      });
    } else if (violatesAfter) {
      preservedViolations += 1;
    }
  }

  return {
    role_code: role.role_code,
    role_name: role.role_name,
    from_level: role.hierarchy_level,
    to_level: newLevel,
    affected_user_count: userCount,
    affected_relationship_count: pairs.length,
    preserved_violation_count: preservedViolations,
    conflicts,
    errors,
    can_apply: errors.length === 0 && conflicts.length === 0,
  };
}

async function previewLevelChange(auth, roleCode, newLevel) {
  const role = await getRoleOrThrow(roleCode, masterDb);
  return evaluateLevelChange(auth, role, newLevel, masterDb);
}

async function changeRoleLevel(auth, roleCode, newLevel) {
  const { role, impact } = await masterDb.withTransaction(async (client) => {
    await rolesRepository.acquireHierarchyLock(client);
    const locked = await getRoleOrThrow(roleCode, client, 'update');
    const evaluation = await evaluateLevelChange(auth, locked, newLevel, client);

    if (evaluation.errors.length) {
      const [first] = evaluation.errors;
      const status = ['ROLE_LOCKED', 'ROLE_FORBIDDEN'].includes(first.code) ? 403 : first.code === 'ROLE_IN_USE' ? 409 : 400;
      throw new ApiError(status, first.code, first.message, evaluation);
    }

    if (evaluation.conflicts.length) {
      throw ApiError.conflict(
        `Moving ${locked.role_name} to ${levelLabel(newLevel)} would break ${evaluation.conflicts.length} reporting relationship(s).`,
        'HIERARCHY_CONFLICT',
        evaluation
      );
    }

    await rolesRepository.updateRoleLevel(roleCode, newLevel, client);
    return { role: await rolesRepository.findRoleByCode(roleCode, client), impact: evaluation };
  });

  await audit({ auth }, 'PLATFORM_ROLE_LEVEL_CHANGED', 'ROLE_HIERARCHY', 'PLATFORM_ROLE', role.role_id, {
    role_code: roleCode,
    role_name: role.role_name,
    from_level: impact.from_level,
    to_level: impact.to_level,
    affected_user_count: impact.affected_user_count,
  });

  return { role, impact };
}

module.exports = {
  SUPER_ADMIN_ROLE,
  listRoles,
  createRole,
  updateRole,
  deleteRole,
  previewLevelChange,
  changeRoleLevel,
};
