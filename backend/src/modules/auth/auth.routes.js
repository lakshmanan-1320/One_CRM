/**
 * src/modules/auth/auth.routes.js
 *
 * Auth routes:
 *
 *   POST /api/auth/platform/login   Super Admin login (no tenant middleware needed)
 *   POST /api/auth/login            Tenant user login (requires tenant resolution)
 *   POST /api/auth/refresh          Refresh token (any context)
 *   POST /api/auth/register         Provision new tenant (public — no auth required)
 */

const express = require('express');
const authController = require('./auth.controller');
const { loginSchema, refreshSchema, changePasswordSchema, validate } = require('./auth.validation');
const { auth } = require('../../common/middlewares/auth');
const { tenantResolverMiddleware } = require('../../common/middlewares/tenantResolver.middleware');
const { tenantPoolMiddleware } = require('../../common/middlewares/tenantPool.middleware');

const router = express.Router();

// ── Super Admin login — direct to Master DB, no tenant resolution needed ──────
router.post('/platform/login', validate(loginSchema), authController.platformLogin);

// ── Tenant user login — must resolve tenant from Host header first ─────────────
router.post(
  '/login',
  tenantResolverMiddleware,
  tenantPoolMiddleware,
  validate(loginSchema),
  authController.tenantLogin
);

// ── Refresh token ─────────────────────────────────────────────────────────────
router.post('/refresh', validate(refreshSchema), authController.refresh);

router.put('/change-password', auth, validate(changePasswordSchema), authController.changePassword);

module.exports = router;
