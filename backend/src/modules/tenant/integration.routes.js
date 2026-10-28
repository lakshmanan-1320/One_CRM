const express = require('express');
const masterDb = require('../../infrastructure/masterDb');
const zoomMeetings = require('../platform/meetings/zoomMeetings.service');
const meetingProviders = require('../platform/meetings/meetingProviders.service');
const mailProviders = require('../platform/mail/mail.service');
const mailbox = require('../platform/mail/mailbox.service');
const { smsService, workspaceRouter: smsRoutes } = require('../sms');
const { requirePanel } = require('../../common/middlewares/auth');

const router = express.Router();
// SMS checks access per action (team members can send), so it is mounted before the admin-only guard.
router.use('/sms', smsRoutes);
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
    return res.json({ success: true, data: providers
      .filter(([code]) => enabled.has(code) && enabled.has('comm_meetings'))
      .map(([code, key, name]) => ({
        code, key, name, enabled: true,
        supported: true,
        ...(key === 'zoom' ? zoomStatus : { connected: false }),
      })).map((provider) => provider.key === 'zoom' ? provider : null).filter(Boolean).concat(genericProviders.filter(Boolean), mailIntegrations.filter(Boolean), smsIntegration ? [smsIntegration] : []) });
  } catch (error) { return sendError(res, error); }
});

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
router.post('/mail/:provider/send', async (req,res) => {
  try {
    const provider=mailProviders.providerOf(req.params.provider);
    return res.status(202).json({success:true,data:await mailbox.send(provider,req.auth.tenantId,req.auth.tenantPool,req.body)});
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
    const { leadId, assignedTo } = req.body;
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
    return res.status(201).json({ success: true, data: { ...meeting, ...saved.rows[0], id: meeting.id,
      lead_name: leadResult.rows[0].name, assigned_to_name: assigneeResult.rows[0].user_name } });
  } catch (error) { return sendError(res, error); }
});

router.patch('/:provider/meetings/:id', async (req, res, next) => {
  if (req.params.provider === 'zoom') return next();
  try {
    const provider = meetingProviders.normalizeProvider(req.params.provider);
    await meetingProviders.assertEntitled(req.auth.tenantId, provider);
    const { leadId, assignedTo } = req.body;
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
    const { leadId, assignedTo } = req.body;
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
    return res.status(201).json({ success: true, data: { ...meeting, ...saved.rows[0], id: meeting.id,
      lead_name: leadResult.rows[0].name, assigned_to_name: assigneeResult.rows[0].user_name } });
  } catch (error) { return sendError(res, error); }
});

router.patch('/zoom/meetings/:id', async (req, res) => {
  try {
    await ensureProviderEnabled(req.auth.tenantId, 'comm_meeting_zoom');
    const { leadId, assignedTo } = req.body;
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
