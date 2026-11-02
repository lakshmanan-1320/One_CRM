/**
 * src/modules/calling/calling.controller.js
 *
 * HTTP handlers for the three Calling routers in calling.routes.js:
 * Super Admin setup, workspace (Client Admin + callers) and the public TCN sign-in callback.
 */

const callingService = require('./calling.service');
const { asyncHandler: handle, ok, created } = require('../../common/utils/http');

const tenantId = (req) => req.auth.tenantId;
const userId = (req) => req.auth.userId;

// ── Super Admin setup ────────────────────────────────────────────────────────

const listTenants = handle(async (req, res) => ok(res, await callingService.listTenants()));
const getTenantSetup = handle(async (req, res) => ok(res, await callingService.getTenantSetup(req.params.tenantId)));
const saveConfig = handle(async (req, res) =>
  ok(res, await callingService.saveConfig(req.params.tenantId, req.body, req.auth.platformUserId)));
const setPaused = handle(async (req, res) => ok(res, await callingService.setPaused(req.params.tenantId, req.body.paused)));
const removeConfig = handle(async (req, res) => ok(res, await callingService.removeConfig(req.params.tenantId)));
const addLine = handle(async (req, res) => created(res, await callingService.addLine(req.params.tenantId, req.body)));
const updateLine = handle(async (req, res) =>
  ok(res, await callingService.updateLine(req.params.tenantId, req.params.lineId, req.body)));
const removeLine = handle(async (req, res) => ok(res, await callingService.removeLine(req.params.tenantId, req.params.lineId)));

// ── Workspace ────────────────────────────────────────────────────────────────

const getStatus = handle(async (req, res) =>
  ok(res, await callingService.getStatus(tenantId(req), { pool: req.tenantPool, auth: req.auth })));
const activate = handle(async (req, res) => ok(res, await callingService.activate(tenantId(req), userId(req))));
const deactivate = handle(async (req, res) => ok(res, await callingService.deactivate(tenantId(req))));
const listTeam = handle(async (req, res) => ok(res, await callingService.listTeam(tenantId(req), req.tenantPool)));

const startConnect = handle(async (req, res) =>
  ok(res, await callingService.startConnect(tenantId(req), req.auth, req.params.lineId, req.get('origin'))));
const disconnect = handle(async (req, res) =>
  ok(res, await callingService.disconnect(tenantId(req), userId(req), req.params.lineId)));

const goOnline = handle(async (req, res) => ok(res, await callingService.goOnline(tenantId(req), userId(req), req.body.lineId)));
const goOffline = handle(async (req, res) => ok(res, await callingService.goOffline(tenantId(req), userId(req))));
const getAgentStatus = handle(async (req, res) => ok(res, await callingService.getAgentStatus(tenantId(req), userId(req), req.body)));
const setReady = handle(async (req, res) => ok(res, await callingService.setReady(tenantId(req), userId(req), req.body)));
const setAvailability = handle(async (req, res) => ok(res, await callingService.setAvailability(tenantId(req), userId(req), req.body)));

const dial = handle(async (req, res) => created(res, await callingService.dial(tenantId(req), req.tenantPool, userId(req), req.body)));
const hold = handle(async (req, res) => ok(res, await callingService.hold(tenantId(req), userId(req), req.body)));
const resume = handle(async (req, res) => ok(res, await callingService.resume(tenantId(req), userId(req), req.body)));
const keypad = handle(async (req, res) => ok(res, await callingService.keypad(tenantId(req), userId(req), req.body)));
const hangUp = handle(async (req, res) => ok(res, await callingService.hangUp(tenantId(req), userId(req), req.body)));
const updateCallResult = handle(async (req, res) =>
  ok(res, await callingService.updateCallResult(req.tenantPool, userId(req), req.params.callId, req.body)));

const saveDialerSettings = handle(async (req, res) =>
  ok(res, await callingService.saveDialerSettings(req.params.tenantId, req.body)));

const setMyExtension = handle(async (req, res) =>
  ok(res, await callingService.setMyExtension(tenantId(req), userId(req), req.params.lineId, req.body.extension)));

