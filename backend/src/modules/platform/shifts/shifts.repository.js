/**
 * src/modules/platform/shifts/shifts.repository.js
 *
 * Repository layer for dynamic shift master and employee shift assignments in Master DB.
 */

const masterDb = require('../../../infrastructure/masterDb');

/**
 * List all shifts with aggregate member counts.
 */
async function listShifts({ includeInactive = true, search = '' } = {}) {
  let query = `
    SELECT 
      ps.shift_id,
      ps.shift_name,
      ps.shift_code,
      ps.start_time,
      ps.end_time,
      ps.timezone,
      ps.working_days,
      ps.is_active,
      ps.created_at,
      ps.updated_at,
      COUNT(pus.user_shift_id) FILTER (WHERE pus.is_active) AS active_member_count,
      COUNT(pus.user_shift_id) AS total_member_count
    FROM platform_shifts ps
    LEFT JOIN platform_user_shifts pus ON pus.shift_id = ps.shift_id
    WHERE 1=1
  `;
  const params = [];

  if (!includeInactive) {
    query += ` AND ps.is_active = true`;
  }

  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    query += ` AND (ps.shift_name ILIKE $${params.length} OR ps.shift_code ILIKE $${params.length})`;
  }

  query += `
    GROUP BY ps.shift_id
    ORDER BY ps.is_active DESC, ps.created_at DESC
  `;

  const { rows } = await masterDb.query(query, params);
  return rows.map((r) => ({
    ...r,
    active_member_count: parseInt(r.active_member_count, 10) || 0,
    total_member_count: parseInt(r.total_member_count, 10) || 0,
    working_days: Array.isArray(r.working_days) ? r.working_days : (typeof r.working_days === 'string' ? JSON.parse(r.working_days) : []),
  }));
}

/**
 * Find shift by ID.
 */
async function findShiftById(shiftId) {
  const query = `
    SELECT 
      shift_id,
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active,
      created_at,
      updated_at
    FROM platform_shifts
    WHERE shift_id = $1
  `;
  const { rows } = await masterDb.query(query, [shiftId]);
  if (!rows[0]) return null;
  const shift = rows[0];
  return {
    ...shift,
    working_days: Array.isArray(shift.working_days) ? shift.working_days : (typeof shift.working_days === 'string' ? JSON.parse(shift.working_days) : []),
  };
}

/**
 * Find shift by unique shift_code.
 */
async function findShiftByCode(shiftCode) {
  const query = `
    SELECT 
      shift_id,
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active,
      created_at,
      updated_at
    FROM platform_shifts
    WHERE shift_code = $1
  `;
  const { rows } = await masterDb.query(query, [shiftCode]);
  if (!rows[0]) return null;
  const shift = rows[0];
  return {
    ...shift,
    working_days: Array.isArray(shift.working_days) ? shift.working_days : (typeof shift.working_days === 'string' ? JSON.parse(shift.working_days) : []),
  };
}

/**
 * Create a new shift.
 */
async function createShift({
  shift_name,
  shift_code,
  start_time,
  end_time,
  timezone,
  working_days,
  is_active = true,
}) {
  const query = `
    INSERT INTO platform_shifts (
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
    RETURNING 
      shift_id,
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active,
      created_at,
      updated_at
  `;
  const { rows } = await masterDb.query(query, [
    shift_name,
    shift_code,
    start_time,
    end_time,
    timezone || 'Asia/Kolkata',
    JSON.stringify(working_days),
    is_active,
  ]);
  const shift = rows[0];
  return {
    ...shift,
    working_days: Array.isArray(shift.working_days) ? shift.working_days : (typeof shift.working_days === 'string' ? JSON.parse(shift.working_days) : []),
  };
}

/**
 * Update an existing shift.
 */
