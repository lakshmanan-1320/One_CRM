const panelRepository = require('../../modules/panel/panel.repository');
const { filterModuleNavigationRows } = require('../../modules/panel/moduleNavigation');

async function tenantModuleNavigationEnabled(tenantId, tenantPool, targets) {
  if (!tenantPool) throw new Error('Tenant database is required to resolve module navigation');
  const menuKeys = [...new Set(targets.map((target) => target.menuKey))];
  const catalog = await tenantPool.query(
    `SELECT m.menu_key, s.submenu_key,
            m.module_code AS menu_module_code,
            s.module_code AS submenu_module_code,
            COALESCE(s.module_code,m.module_code) AS module_code,
            ARRAY_REMOVE(ARRAY[m.module_code,s.module_code],NULL) AS module_codes
       FROM client_navigation_menus m
       LEFT JOIN client_navigation_submenus s ON s.menu_key=m.menu_key AND s.is_active
      WHERE m.is_active AND m.menu_key=ANY($1::text[])`,
    [menuKeys]
  );
  const mappings = new Map(catalog.rows.map((row) =>
    [`${row.menu_key}.${row.submenu_key || ''}`, row]));
  const definitions = await panelRepository.getTenantNavigationModuleDefinitions(tenantId);
  return filterModuleNavigationRows(targets.map(({ menuKey, submenuKey }) => {
    const mapping = mappings.get(`${menuKey}.${submenuKey || ''}`);
    return {
      menu_key: menuKey,
      submenu_key: submenuKey || null,
      module_code: mapping?.module_code || null,
      module_codes: mapping?.module_codes || [],
    };
  }), definitions.rows).length > 0;
}

