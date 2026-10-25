/**
 * backend/src/modules/platform/roles/roles.repository.js
 *
 * Master DB queries for the platform role catalog and its L1..Ln hierarchy.
 * Every function accepts an optional pg client so callers can run inside
 * a transaction and hold row locks.
 */

const masterDb = require('../../../infrastructure/masterDb');

const ROLE_COLUMNS = `
  r.role_id,
  r.role_code,
  r.role_name,
  r.description,
  r.hierarchy_level,
  r.is_system,
  r.is_locked,
  r.is_supervisory,
  r.is_active,
  r.created_at,
  r.updated_at
`;

/**
 * Lists configurable roles with assigned user counts and the number of their
 * users whose current reporting line violates seniority (preserved legacy data).
 * Super Admin is never returned: it is the locked L1 root and not assignable
 * from the role catalog.
 */
async function listRoles({ includeInactive = false } = {}, db = masterDb) {
  return db.query(
    `
    SELECT
      ${ROLE_COLUMNS},
      COUNT(u.platform_user_id)::int AS user_count,
      COUNT(u.platform_user_id) FILTER (
        WHERE u.reports_to_id IS NOT NULL
          AND (r.hierarchy_level = 0 OR mr.hierarchy_level = 0 OR mr.hierarchy_level >= r.hierarchy_level)
      )::int AS violation_count
    FROM platform_roles r
    LEFT JOIN platform_users u ON u.role = r.role_code
    LEFT JOIN platform_users mgr ON mgr.platform_user_id = u.reports_to_id
    LEFT JOIN platform_roles mr ON mr.role_code = mgr.role
    WHERE ($1::boolean OR r.is_active = true)
      AND r.role_code <> 'super_admin'
      AND r.deleted_at IS NULL
    GROUP BY r.role_id
    ORDER BY
      CASE WHEN r.hierarchy_level = 0 THEN 1 ELSE 0 END,
      r.hierarchy_level,
      r.role_name
    `,
    [includeInactive]
  );
}

/**
 * @param {string} roleCode
 * @param {object} [db]
 * @param {'share'|'update'|null} [lock]
 */
async function findRoleByCode(roleCode, db = masterDb, lock = null) {
  const lockClause = lock === 'update' ? 'FOR UPDATE' : lock === 'share' ? 'FOR SHARE' : '';
  const res = await db.query(
    // Soft-deleted roles are treated as non-existent everywhere (assign, edit, move, delete).
    `SELECT ${ROLE_COLUMNS} FROM platform_roles r WHERE r.role_code = $1 AND r.deleted_at IS NULL ${lockClause}`,
    [roleCode]
  );
  return res.rows[0] || null;
}

/** Locks a set of role rows (FOR SHARE) so concurrent level changes wait. */
async function lockRolesForShare(roleCodes, db) {
  const codes = [...new Set(roleCodes.filter(Boolean))];
  if (!codes.length) return [];
  const res = await db.query(
    `SELECT role_code, hierarchy_level FROM platform_roles WHERE role_code = ANY($1::varchar[]) FOR SHARE`,
    [codes]
  );
  return res.rows;
}

