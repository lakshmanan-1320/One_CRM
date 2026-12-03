async function findUsers(auth, scope = 'own') {
  return auth.tenantPool.query(
    `SELECT u.user_id AS id, u.user_name AS name, u.email, u.mobile,
            u.user_status AS status, u.role_id, r.role_name AS role_name,
            r.role_code AS role_code, r.hierarchy_level, r.is_client_admin, u.reports_to_user_id,
            manager.user_name AS reports_to_name
     FROM users u JOIN roles r ON r.role_id = u.role_id
     LEFT JOIN users manager ON manager.user_id = u.reports_to_user_id
     WHERE $2 = 'client_admin'
        OR u.user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids($1::uuid,$3::text) AS visible(user_id))
     ORDER BY r.hierarchy_level, u.user_name`,
    [auth.userId, auth.panel, scope]
  );
}

async function findRoles(auth) {
  await ensureRoleHierarchy(auth);
  return auth.tenantPool.query(
    `SELECT r.role_id AS id, r.role_name AS name, r.role_code AS code,
            hierarchy.hierarchy_level, r.is_system, r.is_client_admin, r.description
     FROM role_hierarchy hierarchy
     JOIN roles r ON r.role_id = hierarchy.role_id
     WHERE ($1 = 'client_admin' OR (NOT r.is_client_admin AND hierarchy.hierarchy_level > $2))
     ORDER BY hierarchy.hierarchy_level, r.role_name`,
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
     WHERE NOT r.is_client_admin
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
      'SELECT role_id, role_code, is_client_admin FROM roles WHERE role_id = ANY($1::uuid[]) FOR UPDATE', [roleIds]
    );
    if (selectedRoles.rowCount !== roleIds.length) {
      const error = new Error('One or more selected roles no longer exist');
      error.status = 400;
      error.code = 'ROLE_NOT_FOUND';
      throw error;
    }
    const admin = await client.query('SELECT role_id FROM roles WHERE is_client_admin = true');
    if (!admin.rowCount || roleIds[0] !== admin.rows[0].role_id ||
        selectedRoles.rows.some((role) => role.is_client_admin && role.role_id !== roleIds[0])) {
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
  await ensureRoleHierarchy(auth);
  return auth.tenantPool.query(
    `SELECT role.role_id, COALESCE(hierarchy.hierarchy_level, 0) AS hierarchy_level,
            role.is_client_admin
       FROM roles role
       LEFT JOIN role_hierarchy hierarchy ON hierarchy.role_id = role.role_id
      WHERE role.role_id = $1`, [roleId]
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
            m.module_code AS menu_module_code,
            s.module_code AS submenu_module_code,
            COALESCE(s.module_code,m.module_code) AS module_code,
            ARRAY_REMOVE(ARRAY[m.module_code,s.module_code],NULL) AS module_codes,
            s.submenu_key, s.submenu_label, s.submenu_path, s.sort_order AS submenu_sort_order,
            s.parent_submenu_key
     FROM client_navigation_menus m
     LEFT JOIN client_navigation_submenus s ON s.menu_key = m.menu_key AND s.is_active
     WHERE m.is_active ORDER BY m.sort_order, s.sort_order`
  );
}

async function syncNavigationCatalog(auth, menus) {
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    for (const [menuIndex, menu] of menus.entries()) {
      await client.query(
        `INSERT INTO client_navigation_menus(menu_key,menu_label,menu_path,icon,sort_order,is_active)
         VALUES($1,$2,$3,$4,$5,true)
         ON CONFLICT(menu_key) DO UPDATE SET menu_label=EXCLUDED.menu_label,menu_path=EXCLUDED.menu_path,
           icon=EXCLUDED.icon,sort_order=EXCLUDED.sort_order,is_active=true`,
        [menu.key, menu.label, menu.path || '/', menu.icon || 'modules', (menuIndex + 1) * 10]
      );
      for (const [submenuIndex, item] of (menu.subItems || []).entries()) {
        const label = typeof item === 'string' ? item : item.label;
        const key = typeof item === 'object' && item.key
          ? String(item.key)
          : String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        if (!key || !label) continue;
        const path = typeof item === 'object' && item.path
          ? item.path
          : `${menu.path || '/'}?tab=${key}`;
        await client.query(
          `INSERT INTO client_navigation_submenus(menu_key,submenu_key,submenu_label,submenu_path,sort_order,is_active)
           VALUES($1,$2,$3,$4,$5,true)
           ON CONFLICT(menu_key,submenu_key) DO UPDATE SET submenu_label=EXCLUDED.submenu_label,
             submenu_path=EXCLUDED.submenu_path,sort_order=EXCLUDED.sort_order,is_active=true`,
          [menu.key, key, label, path, (submenuIndex + 1) * 10]
        );
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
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

async function getEffectiveUserNavigationGrants(auth, userId) {
  return auth.tenantPool.query(
    `SELECT menu_key,COALESCE(submenu_key,'') AS submenu_key,action_code,scope
       FROM client_user_navigation_permissions
      WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
     UNION ALL
     SELECT menu_key,COALESCE(submenu_key,'') AS submenu_key,action_code,scope
       FROM role_navigation_permissions
      WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)`,
    [userId, auth.roleId]
  );
}

async function saveNavigationGrants(auth, userId, grants) {
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO client_user_navigation_overrides(user_id,updated_by,updated_at) VALUES($1,$2,NOW())
       ON CONFLICT(user_id) DO UPDATE SET updated_by=EXCLUDED.updated_by,updated_at=NOW()`, [userId, auth.userId]
    );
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

async function getPermissionCatalog(auth) {
  return auth.tenantPool.query(
    `SELECT permission_code, module_name, action_name, description, allowed_scopes
     FROM permissions ORDER BY module_name, action_name`
  );
}

async function getAccessHierarchyPreference(auth) {
  const result = await auth.tenantPool.query(
    `SELECT setting_value->>'mode' AS mode FROM tenant_settings WHERE setting_key='access_hierarchy_preference'`
  );
  return result.rows[0]?.mode === 'role' ? 'role' : 'reporting';
}

async function setAccessHierarchyPreference(auth, mode) {
  return auth.tenantPool.query(
    `INSERT INTO tenant_settings(setting_key,setting_value,updated_at)
     VALUES('access_hierarchy_preference',jsonb_build_object('mode',$1::text),NOW())
     ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=NOW()
     RETURNING setting_value->>'mode' AS mode`, [mode]
  );
}

async function getRoleAccessPolicy(auth, roleId) {
  const [navigation, permissions] = await Promise.all([
    auth.tenantPool.query(
      `SELECT menu_key, COALESCE(submenu_key,'') AS submenu_key, action_code, scope
       FROM role_navigation_permissions WHERE role_id=$1 ORDER BY menu_key,submenu_key,action_code`, [roleId]
    ),
    auth.tenantPool.query(
      `SELECT p.permission_code, rp.scope FROM role_permissions rp
       JOIN permissions p ON p.permission_id=rp.permission_id WHERE rp.role_id=$1 ORDER BY p.module_name,p.action_name`, [roleId]
    ),
  ]);
  return { navigation: navigation.rows, permissions: permissions.rows };
}

async function replaceRoleAccessPolicy(auth, roleId, navigationGrants, permissions) {
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM role_navigation_permissions WHERE role_id=$1', [roleId]);
    for (const grant of navigationGrants) {
      await client.query(
        `INSERT INTO role_navigation_permissions(role_id,menu_key,submenu_key,action_code,scope)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [roleId, grant.menuKey, grant.submenuKey || null, grant.action, grant.scope || 'own']
      );
    }
    await client.query('DELETE FROM role_permissions WHERE role_id=$1', [roleId]);
    for (const permission of permissions) {
      await client.query(
        `INSERT INTO role_permissions(role_id,permission_id,scope)
         SELECT $1,permission_id,$3 FROM permissions WHERE permission_code=$2
         ON CONFLICT(role_id,permission_id) DO UPDATE SET scope=EXCLUDED.scope`,
        [roleId, permission.permissionCode, permission.scope]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function getUserAccessPolicy(auth, userId) {
  const [user, override, navigation, permissions] = await Promise.all([
    findUserById(auth, userId),
    auth.tenantPool.query('SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL', [userId]),
    auth.tenantPool.query(
      `SELECT menu_key,COALESCE(submenu_key,'') AS submenu_key,action_code,scope
       FROM client_user_navigation_permissions WHERE user_id=$1 ORDER BY menu_key,submenu_key,action_code`, [userId]
    ),
    auth.tenantPool.query(
      `SELECT p.permission_code,o.effect,o.scope FROM client_user_permission_overrides o
       JOIN permissions p ON p.permission_id=o.permission_id WHERE o.user_id=$1 ORDER BY p.module_name,p.action_name`, [userId]
    ),
  ]);
  const roleId = user.rows[0]?.role_id;
  const rolePolicy = roleId ? await getRoleAccessPolicy(auth, roleId) : { navigation: [], permissions: [] };
  return { user: user.rows[0] || null, overrideEnabled: override.rowCount > 0,
    navigation: navigation.rows, permissionOverrides: permissions.rows, rolePolicy };
}

async function replaceUserAccessPolicy(auth, userId, overrideEnabled, navigationGrants, permissionOverrides) {
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    if (!overrideEnabled) {
      await client.query('DELETE FROM client_user_navigation_overrides WHERE user_id=$1', [userId]);
      await client.query('DELETE FROM client_user_navigation_permissions WHERE user_id=$1', [userId]);
      await client.query('DELETE FROM client_user_permission_overrides WHERE user_id=$1', [userId]);
      await client.query('COMMIT');
      return;
    }
    await client.query(
      `INSERT INTO client_user_navigation_overrides(user_id,updated_by,updated_at) VALUES($1,$2,NOW())
       ON CONFLICT(user_id) DO UPDATE SET updated_by=EXCLUDED.updated_by,updated_at=NOW()`, [userId, auth.userId]
    );
    await client.query('DELETE FROM client_user_navigation_permissions WHERE user_id=$1', [userId]);
    for (const grant of navigationGrants) await client.query(
      `INSERT INTO client_user_navigation_permissions(user_id,menu_key,submenu_key,action_code,scope)
       VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [userId, grant.menuKey, grant.submenuKey || null, grant.action, grant.scope || 'own']
    );
    await client.query('DELETE FROM client_user_permission_overrides WHERE user_id=$1', [userId]);
    for (const permission of permissionOverrides) await client.query(
      `INSERT INTO client_user_permission_overrides(user_id,permission_id,effect,scope,updated_by,updated_at)
       SELECT $1,permission_id,$3,$4,$5,NOW() FROM permissions WHERE permission_code=$2
       ON CONFLICT(user_id,permission_id) DO UPDATE SET effect=EXCLUDED.effect,scope=EXCLUDED.scope,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
      [userId, permission.permissionCode, permission.effect, permission.scope || null, auth.userId]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function addRole(auth, { name, code }) {
  await ensureRoleHierarchy(auth);
  const client = await auth.tenantPool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('role_hierarchy_save'))");
    const lastLevelResult = await client.query(
      'SELECT COALESCE(MAX(hierarchy_level), 1)::int AS level FROM role_hierarchy'
    );
    const parentLevel = lastLevelResult.rows[0].level;
    const hierarchyLevel = parentLevel + 1;
    const parentResult = await client.query(
      'SELECT role_id FROM role_hierarchy WHERE hierarchy_level=$1 ORDER BY role_id LIMIT 1',
      [parentLevel]
    );
    const result = await client.query(
      `INSERT INTO roles (role_name, role_code, hierarchy_level, parent_role_id, is_system, is_client_admin)
       VALUES ($1, $2, $3, $4, false, false)
       RETURNING role_id AS id, role_name AS name, role_code AS code, hierarchy_level, is_system`,
      [name, code, hierarchyLevel, parentResult.rows[0]?.role_id || null]
    );
    await client.query(
      `INSERT INTO role_hierarchy (role_id, parent_role_id, hierarchy_level)
       VALUES ($1, $2, $3)`,
      [result.rows[0].id, parentResult.rows[0]?.role_id || null, hierarchyLevel]
    );
    await client.query('COMMIT');
    return { rows: result.rows };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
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
  findNavigationCatalog, syncNavigationCatalog, findNavigationGrants, findUserNavigationGrants, getEffectiveUserNavigationGrants, saveNavigationGrants, deleteNavigationGrants,
  getPermissionCatalog, getAccessHierarchyPreference, setAccessHierarchyPreference, getRoleAccessPolicy, replaceRoleAccessPolicy, getUserAccessPolicy, replaceUserAccessPolicy,
  findHierarchy, findHierarchyCandidates, saveHierarchy, addRole, deleteRole };
