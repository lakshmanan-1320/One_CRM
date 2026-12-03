const express = require('express');
const masterDb = require('../../infrastructure/masterDb');
const zoomMeetings = require('../platform/meetings/zoomMeetings.service');
const meetingProviders = require('../platform/meetings/meetingProviders.service');
const mailProviders = require('../platform/mail/mail.service');
const mailbox = require('../platform/mail/mailbox.service');
const { smsService, workspaceRouter: smsRoutes } = require('../sms');
const whatsapp = require('../platform/whatsapp/whatsapp.service');
const { callingService, workspaceRouter: callingRoutes } = require('../calling');
const { requirePanel } = require('../../common/middlewares/auth');
const { requirePermission, requireTenantNavigationPermission } = require('../../common/middlewares/permissions');

const router = express.Router();
// SMS checks access per action (team members can send), so it is mounted before the admin-only guard.
router.use('/sms', smsRoutes);
router.use('/calling', callingRoutes);

// Meeting pages are role-scoped workspace pages. Keep read-only meeting data
// available to users with Meetings view access; provider configuration and
// connection management below remain Client Admin-only.
router.get('/meetings/providers', requirePermission('meetings.view'), async (req, res) => {
  try {
    const providers = [
      ['comm_meeting_zoom', 'zoom', 'Zoom'],
      ['comm_meeting_google_meet', 'google_meet', 'Google Meet'],
      ['comm_meeting_zoho', 'zoho_meeting', 'Zoho Meeting'],
      ['comm_meeting_teams', 'microsoft_teams', 'Microsoft Teams'],
    ];
    const { rows } = await masterDb.query(
      `SELECT md.code FROM public.module_definitions md
       JOIN public.tenant_features tf ON (tf.module_id = md.id OR tf.feature_code = md.code)
       WHERE tf.tenant_id = $1 AND tf.enabled = true AND md.active = true`, [req.auth.tenantId]
    );
    const enabled = new Set(rows.map((row) => row.code));
    const available = await Promise.all(providers.map(async ([code, key, name]) => {
      if (!enabled.has(code) || !enabled.has('comm_meetings')) return null;
      const status = key === 'zoom'
        ? await zoomMeetings.getTenantStatus(req.auth.tenantId)
        : await meetingProviders.getTenantStatus(key, req.auth.tenantId);
      return { code, key, name, enabled: true, supported: true, ...status };
    }));
    const mailIntegrations = await Promise.all(Object.keys(mailProviders.PROVIDERS).map(async (key) => {
      const code = mailProviders.CODES[key];
      if (!enabled.has('comm_mail') || !enabled.has(code)) return null;
      return { code, key, name: mailProviders.PROVIDERS[key].name, enabled: true, supported: true,
        ...(await mailProviders.tenantStatus(key, req.auth.tenantId)) };
    }));
    return res.json({ success: true, data: [...available.filter(Boolean), ...mailIntegrations.filter(Boolean)] });
  } catch (error) { return sendError(res, error); }
});

router.get('/meetings/assignees', requirePermission('meetings.view'), async (req, res) => {
  try {
    const scope = req.permission?.scope || 'own';
    const { rows } = await req.auth.tenantPool.query(
      `SELECT user_id AS id, user_name AS name, email, role_id
         FROM users
        WHERE user_status IN ('active','invited')
          AND user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids($1,$2) AS visible(user_id))
        ORDER BY user_name`,
      [req.auth.userId, scope]
    );
    return res.json({ success: true, data: rows });
  } catch (error) { return sendError(res, error); }
});

router.get('/meetings/records', requirePermission('meetings.view'), async (req, res) => {
  try {
    const requestedProvider = String(req.query.provider || '').toLowerCase();
    // Zoom is handled by its dedicated service and is intentionally not part
    // of meetingProviders.PROVIDERS; accept it here for the shared record query.
    const provider = requestedProvider === 'zoom'
      ? 'zoom'
      : meetingProviders.normalizeProvider(requestedProvider);
    const scope = req.permission?.scope || 'own';
    const { rows } = await req.auth.tenantPool.query(
      `SELECT meeting.*, meeting.provider_meeting_id AS id,
              lead.name AS lead_name, assignee.user_name AS assigned_to_name
         FROM meeting_records meeting
         LEFT JOIN leads lead ON lead.lead_id=meeting.lead_id
         LEFT JOIN users assignee ON assignee.user_id=meeting.assigned_to
        WHERE meeting.provider_code=$2
          AND meeting.assigned_to IN (SELECT visible.user_id FROM tenant_visible_user_ids($1,$3) AS visible(user_id))
        ORDER BY meeting.start_time DESC LIMIT 500`,
      [req.auth.userId, provider, scope]
    );
    return res.json({ success: true, data: rows });
  } catch (error) { return sendError(res, error); }
});

