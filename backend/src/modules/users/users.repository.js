async function findUsers(auth) {
  return auth.tenantPool.query(
    `WITH RECURSIVE team AS (
       SELECT user_id FROM users WHERE user_id = $1
       UNION ALL
       SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id = t.user_id
     )
     SELECT u.user_id AS id, u.user_name AS name, u.email, u.mobile,
            u.user_status AS status, u.role_id, r.role_name AS role_name,
            r.role_code AS role_code, r.hierarchy_level, u.reports_to_user_id,
            manager.user_name AS reports_to_name
     FROM users u JOIN roles r ON r.role_id = u.role_id
     LEFT JOIN users manager ON manager.user_id = u.reports_to_user_id
     WHERE $2 = 'client_admin' OR u.user_id IN (SELECT user_id FROM team)
     ORDER BY r.hierarchy_level, u.user_name`,
    [auth.userId, auth.panel]
  );
}

async function findRoles(auth) {
  return auth.tenantPool.query(
    `SELECT r.role_id AS id, r.role_name AS name, r.role_code AS code,
            r.hierarchy_level, r.is_system, r.is_client_admin, r.description
     FROM roles r
     WHERE r.hierarchy_level > 0
       AND ($1 = 'client_admin' OR (r.role_code <> 'client_admin' AND r.hierarchy_level > $2))
     ORDER BY r.hierarchy_level, r.role_name`,
    [auth.panel, auth.hierarchyLevel]
  );
}