function requirePermission(permissionCode) {
  return async (req, res, next) => {
    if (req.auth?.type === 'platform' || req.auth?.panel === 'client_admin') {
      req.permission = { code: permissionCode, scope: 'all' };
      return next();
    }
    const pool = req.tenantPool || req.auth?.tenantPool;
    if (!pool) {
      return res.status(500).json({
        success: false,
        error: { code: 'TENANT_POOL_ERROR', message: 'Tenant database pool not available' }
      });
    }
    try {
      const moduleKey = permissionCode.split('.')[0];
      const action = permissionCode.split('.')[1];
      const navAction = permissionToNavActionMap[action] || action;
      // Activities share permission codes across several pages. Resolve their
      // navigation grant from the actual API route so each page uses its own
      // saved record scope (for example, Notes cannot inherit Follow-ups scope).
      const requestPath = String(req.path || '').toLowerCase();
      const activitySubmenu = requestPath.startsWith('/follow-ups')
        ? ['follow-ups']
        : requestPath.startsWith('/notes')
          ? ['notes']
          : requestPath.startsWith('/meetings')
            ? ['meetings']
            : requestPath.startsWith('/calendar')
              ? ['calendar']
              : null;
      const navTargets = moduleKey === 'tasks'
        ? [['activities', ['task']], ['tasks', ['tasks', 'due-today', 'completed']]]
        : moduleKey === 'calls'
          ? [['communication', ['call_logs']]]
          : moduleKey === 'meetings'
            ? [['activities', ['meetings', 'calendar']], ['meetings', ['meetings', 'calendar', 'notes']]]
              : moduleKey === 'activities'
              ? (activitySubmenu
                ? [['activities', activitySubmenu]]
                : [['activities', ['task', 'calls', 'meetings', 'calendar', 'follow-ups', 'notes']], ['tasks', ['tasks', 'due-today', 'completed']], ['calls', ['calls', 'scheduled', 'call-history']], ['meetings', ['meetings', 'calendar', 'notes']]])
              : [[moduleKey, null]];
      const targetClauses = navTargets.map((_, index) =>
        `(en.menu_key=$${index * 2 + 3} AND ($${index * 2 + 4}::text[] IS NULL OR en.submenu_key=ANY($${index * 2 + 4}::text[])))`
      ).join(' OR ');
      const navParams = [req.auth.userId, req.auth.roleId];
      navTargets.forEach(([menuKey, submenus]) => navParams.push(menuKey, submenus));
      navParams.push(navAction);
      const actionParam = navParams.length;
      const pagePath = moduleKey === 'tasks' ? '/module/tasks'
        : moduleKey === 'calls' ? '/module/calls'
          : moduleKey === 'activities' && activitySubmenu?.[0] === 'follow-ups' ? '/module/follow-ups'
            : moduleKey === 'activities' && activitySubmenu?.[0] === 'notes' ? '/module/notes'
              : moduleKey === 'activities' && activitySubmenu?.[0] === 'meetings' ? '/module/meetings'
                : moduleKey === 'activities' && activitySubmenu?.[0] === 'calendar' ? '/module/calendar'
                  : `/module/${moduleKey}`;
      navParams.push(pagePath);
      const pagePathParam = navParams.length;
      const access = await pool.query(
        `WITH effective_navigation AS (
           SELECT menu_key,submenu_key,action_code,scope FROM client_user_navigation_permissions
            WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
           UNION ALL
           SELECT menu_key,submenu_key,action_code,scope FROM role_navigation_permissions
            WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
         )
         SELECT en.scope FROM effective_navigation en
         LEFT JOIN client_navigation_submenus catalog
           ON catalog.menu_key=en.menu_key AND catalog.submenu_key=en.submenu_key
         WHERE (${targetClauses}) AND en.action_code=$${actionParam}
         ORDER BY COALESCE(catalog.submenu_path=$${pagePathParam}, false) DESC,
           CASE en.scope WHEN 'own' THEN 0 WHEN 'team' THEN 1 WHEN 'all' THEN 2 ELSE 0 END
         LIMIT 1`,
        navParams
      );
      if (!access.rowCount) {
        return res.status(403).json({
          success: false,
          error: { code: 'MENU_ACCESS_DENIED', message: `Missing ${action} access for ${moduleKey}` }
        });
      }
      const rolePermission = await pool.query(
        `SELECT rp.scope FROM role_permissions rp
         JOIN permissions p ON p.permission_id = rp.permission_id
         WHERE rp.role_id = $1 AND p.permission_code = $2 LIMIT 1`,
        [req.auth.roleId, permissionCode]
      );
      const userOverride = await pool.query(
        `SELECT o.effect,o.scope FROM client_user_permission_overrides o
         JOIN permissions p ON p.permission_id=o.permission_id
         WHERE o.user_id=$1 AND p.permission_code=$2 LIMIT 1`, [req.auth.userId, permissionCode]
      );
      if (userOverride.rows[0]?.effect === 'deny' || (!userOverride.rowCount && !rolePermission.rowCount && !access.rowCount)) {
        return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: `Missing permission '${permissionCode}'` } });
      }
      const isRecordAction = ['view', 'create', 'edit', 'update', 'delete'].includes(String(action).toLowerCase());
      const scope = userOverride.rows[0]?.effect === 'allow'
        ? (userOverride.rows[0].scope || access.rows[0]?.scope || rolePermission.rows[0]?.scope || 'own')
        : (isRecordAction ? access.rows[0]?.scope : null) || rolePermission.rows[0]?.scope || 'own';
      req.permission = { code: permissionCode, scope };
      next();
    } catch (e) {
      next(e);
    }
  };
}