async function updateShift(shiftId, fields) {
  const allowedFields = [
    'shift_name',
    'shift_code',
    'start_time',
    'end_time',
    'timezone',
    'working_days',
    'is_active',
  ];
  const setClauses = [];
  const params = [shiftId];

  for (const [key, value] of Object.entries(fields)) {
    if (allowedFields.includes(key) && value !== undefined) {
      if (key === 'working_days') {
        params.push(JSON.stringify(value));
        setClauses.push(`${key} = $${params.length}::jsonb`);
      } else {
        params.push(value);
        setClauses.push(`${key} = $${params.length}`);
      }
    }
  }

  if (setClauses.length === 0) {
    return findShiftById(shiftId);
  }

  const query = `
    UPDATE platform_shifts
    SET ${setClauses.join(', ')}
    WHERE shift_id = $1
    RETURNING 
      shift_id,
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active,
      created_at,
      updated_at
  `;

  const { rows } = await masterDb.query(query, params);
  if (!rows[0]) return null;
  const shift = rows[0];
  return {
    ...shift,
    working_days: Array.isArray(shift.working_days) ? shift.working_days : (typeof shift.working_days === 'string' ? JSON.parse(shift.working_days) : []),
  };
}

/**
 * Toggle shift active/inactive status.
 */
async function updateShiftStatus(shiftId, isActive) {
  const query = `
    UPDATE platform_shifts
    SET is_active = $2
    WHERE shift_id = $1
    RETURNING 
      shift_id,
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active,
      created_at,
      updated_at
  `;
  const { rows } = await masterDb.query(query, [shiftId, isActive]);
  if (!rows[0]) return null;
  const shift = rows[0];
  return {
    ...shift,
    working_days: Array.isArray(shift.working_days) ? shift.working_days : (typeof shift.working_days === 'string' ? JSON.parse(shift.working_days) : []),
  };
}

/**
 * Count total assignment history for a shift.
 */
async function countShiftAssignments(shiftId) {
  const query = `
    SELECT COUNT(*)::int AS count
    FROM platform_user_shifts
    WHERE shift_id = $1
  `;
  const { rows } = await masterDb.query(query, [shiftId]);
  return rows[0]?.count || 0;
}

/**
 * Delete a shift physically (only if no assignments exist).
 */
async function deleteShift(shiftId) {
  const query = `
    DELETE FROM platform_shifts
    WHERE shift_id = $1
    RETURNING shift_id
  `;
  const { rows } = await masterDb.query(query, [shiftId]);
  return rows[0] || null;
}

/**
 * List members assigned to a shift.
 */
async function listShiftMembers(shiftId, { includeInactive = true } = {}) {
  let query = `
    SELECT 
      pus.user_shift_id,
      pus.shift_id,
      pus.platform_user_id,
      pus.effective_from,
      pus.effective_to,
      pus.is_active,
      pus.created_at,
      pus.updated_at,
      u.platform_user_name,
      u.platform_user_email,
      u.platform_user_status,
      u.role AS platform_user_role,
      d.department_name,
      d.department_code
    FROM platform_user_shifts pus
    INNER JOIN platform_users u ON u.platform_user_id = pus.platform_user_id
    LEFT JOIN platform_department_members pdm ON pdm.platform_user_id = u.platform_user_id AND pdm.is_active = true
    LEFT JOIN platform_departments d ON d.department_id = pdm.department_id
    WHERE pus.shift_id = $1
  `;
  const params = [shiftId];

  if (!includeInactive) {
    query += ` AND pus.is_active = true AND u.platform_user_status = 'active'`;
  }

  query += ` ORDER BY pus.is_active DESC, pus.effective_from DESC, u.platform_user_name ASC`;

  const { rows } = await masterDb.query(query, params);
  return rows;
}

/**
 * List platform users available to be assigned to shifts.
 * Deduplicates users who belong to multiple departments using aggregated departments array.
 */
