const { tenantQuery } = require('../../../config/db');

function requirePermission(permissionCode) {
  return async (req, res, next) => {
    if (req.auth.type === 'platform') return next();
    try {
      const r = await tenantQuery(req.auth, `
        SELECT rp.scope FROM crm.role_permissions rp
        JOIN crm.permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = $1 AND p.code = $2 LIMIT 1`, [req.auth.roleId, permissionCode]);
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
  const scope = req.auth.type === 'platform'
    ? 'all'
    : (req.permission?.scope || (req.auth.panel === 'client_admin' ? 'all' : req.auth.panel === 'manager' ? 'team' : 'own'));

  if (scope === 'all' || req.auth.type === 'platform') {
    return { clause: 'TRUE', params };
  }

  if (scope === 'team' || scope === 'branch') {
    return {
      clause: `${column} IN (WITH RECURSIVE team AS (SELECT id FROM crm.users WHERE id=$${startIndex} AND tenant_id=$${startIndex + 1} UNION ALL SELECT u.id FROM crm.users u JOIN team t ON u.reports_to_user_id=t.id WHERE u.tenant_id=$${params.length + 2}) SELECT id FROM team)`,
      params: [...params, req.auth.userId, req.auth.tenantId]
    };
  }

  return {
    clause: `${column}=$${startIndex}`,
    params: [...params, req.auth.userId]
  };
}

module.exports = { requirePermission, visibleOwnerSql };
