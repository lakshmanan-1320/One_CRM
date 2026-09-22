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
      const r = await pool.query(
        `SELECT rp.scope FROM role_permissions rp
         JOIN permissions p ON p.permission_id = rp.permission_id
         WHERE rp.role_id = $1 AND p.permission_code = $2 LIMIT 1`,
        [req.auth.roleId, permissionCode]
      );
      if (!r.rowCount) {
        return res.status(403).json({
          success: false,
          error: { code: 'PERMISSION_DENIED', message: `Missing permission: ${permissionCode}` }
        });
      }
      req.permission = { code: permissionCode, scope: r.rows[0].scope };
      next();
    } catch (e) {
      next(e);
    }
  };
}

function visibleOwnerSql(req, column = 'owner_user_id', params = [], startIndex = params.length + 1) {
  const scope = req.auth?.type === 'platform'
    ? 'all'
    : (req.permission?.scope || (req.auth?.panel === 'client_admin' ? 'all' : req.auth?.panel === 'manager' ? 'team' : 'own'));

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

module.exports = { requirePermission, visibleOwnerSql };

