const crypto = require('crypto');
const mail = require('./mail.service');
const { resolveById } = require('../../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../../infrastructure/tenant/TenantConnectionManager');

const GRAPH = 'https://graph.microsoft.com/v1.0';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const SYNC_COOLDOWN_MS = { gmail: 60_000, zoho_mail: 90_000, outlook_mail: 60_000 };
const syncInFlight = new Map();
const providerCooldowns = new Map();
const zohoRequestQueues = new Map();
const zohoLastRequestAt = new Map();

function fail(message, status = 502) { const error = new Error(message); error.status = status; return error; }
async function fetchZoho(cooldownKey, url, options) {
  const previous = zohoRequestQueues.get(cooldownKey) || Promise.resolve();
  let release;
  const queued = new Promise((resolve) => { release = resolve; });
  zohoRequestQueues.set(cooldownKey, queued);
  await previous;
  try {
    const retryAt = providerCooldowns.get(cooldownKey) || 0;
    if (retryAt > Date.now()) {
      const retryAfterSeconds = Math.ceil((retryAt - Date.now()) / 1000);
      const error = fail(`Zoho Mail is rate-limited. Wait ${retryAfterSeconds} seconds, then try again.`, 429);
      error.code = 'MAIL_PROVIDER_RATE_LIMITED'; error.retryAfterSeconds = retryAfterSeconds;
      throw error;
    }
    const lastRequestAt = zohoLastRequestAt.get(cooldownKey) || 0;
    const spacing = 300 - (Date.now() - lastRequestAt);
    if (spacing > 0) await new Promise((resolve) => setTimeout(resolve, spacing));
    return await fetch(url, options);
  } finally {
    zohoLastRequestAt.set(cooldownKey, Date.now());
    release();
    if (zohoRequestQueues.get(cooldownKey) === queued) zohoRequestQueues.delete(cooldownKey);
  }
}
async function mapInBatches(items, batchSize, mapper) {
  const results=[];
  for(let index=0;index<items.length;index+=batchSize){
    results.push(...await Promise.all(items.slice(index,index+batchSize).map(mapper)));
  }
  return results;
}
function cleanText(value) {
  return String(value || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi, '')
    .replace(/<div\b[^>]*(?:id=["']divRplyFwdMsg["']|class=["'][^"']*(?:gmail_quote|yahoo_quoted)[^"']*["'])[^>]*>[\s\S]*$/i, '')
    .replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(?:p|div|tr|li|blockquote|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"')
    .split(/\r?\n/).map((line) => line.replace(/[\t ]+/g, ' ').trim()).filter(Boolean).join('\n').trim();
}
function stripQuotedReply(value) {
  const text = String(value || '')
    .replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi, '')
    .replace(/<div\b[^>]*(?:id=["']divRplyFwdMsg["']|class=["'][^"']*(?:gmail_quote|yahoo_quoted)[^"']*["'])[^>]*>[\s\S]*$/i, '');
  const lines = text.replace(/\r/g, '').split('\n');
  const quoteStart = lines.findIndex((line, index) => {
    const current = line.trim();
    if (/^On\s+.+\bwrote:\s*$/i.test(current) || /^-{2,}\s*Original Message\s*-{2,}$/i.test(current)
      || /^Begin forwarded message:\s*$/i.test(current) || /^_{5,}\s*$/.test(current) || /^>/.test(current)) return true;
    if (/^From:\s*.+/i.test(current)) {
      const following = lines.slice(index + 1, index + 5).join(' ');
      return /\b(?:Sent|Date|To|Subject):\s*/i.test(following);
    }
    return false;
  });
  return (quoteStart >= 0 ? lines.slice(0, quoteStart) : lines).join('\n').trim();
}
function b64url(value) { return Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); }
function headerValue(headers, name) { return (headers || []).find((item) => String(item.name || '').toLowerCase() === name.toLowerCase())?.value || ''; }
function emailAddresses(value) {
  const matches = String(value || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
  return [...new Set(matches.map((item) => item.toLowerCase()))];
}
function parseGmailBody(payload) {
  const parts = [payload, ...(payload?.parts || [])];
  for (const part of parts) {
    if (part?.parts?.length) parts.push(...part.parts);
  }
  const selected = parts.find((part) => part?.mimeType === 'text/plain' && part.body?.data)
    || parts.find((part) => part?.mimeType === 'text/html' && part.body?.data);
  if (!selected) return '';
  const encoded = selected.body.data.replace(/-/g, '+').replace(/_/g, '/');
  const text = Buffer.from(encoded, 'base64').toString('utf8');
  return stripQuotedReply(selected.mimeType === 'text/html' ? cleanText(text) : text);
}
function gmailAttachments(payload, output = []) {
  for (const part of payload?.parts || []) {
    if (part.filename) output.push({ name: part.filename, contentType: part.mimeType || 'application/octet-stream', attachmentId: part.body?.attachmentId || null });
    gmailAttachments(part, output);
  }
  return output;
}
function normalizeGmail(message, mailbox, leadEmails = new Set()) {
  const headers = message.payload?.headers || [];
  const from = emailAddresses(headerValue(headers, 'From'))[0] || '';
  const sentLabel = (message.labelIds || []).includes('SENT');
  return {
    externalId: message.id, threadId: message.threadId || message.id,
    from,
    to: emailAddresses(headerValue(headers, 'To')).join(', '),
    subject: headerValue(headers, 'Subject') || '(no subject)', body: parseGmailBody(message.payload),
    sentAt: new Date(Number(message.internalDate || Date.now())).toISOString(),
    unread: (message.labelIds || []).includes('UNREAD'),
    // Gmail's SENT label can be misleading for imported/forwarded thread
    // messages. A known CRM lead is always the other side of the chat.
    outbound: from.toLowerCase() === String(mailbox.email).toLowerCase() || (sentLabel && !leadEmails.has(from.toLowerCase())),
    attachments: gmailAttachments(message.payload), internetMessageId: headerValue(headers, 'Message-ID'),
  };
}
function normalizeGraph(message, outbound) {
  return {
    externalId: message.id, threadId: message.conversationId || message.id,
    from: message.from?.emailAddress?.address || '',
    // Include copied recipients as well: Outlook messages often address a lead
    // through CC rather than the primary To field.
    to: [...(message.toRecipients || []), ...(message.ccRecipients || []), ...(message.bccRecipients || [])]
      .map((item) => item.emailAddress?.address).filter(Boolean).join(', '),
    subject: message.subject || '(no subject)', body: stripQuotedReply(cleanText(message.body?.content || message.bodyPreview || '')),
    sentAt: message.sentDateTime || message.receivedDateTime || new Date().toISOString(),
    unread: !outbound && !message.isRead, outbound,
    attachments: (message.attachments || []).map((item) => ({ name: item.name, contentType: item.contentType })),
    internetMessageId: message.internetMessageId,
  };
}
function zohoData(payload) { return payload?.data ?? payload?.Data ?? payload; }
function normalizeZoho(item, body, mailbox, attachmentInfo = []) {
  const from = emailAddresses(item.fromAddress)[0] || '';
  const to = emailAddresses(item.toAddress).join(', ');
  const messageBody = body?.data?.content ?? body?.data?.mailContent ?? body?.data?.contentData ?? body?.content ?? item.summary ?? '';
  return {
    externalId: String(item.messageId), threadId: String(item.threadId || item.messageId), from, to,
    subject: item.subject || '(no subject)', body: stripQuotedReply(cleanText(messageBody)),
    sentAt: new Date(Number(item.sentDateInGMT || item.receivedTime || Date.now())).toISOString(),
    unread: String(item.status) === '0', outbound: from.toLowerCase() === String(mailbox.email).toLowerCase(),
    attachments: attachmentInfo.map((attachment) => ({ name: attachment.attachmentName || attachment.name || 'Attachment', contentType: attachment.contentType || 'application/octet-stream' })),
    internetMessageId: '', folderId: String(item.folderId || ''),
  };
}

async function ensureTenantSchema(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS mailbox_messages (
    provider TEXT NOT NULL CHECK (provider IN ('gmail','zoho_mail','outlook_mail')),
    external_message_id TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    lead_id UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE,
    from_email TEXT NOT NULL DEFAULT '', to_email TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '(no subject)', body_text TEXT NOT NULL DEFAULT '',
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), is_read BOOLEAN NOT NULL DEFAULT false,
    is_outbound BOOLEAN NOT NULL DEFAULT false, attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    internet_message_id TEXT, folder_id TEXT,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY(provider, external_message_id)
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_mailbox_messages_lead_thread ON mailbox_messages(provider,lead_id,thread_id,sent_at DESC)');
  await pool.query(`CREATE TABLE IF NOT EXISTS mailbox_sync_state (
    provider TEXT NOT NULL CHECK (provider IN ('gmail','zoho_mail','outlook_mail')),
    account_email TEXT NOT NULL,
    last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    history_id TEXT,
    PRIMARY KEY(provider, account_email)
  )`);
  await pool.query('ALTER TABLE mailbox_sync_state ADD COLUMN IF NOT EXISTS history_id TEXT');
  await pool.query(`CREATE TABLE IF NOT EXISTS email_templates (
    template_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
    subject TEXT NOT NULL, body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_email_templates_name ON email_templates(LOWER(name))');
  await pool.query(`CREATE TABLE IF NOT EXISTS email_campaigns (
    campaign_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
    provider TEXT NOT NULL CHECK(provider IN ('gmail','zoho_mail','outlook_mail')),
    status TEXT NOT NULL DEFAULT 'sending' CHECK(status IN ('sending','completed','completed_with_errors','failed')),
    total_recipients INT NOT NULL DEFAULT 0, sent_count INT NOT NULL DEFAULT 0, failed_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), completed_at TIMESTAMPTZ)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS email_campaign_recipients (
    campaign_id UUID NOT NULL REFERENCES email_campaigns(campaign_id) ON DELETE CASCADE,
    lead_id UUID NOT NULL REFERENCES leads(lead_id) ON DELETE CASCADE, recipient_email TEXT NOT NULL,
    recipient_name TEXT, status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sent','failed','suppressed')),
    error TEXT, sent_at TIMESTAMPTZ, opened_at TIMESTAMPTZ, open_count INT NOT NULL DEFAULT 0,
    clicked_at TIMESTAMPTZ, click_count INT NOT NULL DEFAULT 0, bounce_at TIMESTAMPTZ, bounce_reason TEXT,
    unsubscribed_at TIMESTAMPTZ, external_message_id TEXT, PRIMARY KEY(campaign_id,lead_id))`);
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS open_count INT NOT NULL DEFAULT 0');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS clicked_at TIMESTAMPTZ');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS click_count INT NOT NULL DEFAULT 0');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS bounce_at TIMESTAMPTZ');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS bounce_reason TEXT');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS unsubscribed_at TIMESTAMPTZ');
  await pool.query('ALTER TABLE email_campaign_recipients ADD COLUMN IF NOT EXISTS external_message_id TEXT');
  await pool.query('ALTER TABLE email_campaign_recipients DROP CONSTRAINT IF EXISTS email_campaign_recipients_status_check');
  await pool.query(`CREATE TABLE IF NOT EXISTS email_suppressions (
    email TEXT PRIMARY KEY, reason TEXT NOT NULL DEFAULT 'Do not email', source TEXT NOT NULL DEFAULT 'manual',
    lead_id UUID, campaign_id UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS email_campaign_events (
    event_id BIGSERIAL PRIMARY KEY, campaign_id UUID NOT NULL REFERENCES email_campaigns(campaign_id) ON DELETE CASCADE,
    lead_id UUID NOT NULL, event_type TEXT NOT NULL CHECK(event_type IN ('open','click','unsubscribe')),
    target_url TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_email_campaign_events_campaign ON email_campaign_events(campaign_id,event_type,created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_email_campaign_recipient_email ON email_campaign_recipients(LOWER(recipient_email))');
}

function validateEmailTemplate(input) {
  const name=String(input.name||'').trim(), subject=String(input.subject||'').trim(), body=String(input.body||'').trim();
  if(!name||!subject||!body) throw fail('Enter a template name, subject, and message.',400);
  if(name.length>120||subject.length>250||body.length>100000) throw fail('Template name, subject, or message is too long.',400);
  const unsupported=[...`${subject}\n${body}`.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(match=>match[1].trim().toLowerCase()).filter(key=>!['name','email'].includes(key));
  if(unsupported.length) throw fail(`Unsupported placeholder: {{${unsupported[0]}}}. Use {{name}} or {{email}}.`,400);
  return {name,subject,body};
}
async function listEmailTemplates(pool) {
  await ensureTenantSchema(pool);
  return (await pool.query('SELECT template_id AS "templateId",name,subject,body,created_at AS "createdAt",updated_at AS "updatedAt" FROM email_templates ORDER BY LOWER(name)')).rows;
}
async function createEmailTemplate(pool,input) {
  await ensureTenantSchema(pool); const {name,subject,body}=validateEmailTemplate(input);
  try { const result=await pool.query('INSERT INTO email_templates(name,subject,body) VALUES($1,$2,$3) RETURNING template_id AS "templateId",name,subject,body,created_at AS "createdAt",updated_at AS "updatedAt"',[name,subject,body]); return result.rows[0]; }
  catch(error) { if(error.code==='23505') throw fail('A template with this name already exists.',409); throw error; }
}
async function updateEmailTemplate(pool,templateId,input) {
  await ensureTenantSchema(pool); const {name,subject,body}=validateEmailTemplate(input);
  try { const result=await pool.query('UPDATE email_templates SET name=$2,subject=$3,body=$4,updated_at=NOW() WHERE template_id=$1 RETURNING template_id AS "templateId",name,subject,body,created_at AS "createdAt",updated_at AS "updatedAt"',[templateId,name,subject,body]); if(!result.rowCount)throw fail('Email template not found.',404); return result.rows[0]; }
  catch(error) { if(error.code==='23505') throw fail('A template with this name already exists.',409); throw error; }
}
async function deleteEmailTemplate(pool,templateId) {
  await ensureTenantSchema(pool); const result=await pool.query('DELETE FROM email_templates WHERE template_id=$1',[templateId]);
  if(!result.rowCount)throw fail('Email template not found.',404); return {deleted:true};
}

async function request(mailbox, url, options = {}) {
  let activeMailbox = mailbox, response, payload, refreshedAfterUnauthorized = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const cooldownKey = `${activeMailbox.provider}:${activeMailbox.tenantId || activeMailbox.email}`;
    const retryAt = providerCooldowns.get(cooldownKey) || 0;
    if (activeMailbox.provider === 'zoho_mail' && retryAt > Date.now()) {
      const retryAfterSeconds = Math.ceil((retryAt - Date.now()) / 1000);
      const error = fail(`Zoho Mail is rate-limited. Wait ${retryAfterSeconds} seconds, then try again.`, 429);
      error.code = 'MAIL_PROVIDER_RATE_LIMITED'; error.retryAfterSeconds = retryAfterSeconds;
      throw error;
    }
    const authorization = activeMailbox.provider === 'zoho_mail' ? `Zoho-oauthtoken ${activeMailbox.accessToken}` : `Bearer ${activeMailbox.accessToken}`;
    const headers = { Authorization: authorization, Accept: 'application/json', ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
    response = activeMailbox.provider === 'zoho_mail'
      ? await fetchZoho(cooldownKey, url, { ...options, headers })
      : await fetch(url, { ...options, headers });
    const contentType = response.headers.get('content-type') || '';
    payload = contentType.includes('json') ? await response.json().catch(() => ({})) : await response.text();
    if (response.status === 401 && activeMailbox.provider === 'zoho_mail' && !refreshedAfterUnauthorized) {
      activeMailbox = await mail.mailboxContext(activeMailbox.provider, activeMailbox.tenantId, true);
      Object.assign(mailbox, activeMailbox);
      refreshedAfterUnauthorized = true;
      attempt -= 1;
      continue;
    }
    const zohoCode = mailbox.provider === 'zoho_mail' ? Number(payload?.status?.code) : 0;
    if (mailbox.provider === 'zoho_mail' && (response.status === 429 || zohoCode === 429)) {
      const header = response.headers.get('retry-after');
      const parsed = Number(header);
      const retryAfterSeconds = Number.isFinite(parsed) && parsed > 0
        ? Math.ceil(parsed)
        : header && Number.isNaN(parsed) && Number.isFinite(Date.parse(header))
          ? Math.max(1, Math.ceil((Date.parse(header) - Date.now()) / 1000)) : 120;
      providerCooldowns.set(cooldownKey, Date.now() + retryAfterSeconds * 1000);
      const error = fail(`Zoho Mail is rate-limited. Wait ${retryAfterSeconds} seconds, then try again.`, 429);
      error.code = 'MAIL_PROVIDER_RATE_LIMITED'; error.retryAfterSeconds = retryAfterSeconds;
      throw error;
    }
    if (response.status !== 429 && zohoCode !== 429) break;
    if (attempt === 2) break;
    const retryAfter = Number(response.headers.get('retry-after'));
    const delayMs = Math.min(5000, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 750 * (2 ** attempt));
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  if (!response.ok && mailbox.provider === 'zoho_mail' && response.status === 401) {
    const detail = String(payload?.status?.description || payload?.message || payload?.error?.message || payload?.error || '');
    if (/scope|permission|not allowed|unauthorized operation/i.test(detail)) {
      const error = fail('Zoho Mail permissions need to be updated. Contact your administrator.', 403);
      error.code = 'PROVIDER_PERMISSION_UPDATE_REQUIRED';
      error.adminMessage = `Zoho Mail rejected the API request for a permission or scope issue: ${detail || 'HTTP 401 after refreshing the access token.'}`;
      throw error;
    }
    const error = fail('Zoho Mail authorization is no longer valid. Reconnect Zoho Mail in Workspace Settings → Integrations.', 401);
    error.code = 'ZOHO_MAIL_TOKEN_INVALID';
    throw error;
  }
  if (!response.ok) throw fail(payload?.error?.message || payload?.message || payload?.error || `${mailbox.provider} mail request failed (${response.status}).`, response.status);
  if (mailbox.provider === 'zoho_mail' && Number(payload?.status?.code) === 401) {
    const detail = String(payload.status.description || '');
    if (/scope|permission|not allowed|unauthorized operation/i.test(detail)) {
      const error = fail('Zoho Mail permissions need to be updated. Contact your administrator.', 403);
      error.code = 'PROVIDER_PERMISSION_UPDATE_REQUIRED';
      error.adminMessage = `Zoho Mail rejected the API request for a permission or scope issue: ${detail}`;
      throw error;
    }
    const error = fail('Zoho Mail authorization is no longer valid. Reconnect Zoho Mail in Workspace Settings → Integrations.', 401);
    error.code = 'ZOHO_MAIL_TOKEN_INVALID';
    throw error;
  }
  if (mailbox.provider === 'zoho_mail' && payload?.status?.code && Number(payload.status.code) >= 400) throw fail(payload.status.description || 'Zoho Mail rejected the request.');
  return payload;
}

async function zohoAccount(mailbox) {
  if (mailbox.accountId) return mailbox.accountId;
  const result = await request(mailbox, `${mailbox.apiBase}/accounts`);
  const accounts = zohoData(result);
  const account = (Array.isArray(accounts) ? accounts : accounts?.accounts || []).find((item) =>
    String(item.primaryEmailAddress || item.emailAddress || item.email || '').toLowerCase() === mailbox.email.toLowerCase())
    || (Array.isArray(accounts) ? accounts : accounts?.accounts || [])[0];
  const accountId = account?.accountId || account?.accountid || account?.id;
  if (!accountId) throw fail('Zoho Mail did not return a mailbox account ID.');
  return String(accountId);
}

async function gmailHistory(mailbox, startHistoryId) {
  const ids = new Set();
  let pageToken = '';
  let historyId = String(startHistoryId || '');
  do {
    const query = new URLSearchParams({ startHistoryId: String(startHistoryId), maxResults: '500' });
    for (const type of ['messageAdded', 'labelAdded', 'labelRemoved']) query.append('historyTypes', type);
    if (pageToken) query.set('pageToken', pageToken);
    const result = await request(mailbox, `${GMAIL}/history?${query}`);
    historyId = String(result.historyId || historyId);
    for (const item of result.history || []) {
      for (const change of [...(item.messagesAdded || []), ...(item.labelsAdded || []), ...(item.labelsRemoved || [])]) {
        if (change.message?.id) ids.add(change.message.id);
      }
    }
    pageToken = result.nextPageToken || '';
  } while (pageToken);
  return { ids: [...ids], historyId };
}

async function gmailFullSync(mailbox, leadEmails) {
  const profile = await request(mailbox, `${GMAIL}/profile`);
  const startHistoryId = String(profile.historyId || '');
  const listed = await request(mailbox, `${GMAIL}/messages?maxResults=100&q=${encodeURIComponent('in:anywhere newer_than:365d')}`);
  const ids = new Set((listed.messages || []).map((item) => item.id).filter(Boolean));
  let latestHistoryId = startHistoryId;
  if (startHistoryId) {
    try {
      const changes = await gmailHistory(mailbox, startHistoryId);
      changes.ids.forEach((id) => ids.add(id));
      latestHistoryId = changes.historyId || latestHistoryId;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const fetched = await mapInBatches([...ids], 10, async (id) => {
    try { return await request(mailbox, `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`); }
    catch (error) { if (error.status === 404) return null; throw error; }
  });
  return { messages: fetched.filter(Boolean).map((message) => normalizeGmail(message, mailbox, leadEmails)), historyId: latestHistoryId };
}

async function gmailRecentMessageIds(mailbox) {
  // Gmail's history cursor is the primary sync path. This overlap scan catches
  // recent arrivals if a cursor became stale or a history event was missed.
  const listed = await request(mailbox, `${GMAIL}/messages?maxResults=100&q=${encodeURIComponent('in:anywhere newer_than:30d')}`);
  return new Set((listed.messages || []).map((item) => item.id).filter(Boolean));
}

async function listProviderMessages(mailbox, leadEmails = new Set(), previousHistoryId = '', knownMessageIds = new Set()) {
  if (mailbox.provider === 'gmail') {
    if (!previousHistoryId) return gmailFullSync(mailbox, leadEmails);
    try {
      const changes = await gmailHistory(mailbox, previousHistoryId);
      const recentIds = await gmailRecentMessageIds(mailbox);
      const ids = new Set([...changes.ids, ...[...recentIds].filter((id) => !knownMessageIds.has(id))]);
      const messages = await mapInBatches([...ids], 10, async (id) => {
        try { return await request(mailbox, `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`); }
        catch (error) { if (error.status === 404) return null; throw error; }
      });
      return { messages: messages.filter(Boolean).map((message) => normalizeGmail(message, mailbox, leadEmails)), historyId: changes.historyId || previousHistoryId };
    } catch (error) {
      if (error.status !== 404) throw error;
      return gmailFullSync(mailbox, leadEmails);
    }
  }
  if (mailbox.provider === 'outlook_mail') {
    const fields = 'id,conversationId,subject,body,bodyPreview,from,toRecipients,ccRecipients,bccRecipients,sentDateTime,receivedDateTime,isRead,hasAttachments,internetMessageId';
    const folders = ['inbox', 'sentitems'];
    const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const groups = await Promise.all(folders.map(async (folder) => {
      const messages = [];
      const query = new URLSearchParams({
        '$top': '100', '$orderby': 'sentDateTime desc', '$select': fields,
        '$expand': 'attachments($select=id,name,contentType,size)',
        '$filter': `sentDateTime ge ${since}`,
      });
      let nextUrl = `${GRAPH}/me/mailFolders/${folder}/messages?${query}`;
      // Follow Graph's continuation links so conversations older than the
      // first page can still be matched to CRM leads.
      while (nextUrl) {
        const response = await request(mailbox, nextUrl);
        messages.push(...(response.value || []).map((message) => normalizeGraph(message, folder === 'sentitems')));
        nextUrl = response['@odata.nextLink'] || '';
      }
      return messages;
    }));
    return { messages: [...new Map(groups.flat().map((message) => [message.externalId, message])).values()], historyId: null };
  }
  const accountId = await zohoAccount(mailbox);
  const folderResponse = await request(mailbox, `${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/folders`);
  const folders = zohoData(folderResponse);
  const folderList = Array.isArray(folders) ? folders : folders?.folderList || folders?.folders || [];
  const inbox = folderList.find((folder) => /^(inbox|inbox\s*\(\d+\))$/i.test(folder.folderName || folder.name || '')) || folderList.find((folder) => /inbox/i.test(folder.folderName || folder.name || ''));
  if (!inbox) throw fail('Zoho Mail inbox folder was not found.');
  const folderId = inbox.folderId || inbox.folderid || inbox.id;
  const query = new URLSearchParams({ folderId: String(folderId), start: '1', limit: '100', sortBy: 'date', sortorder: 'false', includeto: 'true', includesent: 'true', threadedMails: 'false' });
  const listing = await request(mailbox, `${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/messages/view?${query}`);
  const items = zohoData(listing);
  const rows = Array.isArray(items) ? items : items?.messages || [];
  const leadRows = rows.filter((item) => [...emailAddresses(item.fromAddress), ...emailAddresses(item.toAddress)].some((address) => leadEmails.has(address)));
  const messages = await mapInBatches(leadRows, 2, async (item) => {
    const base = `${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/folders/${encodeURIComponent(item.folderId || folderId)}/messages/${encodeURIComponent(item.messageId)}`;
    const body = await request(mailbox, `${base}/content`);
    const attachmentResponse = item.hasAttachment === '1' ? await request(mailbox, `${base}/attachmentinfo`) : null;
    const attachmentData = zohoData(attachmentResponse);
    return normalizeZoho(item, body, mailbox, attachmentData?.attachments || []);
  });
  return { messages, historyId: null };
}

async function syncProvider(provider, tenantId, pool) {
  await ensureTenantSchema(pool);
  const syncKey = `${tenantId}:${provider}`;
  if (syncInFlight.has(syncKey)) return syncInFlight.get(syncKey);
  const syncTask = (async () => {
    const leadResult = await pool.query('SELECT lead_id,name,email FROM leads WHERE email IS NOT NULL AND email<>\'\'');
    const leadsByEmail = new Map(leadResult.rows.map((lead) => [lead.email.trim().toLowerCase(), lead]));
    const leadEmails = new Set(leadsByEmail.keys());
    const mailbox = await mail.mailboxContext(provider, tenantId);
    const state = await pool.query('SELECT last_attempt_at,history_id FROM mailbox_sync_state WHERE provider=$1 AND account_email=$2', [provider, mailbox.email]);
    if (state.rowCount && Date.now() - new Date(state.rows[0].last_attempt_at).getTime() < SYNC_COOLDOWN_MS[provider]) return { mailbox, skipped: true };
    await pool.query(`INSERT INTO mailbox_sync_state(provider,account_email,last_attempt_at) VALUES($1,$2,NOW())
      ON CONFLICT(provider,account_email) DO UPDATE SET last_attempt_at=NOW()`, [provider, mailbox.email]);
    const knownMessageIds = provider === 'gmail'
      ? new Set((await pool.query('SELECT external_message_id FROM mailbox_messages WHERE provider=$1', [provider])).rows.map((row) => row.external_message_id))
      : new Set();
    const { messages, historyId } = await listProviderMessages(mailbox, leadEmails, state.rows[0]?.history_id || '', knownMessageIds);
    const saved = [];
    for (const message of messages) {
    const participants = [...emailAddresses(message.from), ...emailAddresses(message.to)];
    const lead = participants.map((email) => leadsByEmail.get(email)).find(Boolean);
    if (!lead || !message.externalId) continue;
    const bounceSender=/(?:mailer-daemon|postmaster|mail delivery subsystem)/i.test(message.from||'');
    const bounceNotice=!message.outbound&&bounceSender&&(/(?:undeliver(?:ed|able)|delivery status notification|failure notice|returned mail|delivery incomplete)/i.test(message.subject||'')||/(?:undeliver(?:ed|able)|delivery status notification|delivery incomplete|recipient address rejected|mailbox unavailable)/i.test(message.body||''));
    if(bounceNotice){
      const reason=String(message.body||message.subject||'Delivery status notification').replace(/\s+/g,' ').slice(0,1000);
      await pool.query(`WITH target AS (SELECT r.campaign_id,r.lead_id FROM email_campaign_recipients r JOIN email_campaigns c ON c.campaign_id=r.campaign_id
        WHERE c.provider=$1 AND LOWER(r.recipient_email)=LOWER($2) AND r.sent_at<=COALESCE($4::timestamptz,NOW()) AND r.bounce_at IS NULL ORDER BY r.sent_at DESC LIMIT 1)
        UPDATE email_campaign_recipients r SET bounce_at=COALESCE(r.bounce_at,NOW()),bounce_reason=COALESCE(r.bounce_reason,$3)
        FROM target t WHERE r.campaign_id=t.campaign_id AND r.lead_id=t.lead_id`,[provider,lead.email,reason,message.sentAt||null]);
    }
    if (message.outbound) {
      const pending = await pool.query(`SELECT external_message_id FROM mailbox_messages WHERE provider=$1 AND lead_id=$2
        AND is_outbound=true AND external_message_id LIKE 'local-%' AND subject=$3 AND body_text=$4
        AND sent_at>NOW()-INTERVAL '10 minutes' ORDER BY sent_at DESC LIMIT 1`,
      [provider, lead.lead_id, message.subject, message.body]);
      if (pending.rowCount) {
        const oldId=pending.rows[0].external_message_id;
        const updated=await pool.query(`UPDATE mailbox_messages SET external_message_id=$3,thread_id=$4,from_email=$5,to_email=$6,
          sent_at=$7,is_read=true,attachments=$8::jsonb,internet_message_id=$9,folder_id=$10,synced_at=NOW()
          WHERE provider=$1 AND external_message_id=$2 RETURNING *`,
        [provider,oldId,String(message.externalId),String(message.threadId||message.externalId),message.from,message.to,message.sentAt,JSON.stringify(message.attachments||[]),message.internetMessageId||null,message.folderId||null]);
        saved.push(updated.rows[0]);
        continue;
      }
    }
    const values = [provider, String(message.externalId), String(message.threadId || message.externalId), lead.lead_id,
      message.from, message.to, message.subject, message.body, message.sentAt, !message.unread, message.outbound,
      JSON.stringify(message.attachments || []), message.internetMessageId || null, message.folderId || null];
    const row = await pool.query(`INSERT INTO mailbox_messages(provider,external_message_id,thread_id,lead_id,from_email,to_email,subject,body_text,sent_at,is_read,is_outbound,attachments,internet_message_id,folder_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14)
      ON CONFLICT(provider,external_message_id) DO UPDATE SET thread_id=EXCLUDED.thread_id,lead_id=EXCLUDED.lead_id,
      from_email=EXCLUDED.from_email,to_email=EXCLUDED.to_email,subject=EXCLUDED.subject,body_text=EXCLUDED.body_text,
      sent_at=EXCLUDED.sent_at,is_read=EXCLUDED.is_read,is_outbound=EXCLUDED.is_outbound,attachments=EXCLUDED.attachments,
      internet_message_id=EXCLUDED.internet_message_id,folder_id=EXCLUDED.folder_id,synced_at=NOW()
      RETURNING *`, values);
    saved.push(row.rows[0]);
    }
    if (historyId) await pool.query('UPDATE mailbox_sync_state SET history_id=$3 WHERE provider=$1 AND account_email=$2', [provider, mailbox.email, historyId]);
    return { mailbox, messages: saved };
  })();
  syncInFlight.set(syncKey, syncTask);
  try { return await syncTask; }
  finally { if (syncInFlight.get(syncKey) === syncTask) syncInFlight.delete(syncKey); }
}

async function syncProviderForWorkspace(provider, tenantId, pool) {
  try {
    const result = await syncProvider(provider, tenantId, pool);
    if (!result.skipped) await mail.clearSyncIssue(provider, tenantId);
    return result;
  } catch (error) {
    try { await mail.recordSyncIssue(provider, tenantId, error); }
    catch (recordError) { console.error('[mail] Could not record provider sync issue:', recordError.message); }
    throw error;
  }
}

function rowsToConversations(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const rootSubject = String(row.subject || '').replace(/^(\s*(?:(?:re|fw|fwd)\s*:\s*))+/i, '').trim().toLowerCase();
    const id = `${row.provider}:${row.lead_id}:${rootSubject ? `subject:${rootSubject}` : `thread:${row.thread_id}`}`;
    if (!grouped.has(id)) grouped.set(id, { id, provider: row.provider, threadId: row.thread_id, threadIds: [], leadId: row.lead_id,
      leadName: row.lead_name, leadEmail: row.lead_email, subject: row.subject, preview: row.body_text,
      latestAt: row.sent_at, unreadCount: 0, messages: [] });
    const group = grouped.get(id);
    if (!group.threadIds.includes(row.thread_id)) group.threadIds.push(row.thread_id);
    group.messages.push({ id: row.external_message_id, from: row.from_email, to: row.to_email, subject: row.subject,
      body: row.body_text, sentAt: row.sent_at, threadId: row.thread_id, unread: !row.is_read && !row.is_outbound,
      outbound: row.is_outbound, attachments: row.attachments || [], internetMessageId: row.internet_message_id });
    if (!row.is_read && !row.is_outbound) group.unreadCount += 1;
    if (new Date(row.sent_at) > new Date(group.latestAt)) {
      group.latestAt = row.sent_at; group.subject = row.subject; group.preview = row.body_text;
    }
  }
  return [...grouped.values()].map((group) => ({ ...group, messages: group.messages.sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt)) }))
    .sort((a, b) => new Date(b.latestAt) - new Date(a.latestAt));
}

async function repairGmailDirection(pool) {
  // Correct rows saved by older syncs where Gmail's SENT label caused a lead
  // reply to be stored as an outbound message. This also restores unread/read
  // behavior for those existing conversations.
  await pool.query(`UPDATE mailbox_messages m SET is_outbound=false
    FROM leads l WHERE m.provider='gmail' AND m.lead_id=l.lead_id AND m.is_outbound=true
      AND LOWER(m.from_email)=LOWER(l.email)`);
}

async function inbox(provider, tenantId, pool) {
  await ensureTenantSchema(pool);
  const allProviders=!provider||provider==='all';
  let connected;
  if(allProviders){
    const statuses=await Promise.all(Object.keys(mail.PROVIDERS).map(async(key)=>{
      try{await mail.entitled(tenantId,key);return await mail.tenantStatus(key,tenantId);}catch{return null;}
    }));
    connected=statuses.filter((item)=>item?.connected);
  }else{
    const status=await mail.tenantStatus(provider,tenantId);
    connected=status.connected?[status]:[];
  }
  await Promise.allSettled(connected.map((item)=>syncProviderForWorkspace(item.key,tenantId,pool)));
  if (connected.some((item) => item.key === 'gmail')) await repairGmailDirection(pool);
  const providerKeys=connected.map((item)=>item.key);
  const { rows } = await pool.query(`SELECT m.*,l.name AS lead_name,l.email AS lead_email FROM mailbox_messages m
    JOIN leads l ON l.lead_id=m.lead_id WHERE m.provider=ANY($1::text[]) ORDER BY m.sent_at DESC LIMIT 1000`, [providerKeys]);
  return { providers:connected.map(({key,name,accountEmail,connectionIssue})=>({key,name,accountEmail,connectionIssue})), conversations: rowsToConversations(rows) };
}

async function leadMail(leadId, tenantId, pool) {
  await ensureTenantSchema(pool);
  const lead = await pool.query('SELECT lead_id,email FROM leads WHERE lead_id=$1', [leadId]);
  if (!lead.rowCount) throw fail('Lead was not found.', 404);
  const statuses = await Promise.all(Object.keys(mail.PROVIDERS).map(async (provider) => {
    try { await mail.entitled(tenantId, provider); return await mail.tenantStatus(provider, tenantId); }
    catch { return null; }
  }));
  const connected = statuses.filter((item) => item?.connected);
  await Promise.allSettled(connected.map((item) => syncProviderForWorkspace(item.key, tenantId, pool)));
  if (connected.some((item) => item.key === 'gmail')) await repairGmailDirection(pool);
  const { rows } = await pool.query(`SELECT m.*,l.name AS lead_name,l.email AS lead_email FROM mailbox_messages m
    JOIN leads l ON l.lead_id=m.lead_id WHERE m.lead_id=$1 ORDER BY m.sent_at DESC LIMIT 500`, [leadId]);
  return { providers: connected.map(({ key, name, accountEmail, connectionIssue }) => ({ key, name, accountEmail, connectionIssue })), conversations: rowsToConversations(rows) };
}

function validateFiles(files = []) {
  if (!Array.isArray(files) || files.length > 5) throw fail('Attach up to five files per email.', 400);
  return files.map((file) => {
    const name = String(file?.name || '').replace(/[\r\n"\\]/g, '_').slice(0, 180);
    const content = String(file?.contentBase64 || '').replace(/^data:[^,]+,/, '');
    const bytes = Buffer.from(content, 'base64');
    if (!name || !bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) throw fail('Each attachment must be a valid file up to 2 MB.', 400);
    return { name, contentType: String(file.contentType || 'application/octet-stream'), bytes };
  });
}
function wrapBase64(value) { return String(value).match(/.{1,76}/g)?.join('\r\n') || ''; }
function encodeMimeHeader(value) {
  const words=[]; let chunk='';
  for (const character of String(value).replace(/[\r\n]/g, ' ')) {
    const next=chunk+character;
    if (Buffer.byteLength(next,'utf8') > 42 && chunk) { words.push(chunk); chunk=character; } else chunk=next;
  }
  if (chunk) words.push(chunk);
  return words.map((word)=>`=?UTF-8?B?${Buffer.from(word,'utf8').toString('base64')}?=`).join('\r\n ');
}
function mimeMessage({ from, to, subject, body, html, files, replyTo, listUnsubscribe }) {
  const boundary=`crm_${crypto.randomBytes(12).toString('hex')}`;
  const alternativeBoundary=`crm_alt_${crypto.randomBytes(12).toString('hex')}`;
  const encodedSubject = encodeMimeHeader(subject);
  const headers=[`From: ${from}`,`To: ${to}`,`Subject: ${encodedSubject}`,'MIME-Version: 1.0'];
  if(listUnsubscribe){headers.push(`List-Unsubscribe: <${listUnsubscribe}>`);headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');}
  const replyMessageId = String(replyTo?.internetMessageId || '').replace(/[\r\n]/g, '').trim();
  if(replyMessageId){headers.push(`In-Reply-To: ${replyMessageId}`);headers.push(`References: ${replyMessageId}`);}
  const encodedBody = wrapBase64(Buffer.from(String(body), 'utf8').toString('base64'));
  const encodedHtml=html?wrapBase64(Buffer.from(String(html),'utf8').toString('base64')):null;
  const bodyPart=html?`Content-Type: multipart/alternative; boundary="${alternativeBoundary}"\r\n\r\n--${alternativeBoundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodedBody}\r\n--${alternativeBoundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodedHtml}\r\n--${alternativeBoundary}--`: `Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodedBody}`;
  if(!files.length)return `${headers.join('\r\n')}\r\n${bodyPart}`;
  return `${headers.join('\r\n')}\r\nContent-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n--${boundary}\r\n${bodyPart}\r\n${files.map((file) => { const encodedName=encodeURIComponent(file.name).replace(/'/g,'%27'); return `--${boundary}\r\nContent-Type: ${file.contentType}; name*=UTF-8''${encodedName}\r\nContent-Disposition: attachment; filename*=UTF-8''${encodedName}\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrapBase64(file.bytes.toString('base64'))}`; }).join('\r\n')}\r\n--${boundary}--`;
}

function trackingSecret() {
  const secret=process.env.MAIL_TRACKING_SECRET||process.env.INTEGRATION_ENCRYPTION_KEY||process.env.JWT_SECRET;
  if(!secret||String(secret).length<32)throw fail('Configure MAIL_TRACKING_SECRET (at least 32 characters) to enable email campaign tracking.',503);
  return String(secret);
}
function signedMailToken(payload) {
  const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature=crypto.createHmac('sha256',trackingSecret()).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}
function readMailToken(token) {
  const [encoded,signature,...rest]=String(token||'').split('.');
  if(!encoded||!signature||rest.length)throw fail('This email link is invalid.',400);
  const expected=crypto.createHmac('sha256',trackingSecret()).update(encoded).digest();
  let supplied;try{supplied=Buffer.from(signature,'base64url');}catch{supplied=Buffer.alloc(0);}
  if(expected.length!==supplied.length||!crypto.timingSafeEqual(expected,supplied))throw fail('This email link is invalid.',400);
  let payload;try{payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));}catch{throw fail('This email link is invalid.',400);}
  if(!payload?.tenantId||!payload?.campaignId||!payload?.leadId||!['open','click','unsubscribe'].includes(payload.type))throw fail('This email link is invalid.',400);
  if(payload.type==='click'){
    let target;try{target=new URL(payload.url);}catch{throw fail('This email link is invalid.',400);}
    if(!['http:','https:'].includes(target.protocol))throw fail('This email link is invalid.',400);
  }
  return payload;
}
function mailTrackingBase() {
  let base=String(process.env.MAIL_TRACKING_PUBLIC_URL||process.env.PUBLIC_API_URL||process.env.WHATSAPP_PUBLIC_API_URL||'').replace(/\/$/,'');
  if(process.env.NODE_ENV!=='production'&&process.env.WHATSAPP_PUBLIC_API_URL){
    try{const current=new URL(base),tunnel=new URL(process.env.WHATSAPP_PUBLIC_API_URL);if(['localhost','127.0.0.1','::1'].includes(current.hostname)&&tunnel.protocol==='https:')base=tunnel.origin;}catch{/* Keep PUBLIC_API_URL errors visible below. */}
  }
  if(!base)throw fail('Configure PUBLIC_API_URL to enable campaign unsubscribe and tracking links.',503);
  if(process.env.NODE_ENV==='production'){try{const url=new URL(base);if(url.protocol==='http:'){url.protocol='https:';base=url.origin;}}catch{throw fail('PUBLIC_API_URL is invalid.',503);}}
  return `${base}/api/public/mail`;
}
function trackingLink(tenantId,campaignId,leadId,type,url) {
  const token=signedMailToken({tenantId,campaignId,leadId,type,...(url?{url}:{})});
  return `${mailTrackingBase()}/${type==='open'?'open':type==='click'?'click':'unsubscribe'}?token=${encodeURIComponent(token)}`;
}
function escapeHtml(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function trackedCampaignContent(body,tenantId,campaignId,leadId) {
  const unsubscribeUrl=trackingLink(tenantId,campaignId,leadId,'unsubscribe');
  const openUrl=trackingLink(tenantId,campaignId,leadId,'open');
  const linkRegex=/https?:\/\/[^\s<>"']+/gi;
  const text=String(body).replace(linkRegex,(value)=>{
    const trailing=(value.match(/[),.!?;:]+$/)||[''])[0],raw=value.slice(0,value.length-trailing.length);
    return `${trackingLink(tenantId,campaignId,leadId,'click',raw)}${trailing}`;
  })+`\n\nUnsubscribe: ${unsubscribeUrl}`;
  const linked=escapeHtml(String(body)).replace(linkRegex,(escaped)=>{
    const raw=escaped.replace(/&amp;/g,'&'),trailing=(raw.match(/[),.!?;:]+$/)||[''])[0],target=raw.slice(0,raw.length-trailing.length);
    return `<a href="${escapeHtml(trackingLink(tenantId,campaignId,leadId,'click',target))}">${escapeHtml(target)}</a>${escapeHtml(trailing)}`;
  }).replace(/\r?\n/g,'<br>');
  const html=`<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5">${linked}<hr><p style="font-size:12px;color:#687386">You received this email because you are a contact of this business. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p><img src="${escapeHtml(openUrl)}" width="1" height="1" alt="" style="display:none!important" /></body></html>`;
  return {text,html,unsubscribeUrl};
}

async function send(provider, tenantId, pool, input) {
  await ensureTenantSchema(pool);
  const mailbox = await mail.mailboxContext(provider, tenantId);
  const leadResult = await pool.query('SELECT lead_id,name,email FROM leads WHERE lead_id=$1', [input.leadId]);
  if (!leadResult.rowCount || !leadResult.rows[0].email) throw fail('Choose a lead with an email address.', 400);
  const lead = leadResult.rows[0], recipient = String(leadResult.rows[0].email).trim(), subject = String(input.subject || '').trim(), body = String(input.body || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) throw fail('The selected lead has an invalid email address. Update the lead email and try again.', 400);
  if (!subject || !body) throw fail('Enter both an email subject and message.', 400);
  if (subject.length > 250 || body.length > 100000) throw fail('Email subject or message is too long.', 400);
  const tracked=input.tracking?trackedCampaignContent(body,input.tracking.tenantId,input.tracking.campaignId,lead.lead_id):null;
  const deliveredBody=tracked?.text||body;
  const files = validateFiles(input.attachments || []);
  const totalAttachmentBytes=files.reduce((sum, file) => sum + file.bytes.length, 0);
  if (totalAttachmentBytes > 5 * 1024 * 1024) throw fail('Total attachments must be 5 MB or less.', 400);
  if (provider==='outlook_mail'&&totalAttachmentBytes>2.5*1024*1024) throw fail('Outlook simple attachments must total 2.5 MB or less.', 400);
  let externalId=null,threadId=input.threadId||null,internetMessageId=null,folderId=null;
  if(provider==='gmail'){
    const raw=mimeMessage({from:mailbox.email,to:recipient,subject,body:deliveredBody,html:tracked?.html,files,replyTo:input.replyTo,listUnsubscribe:tracked?.unsubscribeUrl});
    const result=await request(mailbox,`${GMAIL}/messages/send`,{method:'POST',body:JSON.stringify({raw:b64url(raw),...(threadId?{threadId}:{})})});
    if (!result?.id) throw fail('Gmail did not confirm the message was accepted. Nothing was marked as sent.', 502);
    externalId=result.id;threadId=result.threadId||threadId||result.id;
  }else if(provider==='outlook_mail'){
    const attachments=files.map((file)=>({"@odata.type":"#microsoft.graph.fileAttachment",name:file.name,contentType:file.contentType,contentBytes:file.bytes.toString('base64')}));
    if(input.replyTo?.id){
      const draft=await request(mailbox,`${GRAPH}/me/messages/${encodeURIComponent(input.replyTo.id)}/createReply`,{method:'POST'});
      if (!draft?.id) throw fail('Outlook did not create a reply draft. Nothing was sent.', 502);
      await request(mailbox,`${GRAPH}/me/messages/${encodeURIComponent(draft.id)}`,{method:'PATCH',body:JSON.stringify({subject,body:{contentType:tracked?'HTML':'Text',content:tracked?.html||body},toRecipients:[{emailAddress:{address:recipient}}],...(attachments.length?{attachments}:{})})});
      await request(mailbox,`${GRAPH}/me/messages/${encodeURIComponent(draft.id)}/send`,{method:'POST'});
      threadId=input.threadId||threadId;
    }else{
      const message={subject,body:{contentType:tracked?'HTML':'Text',content:tracked?.html||body},toRecipients:[{emailAddress:{address:recipient}}],attachments};
      await request(mailbox,`${GRAPH}/me/sendMail`,{method:'POST',body:JSON.stringify({message,saveToSentItems:true})});
    }
  }else{
    const accountId=await zohoAccount(mailbox);let attachments=[];
    for(const file of files){
      const form=new FormData();form.append('attach',new Blob([file.bytes],{type:file.contentType}),file.name);
      const uploaded=await request(mailbox,`${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/messages/attachments?uploadType=multipart&isInline=false`,{method:'POST',body:form});
      const data=zohoData(uploaded);const list=Array.isArray(data)?data:[data];
      attachments.push(...list.map((item)=>({storeName:item.storeName,attachmentPath:item.attachmentPath,attachmentName:item.attachmentName})));
    }
    const replyId=input.replyTo?.id;
    const messagePayload={fromAddress:mailbox.email,toAddress:recipient,subject,content:tracked?.html||body,mailFormat:tracked?'html':'plaintext',encoding:'UTF-8',...(attachments.length?{attachments}:{}),...(replyId?{action:'reply'}:{})};
    const endpoint=replyId?`${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/messages/${encodeURIComponent(replyId)}`:`${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/messages`;
    const result=await request(mailbox,endpoint,{method:'POST',body:JSON.stringify(messagePayload)});
    const data=zohoData(result);
    if (![200, 201].includes(Number(result?.status?.code)) || !data?.messageId) throw fail(result?.status?.description || 'Zoho Mail did not confirm the message was accepted. Nothing was marked as sent.', 502);
    externalId=String(data.messageId);threadId=String(data?.threadId||data?.messageId||threadId||crypto.randomUUID());folderId=data?.folderId?String(data.folderId):null;
  }
  const sentAt=new Date().toISOString();
  const savedExternalId=externalId||`local-${crypto.randomUUID()}`;
  await pool.query(`INSERT INTO mailbox_messages(provider,external_message_id,thread_id,lead_id,from_email,to_email,subject,body_text,sent_at,is_read,is_outbound,attachments,internet_message_id,folder_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,true,$10::jsonb,$11,$12)
    ON CONFLICT(provider,external_message_id) DO UPDATE SET thread_id=EXCLUDED.thread_id,subject=EXCLUDED.subject,body_text=EXCLUDED.body_text,sent_at=EXCLUDED.sent_at,attachments=EXCLUDED.attachments,synced_at=NOW()`,
    [provider,savedExternalId,String(threadId||savedExternalId),lead.lead_id,mailbox.email,recipient,subject,deliveredBody,sentAt,JSON.stringify(files.map(({name,contentType})=>({name,contentType}))),internetMessageId,folderId]);
  return { sent:true,provider,leadId:lead.lead_id,leadName:lead.name,leadEmail:recipient,to:recipient,subject,body,
    threadId,externalId:savedExternalId,from:mailbox.email,sentAt,attachments:files.map(({name,contentType})=>({name,contentType})),internetMessageId,folderId };
}

async function sendBulk(provider, tenantId, pool, input) {
  await ensureTenantSchema(pool);
  if(input.consentConfirmed!==true) throw fail('Confirm that the selected recipients may be contacted by email.',400);
  const leadIds=[...new Set((Array.isArray(input.leadIds)?input.leadIds:[]).map(String))];
  const campaignName=String(input.name||'').trim();
  const subject=String(input.subject||'').trim(), body=String(input.body||'').trim();
  if(!campaignName||campaignName.length>120) throw fail('Enter a campaign name up to 120 characters.',400);
  if(!leadIds.length) throw fail('Select at least one lead with an email address.',400);
  if(leadIds.length>100) throw fail('A bulk email can include at most 100 leads.',400);
  if(leadIds.some(id=>! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) throw fail('One or more selected leads are invalid. Refresh the list and try again.',400);
  if(!subject||!body) throw fail('Enter both an email subject and message.',400);
  if(subject.length>250||body.length>100000) throw fail('Email subject or message is too long.',400);
  const {rows}=await pool.query('SELECT lead_id,name,email FROM leads WHERE lead_id=ANY($1::uuid[])',[leadIds]);
  const byId=new Map(rows.map(row=>[String(row.lead_id),row]));
  if(leadIds.some(id=>!byId.has(id)||!byId.get(id).email)) throw fail('One or more selected leads no longer have a valid email address.',400);
  trackingSecret(); mailTrackingBase();
  const suppressionRows=(await pool.query('SELECT email,reason FROM email_suppressions WHERE email=ANY($1::text[])',[[...new Set(rows.map(row=>String(row.email).trim().toLowerCase()))]])).rows;
  const suppressions=new Map(suppressionRows.map(row=>[row.email.toLowerCase(),row.reason]));
  const campaign=(await pool.query('INSERT INTO email_campaigns(name,provider,total_recipients) VALUES($1,$2,$3) RETURNING campaign_id',[campaignName,provider,leadIds.length])).rows[0];
  const campaignId=campaign.campaign_id;
  for(const leadId of leadIds){const lead=byId.get(leadId),suppressed=suppressions.has(String(lead.email).trim().toLowerCase());await pool.query("INSERT INTO email_campaign_recipients(campaign_id,lead_id,recipient_email,recipient_name,status,error) VALUES($1,$2,$3,$4,$5,$6)",[campaignId,leadId,lead.email,lead.name||null,suppressed?'suppressed':'queued',suppressed?`Do not email: ${suppressions.get(String(lead.email).trim().toLowerCase())}`:null]);}
  const results=[];
  for(const leadId of leadIds) {
    const lead=byId.get(leadId);
    if(suppressions.has(String(lead.email).trim().toLowerCase())){results.push({leadId,name:lead.name,email:lead.email,status:'suppressed',error:'Recipient is on the Do-not-email list.'});continue;}
    const personalized=(value)=>String(value).replace(/\{\{\s*(name|email)\s*\}\}/gi,(_,key)=>String(key).toLowerCase()==='name'?(lead.name||''):lead.email);
    try {
      const sent=await send(provider,tenantId,pool,{leadId,subject:personalized(subject),body:personalized(body),tracking:{tenantId,campaignId}});
      results.push({leadId,name:lead.name,email:lead.email,status:'sent',sentAt:sent.sentAt});
      await pool.query("UPDATE email_campaign_recipients SET status='sent',sent_at=NOW(),external_message_id=$3 WHERE campaign_id=$1 AND lead_id=$2",[campaignId,leadId,sent.externalId||null]);
    } catch(error) {
      results.push({leadId,name:lead.name,email:lead.email,status:'failed',error:String(error.message||'Send failed').slice(0,1000)});
      await pool.query("UPDATE email_campaign_recipients SET status='failed',error=$3 WHERE campaign_id=$1 AND lead_id=$2",[campaignId,leadId,String(error.message||'Send failed').slice(0,1000)]);
    }
  }
  const sent=results.filter(result=>result.status==='sent').length;
  const failed=results.filter(result=>result.status==='failed').length, status=failed===0?'completed':sent?'completed_with_errors':'failed';
  await pool.query('UPDATE email_campaigns SET status=$2,sent_count=$3,failed_count=$4,completed_at=NOW() WHERE campaign_id=$1',[campaignId,status,sent,failed]);
  return {campaignId,name:campaignName,provider,status,total:results.length,sent,failed,suppressed:results.filter(result=>result.status==='suppressed').length,createdAt:new Date().toISOString(),results};
}
async function listEmailCampaigns(pool) {
  await ensureTenantSchema(pool);
  return (await pool.query(`SELECT c.campaign_id AS "campaignId",c.name,c.provider,c.status,c.total_recipients AS total,c.sent_count AS sent,c.failed_count AS failed,
    COUNT(r.lead_id) FILTER (WHERE r.status='suppressed')::int AS suppressed,
    COUNT(r.lead_id) FILTER (WHERE r.opened_at IS NOT NULL)::int AS opened,COALESCE(SUM(r.open_count),0)::int AS opens,
    COUNT(r.lead_id) FILTER (WHERE r.clicked_at IS NOT NULL)::int AS clicked,COALESCE(SUM(r.click_count),0)::int AS clicks,
    COUNT(r.lead_id) FILTER (WHERE r.bounce_at IS NOT NULL)::int AS bounced,
    COUNT(r.lead_id) FILTER (WHERE r.unsubscribed_at IS NOT NULL)::int AS unsubscribed,
    c.created_at AS "createdAt",c.completed_at AS "completedAt" FROM email_campaigns c LEFT JOIN email_campaign_recipients r ON r.campaign_id=c.campaign_id
    GROUP BY c.campaign_id ORDER BY c.created_at DESC LIMIT 100`)).rows;
}

async function listEmailSuppressions(pool) {
  await ensureTenantSchema(pool);
  return (await pool.query('SELECT email,reason,source,created_at AS "createdAt" FROM email_suppressions ORDER BY created_at DESC,email')).rows;
}
async function addEmailSuppression(pool,input) {
  await ensureTenantSchema(pool);
  const email=String(input.email||'').trim().toLowerCase(),reason=String(input.reason||'Do not email').trim().slice(0,500)||'Do not email';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Enter a valid email address.',400);
  return (await pool.query(`INSERT INTO email_suppressions(email,reason,source) VALUES($1,$2,'manual') ON CONFLICT(email) DO UPDATE SET reason=CASE WHEN email_suppressions.source='unsubscribe' THEN email_suppressions.reason ELSE EXCLUDED.reason END,source=CASE WHEN email_suppressions.source='unsubscribe' THEN 'unsubscribe' ELSE 'manual' END,created_at=CASE WHEN email_suppressions.source='unsubscribe' THEN email_suppressions.created_at ELSE NOW() END RETURNING email,reason,source,created_at AS "createdAt"`,[email,reason])).rows[0];
}
async function removeEmailSuppression(pool,emailValue) {
  await ensureTenantSchema(pool);
  const email=String(emailValue||'').trim().toLowerCase();
  const result=await pool.query('DELETE FROM email_suppressions WHERE email=$1',[email]);
  if(!result.rowCount)throw fail('Do-not-email entry was not found.',404);
  return {deleted:true,email};
}

async function resolveTrackingContext(token,type) {
  const payload=readMailToken(token);
  if(payload.type!==type)throw fail('This email link is invalid.',400);
  const tenant=await resolveById(payload.tenantId);
  const pool=getTenantPool(payload.tenantId,tenant);
  await ensureTenantSchema(pool);
  const recipient=(await pool.query(`SELECT r.recipient_email FROM email_campaign_recipients r JOIN email_campaigns c ON c.campaign_id=r.campaign_id
    WHERE c.campaign_id=$1 AND r.lead_id=$2`,[payload.campaignId,payload.leadId])).rows[0];
  if(!recipient)throw fail('This email link is no longer available.',404);
  return {payload,pool,email:recipient.recipient_email};
}
async function recordEmailEvent(payload,pool,type,targetUrl=null) {
  await pool.query('INSERT INTO email_campaign_events(campaign_id,lead_id,event_type,target_url) VALUES($1,$2,$3,$4)',[payload.campaignId,payload.leadId,type,targetUrl]);
  if(type==='open')await pool.query('UPDATE email_campaign_recipients SET opened_at=COALESCE(opened_at,NOW()),open_count=open_count+1 WHERE campaign_id=$1 AND lead_id=$2',[payload.campaignId,payload.leadId]);
  if(type==='click')await pool.query('UPDATE email_campaign_recipients SET clicked_at=COALESCE(clicked_at,NOW()),click_count=click_count+1 WHERE campaign_id=$1 AND lead_id=$2',[payload.campaignId,payload.leadId]);
}
async function trackCampaignOpen(token) {
  const {payload,pool}=await resolveTrackingContext(token,'open');
  await recordEmailEvent(payload,pool,'open');
}
async function trackCampaignClick(token) {
  const {payload,pool}=await resolveTrackingContext(token,'click');
  await recordEmailEvent(payload,pool,'click',payload.url);
  return payload.url;
}
async function unsubscribeLanding(token) {
  await resolveTrackingContext(token,'unsubscribe');
  const action=`${mailTrackingBase()}/unsubscribe?token=${encodeURIComponent(token)}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe</title></head><body style="font:16px Arial,sans-serif;max-width:520px;margin:12vh auto;padding:24px;color:#27364a"><h1>Unsubscribe from marketing emails?</h1><p>Confirm below to stop marketing emails from this business.</p><form method="post" action="${escapeHtml(action)}"><button style="padding:11px 18px;background:#176b4a;color:white;border:0;border-radius:7px;font-size:15px" type="submit">Unsubscribe</button></form></body></html>`;
}
async function applyEmailUnsubscribe(token) {
  const {payload,pool,email}=await resolveTrackingContext(token,'unsubscribe');
  const existing=(await pool.query('SELECT source FROM email_suppressions WHERE email=$1',[email.toLowerCase()])).rows[0];
  await pool.query(`INSERT INTO email_suppressions(email,reason,source,lead_id,campaign_id) VALUES($1,'Unsubscribed from campaign email','unsubscribe',$2,$3)
    ON CONFLICT(email) DO UPDATE SET reason=CASE WHEN email_suppressions.source='unsubscribe' THEN email_suppressions.reason ELSE EXCLUDED.reason END,source='unsubscribe',lead_id=COALESCE(email_suppressions.lead_id,EXCLUDED.lead_id),campaign_id=EXCLUDED.campaign_id,created_at=CASE WHEN email_suppressions.source='unsubscribe' THEN email_suppressions.created_at ELSE NOW() END`,[email.toLowerCase(),payload.leadId,payload.campaignId]);
  await pool.query('UPDATE email_campaign_recipients SET unsubscribed_at=COALESCE(unsubscribed_at,NOW()) WHERE campaign_id=$1 AND lead_id=$2',[payload.campaignId,payload.leadId]);
  if(existing?.source!=='unsubscribe')await recordEmailEvent(payload,pool,'unsubscribe');
  return '<!doctype html><html><head><meta charset="utf-8"><title>Unsubscribed</title></head><body style="font:16px Arial,sans-serif;max-width:520px;margin:12vh auto;padding:24px;color:#27364a"><h1>You are unsubscribed</h1><p>This address will be excluded from future bulk email campaigns.</p></body></html>';
}

async function markRead(provider, tenantId, pool, leadId, threadIdOrIds) {
  await ensureTenantSchema(pool);
  const mailbox=await mail.mailboxContext(provider,tenantId);
  const threadIds=[...new Set((Array.isArray(threadIdOrIds)?threadIdOrIds:[threadIdOrIds]).map(String).filter(Boolean))];
  if (!threadIds.length) throw fail('Conversation thread was not found.', 404);
  const {rows}=await pool.query(`SELECT external_message_id,folder_id FROM mailbox_messages WHERE provider=$1 AND lead_id=$2 AND thread_id=ANY($3::text[]) AND is_read=false AND is_outbound=false`,[provider,leadId,threadIds]);
  if(provider==='gmail'){
    for(const row of rows)await request(mailbox,`${GMAIL}/messages/${encodeURIComponent(row.external_message_id)}/modify`,{method:'POST',body:JSON.stringify({removeLabelIds:['UNREAD']})});
  }else if(provider==='outlook_mail'){
    for(const row of rows)await request(mailbox,`${GRAPH}/me/messages/${encodeURIComponent(row.external_message_id)}`,{method:'PATCH',body:JSON.stringify({isRead:true})});
  }else if(rows.length){
    const accountId=await zohoAccount(mailbox);
    await request(mailbox,`${mailbox.apiBase}/accounts/${encodeURIComponent(accountId)}/updatemessage`,{method:'PUT',body:JSON.stringify({mode:'markAsRead',messageId:rows.map((row)=>row.external_message_id)})});
  }
  await pool.query(`UPDATE mailbox_messages SET is_read=true,synced_at=NOW() WHERE provider=$1 AND lead_id=$2 AND thread_id=ANY($3::text[])`,[provider,leadId,threadIds]);
  return {read:true};
}

module.exports={inbox,leadMail,send,sendBulk,listEmailCampaigns,listEmailSuppressions,addEmailSuppression,removeEmailSuppression,trackCampaignOpen,trackCampaignClick,unsubscribeLanding,applyEmailUnsubscribe,listEmailTemplates,createEmailTemplate,updateEmailTemplate,deleteEmailTemplate,markRead};
