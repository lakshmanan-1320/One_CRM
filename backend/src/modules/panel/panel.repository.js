const masterDb = require('../../infrastructure/masterDb');

async function getTenantEnabledFeatures(auth, tenantId, { client } = {}) {
  const sql = `
    SELECT
      tf.feature_code,
      tf.enabled,
      tf.configuration
    FROM public.tenant_features AS tf
    INNER JOIN public.module_definitions AS md
      ON md.code = tf.feature_code
    WHERE tf.tenant_id = $1
      AND tf.enabled = true
      AND md.active = true
    ORDER BY tf.feature_code
  `;

  const pool = client || masterDb;
  return await pool.query(sql, [tenantId]);
}

async function getRolePermissions(auth, roleId, { client } = {}) {
  const pool = client || auth.tenantPool || masterDb;
  const sql = `
    SELECT p.permission_code AS code, p.module_name AS module, p.action_name AS action, rp.scope
    FROM role_permissions rp
    JOIN permissions p ON p.permission_id = rp.permission_id
    WHERE rp.role_id = $1
    ORDER BY p.module_name, p.action_name
  `;
  return pool.query(sql, [roleId]);
}

async function getAllSystemPermissions(auth, { client } = {}) {
  const pool = client || auth.tenantPool || masterDb;
  const sql = `
    SELECT permission_code AS code, module_name AS module, action_name AS action
    FROM permissions
    ORDER BY module_name, action_name
  `;
  return pool.query(sql);
}

async function getPlatformNavigationPermissions(platformUserId) {
  return masterDb.query(
    `SELECT menu_key, submenu_key, action_code
     FROM platform_user_navigation_permissions WHERE platform_user_id = $1`,
    [platformUserId]
  );
}
async function getPlatformNavigation() {
  const { rows } = await masterDb.query(
    `SELECT m.menu_key, m.menu_label, m.menu_path, m.icon, m.sort_order AS menu_sort_order,
            s.submenu_key, s.submenu_label, s.submenu_path, s.sort_order AS submenu_sort_order
     FROM platform_navigation_menus m
     LEFT JOIN platform_navigation_submenus s ON s.menu_key = m.menu_key AND s.is_active
     WHERE m.is_active
     ORDER BY m.sort_order, m.menu_label, s.sort_order, s.submenu_label`
  );
  return require('../platform/platformAccess').buildPlatformAccessHierarchy(rows);
}
async function getTenantNavigationPermissions(auth) {
  return auth.tenantPool.query(
    `SELECT menu_key, submenu_key, action_code
     FROM client_user_navigation_permissions WHERE user_id = $1`,
    [auth.userId]
  );
}
async function getTenantNavigationCatalog(auth) {
  return auth.tenantPool.query(
    `SELECT m.menu_key, m.menu_label, m.menu_path, m.icon, m.sort_order AS menu_sort_order,
            s.submenu_key, s.submenu_label, s.submenu_path, s.sort_order AS submenu_sort_order
     FROM client_navigation_menus m
     LEFT JOIN client_navigation_submenus s ON s.menu_key = m.menu_key AND s.is_active
     WHERE m.is_active ORDER BY m.sort_order, s.sort_order`
  );
}
module.exports = {
  getTenantEnabledFeatures,
  getRolePermissions,
  getAllSystemPermissions,
  getPlatformNavigationPermissions,
  getPlatformNavigation,
  getTenantNavigationPermissions,
  getTenantNavigationCatalog,
};