router.get('/mail/campaign-performance', requirePermission('reports.view'), async (req,res) => {
  try {
    const [emailCampaigns,whatsappCampaigns]=await Promise.all([
      mailbox.listEmailCampaigns(req.auth.tenantPool),
      whatsapp.reportCampaigns(req.auth.tenantId)
    ]);
    const summary={campaigns:emailCampaigns.length+whatsappCampaigns.length,emailSent:emailCampaigns.reduce((sum,item)=>sum+Number(item.sent||0),0),emailOpened:emailCampaigns.reduce((sum,item)=>sum+Number(item.opened||0),0),emailClicks:emailCampaigns.reduce((sum,item)=>sum+Number(item.clicked||0),0),emailBounced:emailCampaigns.reduce((sum,item)=>sum+Number(item.bounced||0),0),emailUnsubscribed:emailCampaigns.reduce((sum,item)=>sum+Number(item.unsubscribed||0),0),whatsappDelivered:whatsappCampaigns.reduce((sum,item)=>sum+Number(item.delivered||0),0),whatsappRead:whatsappCampaigns.reduce((sum,item)=>sum+Number(item.read||0),0),whatsappFailed:whatsappCampaigns.reduce((sum,item)=>sum+Number(item.failed||0),0)};
    return res.json({success:true,data:{summary,emailCampaigns,whatsappCampaigns}});
  } catch(error) { return sendError(res,error); }
});

router.use(requirePanel('client_admin'));

async function ensureProviderEnabled(tenantId, featureCode) {
  const { rows } = await masterDb.query(
    `SELECT md.code
       FROM public.module_definitions md
       JOIN public.tenant_features tf ON tf.module_id = md.id OR tf.feature_code = md.code
      WHERE tf.tenant_id = $1 AND tf.enabled = true AND md.active = true`,
    [tenantId]
  );
  const enabled = new Set(rows.map((row) => row.code));
  const parents = {
    comm_meeting_zoom: ['comm_meetings'],
    comm_meeting_google_meet: ['comm_meetings'],
    comm_meeting_zoho: ['comm_meetings'],
    comm_meeting_teams: ['comm_meetings'],
  };
  if (!enabled.has(featureCode) || (parents[featureCode] || []).some((code) => !enabled.has(code))) {
    const error = new Error('This meeting provider is not enabled for your workspace. Contact your administrator.');
    error.status = 403;
    error.code = 'MEETING_PROVIDER_NOT_ENTITLED';
    throw error;
  }
}

function sendError(res, error) {
  return res.status(error.status || 500).json({ success: false, error: {
    code: error.code || 'INTEGRATION_ERROR', message: error.message || 'Unable to load integrations.',
  } });
}

async function ensureMeetingCalendarNotes(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS meeting_calendar_notes (
    note_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    note_date DATE NOT NULL,
    note_text VARCHAR(280) NOT NULL,
    created_by UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_meeting_calendar_notes_user_date ON meeting_calendar_notes(created_by, note_date)');
}

function validDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

router.get('/meetings/calendar-notes', async (req, res) => {
  try {
    const { start, end } = req.query;
    if (!validDateKey(start) || !validDateKey(end)) return res.status(400).json({ success: false, error: { code: 'INVALID_DATE_RANGE', message: 'Choose a valid calendar date range.' } });
    await ensureMeetingCalendarNotes(req.auth.tenantPool);
    const { rows } = await req.auth.tenantPool.query(
      `SELECT note_id, note_date::text AS note_date, note_text, created_at
         FROM meeting_calendar_notes
        WHERE created_by=$1 AND note_date BETWEEN $2::date AND $3::date
        ORDER BY note_date, created_at`,
      [req.auth.userId, start, end]
    );
    return res.json({ success: true, data: rows });
  } catch (error) { return sendError(res, error); }
});

router.post('/meetings/calendar-notes', async (req, res) => {
  try {
    const { date, note } = req.body || {};
    const noteText = String(note || '').trim();
    if (!validDateKey(date) || !noteText || noteText.length > 280) return res.status(400).json({ success: false, error: { code: 'INVALID_CALENDAR_NOTE', message: 'Enter a note of up to 280 characters and choose a valid date.' } });
    await ensureMeetingCalendarNotes(req.auth.tenantPool);
    const { rows } = await req.auth.tenantPool.query(
      `INSERT INTO meeting_calendar_notes(note_date, note_text, created_by)
       VALUES($1::date, $2, $3)
       RETURNING note_id, note_date::text AS note_date, note_text, created_at`,
      [date, noteText, req.auth.userId]
    );
    return res.status(201).json({ success: true, data: rows[0] });
  } catch (error) { return sendError(res, error); }
});

router.delete('/meetings/calendar-notes/:id', async (req, res) => {
  try {
    await ensureMeetingCalendarNotes(req.auth.tenantPool);
    const result = await req.auth.tenantPool.query(
      'DELETE FROM meeting_calendar_notes WHERE note_id=$1 AND created_by=$2',
      [req.params.id, req.auth.userId]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, error: { code: 'CALENDAR_NOTE_NOT_FOUND', message: 'Calendar note was not found.' } });
    return res.json({ success: true, data: { deleted: true } });
  } catch (error) { return sendError(res, error); }
});

