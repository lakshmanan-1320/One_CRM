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
      const menuKeys = moduleKey === 'activities'
        ? ['activities', 'tasks', 'calls', 'meetings']
        : [moduleKey];
      const access = await pool.query(
        `SELECT 1 FROM client_user_navigation_permissions
         WHERE user_id = $1 AND menu_key = ANY($2::text[]) AND action_code = $3 LIMIT 1`,
        [req.auth.userId, menuKeys, action]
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
      const fallbackScope = req.auth.panel === 'manager' ? 'team' : 'own';
      // When Tenant Admin explicitly gives navigation view access to a module,
      // allow the employee to view module records across the workspace (scope: 'all').
      const scope = (action === 'view' && access.rowCount > 0)
        ? 'all'
        : (rolePermission.rows[0]?.scope || fallbackScope);
      req.permission = { code: permissionCode, scope };
      next();
    } catch (e) {
      next(e);
    }
  };
}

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

      // 1. If user has explicit client_user_navigation_permissions rows, verify menu access
      const userNavCountRes = await pool.query(
        'SELECT 1 FROM client_user_navigation_permissions WHERE user_id = $1 LIMIT 1',
        [req.auth.userId]
      );
      let hasNavView = false;
      if (userNavCountRes.rowCount > 0) {
        const action = permissionCode.split('.')[1];
        const menuActionMap = {
          assign: 'edit',
          convert: 'edit',
          import: 'create',
          manage_sources: 'edit',
          manage_rules: 'edit',
          update: 'edit'
        };
        const navAction = menuActionMap[action] || action;
        const access = await pool.query(
          `SELECT 1 FROM client_user_navigation_permissions
           WHERE user_id = $1 AND menu_key = 'leads' AND action_code = $2 LIMIT 1`,
          [req.auth.userId, navAction]
        );
        if (!access.rowCount) {
          return res.status(403).json({
            success: false,
            error: { code: 'MENU_ACCESS_DENIED', message: `Missing ${action} access for leads` }
          });
        }
        if (navAction === 'view') {
          hasNavView = true;
        }
      }

      // 2. Enforce dynamic role_permissions check: deny when role lacks permission code
      const rolePermission = await pool.query(
        `SELECT rp.scope FROM role_permissions rp
         JOIN permissions p ON p.permission_id = rp.permission_id
         WHERE rp.role_id = $1 AND p.permission_code = $2 LIMIT 1`,
        [req.auth.roleId, permissionCode]
      );
      if (!rolePermission.rowCount) {
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: `Role does not have permission '${permissionCode}'` }
        });
      }
      const scope = hasNavView ? 'all' : (rolePermission.rows[0].scope || 'own');
      req.permission = { code: permissionCode, scope };
      next();
    } catch (e) {
      next(e);
    }
  };
}

function visibleOwnerSql(req, column = 'owner_user_id', params = [], startIndex = params.length + 1) {
  const isClientAdmin = Boolean(req.auth?.user?.is_client_admin);
  const scope = (req.auth?.type === 'platform' || isClientAdmin)
    ? 'all'
    : (req.permission?.scope || req.auth?.permissionScope || 'own');

  if (scope === 'all' || req.auth?.type === 'platform') {
    return { clause: 'TRUE', params };
  }

  if (scope === 'team' || scope === 'branch') {
    return {
      clause: `${column} IN (WITH RECURSIVE team AS (SELECT user_id FROM users WHERE user_id=$${startIndex} UNION ALL SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id=t.user_id) SELECT user_id FROM team)`,
      params: [...params, req.auth.userId]
    };
  }

  return {
    clause: `${column}=$${startIndex}`,
    params: [...params, req.auth.userId]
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
      if (req.auth.panel === 'client_admin') return next();
      try {
        const clauses = targets.map((_, i) => `(menu_key = $${i * 2 + 3} AND submenu_key = $${i * 2 + 4})`).join(' OR ');
        const params = [req.auth.userId, actions];
        targets.forEach((t) => params.push(t.menuKey, t.submenuKey));
        const result = await req.tenantPool.query(
          `SELECT 1 FROM client_user_navigation_permissions
           WHERE user_id = $1 AND action_code = ANY($2::text[]) AND (${clauses}) LIMIT 1`,
          params
        );
        if (result.rowCount) return next();
        return res.status(403).json({ success: false, error: { code: 'MENU_ACCESS_DENIED', message: 'Missing required menu access' } });
      } catch (error) { next(error); }
    };
  }
  const allowedActions = Array.isArray(action) ? action : [action];
  const allowedSubmenus = Array.isArray(submenuKey) ? submenuKey : [submenuKey];
  return async (req, res, next) => {
    if (req.auth?.type !== 'tenant') return res.status(403).json({ success: false, error: { code: 'TENANT_ACCESS_REQUIRED', message: 'Tenant access is required' } });
    if (req.auth.panel === 'client_admin') return next();
    try {
      const result = await req.tenantPool.query(
        `SELECT 1 FROM client_user_navigation_permissions
         WHERE user_id = $1 AND menu_key = $2 AND submenu_key = ANY($3::text[]) AND action_code = ANY($4::text[]) LIMIT 1`,
        [req.auth.userId, menuKey, allowedSubmenus, allowedActions]
      );
      if (result.rowCount) return next();
      return res.status(403).json({ success: false, error: { code: 'MENU_ACCESS_DENIED', message: `Missing access for ${submenuKey}` } });
    } catch (error) { next(error); }
  };
}

module.exports = {
  requirePermission,
  requireLeadsPermission,
  requirePlatformRoutePermission,
  requirePlatformNavigationPermission,
  requireTenantNavigationPermission,
  visibleOwnerSql,
};