async function listAvailableUsersForShift(shiftId) {
  const query = `
    SELECT 
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_name AS name,
      u.platform_user_email,
      u.platform_user_email AS email,
      u.platform_user_status,
      u.platform_user_status AS status,
      u.role,
      COALESCE(dept.department_names, 'Unassigned') AS department_name,
      COALESCE(dept.departments, '[]'::json) AS departments,
      curr_s.shift_id AS current_active_shift_id,
      curr_s.shift_name AS current_active_shift_name,
      curr_s.shift_code AS current_active_shift_code
    FROM platform_users u
    LEFT JOIN LATERAL (
      SELECT 
        string_agg(d.department_name, ', ' ORDER BY d.department_name) AS department_names,
        json_agg(json_build_object('department_id', d.department_id, 'department_name', d.department_name) ORDER BY d.department_name) AS departments
      FROM platform_department_members pdm
      JOIN platform_departments d ON d.department_id = pdm.department_id
      WHERE pdm.platform_user_id = u.platform_user_id AND pdm.is_active = true
    ) dept ON true
    LEFT JOIN LATERAL (
      SELECT ps.shift_id, ps.shift_name, ps.shift_code
      FROM platform_user_shifts pus
      JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
      WHERE pus.platform_user_id = u.platform_user_id
        AND pus.is_active = true
        AND pus.effective_from <= CURRENT_DATE
        AND (pus.effective_to IS NULL OR pus.effective_to >= CURRENT_DATE)
      ORDER BY pus.created_at DESC
      LIMIT 1
    ) curr_s ON true
    WHERE u.platform_user_status = 'active'
      AND u.role <> 'super_admin' -- Super Admin is never on a shift
    ORDER BY u.platform_user_name ASC
  `;
  const { rows } = await masterDb.query(query);
  return rows;
}

/**
 * Find user shift assignment by ID.
 */
async function findUserShiftById(userShiftId) {
  const query = `
    SELECT 
      pus.user_shift_id,
      pus.shift_id,
      pus.platform_user_id,
      pus.effective_from,
      pus.effective_to,
      pus.is_active,
      pus.created_at,
      pus.updated_at,
      u.platform_user_name,
      u.platform_user_email,
      ps.shift_name,
      ps.shift_code,
      ps.start_time,
      ps.end_time,
      ps.timezone,
      ps.working_days
    FROM platform_user_shifts pus
    INNER JOIN platform_users u ON u.platform_user_id = pus.platform_user_id
    INNER JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
    WHERE pus.user_shift_id = $1
  `;
  const { rows } = await masterDb.query(query, [userShiftId]);
  return rows[0] || null;
}

/**
 * Find conflicting active shift assignments for a platform user in a given date range.
 * Overlap formula:
 * Start_A <= End_B AND Start_B <= End_A (where null End means +infinity)
 */
async function findConflictingUserShifts(platformUserId, effectiveFrom, effectiveTo, excludeUserShiftId = null) {
  let query = `
    SELECT 
      pus.user_shift_id,
      pus.shift_id,
      pus.effective_from,
      pus.effective_to,
      ps.shift_name,
      ps.shift_code
    FROM platform_user_shifts pus
    JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
    WHERE pus.platform_user_id = $1
      AND pus.is_active = true
  `;
  const params = [platformUserId, effectiveFrom];

  // Condition 1: pus.effective_from <= effectiveTo (or if effectiveTo is null, condition is always true)
  if (effectiveTo) {
    params.push(effectiveTo);
    query += ` AND pus.effective_from <= $${params.length}`;
  }

  // Condition 2: pus.effective_to IS NULL OR pus.effective_to >= effectiveFrom
  query += ` AND (pus.effective_to IS NULL OR pus.effective_to >= $2)`;

  if (excludeUserShiftId) {
    params.push(excludeUserShiftId);
    query += ` AND pus.user_shift_id <> $${params.length}`;
  }

  const { rows } = await masterDb.query(query, params);
  return rows;
}

/**
 * Create a new user shift assignment.
 */
async function createUserShift({
  platform_user_id,
  shift_id,
  effective_from,
  effective_to = null,
  is_active = true,
}) {
  const query = `
    INSERT INTO platform_user_shifts (
      platform_user_id,
      shift_id,
      effective_from,
      effective_to,
      is_active
    ) VALUES ($1, $2, $3, $4, $5)
    RETURNING 
      user_shift_id,
      platform_user_id,
      shift_id,
      effective_from,
      effective_to,
      is_active,
      created_at,
      updated_at
  `;
  const { rows } = await masterDb.query(query, [
    platform_user_id,
    shift_id,
    effective_from,
    effective_to,
    is_active,
  ]);
  return rows[0];
}