async function sendMeetingReminder(tenantId, pool, lead, meeting, input) {
  const meetingLink = meeting.join_url || meeting.event_url || '';
  if (!lead.email || !meetingLink) {
    return { sent: false, reason: !lead.email ? 'LEAD_EMAIL_MISSING' : 'MEETING_LINK_MISSING',
      message: !lead.email ? 'The meeting was created, but the lead has no email address.' : 'The meeting was created, but the provider returned no meeting link.' };
  }

  const requestedProvider = String(input.reminderMailProvider || '').trim();
  const candidates = requestedProvider
    ? (mailProviders.PROVIDERS[requestedProvider] ? [requestedProvider] : [])
    : Object.keys(mailProviders.PROVIDERS);
  if (!candidates.length) {
    return { sent: false, reason: 'MAIL_PROVIDER_UNAVAILABLE', message: 'Meeting created, but the selected reminder mailbox is unavailable. Select a connected mailbox and try again.' };
  }
  let sender = null;
  for (const provider of candidates) {
    try {
      const status = await mailProviders.tenantStatus(provider, tenantId);
      if (status.connected) { sender = { provider, email: status.accountEmail }; break; }
    } catch { /* Skip mailboxes that are not available to this workspace. */ }
  }
  if (!sender) {
    return { sent: false, reason: 'NO_CONNECTED_MAILBOX',
      message: 'Meeting created, but no connected Gmail, Zoho Mail, or Outlook Mail account is available to send the reminder.' };
  }

  try {
    const timezone = String(input.timezone || 'Asia/Kolkata');
    const startsAt = meetingProviders.zonedStartTime(input.startTime, timezone);
    const when = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(startsAt);
    const subject = `Meeting reminder: ${String(meeting.topic || input.topic || 'Upcoming meeting').trim()}`.slice(0, 250);
    const body = [
      `Hi ${lead.name || 'there'},`,
      '',
      'Just a reminder about our upcoming meeting.',
      '',
      `Meeting: ${String(meeting.topic || input.topic || 'Meeting').trim()}`,
      `Date and time: ${when}`,
      `Duration: ${Number(meeting.duration || input.duration)} minutes`,
      `Meeting link: ${meetingLink}`,
      '',
      'Looking forward to speaking with you.',
    ].join('\n');
    const sent = await mailbox.send(sender.provider, tenantId, pool, { leadId: lead.lead_id, subject, body });
    return { sent: true, provider: sender.provider, from: sent.from, to: sent.to, subject: sent.subject };
  } catch (error) {
    return { sent: false, reason: 'SEND_FAILED', message: error.message || 'Meeting was created, but its reminder email could not be sent.' };
  }
}