// Task responders have a narrow permission that does not grant general edit
// access. The task action handler also checks that the caller is its assignee.
function requireTaskRespondPermission(req, res, next) {
  if (req.auth?.type === 'platform' || req.auth?.panel === 'client_admin') return next();
  const pool = req.tenantPool || req.auth?.tenantPool;
  if (!pool) return res.status(500).json({ success: false, error: { code: 'TENANT_POOL_ERROR', message: 'Tenant database pool not available' } });
  pool.query(
    `SELECT p.permission_id FROM permissions p
     WHERE p.permission_code='tasks.respond' AND (
       EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.permission_id=p.permission_id AND rp.role_id=$2)
       OR EXISTS (SELECT 1 FROM client_user_permission_overrides o WHERE o.permission_id=p.permission_id AND o.user_id=$1 AND o.effect='allow')
     ) AND NOT EXISTS (
       SELECT 1 FROM client_user_permission_overrides o WHERE o.permission_id=p.permission_id AND o.user_id=$1 AND o.effect='deny'
     ) LIMIT 1`, [req.auth.userId, req.auth.roleId]
  ).then((result) => {
    if (!result.rowCount) return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: "Missing permission 'tasks.respond'" } });
    req.permission = { code: 'tasks.respond', scope: 'own' };
    return next();
  }).catch(next);
}

const { permissionToNavActionMap } = require('../../config/leads.config');

function requireLeadsPermission(permissionCode) {
  return async (req, res, next) => {
    if (req.auth?.type === 'platform') {
      req.permission = { code: permissionCode, scope: 'all' };
      return next();
    }
    const pool = req.tenantPool || req.auth?.tenantPool;
    if (!pool) {
      return res.status(500).json({
        success: false,
        error: { code: 'TENANT_POOL_ERROR', message: 'Tenant database pool not available' }
      });
    }
    try {
      // Determine client admin dynamically from auth.user or roles table
      let isClientAdmin = Boolean(req.auth?.user?.is_client_admin);
      if (!isClientAdmin && req.auth?.roleId) {
        const roleRes = await pool.query('SELECT is_client_admin FROM roles WHERE role_id = $1', [req.auth.roleId]);
        if (roleRes.rows[0]?.is_client_admin) {
          isClientAdmin = true;
          if (req.auth.user) req.auth.user.is_client_admin = true;
        }
      }

      if (isClientAdmin) {
        req.permission = { code: permissionCode, scope: 'all' };
        return next();
      }

      // A role permission is not a substitute for a per-user menu grant. Check
      // this user's Leads action every time, including when they have no grants.
      const action = permissionCode.split('.')[1];
      const navAction = permissionToNavActionMap[action] || action;
      const access = await pool.query(
        `WITH effective_navigation AS (
           SELECT menu_key,submenu_key,action_code,scope FROM client_user_navigation_permissions
            WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
           UNION ALL
           SELECT menu_key,submenu_key,action_code,scope FROM role_navigation_permissions
            WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
         )
         SELECT en.scope FROM effective_navigation en
         LEFT JOIN client_navigation_submenus catalog
           ON catalog.menu_key=en.menu_key AND catalog.submenu_key=en.submenu_key
         WHERE en.menu_key='leads' AND en.action_code=$3
         ORDER BY COALESCE(catalog.submenu_path='/module/leads', false) DESC,
           CASE en.scope WHEN 'own' THEN 0 WHEN 'team' THEN 1 WHEN 'all' THEN 2 ELSE 0 END
         LIMIT 1`,
        [req.auth.userId, req.auth.roleId, navAction]
      );
      if (!access.rowCount) {
        return res.status(403).json({
          success: false,
          error: { code: 'MENU_ACCESS_DENIED', message: `Missing ${action} access for leads` }
        });
      }

      // 2. Enforce dynamic role_permissions check: deny when role lacks permission code
      const rolePermission = await pool.query(
        `SELECT rp.scope FROM role_permissions rp
         JOIN permissions p ON p.permission_id = rp.permission_id
         WHERE rp.role_id = $1 AND p.permission_code = $2 LIMIT 1`,
        [req.auth.roleId, permissionCode]
      );
      const userOverride = await pool.query(
        `SELECT o.effect,o.scope FROM client_user_permission_overrides o
         JOIN permissions p ON p.permission_id=o.permission_id
         WHERE o.user_id=$1 AND p.permission_code=$2 LIMIT 1`, [req.auth.userId, permissionCode]
      );
      if (userOverride.rows[0]?.effect === 'deny' || (!userOverride.rowCount && !rolePermission.rowCount)) {
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: `Role does not have permission '${permissionCode}'` }
        });
      }
      const scope = userOverride.rows[0]?.effect === 'allow'
        ? (userOverride.rows[0].scope || access.rows[0]?.scope || rolePermission.rows[0]?.scope || 'own')
        : (['view', 'create', 'edit', 'update', 'delete'].includes(String(action).toLowerCase())
          ? access.rows[0]?.scope
          : null) || rolePermission.rows[0]?.scope || 'own';
      req.permission = { code: permissionCode, scope };
      next();
    } catch (e) {
      next(e);
    }
  };
}