// Incoming & auto dialer calls
const registerIncoming = handle(async (req, res) =>
  created(res, await callingService.registerIncoming(tenantId(req), req.tenantPool, userId(req), req.body)));
const acceptIncoming = handle(async (req, res) =>
  ok(res, await callingService.acceptIncoming(tenantId(req), req.tenantPool, userId(req), req.body)));
const declineIncoming = handle(async (req, res) =>
  ok(res, await callingService.declineIncoming(tenantId(req), req.tenantPool, userId(req), req.body)));
const lookupCaller = handle(async (req, res) =>
  ok(res, await callingService.lookupCaller(tenantId(req), req.tenantPool, userId(req), req.body)));

// Recordings
const streamRecording = handle(async (req, res) => {
  const { filePath, contentType } = await callingService.getRecordingFile(req.tenantPool, req.params.callId);
  res.type(contentType);
  return res.sendFile(filePath);
});

// Transfer & conference
const listTransferTargets = handle(async (req, res) =>
  ok(res, await callingService.listTransferTargets(tenantId(req), req.tenantPool, userId(req))));
const startTransfer = handle(async (req, res) =>
  created(res, await callingService.startCallTransfer(tenantId(req), req.tenantPool, userId(req), req.body)));
const getOpenTransfer = handle(async (req, res) => ok(res, await callingService.getOpenTransfer(req.tenantPool, userId(req))));
const listTransferMembers = handle(async (req, res) =>
  ok(res, await callingService.listTransferMembers(tenantId(req), userId(req), req.body)));
const completeTransfer = handle(async (req, res) =>
  ok(res, await callingService.completeTransfer(tenantId(req), req.tenantPool, userId(req))));
const cancelTransfer = handle(async (req, res) =>
  ok(res, await callingService.cancelCallTransfer(tenantId(req), req.tenantPool, userId(req))));
const muteTransferMember = handle(async (req, res) =>
  ok(res, await callingService.setTransferMemberMuted(tenantId(req), userId(req), req.body)));
const startConference = handle(async (req, res) =>
  ok(res, await callingService.startConference(tenantId(req), req.tenantPool, userId(req))));
const forgetTransfer = handle(async (req, res) => ok(res, await callingService.forgetTransfer(req.tenantPool, userId(req))));

// Auto dialer
const pushToDialer = handle(async (req, res) =>
  created(res, await callingService.pushToDialer(tenantId(req), req.tenantPool, userId(req), req.body)));

// ── Public: TCN sign-in callback & webhooks ──────────────────────────────────

const connectCallback = handle(async (req, res) => res.redirect(await callingService.finishConnect(req.query)));

/** TCN retries on errors, so only a bad secret gets a non-200 answer. */
const callResultWebhook = handle(async (req, res) => {
  try {
    return res.json(await callingService.handleCallResult(req));
  } catch (err) {
    if (err.status === 401) return res.status(401).json({ ok: false, error: err.message });
    console.error('[calling] Call result webhook failed:', err.message);
    return res.json({ ok: false });
  }
});

const routeWebhook = handle(async (req, res) => {
  try {
    return res.json(await callingService.routeCallback(req));
  } catch (err) {
    if (err.status === 401) return res.status(401).json({ found: false, error: err.message });
    console.error('[calling] Routing webhook failed:', err.message);
    return res.json({ found: false });
  }
});

module.exports = {
  listTenants,
  getTenantSetup,
  saveConfig,
  setPaused,
  removeConfig,
  addLine,
  updateLine,
  removeLine,
  getStatus,
  activate,
  deactivate,
  listTeam,
  startConnect,
  disconnect,
  goOnline,
  goOffline,
  getAgentStatus,
  setReady,
  setAvailability,
  dial,
  hold,
  resume,
  keypad,
  hangUp,
  updateCallResult,
  saveDialerSettings,
  setMyExtension,
  registerIncoming,
  acceptIncoming,
  declineIncoming,
  lookupCaller,
  streamRecording,
  listTransferTargets,
  startTransfer,
  getOpenTransfer,
  listTransferMembers,
  completeTransfer,
  cancelTransfer,
  muteTransferMember,
  startConference,
  forgetTransfer,
  pushToDialer,
  connectCallback,
  callResultWebhook,
  routeWebhook,
};
