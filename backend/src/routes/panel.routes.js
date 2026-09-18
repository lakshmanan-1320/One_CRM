const express = require('express');
const { tenantQuery } = require('../config/db');
const { asyncHandler, ok } = require('../utils/http');
const { auth, requirePanel } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { getRoleNavigation } = require('../services/navigation.service');

const router = express.Router();

router.get('/me', auth, asyncHandler(async (req, res) => {
  const navigation = await getRoleNavigation(req.auth);

  if (req.auth.type === 'platform') {
    return ok(res, {
      panel: 'super_admin',
      navigation,
      user: req.auth.user
    });
  }

  const f = await tenantQuery(
    req.auth,
    `SELECT feature_code, enabled, configuration FROM crm.tenant_features WHERE tenant_id=$1 AND enabled=true ORDER BY feature_code`,
    [req.auth.tenantId]
  );

  ok(res, {
    user: {
      id: req.auth.user.id,
      name: req.auth.user.name,
      email: req.auth.user.email,
      mobile: req.auth.user.mobile
    },
    panel: req.auth.panel,
    role: { id: req.auth.roleId, code: req.auth.roleCode, hierarchyLevel: req.auth.hierarchyLevel },
    navigation,
    enabledFeatures: f.rows
  });

}));

router.get('/permissions', auth, asyncHandler(async (req, res) => {
  if (req.auth.type === 'platform') return ok(res, { permissions: ['*'] });
  const r = await tenantQuery(
    req.auth,
    `SELECT p.code, p.module, p.action, rp.scope FROM crm.role_permissions rp JOIN crm.permissions p ON p.id=rp.permission_id WHERE rp.role_id=$1 ORDER BY p.module, p.action`,
    [req.auth.roleId]
  );
  ok(res, r.rows);
}));

module.exports = router;

