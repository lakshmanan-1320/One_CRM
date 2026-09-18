const { verify } = require('../utils/jwt');
const { tenantQuery } = require('../../../config/db');

async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: { code: 'AUTH_REQUIRED', message: 'Bearer token required' }
      });
    }

    const payload = verify(header.slice(7));
    if (!payload.sub || !payload.type) {
      throw new Error('Invalid token');
    }

    if (payload.type === 'platform') {
      const r = await tenantQuery(
        { isPlatform: true, userId: payload.sub },
        `SELECT id, name, email, status FROM crm.platform_users WHERE id = $1`,
        [payload.sub]
      );
      if (!r.rowCount || r.rows[0].status !== 'active') {
        return res.status(401).json({
          success: false,
          error: { code: 'ACCOUNT_INACTIVE', message: 'Account is inactive' }
        });
      }
      req.auth = {
        userId: payload.sub,
        type: 'platform',
        panel: 'super_admin',
        tenantId: null,
        roleId: null,
        user: r.rows[0]
      };
      return next();
    }

    const r = await tenantQuery(
      { tenantId: payload.tenantId, userId: payload.sub },
      `SELECT u.id, u.tenant_id, u.role_id, u.name, u.email, u.mobile, u.status, u.two_factor_enabled, u.last_login_at,
              r.name AS role_name, r.code AS role_code, r.hierarchy_level, r.is_client_admin
       FROM crm.users u
       JOIN crm.roles r ON r.id = u.role_id AND r.tenant_id = u.tenant_id
       WHERE u.id = $1 AND u.tenant_id = $2`,
      [payload.sub, payload.tenantId]
    );

    if (!r.rowCount || r.rows[0].status !== 'active') {
      return res.status(401).json({
        success: false,
        error: { code: 'ACCOUNT_INACTIVE', message: 'Account is inactive' }
      });
    }

    const u = r.rows[0];
    const panel = u.is_client_admin ? 'client_admin' : (u.role_code === 'employee' ? 'employee' : 'manager');

    req.auth = {
      userId: u.id,
      type: 'tenant',
      panel,
      tenantId: u.tenant_id,
      roleId: u.role_id,
      roleCode: u.role_code,
      hierarchyLevel: u.hierarchy_level,
      user: u
    };

    next();
  } catch (e) {
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_TOKEN', message: 'Invalid or expired token' }
    });
  }
}

function requirePanel(...panels) {
  return (req, res, next) => {
    if (panels.includes(req.auth?.panel)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      error: { code: 'PANEL_FORBIDDEN', message: 'This panel is not available for your role' }
    });
  };
}

module.exports = { auth, requirePanel };
