/**
 * src/modules/calling/calling.routes.js
 *
 * Three routers, mounted in three places:
 *   setupRouter      /api/platform/calling                  Super Admin (after platform auth)
 *   workspaceRouter  /api/tenant/integrations/calling       company users (tenant auth already applied;
 *                                                           mounted before the integrations admin-only guard)
 *   publicRouter     /api/integrations/calling              TCN sign-in callback (no login; state-checked)
 *
 * Workspace access:
 *   /status                 every user (the UI needs to know what to show)
 *   turn on/off, team       Client Admin
 *   connect, softphone      Activities -> Calls "create" (User Management; Client Admin always)
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const dialerController = require('./dialer.controller');
const controller = require('./calling.controller');
const { requirePanel } = require('../../common/middlewares/auth');
const { requireFeature } = require('../../common/middlewares/feature.middleware');
const { requireTenantNavigationPermission } = require('../../common/middlewares/permissions');
const v = require('./calling.validation');

// ── Super Admin ──────────────────────────────────────────────────────────────

const setupRouter = express.Router();
setupRouter.use(requirePanel('super_admin'));

setupRouter.get('/tenants', controller.listTenants);
setupRouter.get('/tenants/:tenantId', controller.getTenantSetup);
setupRouter.put('/tenants/:tenantId/config', v.validate(v.saveConfigSchema), controller.saveConfig);
setupRouter.patch('/tenants/:tenantId/config/pause', v.validate(v.pauseSchema), controller.setPaused);
setupRouter.delete('/tenants/:tenantId/config', controller.removeConfig);

// Multi-account management
setupRouter.post('/tenants/:tenantId/accounts', v.validate(v.accountSchema), controller.addAccount);
setupRouter.put('/tenants/:tenantId/accounts/:accountId', v.validate(v.updateAccountSchema), controller.updateAccount);
setupRouter.delete('/tenants/:tenantId/accounts/:accountId', controller.deleteAccount);
setupRouter.post('/tenants/:tenantId/accounts/:accountId/default', controller.setDefaultAccount);
setupRouter.get('/tenants/:tenantId/accounts/:accountId/reveal', controller.revealAccountSecrets);

// Caller lines / profiles
setupRouter.post('/tenants/:tenantId/lines', v.validate(v.lineSchema), controller.addLine);
setupRouter.patch('/tenants/:tenantId/lines/:lineId', v.validate(v.updateLineSchema), controller.updateLine);
setupRouter.delete('/tenants/:tenantId/lines/:lineId', controller.removeLine);
setupRouter.post('/tenants/:tenantId/lines/:lineId/default', controller.setDefaultLine);
setupRouter.put('/tenants/:tenantId/dialer', v.validate(v.dialerSettingsSchema), controller.saveDialerSettings);

// Tenant Users & Softphone Accounts
setupRouter.get('/tenants/:tenantId/users', controller.listTenantUsers);
setupRouter.get('/tenants/:tenantId/users/:userId/softphone', controller.getUserSoftphone);
setupRouter.put('/tenants/:tenantId/users/:userId/softphone', controller.saveUserSoftphone);
setupRouter.post('/tenants/:tenantId/users/:userId/lines/:lineId/connect', controller.connectUserLine);

// ── Workspace ────────────────────────────────────────────────────────────────

const canCall = requireTenantNavigationPermission([
  { menuKey: 'activities', submenuKey: 'calls' },
  { menuKey: 'communication', submenuKey: 'call_logs' },
], 'create');
const canView = requireTenantNavigationPermission([
  { menuKey: 'activities', submenuKey: 'calls' },
  { menuKey: 'communication', submenuKey: 'call_logs' },
], ['view', 'create']);
// Auto dialer: its own menu, Communication -> Auto Dialer.
const canViewDialer = requireTenantNavigationPermission('communication', 'auto_dialer', ['view', 'create']);
const canRunDialer = requireTenantNavigationPermission('communication', 'auto_dialer', 'create');

const workspaceRouter = express.Router();
workspaceRouter.get('/status', controller.getStatus);

workspaceRouter.use(requireFeature('comm_calling'));

workspaceRouter.post('/activate', requirePanel('client_admin'), controller.activate);
workspaceRouter.post('/deactivate', requirePanel('client_admin'), controller.deactivate);
workspaceRouter.get('/team', requirePanel('client_admin'), controller.listTeam);

workspaceRouter.post('/lines/:lineId/connect', canCall, controller.startConnect);
workspaceRouter.delete('/lines/:lineId/connect', canCall, controller.disconnect);

workspaceRouter.post('/online', canCall, v.validate(v.goOnlineSchema), controller.goOnline);
workspaceRouter.post('/offline', canCall, controller.goOffline);
workspaceRouter.post('/agent-status', canCall, v.validate(v.agentStatusSchema), controller.getAgentStatus);
workspaceRouter.post('/ready', canCall, v.validate(v.sessionSchema), controller.setReady);
workspaceRouter.post('/availability', canCall, v.validate(v.availabilitySchema), controller.setAvailability);

workspaceRouter.post('/calls', canCall, v.validate(v.dialSchema), controller.dial);
workspaceRouter.post('/calls/hold', canCall, v.validate(v.holdSchema), controller.hold);
workspaceRouter.post('/calls/resume', canCall, v.validate(v.holdSchema), controller.resume);
workspaceRouter.post('/calls/keypad', canCall, v.validate(v.keypadSchema), controller.keypad);
workspaceRouter.post('/calls/hang-up', canCall, v.validate(v.hangUpSchema), controller.hangUp);
workspaceRouter.patch('/calls/:callId', canCall, v.validate(v.callResultSchema), controller.updateCallResult);
workspaceRouter.get('/calls/:callId/recording', canView, controller.streamRecording);
workspaceRouter.get('/calls/:callId/timeline', canView, controller.getCallTimeline);
workspaceRouter.put('/lines/:lineId/extension', canCall, v.validate(v.extensionSchema), controller.setMyExtension);

// Incoming calls (SIP ring or PBX popup) and auto dialer connects
workspaceRouter.post('/incoming', canCall, v.validate(v.incomingSchema), controller.registerIncoming);
workspaceRouter.post('/incoming/accept', canCall, v.validate(v.incomingActionSchema), controller.acceptIncoming);
workspaceRouter.post('/incoming/decline', canCall, v.validate(v.incomingActionSchema), controller.declineIncoming);
workspaceRouter.post('/incoming/caller', canCall, v.validate(v.incomingActionSchema), controller.lookupCaller);

// Warm transfer & conference
workspaceRouter.get('/transfer/targets', canCall, controller.listTransferTargets);
workspaceRouter.get('/transfer/current', canCall, controller.getOpenTransfer);
workspaceRouter.post('/transfer/start', canCall, v.validate(v.transferStartSchema), controller.startTransfer);
workspaceRouter.post('/transfer/members', canCall, v.validate(v.sessionSchema), controller.listTransferMembers);
workspaceRouter.post('/transfer/mute', canCall, v.validate(v.transferMuteSchema), controller.muteTransferMember);
workspaceRouter.post('/transfer/complete', canCall, controller.completeTransfer);
workspaceRouter.post('/transfer/cancel', canCall, controller.cancelTransfer);
workspaceRouter.post('/transfer/conference', canCall, controller.startConference);
workspaceRouter.post('/transfer/forget', canCall, controller.forgetTransfer);

// Auto dialer
// Leads page shortcut: a new auto dialer campaign with the picked leads.
workspaceRouter.post('/auto-dialer', canRunDialer, v.validate(v.dialerPushSchema), dialerController.addLeadsToNewCampaign);

// Auto dialer campaigns (Communication -> Auto Dialer)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requireUuidParam = (req, res, next, value) => (UUID.test(value)
  ? next()
  : res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Not found.' } }));
workspaceRouter.param('campaignId', requireUuidParam);
workspaceRouter.param('uploadId', requireUuidParam);
workspaceRouter.get('/dialer/setup', canViewDialer, dialerController.getSetup);
workspaceRouter.get('/dialer/campaigns', canViewDialer, dialerController.listCampaigns);
workspaceRouter.post('/dialer/campaigns', canRunDialer, v.validate(v.dialerCampaignSchema), dialerController.createCampaign);
workspaceRouter.get('/dialer/campaigns/:campaignId', canViewDialer, dialerController.getCampaign);
workspaceRouter.post('/dialer/campaigns/:campaignId/archive', canRunDialer, dialerController.archiveCampaign);
workspaceRouter.get('/dialer/campaigns/:campaignId/contacts', canViewDialer,
  v.validateQuery(v.dialerContactsQuerySchema), dialerController.listContacts);
workspaceRouter.get('/dialer/campaigns/:campaignId/export', canViewDialer, dialerController.exportContacts);
workspaceRouter.post('/dialer/campaigns/:campaignId/uploads', canRunDialer, dialerController.readFile, dialerController.readUploadFile);
workspaceRouter.post('/dialer/campaigns/:campaignId/uploads/:uploadId/confirm', canRunDialer,
  v.validate(v.dialerConfirmSchema), dialerController.confirmUpload);
workspaceRouter.post('/dialer/campaigns/:campaignId/leads', canRunDialer, v.validate(v.dialerLeadsSchema), dialerController.addLeads);

// Call Logs (Analytics, 13 Columns, Filters & Bulk Download)
workspaceRouter.get('/logs', canView, controller.getCallLogs);
workspaceRouter.get('/logs/filters', canView, controller.getCallLogsFilterOptions);
workspaceRouter.post('/logs/bulk-download', canView, controller.bulkDownloadRecordings);

// ── Public (TCN) ─────────────────────────────────────────────────────────────

const webhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });

const publicRouter = express.Router();
publicRouter.get('/tcn/callback', controller.connectCallback);
publicRouter.post('/tcn/webhook', webhookLimiter, controller.callResultWebhook);
publicRouter.post('/tcn/route', webhookLimiter, controller.routeWebhook);

module.exports = { setupRouter, workspaceRouter, publicRouter };