/**
 * Update an existing user shift assignment.
 */
async function updateUserShift(userShiftId, fields) {
  const allowed = ['effective_from', 'effective_to', 'is_active', 'shift_id'];
  const setClauses = [];
  const params = [userShiftId];

  for (const [k, v] of Object.entries(fields)) {
    if (allowed.includes(k) && v !== undefined) {
      params.push(v);
      setClauses.push(`${k} = $${params.length}`);
    }
  }

  if (setClauses.length === 0) {
    return findUserShiftById(userShiftId);
  }

  const query = `
    UPDATE platform_user_shifts
    SET ${setClauses.join(', ')}
    WHERE user_shift_id = $1
    RETURNING 
      user_shift_id,
      platform_user_id,
      shift_id,
      effective_from,
      effective_to,
      is_active,
      created_at,
      updated_at
  `;
  const { rows } = await masterDb.query(query, params);
  return rows[0] || null;
}

/**
 * Delete a user shift assignment.
 */
async function deleteUserShift(userShiftId) {
  const query = `
    DELETE FROM platform_user_shifts
    WHERE user_shift_id = $1
    RETURNING user_shift_id
  `;
  const { rows } = await masterDb.query(query, [userShiftId]);
  return rows[0] || null;
}

/**
 * Get a user's active shift assignment valid on a given date string (YYYY-MM-DD).
 */
async function getUserActiveShiftAssignment(platformUserId, dateString) {
  const query = `
    SELECT 
      pus.user_shift_id,
      pus.shift_id,
      pus.platform_user_id,
      pus.effective_from,
      pus.effective_to,
      pus.is_active AS assignment_is_active,
      ps.shift_name,
      ps.shift_code,
      ps.start_time,
      ps.end_time,
      ps.timezone,
      ps.working_days,
      ps.is_active,
      ps.is_active AS shift_is_active,
      u.platform_user_status AS user_status,
      u.platform_user_name,
      u.platform_user_email
    FROM platform_user_shifts pus
    INNER JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
    INNER JOIN platform_users u ON u.platform_user_id = pus.platform_user_id
    WHERE pus.platform_user_id = $1
      AND pus.is_active = true
      AND pus.effective_from <= $2
      AND (pus.effective_to IS NULL OR pus.effective_to >= $2)
    ORDER BY pus.effective_from DESC
    LIMIT 1
  `;
  const { rows } = await masterDb.query(query, [platformUserId, dateString]);
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    ...r,
    working_days: Array.isArray(r.working_days) ? r.working_days : (typeof r.working_days === 'string' ? JSON.parse(r.working_days) : []),
  };
}

/**
 * Get all active shift assignments valid on a given date string.
 */
async function getAllActiveShiftAssignmentsOnDate(dateString) {
  const query = `
    SELECT 
      pus.user_shift_id,
      pus.shift_id,
      pus.platform_user_id,
      pus.effective_from,
      pus.effective_to,
      pus.is_active AS assignment_is_active,
      ps.shift_name,
      ps.shift_code,
      ps.start_time,
      ps.end_time,
      ps.timezone,
      ps.working_days,
      ps.is_active,
      ps.is_active AS shift_is_active,
      u.platform_user_status AS user_status,
      u.platform_user_name,
      u.platform_user_email,
      d.department_id,
      d.department_name
    FROM platform_user_shifts pus
    INNER JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
    INNER JOIN platform_users u ON u.platform_user_id = pus.platform_user_id
    LEFT JOIN platform_department_members pdm ON pdm.platform_user_id = u.platform_user_id AND pdm.is_active = true
    LEFT JOIN platform_departments d ON d.department_id = pdm.department_id
    WHERE pus.is_active = true
      AND ps.is_active = true
      AND u.platform_user_status = 'active'
      AND pus.effective_from <= $1
      AND (pus.effective_to IS NULL OR pus.effective_to >= $1)
    ORDER BY u.platform_user_name ASC
  `;
  const { rows } = await masterDb.query(query, [dateString]);
  return rows.map((r) => ({
    ...r,
    working_days: Array.isArray(r.working_days) ? r.working_days : (typeof r.working_days === 'string' ? JSON.parse(r.working_days) : []),
  }));
}

