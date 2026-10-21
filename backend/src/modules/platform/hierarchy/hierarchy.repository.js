/**
 * backend/src/modules/platform/hierarchy/hierarchy.repository.js
 *
 * Repository for Organization Hierarchy & Reporting Tree.
 * Handles Master DB queries, recursive CTE lookups, and reporting relationships.
 */

const masterDb = require('../../../infrastructure/masterDb');

/**
 * Checks if targetReportsToId already exists in the reporting ancestry of userId
 * to detect circular reporting loops.
 *
 * @param {string} userId
 * @param {string} targetReportsToId
 * @returns {Promise<boolean>} True if loop detected
 */
async function checkReportingCycle(userId, targetReportsToId) {
  const cteQuery = `
    WITH RECURSIVE reporting_chain AS (
      SELECT platform_user_id, reports_to_id, 1 AS depth
      FROM platform_users
      WHERE platform_user_id = $1

      UNION ALL

      SELECT u.platform_user_id, u.reports_to_id, rc.depth + 1
      FROM platform_users u
      INNER JOIN reporting_chain rc ON u.platform_user_id = rc.reports_to_id
      WHERE rc.depth < 50
    )
    SELECT platform_user_id FROM reporting_chain WHERE platform_user_id = $2;
  `;

  const res = await masterDb.query(cteQuery, [targetReportsToId, userId]);
  return res.rows.length > 0;
}

/**
 * Returns the upward ancestor chain for a user.
 *
 * @param {string} userId
 * @returns {Promise<Array<object>>}
 */
async function findEscalationChain(userId) {
  const cteQuery = `
    WITH RECURSIVE reporting_chain AS (
      SELECT
        u.platform_user_id,
        u.platform_user_name,
        u.platform_user_email,
        u.role,
        r.role_name,
        COALESCE(r.hierarchy_level, 0) AS hierarchy_level,
        u.reports_to_id,
        1 AS level
      FROM platform_users u
      LEFT JOIN platform_roles r ON r.role_code = u.role
      WHERE u.platform_user_id = $1

      UNION ALL

      SELECT
        mgr.platform_user_id,
        mgr.platform_user_name,
        mgr.platform_user_email,
        mgr.role,
        r.role_name,
        COALESCE(r.hierarchy_level, 0) AS hierarchy_level,
        mgr.reports_to_id,
        rc.level + 1
      FROM platform_users mgr
      LEFT JOIN platform_roles r ON r.role_code = mgr.role
      INNER JOIN reporting_chain rc ON mgr.platform_user_id = rc.reports_to_id
      WHERE rc.level < 50
    )
    SELECT
      platform_user_id,
      platform_user_name,
      platform_user_email,
      role,
      role_name,
      hierarchy_level,
      reports_to_id,
      level
    FROM reporting_chain
    WHERE platform_user_id != $1
    ORDER BY level ASC;
  `;

  const res = await masterDb.query(cteQuery, [userId]);
  return res.rows;
}

/**
 * Returns all direct and indirect subordinate user IDs for a manager.
 *
 * @param {string} managerId
 * @returns {Promise<Array<string>>}
 */
async function findSubordinateUserIds(managerId) {
  const cteQuery = `
    WITH RECURSIVE subordinates AS (
      SELECT platform_user_id, reports_to_id, 1 AS depth
      FROM platform_users
      WHERE reports_to_id = $1

      UNION ALL

      SELECT u.platform_user_id, u.reports_to_id, s.depth + 1
      FROM platform_users u
      INNER JOIN subordinates s ON u.reports_to_id = s.platform_user_id
      WHERE s.depth < 50
    )
    SELECT platform_user_id FROM subordinates;
  `;

  const res = await masterDb.query(cteQuery, [managerId]);
  return res.rows.map((r) => r.platform_user_id);
}

/**
 * Fetches all active platform users with their roles and departments
 * for building the organizational tree.
 *
 * @returns {Promise<Array<object>>}
 */
async function findActivePlatformUsersWithDepartments() {
  const query = `
    SELECT
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_email,
      u.role,
      r.role_name,
      COALESCE(r.hierarchy_level, 0) AS hierarchy_level,
      COALESCE(r.is_supervisory, false) AS is_supervisory,
      u.platform_user_status,
      u.reports_to_id,
      CASE
        WHEN u.reports_to_id IS NULL THEN false
        ELSE (COALESCE(r.hierarchy_level, 0) = 0 OR COALESCE(mr.hierarchy_level, 0) = 0 OR mr.hierarchy_level >= r.hierarchy_level)
      END AS reporting_violation,
      u.created_at,
      COALESCE(
        json_agg(
          json_build_object(
            'department_id', d.department_id,
            'department_name', d.department_name,
            'department_code', d.department_code,
            'max_workload', dm.max_workload
          )
        ) FILTER (WHERE d.department_id IS NOT NULL),
        '[]'::json
      ) AS departments
    FROM platform_users u
    LEFT JOIN platform_roles r ON r.role_code = u.role
    LEFT JOIN platform_users mgr ON mgr.platform_user_id = u.reports_to_id
    LEFT JOIN platform_roles mr ON mr.role_code = mgr.role
    LEFT JOIN platform_department_members dm ON dm.platform_user_id = u.platform_user_id AND dm.is_active = true
    LEFT JOIN platform_departments d ON d.department_id = dm.department_id
    WHERE u.platform_user_status = 'active'
    GROUP BY u.platform_user_id, r.role_id, mr.role_id
    ORDER BY u.created_at ASC;
  `;

  const res = await masterDb.query(query);
  return res.rows;
}

/**
 * Updates a user's reports_to_id.
 *
 * @param {string} userId
 * @param {string|null} reportsToId
 * @param {object} [db] - pg client when running inside a transaction
 * @returns {Promise<object|null>}
 */
async function updateUserReportsTo(userId, reportsToId, db = masterDb) {
  const res = await db.query(
    `
    UPDATE platform_users
    SET
      reports_to_id = $2,
      updated_at = NOW()
    WHERE platform_user_id = $1
    RETURNING platform_user_id, platform_user_name, reports_to_id, updated_at
    `,
    [userId, reportsToId]
  );

  return res.rows[0] || null;
}

module.exports = {
  checkReportingCycle,
  findEscalationChain,
  findSubordinateUserIds,
  findActivePlatformUsersWithDepartments,
  updateUserReportsTo,
};
