/**
 * backend/src/modules/platform/sla/sla.repository.js
 *
 * Repository layer for Platform SLA Policies.
 * Interacts directly with platform_sla_policies table in Master DB.
 */

const masterDb = require('../../../infrastructure/masterDb');

/**
 * Returns all configured SLA policies ordered by priority severity.
 *
 * @param {object} [dbClient] - Optional transaction client
 * @returns {Promise<Array<object>>}
 */
async function findAllPolicies(dbClient = null) {
  const db = dbClient || masterDb;
  const res = await db.query(
    `SELECT
       policy_id,
       priority,
       first_response_time_minutes,
       resolution_time_minutes,
       manager_grace_time_minutes,
       use_business_hours,
       is_active,
       created_at,
       updated_at
     FROM platform_sla_policies
     ORDER BY CASE priority
       WHEN 'urgent' THEN 1
       WHEN 'high'   THEN 2
       WHEN 'medium' THEN 3
       WHEN 'low'    THEN 4
       ELSE 5
     END ASC`
  );
  return res.rows;
}

/**
 * Finds a single SLA policy by priority level.
 *
 * @param {string} priority - 'urgent' | 'high' | 'medium' | 'low'
 * @param {object} [dbClient] - Optional transaction client
 * @returns {Promise<object|null>}
 */
async function findPolicyByPriority(priority, dbClient = null) {
  const db = dbClient || masterDb;
  const res = await db.query(
    `SELECT
       policy_id,
       priority,
       first_response_time_minutes,
       resolution_time_minutes,
       manager_grace_time_minutes,
       use_business_hours,
       is_active,
       created_at,
       updated_at
     FROM platform_sla_policies
     WHERE LOWER(priority) = LOWER($1)`,
    [priority]
  );
  return res.rows[0] || null;
}

/**
 * Updates an SLA policy by priority.
 *
 * @param {string} priority
 * @param {object} updateData
 * @param {object} [dbClient]
 * @returns {Promise<object|null>}
 */
async function updatePolicy(priority, updateData, dbClient = null) {
  const db = dbClient || masterDb;
  const setClauses = [];
  const values = [];
  let paramIdx = 1;

  if (updateData.first_response_time_minutes !== undefined) {
    setClauses.push(`first_response_time_minutes = $${paramIdx++}`);
    values.push(Number(updateData.first_response_time_minutes));
  }

  if (updateData.resolution_time_minutes !== undefined) {
    setClauses.push(`resolution_time_minutes = $${paramIdx++}`);
    values.push(Number(updateData.resolution_time_minutes));
  }

  if (updateData.manager_grace_time_minutes !== undefined) {
    setClauses.push(`manager_grace_time_minutes = $${paramIdx++}`);
    values.push(Number(updateData.manager_grace_time_minutes));
  }

  if (updateData.use_business_hours !== undefined) {
    setClauses.push(`use_business_hours = $${paramIdx++}`);
    values.push(Boolean(updateData.use_business_hours));
  }

  if (updateData.is_active !== undefined) {
    setClauses.push(`is_active = $${paramIdx++}`);
    values.push(Boolean(updateData.is_active));
  }

  if (setClauses.length === 0) {
    return findPolicyByPriority(priority, db);
  }

  setClauses.push(`updated_at = NOW()`);
  values.push(priority.toLowerCase());

  const query = `
    UPDATE platform_sla_policies
    SET ${setClauses.join(', ')}
    WHERE LOWER(priority) = $${paramIdx}
    RETURNING
      policy_id,
      priority,
      first_response_time_minutes,
      resolution_time_minutes,
      manager_grace_time_minutes,
      use_business_hours,
      is_active,
      created_at,
      updated_at
  `;

  const res = await db.query(query, values);
  return res.rows[0] || null;
}

/**
 * Resets all SLA policies to standard default values.
 *
 * @param {object} [dbClient]
 * @returns {Promise<Array<object>>}
 */
async function resetToDefaults(dbClient = null) {
  const db = dbClient || masterDb;
  await db.query(`
    INSERT INTO platform_sla_policies (
      priority,
      first_response_time_minutes,
      resolution_time_minutes,
      manager_grace_time_minutes,
      use_business_hours,
      is_active
    ) VALUES
      ('urgent', 30,   120,  60,  true, true),
      ('high',   60,   240,  120, true, true),
      ('medium', 240,  1440, 360, true, true),
      ('low',    480,  2880, 720, true, true)
    ON CONFLICT (priority) DO UPDATE SET
      first_response_time_minutes = EXCLUDED.first_response_time_minutes,
      resolution_time_minutes     = EXCLUDED.resolution_time_minutes,
      manager_grace_time_minutes  = EXCLUDED.manager_grace_time_minutes,
      use_business_hours          = EXCLUDED.use_business_hours,
      is_active                   = EXCLUDED.is_active,
      updated_at                  = NOW();
  `);

  return findAllPolicies(db);
}

module.exports = {
  findAllPolicies,
  findPolicyByPriority,
  updatePolicy,
  resetToDefaults,
};