async function ensureRoleHierarchy(auth) {
  await auth.tenantPool.query(`
    CREATE TABLE IF NOT EXISTS role_hierarchy (
      role_id UUID PRIMARY KEY REFERENCES roles(role_id) ON DELETE CASCADE,
      parent_role_id UUID REFERENCES roles(role_id) ON DELETE SET NULL,
      hierarchy_level INTEGER NOT NULL CHECK (hierarchy_level > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await auth.tenantPool.query(`ALTER TABLE role_hierarchy DROP CONSTRAINT IF EXISTS role_hierarchy_hierarchy_level_key`);
  await auth.tenantPool.query(
    `INSERT INTO role_hierarchy (role_id, parent_role_id, hierarchy_level)
     SELECT role_id, parent_role_id, hierarchy_level
     FROM roles
     WHERE hierarchy_level > 0
     ON CONFLICT (role_id) DO NOTHING`
  );
}

async function findHierarchy(auth) {
  await ensureRoleHierarchy(auth);
  return auth.tenantPool.query(
    `SELECT r.role_id AS id, r.role_name AS name, r.role_code AS code,
            h.hierarchy_level, h.parent_role_id, r.is_system, r.is_client_admin
     FROM role_hierarchy h
     JOIN roles r ON r.role_id = h.role_id
     ORDER BY h.hierarchy_level`
  );
}

async function findHierarchyCandidates(auth) {
  return auth.tenantPool.query(
    `SELECT r.role_id AS id, r.role_name AS name, r.role_code AS code,
            r.is_system, r.is_client_admin
     FROM roles r
     WHERE r.role_code <> 'client_admin'
     ORDER BY r.role_name`
  );
}

async function saveHierarchy(auth, roleIdsByLevel) {
  const levels = roleIdsByLevel[0] && typeof roleIdsByLevel[0] === 'object' && !Array.isArray(roleIdsByLevel[0])
    ? roleIdsByLevel
    : Array.isArray(roleIdsByLevel[0]) ? roleIdsByLevel.map((roleIds, index) => ({ level: index + 1, roleIds })) : [];
  const normalizedLevels = levels.length && levels[0].roleIds ? levels : roleIdsByLevel.map((id, index) => ({ level: index + 1, roleIds: [id] }));
  const roleIds = normalizedLevels.flatMap((item) => item.roleIds);
  await ensureRoleHierarchy(auth);
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    // Serialize hierarchy saves so concurrent requests cannot interleave their
    // role updates and leave the snapshot with mixed levels.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('role_hierarchy_save'))");

    const selectedRoles = await client.query(
      'SELECT role_id, role_code FROM roles WHERE role_id = ANY($1::uuid[]) FOR UPDATE', [roleIds]
    );
    if (selectedRoles.rowCount !== roleIds.length) {
      const error = new Error('One or more selected roles no longer exist');
      error.status = 400;
      error.code = 'ROLE_NOT_FOUND';
      throw error;
    }
    const admin = await client.query("SELECT role_id FROM roles WHERE role_code = 'client_admin'");
    if (!admin.rowCount || roleIds[0] !== admin.rows[0].role_id ||
        selectedRoles.rows.some((role) => role.role_code === 'client_admin' && role.role_id !== roleIds[0])) {
      const error = new Error('Admin must remain first in the hierarchy');
      error.status = 400;
      error.code = 'ADMIN_MUST_BE_FIRST';
      throw error;
    }

    // The role catalog is independent from the saved hierarchy. Removing a
    // role here only removes it from the hierarchy snapshot; keep its catalog
    // row so it can be added back later (and preserve existing assignments).
    await client.query('DELETE FROM role_hierarchy');
    await client.query('UPDATE roles SET hierarchy_level = 0, parent_role_id = NULL');
    await client.query(
      `UPDATE roles AS role
       SET hierarchy_level = requested.hierarchy_level,
           parent_role_id = requested.parent_role_id
       FROM unnest($1::uuid[], $2::integer[], $3::uuid[]) AS requested(role_id, hierarchy_level, parent_role_id)
       WHERE role.role_id = requested.role_id`,
      [roleIds, normalizedLevels.flatMap((item) => item.roleIds.map(() => item.level)), normalizedLevels.flatMap((item, index) => item.roleIds.map(() => index === 0 ? null : normalizedLevels[index - 1].roleIds[0]))]
    );
    if (roleIds.length) {
      await client.query(
        `INSERT INTO role_hierarchy (role_id, parent_role_id, hierarchy_level)
         SELECT role_id, parent_role_id, hierarchy_level
         FROM unnest($1::uuid[], $2::integer[], $3::uuid[]) AS requested(role_id, hierarchy_level, parent_role_id)`,
        [roleIds, normalizedLevels.flatMap((item) => item.roleIds.map(() => item.level)), normalizedLevels.flatMap((item, index) => item.roleIds.map(() => index === 0 ? null : normalizedLevels[index - 1].roleIds[0]))]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return findHierarchy(auth);
}

async function findRoleById(auth, roleId) {
  return auth.tenantPool.query(
    'SELECT role_id, hierarchy_level, is_client_admin FROM roles WHERE role_id = $1', [roleId]
  );
}

async function findUserById(auth, userId) {
  return auth.tenantPool.query(
    'SELECT user_id, role_id, reports_to_user_id FROM users WHERE user_id = $1', [userId]
  );
}

async function findManagedUser(auth, userId) {
  return auth.tenantPool.query(
    `WITH RECURSIVE team AS (
       SELECT user_id FROM users WHERE user_id = $1
       UNION ALL
       SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id = t.user_id
     )
     SELECT u.user_id FROM users u JOIN roles r ON r.role_id = u.role_id
     WHERE u.user_id = $2 AND u.user_id <> $1
       AND u.user_id IN (SELECT user_id FROM team) AND r.hierarchy_level > $3`,
    [auth.userId, userId, auth.hierarchyLevel]
  );
}

async function createUser(auth, { roleId, reportsToUserId, name, email, mobile, passwordHash, status }) {
  return auth.tenantPool.query(
    `INSERT INTO users(role_id, reports_to_user_id, user_name, email, mobile, password_hash, user_status)
     VALUES($1, $2, $3, $4, $5, $6, $7)
     RETURNING user_id AS id, user_name AS name, email, mobile,
               user_status AS status, role_id, reports_to_user_id`,
    [roleId, reportsToUserId, name, email, mobile || null, passwordHash, status]
  );
}

async function updateUserStatus(auth, userId, status) {
  return auth.tenantPool.query(
    `UPDATE users SET user_status = $2 WHERE user_id = $1
     RETURNING user_id AS id, user_name AS name, email, user_status AS status`,
    [userId, status]
  );
}

async function updateUser(auth, userId, { roleId, reportsToUserId, name, email, mobile, passwordHash }) {
  return auth.tenantPool.query(
    `UPDATE users SET role_id = $2, reports_to_user_id = $3, user_name = $4, email = $5,
       mobile = $6, password_hash = COALESCE($7, password_hash)
     WHERE user_id = $1
     RETURNING user_id AS id, user_name AS name, email, mobile, user_status AS status,
       role_id, reports_to_user_id`,
    [userId, roleId, reportsToUserId, name, email, mobile || null, passwordHash]
  );
}

async function deleteUser(auth, userId) {
  return auth.tenantPool.query('DELETE FROM users WHERE user_id = $1 RETURNING user_id AS id', [userId]);
}

async function findNavigationCatalog(auth) {
  return auth.tenantPool.query(
    `SELECT m.menu_key, m.menu_label, m.menu_path, m.icon, m.sort_order AS menu_sort_order,
            s.submenu_key, s.submenu_label, s.submenu_path, s.sort_order AS submenu_sort_order
     FROM client_navigation_menus m
     LEFT JOIN client_navigation_submenus s ON s.menu_key = m.menu_key AND s.is_active
     WHERE m.is_active ORDER BY m.sort_order, s.sort_order`
  );
}

async function findNavigationGrants(auth) {
  return auth.tenantPool.query(
    `SELECT p.user_id, p.menu_key, COALESCE(p.submenu_key, '') AS submenu_key, p.action_code,
            m.menu_label, s.submenu_label
     FROM client_user_navigation_permissions p
     JOIN client_navigation_menus m ON m.menu_key = p.menu_key
     LEFT JOIN client_navigation_submenus s ON s.menu_key = p.menu_key AND s.submenu_key = p.submenu_key
     ORDER BY m.sort_order, s.sort_order, p.action_code`
  );
}

async function findUserNavigationGrants(auth, userIds) {
  return auth.tenantPool.query(
    `SELECT user_id, menu_key, COALESCE(submenu_key, '') AS submenu_key, action_code
     FROM client_user_navigation_permissions WHERE user_id = ANY($1::uuid[])`, [userIds]
  );
}

async function saveNavigationGrants(auth, userId, grants) {
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM client_user_navigation_permissions WHERE user_id = $1', [userId]);
    for (const grant of grants) {
      await client.query(
        `INSERT INTO client_user_navigation_permissions(user_id, menu_key, submenu_key, action_code)
         VALUES($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [userId, grant.menuKey, grant.submenuKey || null, grant.action]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function deleteNavigationGrants(auth, userId) {
  return auth.tenantPool.query('DELETE FROM client_user_navigation_permissions WHERE user_id = $1', [userId]);
}

async function addRole(auth, { name, code }) {
  return auth.tenantPool.query(
    `INSERT INTO roles (role_name, role_code, hierarchy_level, is_system, is_client_admin)
     VALUES ($1, $2, 0, false, false)
     RETURNING role_id AS id, role_name AS name, role_code AS code, hierarchy_level, is_system`,
    [name, code]
  );
}

async function deleteRole(auth, roleId) {
  return auth.tenantPool.query(
    `DELETE FROM roles WHERE role_id = $1 AND is_system = false AND is_client_admin = false
     AND hierarchy_level = 0
     AND NOT EXISTS (SELECT 1 FROM users WHERE users.role_id = roles.role_id)
     RETURNING role_id`, [roleId]
  );
}

module.exports = { findUsers, findRoles, findRoleById, findUserById, findManagedUser, createUser, updateUser, deleteUser, updateUserStatus,
  findNavigationCatalog, findNavigationGrants, findUserNavigationGrants, saveNavigationGrants, deleteNavigationGrants,
  findHierarchy, findHierarchyCandidates, saveHierarchy, addRole, deleteRole };