/**
 * List active departments with member counts for shift assignment.
 */
async function listDepartmentsForShiftAssignment() {
  const query = `
    SELECT 
      d.department_id,
      d.department_name,
      d.department_code,
      COUNT(pdm.department_member_id) FILTER (WHERE pdm.is_active = true AND u.platform_user_status = 'active')::int AS active_member_count
    FROM platform_departments d
    LEFT JOIN platform_department_members pdm ON pdm.department_id = d.department_id AND pdm.is_active = true
    LEFT JOIN platform_users u ON u.platform_user_id = pdm.platform_user_id AND u.platform_user_status = 'active'
    WHERE d.is_active = true
    GROUP BY d.department_id, d.department_name, d.department_code
    ORDER BY d.department_name ASC
  `;
  const { rows } = await masterDb.query(query);
  return rows;
}

/**
 * List active members of a department with their current shift status for assignment.
 */
async function listDepartmentMembersForShift(departmentId) {
  const query = `
    SELECT 
      pdm.department_member_id,
      pdm.department_id,
      pdm.platform_user_id,
      u.platform_user_name,
      u.platform_user_name AS name,
      u.platform_user_email,
      u.platform_user_email AS email,
      u.role,
      d.department_name,
      curr_s.shift_id AS current_active_shift_id,
      curr_s.shift_name AS current_active_shift_name,
      curr_s.shift_code AS current_active_shift_code,
      curr_s.effective_from AS current_shift_from,
      curr_s.effective_to AS current_shift_to
    FROM platform_department_members pdm
    INNER JOIN platform_users u ON u.platform_user_id = pdm.platform_user_id
    INNER JOIN platform_departments d ON d.department_id = pdm.department_id
    LEFT JOIN LATERAL (
      SELECT ps.shift_id, ps.shift_name, ps.shift_code, pus.effective_from, pus.effective_to
      FROM platform_user_shifts pus
      JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
      WHERE pus.platform_user_id = u.platform_user_id
        AND pus.is_active = true
        AND pus.effective_from <= CURRENT_DATE
        AND (pus.effective_to IS NULL OR pus.effective_to >= CURRENT_DATE)
      ORDER BY pus.created_at DESC
      LIMIT 1
    ) curr_s ON true
    WHERE pdm.department_id = $1
      AND pdm.is_active = true
      AND u.role <> 'super_admin'
      AND u.platform_user_status = 'active'
    ORDER BY u.platform_user_name ASC
  `;
  const { rows } = await masterDb.query(query, [departmentId]);
  return rows;
}

/**
 * Fetch organization-wide roster with user, department, current shift, and schedule.
 */
