const setupRouter = require('./smsSetup.routes');
const workspaceRouter = require('./sms.routes');
const smsService = require('./sms.service');
const { startSmsWorker, stopSmsWorker } = require('./sms.worker');
const { SMS_MENU_KEY, SMS_SUBMENU_KEY } = require('./sms.utils');

/** True for the Communication -> SMS entry of the tenant navigation catalog. */
const isSmsAccessItem = (menuKey, submenuKey) => menuKey === SMS_MENU_KEY && submenuKey === SMS_SUBMENU_KEY;
const isSmsEnabled = (tenantId) => smsService.isEntitled(tenantId);

module.exports = {
  setupRouter,
  workspaceRouter,
  smsService,
  startSmsWorker,
  stopSmsWorker,
  isSmsAccessItem,
  isSmsEnabled,
};
