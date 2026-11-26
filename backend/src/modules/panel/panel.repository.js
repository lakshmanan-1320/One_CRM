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

// Navigation entitlements are defined by the master module catalogue. Child
// modules with navigation_key/route metadata become client submenus; root
// modules become menus. This keeps new modules out of static frontend lists.
async function getTenantNavigationModules(tenantId) {
  return masterDb.query(
    `SELECT md.id, md.code, md.name, md.parent_id, md.sort_order, md.configuration,
            parent.code AS parent_code, parent.name AS parent_name,
            parent.configuration AS parent_configuration
       FROM public.module_definitions md
       JOIN public.tenant_features tf ON (tf.module_id=md.id OR tf.feature_code=md.code)
       LEFT JOIN public.module_definitions parent ON parent.id=md.parent_id
      WHERE tf.tenant_id=$1 AND tf.enabled=true AND md.active=true
        AND COALESCE(md.category_code,'') <> 'LEGACY'
      ORDER BY COALESCE(parent.sort_order,md.sort_order), md.sort_order, md.name`,
    [tenantId]
  );
}

async function getTenantNavigationModuleDefinitions(tenantId) {
  return masterDb.query(
    `SELECT md.id, md.code, md.name, md.parent_id, md.sort_order, md.configuration,
            parent.code AS parent_code, parent.name AS parent_name,
            parent.configuration AS parent_configuration,
            EXISTS (
              SELECT 1 FROM public.tenant_features tf
               WHERE tf.tenant_id=$1 AND tf.enabled=true
                 AND (tf.module_id=md.id OR tf.feature_code=md.code)
            ) AS tenant_enabled
       FROM public.module_definitions md
       LEFT JOIN public.module_definitions parent ON parent.id=md.parent_id
      WHERE md.active=true AND COALESCE(md.category_code,'') <> 'LEGACY'
      ORDER BY COALESCE(parent.sort_order,md.sort_order),md.sort_order,md.name`,
    [tenantId]
  );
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

async function getEffectiveTenantPermissions(auth, roleId, userId, { client } = {}) {
  const pool = client || auth.tenantPool || masterDb;
  return pool.query(
    `SELECT p.permission_code AS code, p.module_name AS module, p.action_name AS action,
            COALESCE(o.scope, rp.scope, 'own') AS scope
       FROM permissions p
       LEFT JOIN role_permissions rp ON rp.permission_id=p.permission_id AND rp.role_id=$1
       LEFT JOIN client_user_permission_overrides o ON o.permission_id=p.permission_id AND o.user_id=$2
      WHERE (rp.permission_id IS NOT NULL OR o.effect='allow')
        AND o.effect IS DISTINCT FROM 'deny'
      ORDER BY p.module_name,p.action_name`,
    [roleId, userId]
  );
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
            s.submenu_key, s.submenu_label, s.submenu_path,
            s.sort_order AS submenu_sort_order
     FROM platform_navigation_menus m
     LEFT JOIN platform_navigation_submenus s ON s.menu_key = m.menu_key AND s.is_active
     WHERE m.is_active
     ORDER BY m.sort_order, m.menu_label, s.sort_order, s.submenu_label`
  );
  return require('../platform/platformAccess').buildPlatformAccessHierarchy(rows);
}
async function getTenantNavigationPermissions(auth) {
  return auth.tenantPool.query(
    `SELECT menu_key, submenu_key, action_code, scope
       FROM client_user_navigation_permissions
      WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
     UNION ALL
     SELECT menu_key, submenu_key, action_code, scope
       FROM role_navigation_permissions
      WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)`,
    [auth.userId, auth.roleId]
  );
}
async function getTenantNavigationCatalog(auth) {
  return auth.tenantPool.query(
    `SELECT m.menu_key, m.menu_label, m.menu_path, m.icon, m.sort_order AS menu_sort_order,
            m.module_code AS menu_module_code,
            s.module_code AS submenu_module_code,
            COALESCE(s.module_code,m.module_code) AS module_code,
            ARRAY_REMOVE(ARRAY[m.module_code,s.module_code],NULL) AS module_codes,
            s.submenu_key, s.submenu_label, s.submenu_path, s.parent_submenu_key,
            s.sort_order AS submenu_sort_order
     FROM client_navigation_menus m
     LEFT JOIN client_navigation_submenus s
       ON s.menu_key = m.menu_key
      AND s.is_active
      AND NOT (s.menu_key = 'healthcare_crm' AND s.submenu_key = 'leave-management')
     WHERE m.is_active ORDER BY m.sort_order, s.sort_order`
  );
}
module.exports = {
  getTenantEnabledFeatures,
  getTenantNavigationModules,
  getTenantNavigationModuleDefinitions,
  getRolePermissions,
  getEffectiveTenantPermissions,
  getAllSystemPermissions,
  getPlatformNavigationPermissions,
  getPlatformNavigation,
  getTenantNavigationPermissions,
  getTenantNavigationCatalog,
};
