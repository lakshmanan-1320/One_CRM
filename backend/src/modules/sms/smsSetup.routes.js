/**
 * src/modules/sms/smsSetup.routes.js
 *
 * Super Admin SMS setup. Mounted at /api/platform/sms after platform auth.
 */

const express = require('express');
const controller = require('./sms.controller');
const { requirePanel } = require('../../common/middlewares/auth');
const {
  saveConfigSchema,
  pauseSchema,
  addTemplateSchema,
  updateTemplateSchema,
  validate,
} = require('./sms.validation');

const router = express.Router();
router.use(requirePanel('super_admin'));

router.get('/options', controller.getOptions);
router.get('/tenants', controller.listTenants);
router.get('/tenants/:tenantId', controller.getTenantSetup);
router.put('/tenants/:tenantId/config', validate(saveConfigSchema), controller.saveConfig);
router.post('/tenants/:tenantId/config/recheck', controller.recheckConfig);
router.patch('/tenants/:tenantId/config/pause', validate(pauseSchema), controller.setPaused);
router.delete('/tenants/:tenantId/config', controller.removeConfig);
router.post('/tenants/:tenantId/templates', validate(addTemplateSchema), controller.addTemplate);
router.patch('/tenants/:tenantId/templates/:templateId', validate(updateTemplateSchema), controller.updateTemplate);
router.delete('/tenants/:tenantId/templates/:templateId', controller.removeTemplate);

module.exports = router;