function visibleOwnerSql(req, column = 'owner_user_id', params = [], startIndex = params.length + 1) {
  const isClientAdmin = req.auth?.panel === 'client_admin' || Boolean(req.auth?.user?.is_client_admin);
  const requestedScope = req.permission?.scope || req.auth?.permissionScope || 'own';
  const scope = (req.auth?.type === 'platform' || isClientAdmin)
    ? 'all'
    : requestedScope === 'branch'
      ? 'team'
      : ['own', 'direct_reports', 'team', 'role_tree', 'all'].includes(requestedScope)
        ? requestedScope
        : 'own';

  if (scope === 'all' || req.auth?.type === 'platform') {
    return { clause: 'TRUE', params };
  }

  if (['direct_reports', 'team', 'role_tree'].includes(scope)) {
    return {
      clause: `${column} IN (SELECT visible.user_id FROM tenant_visible_user_ids($${startIndex}, '${scope}') AS visible(user_id))`,
      params: [...params, req.auth.userId]
    };
  }

  return {
    clause: `${column}=$${startIndex}`,
    params: [...params, req.auth.userId]
  };
}

// Restrict assignment targets using a separate permission from record creation.
// This is reusable for tasks, follow-ups, meetings, and future assigned records.
function requireAssignmentInScope(permissionCode, field = 'assignedTo', { table, idParam = 'id', primaryKey = 'task_id', column = 'assigned_to' } = {}) {
  return async (req, res, next) => {
    if (req.auth?.type === 'platform') return next();
    const pool = req.tenantPool || req.auth?.tenantPool;
    if (!pool) return res.status(500).json({ success: false, error: { code: 'TENANT_POOL_ERROR', message: 'Tenant database pool not available' } });
    try {
      let targetId = req.body?.[field];
      if (table && req.params?.[idParam]) {
        const current = await pool.query(`SELECT ${column} AS assigned_to FROM ${table} WHERE ${primaryKey}=$1`, [req.params[idParam]]);
        if (!current.rowCount) return next(); // The normal update handler returns the scoped 404.
        if (!targetId || targetId === current.rows[0].assigned_to) return next();
      }
      if (!targetId) return next();
      if (String(targetId) !== String(req.auth.userId)) return res.status(403).json({ success: false, error: { code: 'SELF_ASSIGNMENT_ONLY', message: 'You can only create or assign records to the currently signed-in user.' } });
      return next();
    } catch (error) { return next(error); }
  };
}

function requireTaskAssignee(field = 'assignedTo') {
  return async (req, res, next) => {
    if (req.auth?.type === 'platform') return next();
    const pool = req.tenantPool || req.auth?.tenantPool;
    const targetId = req.body?.[field];
    if (!pool || !targetId) return next();
    try {
      const result = await pool.query(
        `SELECT 1 FROM users u JOIN roles r ON r.role_id=u.role_id
          WHERE u.user_id=$1 AND u.user_status='active'
            AND COALESCE(r.is_client_admin,FALSE)=FALSE`,
        [targetId]
      );
      if (!result.rowCount) return res.status(400).json({ success: false, error: { code: 'INVALID_TASK_ASSIGNEE', message: 'Choose an active non-admin user to assign this task.' } });
      return next();
    } catch (error) { return next(error); }
  };
}

