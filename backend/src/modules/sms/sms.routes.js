/**
 * src/modules/sms/sms.routes.js
 *
 * Workspace SMS routes, mounted at /api/tenant/integrations/sms (tenant auth
 * already applied). Mounted before the integrations Client Admin guard because
 * access here is per action:
 *   - /status: every user (the UI needs to know what to show)
 *   - turn on/off, test message: Client Admin
 *   - history: Communication -> SMS "view";  sending: "create"
 *     (granted in User Management; the Client Admin always has both)
 */

const express = require('express');
const controller = require('./sms.controller');
const { requirePanel } = require('../../common/middlewares/auth');
const { requireFeature } = require('../../common/middlewares/feature.middleware');
const { requireTenantNavigationPermission } = require('../../common/middlewares/permissions');
const { SMS_MENU_KEY, SMS_SUBMENU_KEY } = require('./sms.utils');
const {
  sendSchema,
  sendBulkSchema,
  sendTestSchema,
  addTemplateSchema,
  updateTemplateSchema,
  validate,
} = require('./sms.validation');

const canView = requireTenantNavigationPermission(SMS_MENU_KEY, SMS_SUBMENU_KEY, ['view', 'create']);
const canSend = requireTenantNavigationPermission(SMS_MENU_KEY, SMS_SUBMENU_KEY, 'create');

const router = express.Router();

router.get('/status', controller.getStatus);

router.use(requireFeature('comm_sms'));

router.post('/activate', requirePanel('client_admin'), controller.activate);
router.post('/deactivate', requirePanel('client_admin'), controller.deactivate);
router.post('/test', requirePanel('client_admin'), validate(sendTestSchema), controller.sendTest);

// Active templates formatted for sending to a lead
router.get('/templates', canSend, controller.listSendableTemplates);

// Tenant Admin template management
router.get('/templates/manage', requirePanel('client_admin'), controller.getTenantSetupForWorkspace);
router.post('/templates', requirePanel('client_admin'), validate(addTemplateSchema), controller.addTemplate);
router.patch('/templates/:templateId', requirePanel('client_admin'), validate(updateTemplateSchema), controller.updateTemplate);
router.delete('/templates/:templateId', requirePanel('client_admin'), controller.removeTemplate);

router.get('/messages', canView, controller.listMessages);
router.post('/messages', canSend, validate(sendSchema), controller.send);
router.post('/messages/bulk', canSend, validate(sendBulkSchema), controller.sendBulk);
router.post('/send-bulk', canSend, validate(sendBulkSchema), controller.sendBulk);

module.exports = router;