router.get('/', async (req, res) => {
  try {
    const providers = [
      ['comm_meeting_zoom', 'zoom', 'Zoom'],
      ['comm_meeting_google_meet', 'google_meet', 'Google Meet'],
      ['comm_meeting_zoho', 'zoho_meeting', 'Zoho Meeting'],
      ['comm_meeting_teams', 'microsoft_teams', 'Microsoft Teams'],
    ];
    const { rows } = await masterDb.query(
      `SELECT md.code FROM public.module_definitions md
       JOIN public.tenant_features tf ON (tf.module_id = md.id OR tf.feature_code = md.code)
       WHERE tf.tenant_id = $1 AND tf.enabled = true AND md.active = true`, [req.auth.tenantId]
    );
    const enabled = new Set(rows.map((row) => row.code));
    const zoomStatus = enabled.has('comm_meeting_zoom') && enabled.has('comm_meetings')
      ? await zoomMeetings.getTenantStatus(req.auth.tenantId)
      : null;
    const genericProviders = await Promise.all(['google_meet', 'zoho_meeting', 'microsoft_teams'].map(async (key) => {
      const code = meetingProviders.PROVIDER_CODES[key];
      if (!enabled.has(code) || !enabled.has('comm_meetings')) return null;
      await meetingProviders.assertEntitled(req.auth.tenantId, key);
      return { code, key, name: meetingProviders.PROVIDERS[key].name, enabled: true, supported: true,
        ...(await meetingProviders.getTenantStatus(key, req.auth.tenantId)) };
    }));
    const mailIntegrations = await Promise.all(Object.keys(mailProviders.PROVIDERS).map(async (key) => {
      const code = mailProviders.CODES[key];
      if (!enabled.has('comm_mail') || !enabled.has(code)) return null;
      return { code, key, name: mailProviders.PROVIDERS[key].name, enabled: true, supported: true,
        ...(await mailProviders.tenantStatus(key, req.auth.tenantId)) };
    }));
    const smsIntegration = await smsService.getIntegrationCard(req.auth.tenantId);
    const whatsappEnabled = enabled.has('comm_whatsapp');
    const whatsappIntegration = whatsappEnabled ? [{ code: 'comm_whatsapp', key: 'whatsapp', name: 'WhatsApp', enabled: true, supported: true, ...(await whatsapp.connection(req.auth.tenantId)) }] : [];
    const callingIntegration = await callingService.getIntegrationCard(req.auth.tenantId);
    return res.json({ success: true, data: providers
      .filter(([code]) => enabled.has(code) && enabled.has('comm_meetings'))
      .map(([code, key, name]) => ({
        code, key, name, enabled: true,
        supported: true,
        ...(key === 'zoom' ? zoomStatus : { connected: false }),
      })).map((provider) => provider.key === 'zoom' ? provider : null).filter(Boolean).concat(genericProviders.filter(Boolean), mailIntegrations.filter(Boolean), smsIntegration ? [smsIntegration] : [], whatsappIntegration, callingIntegration ? [callingIntegration] : []) });
  } catch (error) { return sendError(res, error); }
});