/** Serialises all hierarchy level changes for the duration of the transaction. */
async function acquireHierarchyLock(db) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('platform_role_hierarchy'))`);
}

// Includes soft-deleted roles: their codes stay reserved.
async function roleCodeExists(roleCode, db = masterDb) {
  const res = await db.query('SELECT 1 FROM platform_roles WHERE role_code = $1', [roleCode]);
  return res.rowCount > 0;
}

async function findMaxLevel(db = masterDb, excludeRoleCode = null) {
  const res = await db.query(
    `SELECT COALESCE(MAX(hierarchy_level), 1)::int AS max_level
     FROM platform_roles
     WHERE deleted_at IS NULL
       AND ($1::varchar IS NULL OR role_code <> $1)`,
    [excludeRoleCode]
  );
  return res.rows[0].max_level;
}

async function countUsersWithRole(roleCode, db = masterDb) {
  const res = await db.query(
    'SELECT COUNT(*)::int AS count FROM platform_users WHERE role = $1',
    [roleCode]
  );
  return res.rows[0].count;
}

async function insertRole(data, db = masterDb) {
  const res = await db.query(
    `
    INSERT INTO platform_roles (role_code, role_name, description, hierarchy_level, is_supervisory, is_active)
    VALUES ($1, $2, $3, $4, $5, true)
    RETURNING role_code
    `,
    [data.role_code, data.role_name, data.description || null, data.hierarchy_level, data.is_supervisory]
  );
  return res.rows[0];
}

async function updateRoleDetails(roleCode, data, db = masterDb) {
  const res = await db.query(
    `
    UPDATE platform_roles
    SET
      role_name = COALESCE($2, role_name),
      description = CASE WHEN $3::boolean THEN $4 ELSE description END,
      is_supervisory = COALESCE($5, is_supervisory),
      is_active = COALESCE($6, is_active),
      updated_at = NOW()
    WHERE role_code = $1
    RETURNING role_code
    `,
    [
      roleCode,
      data.role_name ?? null,
      data.description !== undefined,
      data.description ?? null,
      data.is_supervisory ?? null,
      data.is_active ?? null,
    ]
  );
  return res.rows[0] || null;
}

async function updateRoleLevel(roleCode, level, db = masterDb) {
  const res = await db.query(
    `UPDATE platform_roles SET hierarchy_level = $2, updated_at = NOW() WHERE role_code = $1 RETURNING role_code`,
    [roleCode, level]
  );
  return res.rows[0] || null;
}

/** Soft delete: keeps the row and code; hides the role and frees its level. */
async function softDeleteRole(roleCode, db = masterDb) {
  const res = await db.query(
    `UPDATE platform_roles
     SET deleted_at = NOW(), is_active = false, updated_at = NOW()
     WHERE role_code = $1 AND deleted_at IS NULL`,
    [roleCode]
  );
  return res.rowCount > 0;
}

/**
 * Every reporting pair where either side holds `roleCode`, with both sides'
 * current role levels. Used to evaluate the impact of a level change.
 */
async function findReportingPairsForRole(roleCode, db = masterDb) {
  const res = await db.query(
    `
    SELECT
      u.platform_user_id AS user_id,
      u.platform_user_name AS user_name,
      u.platform_user_status AS user_status,
      u.role AS user_role,
      ur.role_name AS user_role_name,
      ur.hierarchy_level AS user_level,
      m.platform_user_id AS manager_id,
      m.platform_user_name AS manager_name,
      m.platform_user_status AS manager_status,
      m.role AS manager_role,
      mr.role_name AS manager_role_name,
      mr.hierarchy_level AS manager_level
    FROM platform_users u
    JOIN platform_users m ON m.platform_user_id = u.reports_to_id
    JOIN platform_roles ur ON ur.role_code = u.role
    JOIN platform_roles mr ON mr.role_code = m.role
    WHERE u.role = $1 OR m.role = $1
    ORDER BY u.platform_user_name
    `,
    [roleCode]
  );
  return res.rows;
}

/** A platform user with their role's level, optionally row-locked. */
async function findUserWithLevel(userId, db = masterDb, lock = false) {
  const res = await db.query(
    `
    SELECT
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_status,
      u.role,
      u.reports_to_id,
      r.role_name,
      COALESCE(r.hierarchy_level, 0) AS hierarchy_level
    FROM platform_users u
    LEFT JOIN platform_roles r ON r.role_code = u.role
    WHERE u.platform_user_id = $1
    ${lock ? 'FOR SHARE OF u' : ''}
    `,
    [userId]
  );
  return res.rows[0] || null;
}

async function findDirectReportsWithLevel(managerId, db = masterDb) {
  const res = await db.query(
    `
    SELECT
      u.platform_user_id AS user_id,
      u.platform_user_name AS user_name,
      u.role AS user_role,
      r.role_name AS user_role_name,
      COALESCE(r.hierarchy_level, 0) AS user_level
    FROM platform_users u
    LEFT JOIN platform_roles r ON r.role_code = u.role
    WHERE u.reports_to_id = $1
    ORDER BY u.platform_user_name
    `,
    [managerId]
  );
  return res.rows;
}

async function countActiveSuperAdmins(db = masterDb, excludeUserId = null) {
  const res = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM platform_users
     WHERE role = 'super_admin'
       AND platform_user_status = 'active'
       AND ($1::uuid IS NULL OR platform_user_id <> $1)`,
    [excludeUserId]
  );
  return res.rows[0].count;
}

module.exports = {
  listRoles,
  findRoleByCode,
  lockRolesForShare,
  acquireHierarchyLock,
  roleCodeExists,
  findMaxLevel,
  countUsersWithRole,
  insertRole,
  updateRoleDetails,
  updateRoleLevel,
  softDeleteRole,
  findReportingPairsForRole,
  findUserWithLevel,
  findDirectReportsWithLevel,
  countActiveSuperAdmins,
};
