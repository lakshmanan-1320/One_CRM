/**
 * backend/src/modules/platform/sla/sla.controller.js
 *
 * Controller handlers for Platform Dynamic SLA policies.
 */

const slaService = require('./sla.service');
const { ok } = require('../../../common/utils/http');

/**
 * GET /api/platform/sla/policies
 * Returns all configured SLA policies.
 */
async function listPolicies(req, res, next) {
  try {
    const policies = await slaService.listPolicies();
    return ok(res, policies);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/platform/sla/policies/:priority
 * Returns a specific policy by priority.
 */
async function getPolicy(req, res, next) {
  try {
    const { priority } = req.params;
    const policy = await slaService.getPolicy(priority);
    return ok(res, policy);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/platform/sla/policies/:priority
 * Updates SLA policy timings for a given priority (Super Admin only).
 */
async function updatePolicy(req, res, next) {
  try {
    const { priority } = req.params;
    const updated = await slaService.updatePolicy(priority, req.body, req.auth);
    return ok(res, updated);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/platform/sla/policies/reset-defaults
 * Resets all SLA policies back to default enterprise values (Super Admin only).
 */
async function resetDefaults(req, res, next) {
  try {
    const policies = await slaService.resetDefaults(req.auth);
    return ok(res, policies);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPolicies,
  getPolicy,
  updatePolicy,
  resetDefaults,
};
