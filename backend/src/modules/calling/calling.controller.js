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
const addAccount = handle(async (req, res) => created(res, await callingService.addAccount(req.params.tenantId, req.body)));
const updateAccount = handle(async (req, res) =>
  ok(res, await callingService.updateAccount(req.params.tenantId, req.params.accountId, req.body)));
const deleteAccount = handle(async (req, res) => ok(res, await callingService.deleteAccount(req.params.tenantId, req.params.accountId)));
const setDefaultAccount = handle(async (req, res) =>
  ok(res, await callingService.setDefaultAccount(req.params.tenantId, req.params.accountId)));
const revealAccountSecrets = handle(async (req, res) =>
  ok(res, await callingService.getAccountSecrets(req.params.tenantId, req.params.accountId)));

const addLine = handle(async (req, res) => created(res, await callingService.addLine(req.params.tenantId, req.body)));
const updateLine = handle(async (req, res) =>
  ok(res, await callingService.updateLine(req.params.tenantId, req.params.lineId, req.body)));
const removeLine = handle(async (req, res) => ok(res, await callingService.removeLine(req.params.tenantId, req.params.lineId)));
const setDefaultLine = handle(async (req, res) =>
  ok(res, await callingService.setDefaultLine(req.params.tenantId, req.params.lineId)));

// Super Admin: Tenant Users & Softphone Accounts
const listTenantUsers = handle(async (req, res) =>
  ok(res, await callingService.listTenantUsersWithSoftphone(req.params.tenantId)));
const getUserSoftphone = handle(async (req, res) =>
  ok(res, await callingService.getUserSoftphoneAccounts(req.params.tenantId, req.params.userId)));
const saveUserSoftphone = handle(async (req, res) =>
  ok(res, await callingService.saveUserSoftphoneAccounts(req.params.tenantId, req.params.userId, req.body)));
const connectUserLine = handle(async (req, res) =>
  ok(res, await callingService.startConnectForUser(req.params.tenantId, req.params.userId, req.params.lineId, req.get('origin'))));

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
const getAgentStatus = handle(async (req, res) => ok(res, await callingService.getAgentStatus(tenantId(req), userId(req), req.body, req.tenantPool)));
const setReady = handle(async (req, res) => ok(res, await callingService.setReady(tenantId(req), userId(req), req.body)));
const setAvailability = handle(async (req, res) => ok(res, await callingService.setAvailability(tenantId(req), userId(req), req.body)));

const dial = handle(async (req, res) => created(res, await callingService.dial(tenantId(req), req.tenantPool, userId(req), req.body)));
const hold = handle(async (req, res) => ok(res, await callingService.hold(tenantId(req), req.tenantPool, userId(req), req.body)));
const resume = handle(async (req, res) => ok(res, await callingService.resume(tenantId(req), req.tenantPool, userId(req), req.body)));
const keypad = handle(async (req, res) => ok(res, await callingService.keypad(tenantId(req), userId(req), req.body)));
const hangUp = handle(async (req, res) => ok(res, await callingService.hangUp(tenantId(req), userId(req), req.body)));
const getCallTimeline = handle(async (req, res) =>
  ok(res, await callingService.getCallTimeline(req.tenantPool, req.params.callId)));
const updateCallResult = handle(async (req, res) =>
  ok(res, await callingService.updateCallResult(req.tenantPool, userId(req), req.params.callId, req.body, tenantId(req))));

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
  ok(res, await callingService.listTransferMembers(tenantId(req), req.tenantPool, userId(req), req.body)));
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

// Call Logs
const getCallLogs = handle(async (req, res) =>
  ok(res, await callingService.getCallLogs(tenantId(req), req.tenantPool, {
    ...req.query,
    recordScope: req.auth?.panel === 'client_admin' ? 'all' : (req.permission?.scope || 'own'),
    scopeUserId: req.auth?.userId,
  })));

const getCallLogsFilterOptions = handle(async (req, res) =>
  ok(res, await callingService.getCallLogsFilterOptions(tenantId(req), req.tenantPool, {
    recordScope: req.auth?.panel === 'client_admin' ? 'all' : (req.permission?.scope || 'own'),
    scopeUserId: req.auth?.userId,
  })));

const bulkDownloadRecordings = handle(async (req, res) =>
  ok(res, await callingService.bulkDownloadRecordings(tenantId(req), req.tenantPool, {
    ...req.body,
    recordScope: req.auth?.panel === 'client_admin' ? 'all' : (req.permission?.scope || 'own'),
    scopeUserId: req.auth?.userId,
  })));

// ── Public: TCN sign-in callback & webhooks ──────────────────────────────────

const connectCallback = handle(async (req, res) => {
  const targetUrl = await callingService.finishConnect(req.query);
  const isSuccess = !req.query.error && typeof targetUrl === 'string' && targetUrl.includes('calling=connected');
  const message = isSuccess
    ? 'TCN phone line connected successfully!'
    : (req.query.error_description || req.query.error || 'Connection could not be completed.');

  res.send(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${isSuccess ? 'TCN Connected' : 'Connection Error'}</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; }
          .card { background: #fff; padding: 32px; border-radius: 12px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); text-align: center; max-width: 400px; width: 90%; }
          .icon { width: 50px; height: 50px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 24px; margin: 0 auto 14px; }
          .icon.ok { background: #dcfce7; color: #16a34a; }
          .icon.err { background: #fee2e2; color: #dc2626; }
          h2 { margin: 0 0 8px; font-size: 18px; }
          p { margin: 0; font-size: 13.5px; color: #64748b; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="icon ${isSuccess ? 'ok' : 'err'}">${isSuccess ? '✓' : '✕'}</div>
          <h2>${isSuccess ? 'Connected to TCN!' : 'Connection Failed'}</h2>
          <p>${message}</p>
        </div>
        <script>
          if (window.opener) {
            try {
              window.opener.postMessage({ type: 'TCN_CONNECTED', success: ${isSuccess} }, '*');
            } catch(e) {}
            setTimeout(() => window.close(), 1200);
          } else {
            setTimeout(() => { window.location.href = ${JSON.stringify(targetUrl)}; }, 1500);
          }
        </script>
      </body>
    </html>
  `);
});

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
  addAccount,
  updateAccount,
  deleteAccount,
  setDefaultAccount,
  revealAccountSecrets,
  addLine,
  updateLine,
  removeLine,
  setDefaultLine,
  listTenantUsers,
  getUserSoftphone,
  saveUserSoftphone,
  connectUserLine,
  getStatus,
  activate,
  deactivate,
  listTeam,
  startConnect,
  disconnect,
  goOnline,
  goOffline,
  getAgentStatus,
  getCallTimeline,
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
  getCallLogs,
  getCallLogsFilterOptions,
  bulkDownloadRecordings,
  connectCallback,
  callResultWebhook,
  routeWebhook,
};