async function getRosterData({ departmentId, shiftId, search } = {}) {
  let query = `
    SELECT 
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_name AS name,
      u.platform_user_email,
      u.platform_user_email AS email,
      u.platform_user_status,
      u.role,
      COALESCE(dept.department_names, 'Unassigned') AS department_names,
      COALESCE(dept.departments, '[]'::json) AS departments,
      pus.user_shift_id,
      pus.shift_id,
      pus.effective_from,
      pus.effective_to,
      pus.is_active AS assignment_is_active,
      ps.shift_name,
      ps.shift_code,
      ps.start_time,
      ps.end_time,
      ps.timezone,
      ps.working_days,
      EXISTS (SELECT 1 FROM platform_shift_rotation_members rm WHERE rm.platform_user_id = u.platform_user_id) AS in_rotation,
      nxt.shift_name AS next_shift_name,
      nxt.effective_from AS next_effective_from
    FROM platform_users u
    LEFT JOIN LATERAL (
      SELECT ps_n.shift_name, pus_n.effective_from
      FROM platform_user_shifts pus_n
      JOIN platform_shifts ps_n ON ps_n.shift_id = pus_n.shift_id
      WHERE pus_n.platform_user_id = u.platform_user_id
        AND pus_n.is_active = true
        AND pus_n.effective_from > CURRENT_DATE
      ORDER BY pus_n.effective_from
      LIMIT 1
    ) nxt ON true
    LEFT JOIN LATERAL (
      SELECT 
        string_agg(d.department_name, ', ' ORDER BY d.department_name) AS department_names,
        json_agg(json_build_object('department_id', d.department_id, 'department_name', d.department_name) ORDER BY d.department_name) AS departments
      FROM platform_department_members pdm
      JOIN platform_departments d ON d.department_id = pdm.department_id
      WHERE pdm.platform_user_id = u.platform_user_id AND pdm.is_active = true
    ) dept ON true
    LEFT JOIN LATERAL (
      SELECT 
        pus_sub.user_shift_id,
        pus_sub.shift_id,
        pus_sub.effective_from,
        pus_sub.effective_to,
        pus_sub.is_active
      FROM platform_user_shifts pus_sub
      WHERE pus_sub.platform_user_id = u.platform_user_id
        AND pus_sub.is_active = true
        AND pus_sub.effective_from <= CURRENT_DATE
        AND (pus_sub.effective_to IS NULL OR pus_sub.effective_to >= CURRENT_DATE)
      ORDER BY pus_sub.created_at DESC
      LIMIT 1
    ) pus ON true
    LEFT JOIN platform_shifts ps ON ps.shift_id = pus.shift_id
    WHERE u.platform_user_status = 'active'
      AND u.role <> 'super_admin' -- Super Admin is never on a shift
  `;

  const params = [];
  let paramIdx = 1;

  if (departmentId) {
    query += ` AND EXISTS (
      SELECT 1 FROM platform_department_members pdm2 
      WHERE pdm2.platform_user_id = u.platform_user_id 
        AND pdm2.department_id = $${paramIdx} 
        AND pdm2.is_active = true
    )`;
    params.push(departmentId);
    paramIdx++;
  }

  if (shiftId) {
    if (shiftId === 'unassigned') {
      query += ` AND pus.shift_id IS NULL`;
    } else {
      query += ` AND pus.shift_id = $${paramIdx}`;
      params.push(shiftId);
      paramIdx++;
    }
  }

  if (search && search.trim()) {
    query += ` AND (u.platform_user_name ILIKE $${paramIdx} OR u.platform_user_email ILIKE $${paramIdx})`;
    params.push(`%${search.trim()}%`);
    paramIdx++;
  }

  query += ` ORDER BY u.platform_user_name ASC`;

  const { rows } = await masterDb.query(query, params);
  return rows.map((r) => ({
    ...r,
    working_days: r.working_days
      ? (Array.isArray(r.working_days) ? r.working_days : (typeof r.working_days === 'string' ? JSON.parse(r.working_days) : []))
      : [],
  }));
}


/**
 * Get default active platform shift (fallback for employees without custom shift schedule).
 */
async function getDefaultActiveShift() {
  const query = `
    SELECT 
      shift_id,
      shift_name,
      shift_code,
      start_time,
      end_time,
      timezone,
      working_days,
      is_active,
      is_active AS shift_is_active
    FROM platform_shifts
    WHERE is_active = true
    ORDER BY created_at DESC
    LIMIT 1
  `;
  const { rows } = await masterDb.query(query);
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    ...r,
    working_days: Array.isArray(r.working_days) ? r.working_days : (typeof r.working_days === 'string' ? JSON.parse(r.working_days) : []),
  };
}

module.exports = {
  listShifts,
  findShiftById,
  findShiftByCode,
  createShift,
  updateShift,
  updateShiftStatus,
  countShiftAssignments,
  deleteShift,
  listShiftMembers,
  listAvailableUsersForShift,
  findUserShiftById,
  findConflictingUserShifts,
  createUserShift,
  updateUserShift,
  deleteUserShift,
  getUserActiveShiftAssignment,
  getDefaultActiveShift,
  getAllActiveShiftAssignmentsOnDate,
  listDepartmentsForShiftAssignment,
  listDepartmentMembersForShift,
  getRosterData,
};
