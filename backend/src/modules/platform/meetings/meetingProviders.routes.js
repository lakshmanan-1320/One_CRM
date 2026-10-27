const express = require('express');
const crypto = require('crypto');
const { auth } = require('../../../common/middlewares/auth');
const providers = require('./meetingProviders.service');

const router = express.Router();
const requireSuperAdmin = (req, res, next) => req.auth?.type === 'platform' && req.auth.user?.role === 'super_admin'
  ? next() : res.status(403).json({ success: false, error: { code: 'SUPER_ADMIN_REQUIRED', message: 'Super Admin access is required.' } });
const sendError = (res, error) => res.status(error.status || 500).json({ success: false, error: { code: error.code || 'MEETING_PROVIDER_ERROR', message: error.message || 'Meeting provider request failed.' } });

router.get('/:provider/callback', async (req, res) => {
  const providerByPath = { 'google-meet': 'google_meet', 'zoho-meeting': 'zoho_meeting', outlook: 'microsoft_teams' };
  const provider = providerByPath[req.params.provider];
  const frontend = (process.env.FRONTEND_APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  let tenantId = null;
  let returnOrigin = null;
  try {
    if (provider && req.query.state) {
      const stateHash = crypto.createHash('sha256').update(String(req.query.state)).digest('hex');
      const stateResult = await require('../../../infrastructure/masterDb').query('SELECT tenant_id, return_origin FROM public.meeting_provider_oauth_states WHERE provider=$1 AND state_hash=$2', [provider, stateHash]);
      tenantId = stateResult.rows[0]?.tenant_id || null;
      returnOrigin = stateResult.rows[0]?.return_origin || null;
    }
    const result = await providers.finishAuthorization({ provider, state: req.query.state, code: req.query.code,
      oauthError: req.query.error, accountsServer: req.query['accounts-server'] });
    tenantId = result.tenantId || tenantId;
    returnOrigin = result.returnOrigin || returnOrigin;
    if (tenantId && provider) await providers.clearIntegrationIssue(provider, tenantId);
    const base = new URL(returnOrigin || frontend);
    if (tenantId && !returnOrigin) {
      const { rows } = await require('../../../infrastructure/masterDb').query(`SELECT domain FROM tenant_domains WHERE tenant_id=$1 AND domain_status='active' ORDER BY is_primary DESC,created_at ASC LIMIT 1`, [tenantId]);
      if (rows[0]?.domain) base.hostname = rows[0].domain;
    }
    base.pathname = tenantId ? '/module/settings/integrations' : '/platform/meetings';
    base.searchParams.set(provider === 'google_meet' ? 'google_meet' : provider === 'zoho_meeting' ? 'zoho_meeting' : 'outlook', result.connected ? 'connected' : 'error');
    if (result.error) base.searchParams.set('message', result.error);
    return res.redirect(base.toString());
  } catch (error) {
    if (tenantId && provider) {
      try { await providers.recordIntegrationIssue(provider, tenantId, error); } catch (recordError) { console.error('[meetings] Could not save provider connection issue:', recordError.message); }
    }
    const target = new URL(tenantId ? '/module/settings/integrations' : '/platform/meetings', returnOrigin || frontend);
    if (tenantId && !returnOrigin) {
      try {
        const { rows } = await require('../../../infrastructure/masterDb').query(`SELECT domain FROM tenant_domains WHERE tenant_id=$1 AND domain_status='active' ORDER BY is_primary DESC,created_at ASC LIMIT 1`, [tenantId]);
        if (rows[0]?.domain) target.hostname = rows[0].domain;
      } catch { /* Use the configured frontend host when tenant domain lookup fails. */ }
    }
    target.searchParams.set(provider || 'meeting_provider', 'error'); target.searchParams.set('message', tenantId ? 'This account could not be connected. Please try again later.' : (error.message || 'Unable to connect meeting provider.'));
    return res.redirect(target.toString());
  }
});

// The redirect URI is non-secret setup information. Expose it independently
// from authenticated provider status so the setup page can always display it.
router.get('/:provider/callback-url', (req, res) => {
  try {
    return res.json({ success: true, data: { redirectUri: providers.callbackUri(req.params.provider) } });
  } catch (error) {
    return sendError(res, error);
  }
});

router.use(auth, requireSuperAdmin);
router.get('/:provider/status', async (req, res) => { try { return res.json({ success: true, data: await providers.status(req.params.provider) }); } catch (error) { return sendError(res, error); } });
router.get('/:provider/permission-issues', async (req, res) => { try { return res.json({ success: true, data: await providers.getPermissionIssues(req.params.provider) }); } catch (error) { return sendError(res, error); } });
router.put('/:provider/config', async (req, res) => { try { return res.json({ success: true, data: await providers.saveConfig({ ...req.body, provider: req.params.provider }, req.auth.platformUserId, req) }); } catch (error) { return sendError(res, error); } });

module.exports = router;
