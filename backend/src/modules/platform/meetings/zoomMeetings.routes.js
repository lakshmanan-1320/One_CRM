const express = require('express');
const zoomMeetings = require('./zoomMeetings.service');
const { auth } = require('../../../common/middlewares/auth');
const masterDb = require('../../../infrastructure/masterDb');

const router = express.Router();
const requireSuperAdmin = (req, res, next) => {
  if (req.auth?.type !== 'platform' || req.auth.user?.role !== 'super_admin') {
    return res.status(403).json({ success: false, error: { code: 'SUPER_ADMIN_REQUIRED', message: 'Super Admin access is required.' } });
  }
  return next();
};

function sendError(res, error) {
  const status = error.status || 500;
  return res.status(status).json({
    success: false,
    error: { code: error.code || 'ZOOM_INTEGRATION_ERROR', message: error.message || 'Zoom integration request failed.' },
  });
}

async function getTenantFrontendUrl(tenantId) {
  const configuredFrontend = process.env.FRONTEND_APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173';
  const frontendUrl = new URL(configuredFrontend);
  const { rows } = await masterDb.query(
    `SELECT domain FROM tenant_domains
     WHERE tenant_id = $1 AND domain_status = 'active'
     ORDER BY is_primary DESC, created_at ASC
     LIMIT 1`,
    [tenantId]
  );

  if (!rows[0]?.domain) return configuredFrontend.replace(/\/$/, '');
  frontendUrl.hostname = rows[0].domain;
  return frontendUrl.toString().replace(/\/$/, '');
}

router.get('/callback', async (req, res) => {
  const platformFrontendUrl = (process.env.FRONTEND_APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  try {
    const result = await zoomMeetings.finishAuthorization({ state: req.query.state, code: req.query.code, zoomError: req.query.error });
    const frontendUrl = result.tenantId ? await getTenantFrontendUrl(result.tenantId) : platformFrontendUrl;
    const target = new URL(result.tenantId ? '/module/settings/integrations' : '/platform/meetings', frontendUrl);
    target.searchParams.set('zoom', result.connected ? 'connected' : 'error');
    if (result.error) target.searchParams.set('message', result.error);
    return res.redirect(target.toString());
  } catch (error) {
    const tenantId = error.tenantId || null;
    const isTenantFlow = error.tenantIntegration || tenantId || String(req.query.state || '').startsWith('tenant_');
    let frontendUrl = platformFrontendUrl;
    if (tenantId) {
      try { frontendUrl = await getTenantFrontendUrl(tenantId); } catch { /* Fall back to configured frontend URL. */ }
    }
    const target = new URL(isTenantFlow ? '/module/settings/integrations' : '/platform/meetings', frontendUrl);
    target.searchParams.set('zoom', 'error');
    target.searchParams.set('message', error.message || 'Unable to connect Zoom.');
    return res.redirect(target.toString());
  }
});

router.use(auth, requireSuperAdmin);

router.get('/callback-url', (req, res) => {
  return res.json({ success: true, data: {
    redirectUri: zoomMeetings.getRedirectUri(req),
    registeredRedirectUri: zoomMeetings.getRegisteredRedirectUri(req),
  } });
});

router.get('/status', async (req, res) => {
  try { return res.json({ success: true, data: await zoomMeetings.getStatus(req.auth.platformUserId, req) }); }
  catch (error) { return sendError(res, error); }
});

router.get('/tenant-scope-issues', async (_req, res) => {
  try { return res.json({ success: true, data: await zoomMeetings.getTenantScopeIssues() }); }
  catch (error) { return sendError(res, error); }
});

router.put('/config', async (req, res) => {
  try {
    const data = await zoomMeetings.saveConfig({
      localPublicClientId: req.body.localPublicClientId,
      productionClientId: req.body.productionClientId,
      productionClientSecret: req.body.productionClientSecret,
    }, req.auth.platformUserId, req);
    return res.json({ success: true, data });
  } catch (error) { return sendError(res, error); }
});

router.post('/connect', async (req, res) => {
  try { return res.json({ success: true, data: { authorizationUrl: await zoomMeetings.startAuthorization(req.auth.platformUserId) } }); }
  catch (error) { return sendError(res, error); }
});

router.get('/meetings', async (req, res) => {
  try { return res.json({ success: true, data: await zoomMeetings.listMeetings(req.auth.platformUserId) }); }
  catch (error) { return sendError(res, error); }
});

router.post('/meetings', async (req, res) => {
  try { return res.status(201).json({ success: true, data: await zoomMeetings.createMeeting(req.auth.platformUserId, req.body) }); }
  catch (error) { return sendError(res, error); }
});

router.delete('/connection', async (req, res) => {
  try {
    await zoomMeetings.disconnect(req.auth.platformUserId);
    return res.json({ success: true, data: { connected: false } });
  } catch (error) { return sendError(res, error); }
});

module.exports = router;
