/**
 * backend/src/modules/platform/sla/sla.routes.js
 *
 * Express routes for platform dynamic SLA policies.
 */

const express = require('express');
const slaController = require('./sla.controller');
const { updateSlaPolicySchema } = require('./sla.validation');
const { validate } = require('../platform.validation');

const router = express.Router();

// GET /api/platform/sla/policies - List all SLA policies
router.get('/policies', slaController.listPolicies);

// POST /api/platform/sla/policies/reset-defaults - Reset to default enterprise SLA values
router.post('/policies/reset-defaults', slaController.resetDefaults);

// GET /api/platform/sla/policies/:priority - Get policy for specific priority
router.get('/policies/:priority', slaController.getPolicy);

// PUT /api/platform/sla/policies/:priority - Update policy timings dynamically
router.put(
  '/policies/:priority',
  validate(updateSlaPolicySchema),
  slaController.updatePolicy
);

module.exports = router;