router.post('/whatsapp/connect', requirePanel('client_admin'), async (req,res) => { try { return res.json({success:true,data:await whatsapp.connect(req.auth.tenantId,req.body)}); } catch(error) { return sendError(res,error); } });
router.get('/whatsapp/connection', async (req,res) => { try { return res.json({success:true,data:await whatsapp.connection(req.auth.tenantId)}); } catch(error) { return sendError(res,error); } });
router.delete('/whatsapp/connection', requirePanel('client_admin'), async (req,res) => { try { return res.json({success:true,data:await whatsapp.disconnect(req.auth.tenantId)}); } catch(error) { return sendError(res,error); } });
router.get('/whatsapp/recipients', async (req, res) => {
  try {
    const data = await whatsapp.leadRecipients(req.auth.tenantId, req.auth.tenantPool);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/whatsapp/templates', async (req, res) => {
  try {
    const data = await whatsapp.listTemplates(req.auth.tenantId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/whatsapp/templates/manage', async (req, res) => {
  try {
    const data = await whatsapp.getMetaTemplates(req.auth.tenantId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
});
router.post('/whatsapp/templates/manage', requirePanel('client_admin'), async (req,res) => { try { return res.status(201).json({success:true,data:await whatsapp.createManagedTemplate(req.auth.tenantId,req.body)}); } catch(error) { return sendError(res,error); } });
router.patch('/whatsapp/templates/manage/:id', requirePanel('client_admin'), async (req,res) => { try { return res.json({success:true,data:await whatsapp.updateManagedTemplate(req.auth.tenantId,req.params.id,req.body)}); } catch(error) { return sendError(res,error); } });
router.delete('/whatsapp/templates/manage/:name', requirePanel('client_admin'), async (req,res) => { try { return res.json({success:true,data:await whatsapp.deleteManagedTemplate(req.auth.tenantId,req.params.name)}); } catch(error) { return sendError(res,error); } });
router.get('/whatsapp/inbox', async (req,res) => { try { return res.json({success:true,data:await whatsapp.inbox(req.auth.tenantId)}); } catch(error) { return sendError(res,error); } });
router.post('/whatsapp/send', async (req,res) => { try { return res.status(202).json({success:true,data:await whatsapp.send(req.auth.tenantId,req.body,req.auth.tenantPool)}); } catch(error) { return sendError(res,error); } });
router.post('/whatsapp/send-file', express.raw({ type: 'application/octet-stream', limit: '100mb' }), async (req,res) => { try { return res.status(202).json({success:true,data:await whatsapp.sendDocument(req.auth.tenantId,{leadId:req.query.leadId,filename:req.query.filename,caption:req.query.caption},req.body,req.auth.tenantPool)}); } catch(error) { return sendError(res,error); } });
router.post('/whatsapp/send-template', async (req,res) => { try { return res.status(202).json({success:true,data:await whatsapp.sendTemplate(req.auth.tenantId,req.body,req.auth.tenantPool,req.auth.userId)}); } catch(error) { return sendError(res,error); } });
router.get('/whatsapp/campaigns', async (req,res) => { try { return res.json({success:true,data:await whatsapp.listCampaigns(req.auth.tenantId)}); } catch(error) { return sendError(res,error); } });
router.get('/whatsapp/campaigns/:campaignId', async (req,res) => { try { return res.json({success:true,data:await whatsapp.campaignDetails(req.auth.tenantId,req.params.campaignId)}); } catch(error) { return sendError(res,error); } });
router.post('/whatsapp/campaigns', async (req,res) => { try { return res.status(202).json({success:true,data:await whatsapp.createCampaign(req.auth.tenantId,req.body,req.auth.tenantPool,req.auth.userId)}); } catch(error) { return sendError(res,error); } });



router.post('/mail/:provider/connect', async (req,res) => {
  try { const provider=mailProviders.providerOf(req.params.provider); return res.json({success:true,data:{authorizationUrl:await mailProviders.connect(provider,req.auth.tenantId,req.get('origin'))}}); }
  catch(error){return sendError(res,error);}
});
router.delete('/mail/:provider/connection', async (req,res) => {
  try { const provider=mailProviders.providerOf(req.params.provider); await mailProviders.disconnect(provider,req.auth.tenantId); return res.json({success:true,data:{connected:false}}); }
  catch(error){return sendError(res,error);}
});

router.get('/mail/inbox', async (req,res) => {
  try {
    const provider=req.query.provider&&req.query.provider!=='all'?mailProviders.providerOf(req.query.provider):'all';
    const result=await mailbox.inbox(provider,req.auth.tenantId,req.auth.tenantPool);
    return res.json({success:true,data:result});
  } catch(error) { return sendError(res,error); }
});
router.get('/mail/lead/:leadId', async (req,res) => {
  try { return res.json({success:true,data:await mailbox.leadMail(req.params.leadId,req.auth.tenantId,req.auth.tenantPool)}); }
  catch(error) { return sendError(res,error); }
});
router.get('/mail/campaigns', async (req,res) => {
  try { return res.json({success:true,data:await mailbox.listEmailCampaigns(req.auth.tenantPool)}); }
  catch(error) { return sendError(res,error); }
});
router.get('/mail/suppressions', requirePanel('client_admin'), async (req,res) => {
  try { return res.json({success:true,data:await mailbox.listEmailSuppressions(req.auth.tenantPool)}); }
  catch(error) { return sendError(res,error); }
});
router.post('/mail/suppressions', requirePanel('client_admin'), async (req,res) => {
  try { return res.status(201).json({success:true,data:await mailbox.addEmailSuppression(req.auth.tenantPool,req.body)}); }
  catch(error) { return sendError(res,error); }
});
router.delete('/mail/suppressions/:email', requirePanel('client_admin'), async (req,res) => {
  try { return res.json({success:true,data:await mailbox.removeEmailSuppression(req.auth.tenantPool,req.params.email)}); }
  catch(error) { return sendError(res,error); }
});
router.get('/mail/templates', requireTenantNavigationPermission('settings','master-data','view'), async (req,res) => {
  try { return res.json({success:true,data:await mailbox.listEmailTemplates(req.auth.tenantPool)}); }
  catch(error) { return sendError(res,error); }
});
router.post('/mail/templates', requireTenantNavigationPermission('settings','master-data','create'), async (req,res) => {
  try { return res.status(201).json({success:true,data:await mailbox.createEmailTemplate(req.auth.tenantPool,req.body)}); }
  catch(error) { return sendError(res,error); }
});
router.put('/mail/templates/:templateId', requireTenantNavigationPermission('settings','master-data','edit'), async (req,res) => {
  try { return res.json({success:true,data:await mailbox.updateEmailTemplate(req.auth.tenantPool,req.params.templateId,req.body)}); }
  catch(error) { return sendError(res,error); }
});
router.delete('/mail/templates/:templateId', requireTenantNavigationPermission('settings','master-data','delete'), async (req,res) => {
  try { return res.json({success:true,data:await mailbox.deleteEmailTemplate(req.auth.tenantPool,req.params.templateId)}); }
  catch(error) { return sendError(res,error); }
});
router.post('/mail/:provider/send', async (req,res) => {
  try {
    const provider=mailProviders.providerOf(req.params.provider);
    return res.status(202).json({success:true,data:await mailbox.send(provider,req.auth.tenantId,req.auth.tenantPool,req.body)});
  } catch(error) { return sendError(res,error); }
});
router.post('/mail/:provider/send-bulk', async (req,res) => {
  try {
    const provider=mailProviders.providerOf(req.params.provider);
    return res.status(202).json({success:true,data:await mailbox.sendBulk(provider,req.auth.tenantId,req.auth.tenantPool,req.body)});
  } catch(error) { return sendError(res,error); }
});
router.patch('/mail/:provider/conversations/:threadId/read', async (req,res) => {
  try {
    const provider=mailProviders.providerOf(req.params.provider);
      const result=await mailbox.markRead(provider,req.auth.tenantId,req.auth.tenantPool,req.body.leadId,req.body.threadIds||req.params.threadId);
    return res.json({success:true,data:result});
  } catch(error) { return sendError(res,error); }
});

router.post('/:provider/connect', async (req, res, next) => {
  if (req.params.provider === 'zoom') return next();
  try {
    const provider = meetingProviders.normalizeProvider(req.params.provider);
    await meetingProviders.assertEntitled(req.auth.tenantId, provider);
    return res.json({ success: true, data: { authorizationUrl: await meetingProviders.startAuthorization(provider, req.auth.tenantId, req.auth.userId, req.get('origin')) } });
  } catch (error) { return sendError(res, error); }
});

router.delete('/:provider/connection', async (req, res, next) => {
  if (req.params.provider === 'zoom') return next();
  try {
    const provider = meetingProviders.normalizeProvider(req.params.provider);
    await meetingProviders.assertEntitled(req.auth.tenantId, provider);
    await meetingProviders.disconnectTenant(provider, req.auth.tenantId);
    return res.json({ success: true, data: { connected: false } });
  } catch (error) { return sendError(res, error); }
});

router.get('/:provider/meetings', async (req, res, next) => {
  if (req.params.provider === 'zoom') return next();
  try {
    const provider = meetingProviders.normalizeProvider(req.params.provider);
    await meetingProviders.assertEntitled(req.auth.tenantId, provider);
    const { rows } = await req.auth.tenantPool.query(`SELECT m.*, l.name AS lead_name, u.user_name AS assigned_to_name
      FROM meeting_records m LEFT JOIN leads l ON l.lead_id=m.lead_id
      LEFT JOIN users u ON u.user_id=m.assigned_to WHERE m.provider_code=$1 ORDER BY m.start_time DESC LIMIT 500`, [provider]);
    const data = rows.map((row) => ({ ...row, id: row.provider_meeting_id }));
    return res.json({ success: true, data });
  } catch (error) { return sendError(res, error); }
});

router.post('/:provider/meetings', async (req, res, next) => {
  if (req.params.provider === 'zoom') return next();
  try {
    const provider = meetingProviders.normalizeProvider(req.params.provider);
    await meetingProviders.assertEntitled(req.auth.tenantId, provider);
    const { leadId } = req.body;
    const assignedTo = req.auth.userId;
    if (!leadId || !assignedTo) { const error = new Error('Select a lead and an assignee.'); error.status = 400; throw error; }
    const [leadResult, assigneeResult] = await Promise.all([
      req.auth.tenantPool.query('SELECT lead_id,name,email FROM leads WHERE lead_id=$1', [leadId]),
      req.auth.tenantPool.query("SELECT user_id,user_name FROM users WHERE user_id=$1 AND user_status IN ('active','invited')", [assignedTo]),
    ]);
    if (!leadResult.rowCount) { const error = new Error('Selected lead was not found.'); error.status = 400; throw error; }
    if (!assigneeResult.rowCount) { const error = new Error('Selected assignee was not found.'); error.status = 400; throw error; }
    const meeting = await meetingProviders.createMeeting(provider, req.auth.tenantId, { ...req.body, attendeeEmail: leadResult.rows[0].email });
    const saved = await req.auth.tenantPool.query(`INSERT INTO meeting_records
      (provider_code,provider_meeting_id,lead_id,assigned_to,lead_email,topic,start_time,duration,join_url,agenda)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [provider, String(meeting.id), leadId, assignedTo, leadResult.rows[0].email, meeting.topic, meeting.start_time,
      meeting.duration, meeting.join_url, String(req.body.agenda || '').trim()]);
    const reminderEmail = await sendMeetingReminder(req.auth.tenantId, req.auth.tenantPool, leadResult.rows[0], meeting, req.body);
    return res.status(201).json({ success: true, data: { ...meeting, ...saved.rows[0], id: meeting.id,
      lead_name: leadResult.rows[0].name, assigned_to_name: assigneeResult.rows[0].user_name, reminderEmail } });
  } catch (error) { return sendError(res, error); }
});

router.patch('/:provider/meetings/:id', async (req, res, next) => {
  if (req.params.provider === 'zoom') return next();
  try {
    const provider = meetingProviders.normalizeProvider(req.params.provider);
    await meetingProviders.assertEntitled(req.auth.tenantId, provider);
    const { leadId } = req.body;
    const assignedTo = req.auth.userId;
    if (!leadId || !assignedTo) { const error = new Error('Select a lead and an assignee.'); error.status = 400; throw error; }
    const [existing, leadResult, assigneeResult] = await Promise.all([
      req.auth.tenantPool.query('SELECT meeting_record_id FROM meeting_records WHERE provider_code=$1 AND provider_meeting_id=$2', [provider, String(req.params.id)]),
      req.auth.tenantPool.query('SELECT lead_id,name,email FROM leads WHERE lead_id=$1', [leadId]),
      req.auth.tenantPool.query("SELECT user_id,user_name FROM users WHERE user_id=$1 AND user_status IN ('active','invited')", [assignedTo]),
    ]);
    if (!existing.rowCount) { const error = new Error('CRM meeting record was not found.'); error.status = 404; throw error; }
    if (!leadResult.rowCount) { const error = new Error('Selected lead was not found.'); error.status = 400; throw error; }
    if (!assigneeResult.rowCount) { const error = new Error('Selected assignee was not found.'); error.status = 400; throw error; }
    const meeting = await meetingProviders.updateMeeting(provider, req.auth.tenantId, req.params.id, { ...req.body, attendeeEmail: leadResult.rows[0].email });
    const saved = await req.auth.tenantPool.query(`UPDATE meeting_records SET lead_id=$3,assigned_to=$4,lead_email=$5,topic=$6,start_time=$7,
      duration=$8,join_url=$9,agenda=$10,updated_at=NOW() WHERE provider_code=$1 AND provider_meeting_id=$2 RETURNING *`,
    [provider, String(req.params.id), leadId, assignedTo, leadResult.rows[0].email, meeting.topic, meeting.start_time,
      meeting.duration, meeting.join_url, String(req.body.agenda || '').trim()]);
    return res.json({ success: true, data: { ...meeting, ...saved.rows[0], id: req.params.id,
      lead_name: leadResult.rows[0].name, assigned_to_name: assigneeResult.rows[0].user_name } });
  } catch (error) { return sendError(res, error); }
});

router.post('/zoom/connect', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    return res.json({ success: true, data: { authorizationUrl: await zoomMeetings.startTenantAuthorization(req.auth.tenantId, req.auth.userId) } });
  } catch (error) { return sendError(res, error); }
});

router.delete('/zoom/connection', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    await zoomMeetings.disconnectTenant(req.auth.tenantId);
    return res.json({ success: true, data: { connected: false } });
  } catch (error) { return sendError(res, error); }
});

router.get('/zoom/meetings', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    const { rows } = await req.auth.tenantPool.query(`SELECT m.*, l.name AS lead_name, u.user_name AS assigned_to_name
      FROM meeting_records m LEFT JOIN leads l ON l.lead_id=m.lead_id
      LEFT JOIN users u ON u.user_id=m.assigned_to
      WHERE m.provider_code='zoom' ORDER BY m.start_time DESC LIMIT 500`);
    const data = rows.map((row) => ({ ...row, id: row.provider_meeting_id || row.zoom_meeting_id }));
    return res.json({ success: true, data });
  } catch (error) { return sendError(res, error); }
});

router.post('/zoom/meetings', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    const { leadId } = req.body;
    const assignedTo = req.auth.userId;
    if (!leadId || !assignedTo) {
      const error = new Error('Select a lead and an assignee.'); error.status = 400; throw error;
    }
    const leadResult = await req.auth.tenantPool.query('SELECT lead_id, name, email FROM leads WHERE lead_id=$1', [leadId]);
    const assigneeResult = await req.auth.tenantPool.query('SELECT user_id, user_name FROM users WHERE user_id=$1 AND user_status IN (\'active\', \'invited\')', [assignedTo]);
    if (!leadResult.rowCount) { const error = new Error('Selected lead was not found.'); error.status = 400; throw error; }
    if (!assigneeResult.rowCount) { const error = new Error('Selected assignee was not found.'); error.status = 400; throw error; }
    const meeting = await zoomMeetings.createTenantMeeting(req.auth.tenantId, req.body);
    const saved = await req.auth.tenantPool.query(`INSERT INTO meeting_records
      (zoom_meeting_id, lead_id, assigned_to, lead_email, topic, start_time, duration, join_url, agenda)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [String(meeting.id), leadId, assignedTo, leadResult.rows[0].email, meeting.topic, meeting.start_time, meeting.duration, meeting.join_url, String(req.body.agenda || '').trim()]);
    const reminderEmail = await sendMeetingReminder(req.auth.tenantId, req.auth.tenantPool, leadResult.rows[0], meeting, req.body);
    return res.status(201).json({ success: true, data: { ...meeting, ...saved.rows[0], id: meeting.id,
      lead_name: leadResult.rows[0].name, assigned_to_name: assigneeResult.rows[0].user_name, reminderEmail } });
  } catch (error) { return sendError(res, error); }
});

router.patch('/zoom/meetings/:id', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    const { leadId } = req.body;
    const assignedTo = req.auth.userId;
    if (!leadId || !assignedTo) { const error = new Error('Select a lead and an assignee.'); error.status = 400; throw error; }
    const [existingResult, leadResult, assigneeResult] = await Promise.all([
      req.auth.tenantPool.query('SELECT meeting_record_id FROM meeting_records WHERE zoom_meeting_id=$1', [req.params.id]),
      req.auth.tenantPool.query('SELECT lead_id, name, email FROM leads WHERE lead_id=$1', [leadId]),
      req.auth.tenantPool.query('SELECT user_id, user_name FROM users WHERE user_id=$1 AND user_status IN (\'active\', \'invited\')', [assignedTo]),
    ]);
    if (!existingResult.rowCount) { const error = new Error('CRM meeting record was not found.'); error.status = 404; throw error; }
    if (!leadResult.rowCount) { const error = new Error('Selected lead was not found.'); error.status = 400; throw error; }
    if (!assigneeResult.rowCount) { const error = new Error('Selected assignee was not found.'); error.status = 400; throw error; }
    const meeting = await zoomMeetings.updateTenantMeeting(req.auth.tenantId, req.params.id, req.body);
    const saved = await req.auth.tenantPool.query(`UPDATE meeting_records SET lead_id=$2, assigned_to=$3, lead_email=$4,
      topic=$5, start_time=$6, duration=$7, agenda=$8, updated_at=NOW()
      WHERE zoom_meeting_id=$1 RETURNING *`,
      [String(req.params.id), leadId, assignedTo, leadResult.rows[0].email, meeting.topic, meeting.start_time, meeting.duration, String(req.body.agenda || '').trim()]);
    return res.json({ success: true, data: { ...meeting, ...saved.rows[0], id: req.params.id,
      lead_name: leadResult.rows[0].name, assigned_to_name: assigneeResult.rows[0].user_name } });
  } catch (error) { return sendError(res, error); }
});

router.patch('/zoom/meetings/:id/status', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    const isActive = req.body.isActive;
    if (typeof isActive !== 'boolean') { const error = new Error('A valid active status is required.'); error.status = 400; throw error; }
    const result = await req.auth.tenantPool.query(`UPDATE meeting_records SET is_active=$2, updated_at=NOW()
      WHERE zoom_meeting_id=$1 RETURNING meeting_record_id`, [req.params.id, isActive]);
    if (!result.rowCount) { const error = new Error('Meeting record was not found.'); error.status = 404; throw error; }
    return res.json({ success: true, data: { is_active: isActive } });
  } catch (error) { return sendError(res, error); }
});

module.exports = router;