function requirePlatformRoutePermission() {
  return async (req, res, next) => {
    if (req.auth?.type !== 'platform') return res.status(403).json({ success: false, error: { code: 'PLATFORM_ACCESS_REQUIRED', message: 'Platform access is required' } });
    if (req.auth.user?.role === 'super_admin') return next();
    const resource = req.path.split('/').filter(Boolean)[0];
    const action = ({ GET: 'view', POST: 'create', PUT: 'edit', PATCH: 'edit', DELETE: 'delete' })[req.method];
    if (!resource || !action) return next();
    try {
      const db = require('../../infrastructure/masterDb');
      const result = await db.query(`SELECT 1 FROM platform_user_navigation_permissions WHERE platform_user_id = $1 AND menu_key = $2 AND submenu_key = $3 AND action_code = $4 LIMIT 1`, [req.auth.platformUserId, resource, req.method === 'POST' ? 'create_client' : 'all_clients', action]);
      if (result.rowCount) return next();
      return res.status(403).json({ success: false, error: { code: 'PERMISSION_DENIED', message: `Missing ${action} access for ${resource}` } });
    } catch (error) { next(error); }
  };
}

function requirePlatformNavigationPermission(menuKeyOrArray, submenuKey, action) {
  return async (req, res, next) => {
    if (req.auth?.type !== 'platform') {
      return res.status(403).json({
        success: false,
        error: { code: 'PLATFORM_ACCESS_REQUIRED', message: 'Platform access is required' },
      });
    }
    if (req.auth.user?.role === 'super_admin') return next();

    const db = require('../../infrastructure/masterDb');
    try {
      if (Array.isArray(menuKeyOrArray)) {
        for (const [mKey, sKey, act] of menuKeyOrArray) {
          const result = await db.query(
            `SELECT 1 FROM platform_user_navigation_permissions
             WHERE platform_user_id = $1 AND menu_key = $2 AND submenu_key = $3 AND action_code = $4 LIMIT 1`,
            [req.auth.platformUserId, mKey, sKey, act]
          );
          if (result.rowCount) return next();
        }
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: 'Permission denied for requested resource' },
        });
      }

      const result = await db.query(
        `SELECT 1 FROM platform_user_navigation_permissions
         WHERE platform_user_id = $1 AND menu_key = $2 AND submenu_key = $3 AND action_code = $4 LIMIT 1`,
        [req.auth.platformUserId, menuKeyOrArray, submenuKey, action]
      );
      if (result.rowCount) return next();
      const permissionLabels = {
        create_user: 'Add Users',
        all_departments: 'All Departments',
        all_tickets: 'All Tickets',
        ticket_categories: 'Ticket Categories',
      };
      const label = permissionLabels[submenuKey] || String(submenuKey || menuKey)
        .split('_')
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join(' ');
      return res.status(403).json({
        success: false,
        error: {
          code: 'PERMISSION_DENIED',
          message: `You don't have ${action} access for ${label}.`,
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

function requireTenantNavigationPermission(menuKey, submenuKey, action) {
  if (Array.isArray(menuKey) && typeof menuKey[0] === 'object') {
    const targets = menuKey;
    const actions = Array.isArray(submenuKey) ? submenuKey : [submenuKey];
    return async (req, res, next) => {
      if (req.auth?.type !== 'tenant') return res.status(403).json({ success: false, error: { code: 'TENANT_ACCESS_REQUIRED', message: 'Tenant access is required' } });
      try {
        if (!(await tenantModuleNavigationEnabled(req.auth.tenantId || req.tenantMeta?.tenant_id, req.tenantPool || req.auth.tenantPool, targets))) {
          return res.status(403).json({ success: false, error: { code: 'MODULE_DISABLED', message: 'This module is not enabled for the workspace' } });
        }
        if (req.auth.panel === 'client_admin') return next();
        const clauses = targets.map((_, i) => `(menu_key = $${i * 2 + 4} AND COALESCE(submenu_key,'') = COALESCE($${i * 2 + 5},''))`).join(' OR ');
        const params = [req.auth.userId, req.auth.roleId, actions];
        targets.forEach((t) => params.push(t.menuKey, t.submenuKey));
        const preferredAction = ({ GET: 'view', POST: 'create', PUT: 'edit', PATCH: 'edit', DELETE: 'delete' })[req.method];
        params.push(preferredAction || actions[0]);
        const result = await req.tenantPool.query(
          `WITH effective_navigation AS (
             SELECT menu_key,submenu_key,action_code,scope FROM client_user_navigation_permissions
              WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
             UNION ALL
             SELECT menu_key,submenu_key,action_code,scope FROM role_navigation_permissions
              WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
           ) SELECT menu_key,action_code,scope FROM effective_navigation WHERE action_code=ANY($3::text[]) AND (${clauses}) ORDER BY (action_code=$${params.length}) DESC, CASE scope WHEN 'own' THEN 0 WHEN 'team' THEN 1 WHEN 'all' THEN 2 ELSE 0 END LIMIT 1`,
          params
        );
        if (result.rowCount) {
          req.permission = { code: `${result.rows[0].menu_key}.${result.rows[0].action_code}`, scope: result.rows[0].scope || 'own' };
          return next();
        }
        return res.status(403).json({ success: false, error: { code: 'MENU_ACCESS_DENIED', message: 'Missing required menu access' } });
      } catch (error) { next(error); }
    };
  }
  const allowedActions = Array.isArray(action) ? action : [action];
  const allowedSubmenus = (Array.isArray(submenuKey) ? submenuKey : [submenuKey]).map((item) => item || '');
  return async (req, res, next) => {
    if (req.auth?.type !== 'tenant') return res.status(403).json({ success: false, error: { code: 'TENANT_ACCESS_REQUIRED', message: 'Tenant access is required' } });
    try {
      const moduleEnabled = await tenantModuleNavigationEnabled(
        req.auth.tenantId || req.tenantMeta?.tenant_id,
        req.tenantPool || req.auth.tenantPool,
        allowedSubmenus.map((item) => ({ menuKey, submenuKey: item }))
      );
      if (!moduleEnabled) {
        return res.status(403).json({ success: false, error: { code: 'MODULE_DISABLED', message: 'This module is not enabled for the workspace' } });
      }
      if (req.auth.panel === 'client_admin') return next();
      const preferredAction = ({ GET: 'view', POST: 'create', PUT: 'edit', PATCH: 'edit', DELETE: 'delete' })[req.method] || allowedActions[0];
      const result = await req.tenantPool.query(
        `WITH effective_navigation AS (
           SELECT menu_key,submenu_key,action_code,scope FROM client_user_navigation_permissions
            WHERE user_id=$1 AND EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
           UNION ALL
           SELECT menu_key,submenu_key,action_code,scope FROM role_navigation_permissions
            WHERE role_id=$2 AND NOT EXISTS(SELECT 1 FROM client_user_navigation_overrides WHERE user_id=$1 AND updated_by IS NOT NULL)
         ) SELECT menu_key,action_code,scope FROM effective_navigation
            WHERE menu_key=$3 AND COALESCE(submenu_key,'')=ANY($4::text[]) AND action_code=ANY($5::text[])
            ORDER BY (action_code=$6) DESC LIMIT 1`,
        [req.auth.userId, req.auth.roleId, menuKey, allowedSubmenus, allowedActions, preferredAction]
      );
      if (result.rowCount) {
        req.permission = { code: `${result.rows[0].menu_key}.${result.rows[0].action_code}`, scope: result.rows[0].scope || 'own' };
        return next();
      }
      return res.status(403).json({ success: false, error: { code: 'MENU_ACCESS_DENIED', message: `Missing access for ${submenuKey}` } });
    } catch (error) { next(error); }
  };
}

module.exports = {
  requirePermission,
  requireTaskRespondPermission,
  requireLeadsPermission,
  requirePlatformRoutePermission,
  requirePlatformNavigationPermission,
  requireTenantNavigationPermission,
  tenantModuleNavigationEnabled,
  requireAssignmentInScope,
  requireTaskAssignee,
  visibleOwnerSql,
};
