/**
 * backend/src/modules/calling/dialer.service.js
 *
 * Auto dialer (TCN "Lead Drip"). A campaign is created once in TCN; lists are
 * then added to it from an Excel/CSV file or from picked leads. TCN dials every
 * number itself, moves on when nobody answers, and connects answered calls to a
 * Ready agent. This service:
 *   - creates campaigns and reads uploaded files (columns matched by the user),
 *   - checks numbers, removes duplicates, optionally creates leads,
 *   - sends the list to TCN in the background (calling.worker.js),
 *   - keeps every number's latest result from TCN's call result webhook.
 */

const ExcelJS = require('exceljs');
const ApiError = require('../../common/errors/ApiError');
const secretBox = require('../../common/utils/secretBox');
const { resolveById } = require('../../infrastructure/tenant/TenantResolver');
const { getTenantPool } = require('../../infrastructure/tenant/TenantConnectionManager');
const crmRepository = require('../crm/repositories');
const callingRepository = require('./calling.repository');
const dialerRepository = require('./dialer.repository');
const tcn = require('./tcn.client');
const { toE164, toLocalNumber, last10 } = require('./calling.utils');

const MAX_ROWS = 10000;
const MAX_COLUMNS = 40;
const MAX_CELL_LENGTH = 200;
const PUSH_BATCH_SIZE = 1000;
const PREVIEW_ROWS = 5;
const MAX_ROW_ERRORS = 50;
const DEFAULT_COLUMNS = 'Phone Number,Customer Name';

const NOT_SET_UP = 'The auto dialer has not been set up for your company yet. Please contact your service provider.';

// ── Setup ────────────────────────────────────────────────────────────────────

/** TCN import template columns, e.g. ["Phone Number", "Customer Name", "Emi"]. */
function templateColumns(dialer) {
  return String(dialer?.lead_drip_columns || DEFAULT_COLUMNS).split(',').map((c) => c.trim()).filter(Boolean);
}

const isPhoneColumn = (name) => /phone|mobile|number|contact/i.test(name);
const isNameColumn = (name) => /name/i.test(name);

function phoneColumnOf(columns) {
  return columns.find(isPhoneColumn) || columns[0];
}

/** Calling must be on and the Lead Drip login saved by the Super Admin. */
async function dialerContext(tenantId) {
  const config = await callingRepository.findConfig(tenantId);
  if (!config || config.status !== 'active') {
    throw ApiError.conflict('Calling is not turned on for your company.', 'CALLING_NOT_AVAILABLE');
  }
  const dialer = await callingRepository.findDialerSettings(tenantId);
  if (!dialer?.lead_drip_token_encrypted || !dialer.backoffice_url
    || !dialer.import_template_number || !dialer.schedule_template_number) {
    throw ApiError.conflict(NOT_SET_UP, 'CALLING_DIALER_NOT_SET_UP');
  }
  const columns = templateColumns(dialer);
  return {
    countryCode: config.default_country_code || '91',
    dialer,
    columns,
    phoneColumn: phoneColumnOf(columns),
    token: () => secretBox.decrypt(dialer.lead_drip_token_encrypted),
  };
}

/** For the page: is the dialer ready, and which columns does TCN expect? */
async function getSetup(tenantId) {
  try {
    const ctx = await dialerContext(tenantId);
    return { ready: true, columns: ctx.columns, phoneColumn: ctx.phoneColumn, maxRows: MAX_ROWS };
  } catch (err) {
    if (err instanceof ApiError) return { ready: false, message: err.message, columns: [], maxRows: MAX_ROWS };
    throw err;
  }
}

/** Lead Drip failures in words people can act on. */
function toDialerError(err) {
  if (!(err instanceof tcn.TcnError)) return err;
  if (err.code === 'TCN_DIALER_AUTH') {
    return ApiError.conflict('The auto dialer login was not accepted by the phone service. Please contact your service provider.', 'CALLING_DIALER_AUTH');
  }
  if (err.code === 'TCN_TIMEOUT' || err.code === 'TCN_UNREACHABLE') {
    return new ApiError(503, 'CALLING_PROVIDER_UNAVAILABLE', 'The phone service is not responding. Please try again in a minute.');
  }
  return new ApiError(502, 'CALLING_DIALER_FAILED', `The phone service could not complete this: ${err.message}`);
}

const campaignFields = (ctx, description) => ({
  description,
  country: ctx.dialer.lead_drip_country || '',
  importTemplate: ctx.dialer.import_template_number,
  columns: ctx.columns,
});

// ── Campaigns ────────────────────────────────────────────────────────────────

function campaignView(row, stats) {
  const s = stats || row;
  return {
    campaignId: row.campaign_id,
    name: row.name,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    createdBy: row.created_by_name || null,
    lastPushedAt: row.last_pushed_at,
    stats: {
      total: s.total || 0,
      queued: s.queued || 0,
      waiting: s.waiting || 0,
      connected: s.connected || 0,
      noAnswer: s.no_answer || 0,
      busy: s.busy || 0,
      failed: s.failed || 0,
      blocked: s.blocked || 0,
      notSent: s.not_sent || 0,
    },
  };
}

async function listCampaigns(pool) {
  const rows = await dialerRepository.listCampaigns(pool);
  return rows.map((row) => campaignView(row));
}

async function createCampaign(tenantId, pool, userId, { name, description }) {
  const ctx = await dialerContext(tenantId);
  const title = String(name).trim().slice(0, 160);
  let taskSid;
  try {
    taskSid = await tcn.createDialerCampaign({ backoffice_url: ctx.dialer.backoffice_url }, ctx.token(), {
      ...campaignFields(ctx, title.slice(0, 120)),
      scheduleTemplate: ctx.dialer.schedule_template_number,
    });
  } catch (err) {
    throw toDialerError(err);
  }
  if (!taskSid) throw new ApiError(502, 'CALLING_DIALER_FAILED', 'The phone service did not return a campaign number. Please try again.');
  const campaign = await dialerRepository.insertCampaign(pool, { taskSid, name: title, description, createdBy: userId });
  return campaignView(campaign, dialerRepository.EMPTY_STATS);
}

async function requireCampaign(pool, campaignId) {
  const campaign = await dialerRepository.findCampaign(pool, campaignId);
  if (!campaign) throw ApiError.notFound('Campaign not found.', 'DIALER_CAMPAIGN_NOT_FOUND');
  return campaign;
}

async function requireActiveCampaign(pool, campaignId) {
  const campaign = await requireCampaign(pool, campaignId);
  if (campaign.status !== 'active' || !campaign.provider_task_sid) {
    throw ApiError.conflict('This campaign is closed. Create a new campaign to add numbers.', 'DIALER_CAMPAIGN_CLOSED');
  }
  return campaign;
}

async function getCampaign(pool, campaignId) {
  const campaign = await requireCampaign(pool, campaignId);
  const [stats, uploads] = await Promise.all([
    dialerRepository.campaignStats(pool, campaignId),
    dialerRepository.listUploads(pool, campaignId),
  ]);
  return {
    ...campaignView(campaign, stats),
    uploads: uploads.map((u) => ({
      uploadId: u.upload_id,
      source: u.source,
      fileName: u.file_name,
      status: u.status,
      totalRows: u.total_rows,
      validRows: u.valid_rows,
      invalidRows: u.invalid_rows,
      duplicateRows: u.duplicate_rows,
      sentRows: u.sent_rows,
      leadsCreated: u.leads_created,
      error: u.error,
      createdAt: u.created_at,
      createdBy: u.created_by_name,
    })),
  };
}

/** Stop adding numbers (TCN keeps dialing numbers already sent until its own campaign ends). */
async function archiveCampaign(pool, campaignId) {
  await requireCampaign(pool, campaignId);
  await dialerRepository.updateCampaign(pool, campaignId, { status: 'archived' });
  return { archived: true };
}

async function listContacts(pool, campaignId, query) {
  await requireCampaign(pool, campaignId);
  const result = await dialerRepository.listContacts(pool, campaignId, query);
  return {
    contacts: result.contacts.map((c) => ({
      contactId: c.contact_id,
      leadId: c.lead_id,
      leadName: c.lead_name,
      phone: c.phone,
      name: c.name || c.lead_name,
      status: c.status,
      attempts: c.attempts,
      lastResult: c.last_result,
      lastCalledAt: c.last_called_at,
      lastCallId: c.last_call_id,
      error: c.error,
      sentAt: c.sent_at,
    })),
    pagination: result.pagination,
  };
}

// ── Reading an Excel / CSV file ──────────────────────────────────────────────

/** Excel cell -> plain text. */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const d = value;
    return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
  }
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if (value.text !== undefined) return cellText(value.text);
    if (value.result !== undefined) return cellText(value.result);
    if (value.error) return '';
    return '';
  }
  if (typeof value === 'number' && Number.isInteger(value)) return String(value);
  return String(value);
}

/** Minimal CSV reader: quotes, escaped quotes, commas and new lines inside quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i += 1; } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function readRows(file) {
  const name = String(file.originalname || '').toLowerCase();
  if (name.endsWith('.csv')) return parseCsv(file.buffer.toString('utf8'));
  if (name.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(file.buffer);
    } catch (_) {
      throw ApiError.badRequest('This Excel file could not be read. Save it again as .xlsx and retry.', 'DIALER_FILE_UNREADABLE');
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const rows = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      // row.values is 1-based; index 0 is always empty.
      rows.push((row.values || []).slice(1).map(cellText));
    });
    return rows;
  }
  throw ApiError.badRequest('Please upload an Excel (.xlsx) or CSV (.csv) file.', 'DIALER_FILE_TYPE');
}

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CELL_LENGTH);
const normalise = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Best guess of which file column fills each TCN column. */
function suggestColumnMap(columns, headers) {
  const used = new Set();
  const map = {};
  const pick = (test) => headers.findIndex((h, i) => !used.has(i) && test(h));
  for (const column of columns) {
    let index = pick((h) => normalise(h) === normalise(column));
    if (index < 0 && isPhoneColumn(column)) index = pick((h) => isPhoneColumn(h));
    if (index < 0 && isNameColumn(column)) index = pick((h) => isNameColumn(h));
    if (index < 0) index = pick((h) => normalise(h) && (normalise(h).includes(normalise(column)) || normalise(column).includes(normalise(h))));
    map[column] = index >= 0 ? index : null;
    if (index >= 0) used.add(index);
  }
  return map;
}

/** Step 1: read the file and keep its rows until the columns are matched. */
async function readUploadFile(tenantId, pool, userId, campaignId, file) {
  const ctx = await dialerContext(tenantId);
  await requireActiveCampaign(pool, campaignId);
  if (!file?.buffer?.length) throw ApiError.badRequest('Choose a file to upload.', 'DIALER_FILE_MISSING');

  const rows = (await readRows(file)).filter((row) => row.some((cell) => clean(cell)));
  if (rows.length < 2) throw ApiError.badRequest('The file needs a header row and at least one number.', 'DIALER_FILE_EMPTY');
  const headers = rows[0].slice(0, MAX_COLUMNS).map((h, i) => clean(h) || `Column ${i + 1}`);
  const dataRows = rows.slice(1).map((row) => headers.map((_, i) => clean(row[i])));
  if (dataRows.length > MAX_ROWS) {
    throw ApiError.badRequest(`The file has ${dataRows.length} rows. Upload at most ${MAX_ROWS} rows at a time.`, 'DIALER_FILE_TOO_LARGE');
  }

  const upload = await dialerRepository.insertUpload(pool, {
    campaignId,
    source: 'file',
    fileName: String(file.originalname || 'upload').slice(0, 200),
    status: 'draft',
    totalRows: dataRows.length,
    headers,
    rawRows: dataRows,
    createdBy: userId,
  });
  return {
    uploadId: upload.upload_id,
    fileName: upload.file_name,
    totalRows: dataRows.length,
    headers,
    sampleRows: dataRows.slice(0, PREVIEW_ROWS),
    columns: ctx.columns,
    phoneColumn: ctx.phoneColumn,
    suggestedMap: suggestColumnMap(ctx.columns, headers),
  };
}

/**
 * Step 2: apply the column matching, check every number and queue the list.
 * columnMap: { "<TCN column>": <file column index> | null }
 */
async function confirmUpload(tenantId, pool, campaignId, uploadId, { columnMap, createLeads }) {
  const ctx = await dialerContext(tenantId);
  await requireActiveCampaign(pool, campaignId);
  const upload = await dialerRepository.findUploadWithRows(pool, campaignId, uploadId);
  if (!upload || upload.status !== 'draft' || !Array.isArray(upload.raw_rows)) {
    throw ApiError.notFound('This upload has expired. Please upload the file again.', 'DIALER_UPLOAD_NOT_FOUND');
  }
  const headerCount = (upload.headers || []).length;
  const map = {};
  for (const column of ctx.columns) {
    const index = columnMap?.[column];
    map[column] = Number.isInteger(index) && index >= 0 && index < headerCount ? index : null;
  }
  if (map[ctx.phoneColumn] === null) {
    throw ApiError.badRequest(`Choose which column has the ${ctx.phoneColumn}.`, 'DIALER_PHONE_COLUMN_REQUIRED');
  }
  const nameColumn = ctx.columns.find(isNameColumn);

  const errors = [];
  const seen = new Set();
  const candidates = [];
  let invalid = 0;
  let duplicates = 0;
  upload.raw_rows.forEach((row, i) => {
    const rawPhone = row[map[ctx.phoneColumn]];
    const phone = toLocalNumber(rawPhone, ctx.countryCode);
    if (!phone) {
      invalid += 1;
      if (errors.length < MAX_ROW_ERRORS) {
        errors.push({ row: i + 2, value: rawPhone || '', reason: rawPhone ? 'Not a 10-digit mobile number' : 'No phone number' });
      }
      return;
    }
    if (seen.has(phone)) { duplicates += 1; return; }
    seen.add(phone);
    const rowData = {};
    for (const column of ctx.columns) rowData[column] = map[column] === null ? '' : row[map[column]] || '';
    rowData[ctx.phoneColumn] = phone;
    candidates.push({ phone, name: nameColumn ? rowData[nameColumn] : '', rowData });
  });

  // Already in this campaign from an earlier upload.
  const existing = await dialerRepository.existingPhones(pool, campaignId, candidates.map((c) => c.phone));
  const fresh = candidates.filter((c) => !existing.has(c.phone));
  duplicates += candidates.length - fresh.length;

  // Link to existing leads by phone.
  const leads = await dialerRepository.findLeadsByPhones(pool, fresh.map((c) => c.phone));
  const contacts = fresh.map((c) => {
    const lead = leads.get(c.phone);
    return { ...c, leadId: lead?.lead_id || null, name: c.name || lead?.name || '' };
  });

  const added = await dialerRepository.insertContacts(pool, campaignId, uploadId, contacts);
  duplicates += contacts.length - added;
  const updated = await dialerRepository.updateUpload(pool, uploadId, {
    status: added ? 'queued' : 'sent',
    validRows: added,
    invalidRows: invalid,
    duplicateRows: duplicates,
    columnMap: map,
    createLeads: createLeads !== false,
    clearRows: true,
    error: added ? '' : 'No new numbers to send.',
  });
  await dialerRepository.updateCampaign(pool, campaignId, {});
  return {
    uploadId,
    status: updated.status,
    totalRows: upload.total_rows,
    queued: added,
    invalid,
    duplicates,
    matchedLeads: contacts.filter((c) => c.leadId).length,
    errors,
  };
}

/** Leads picked on the Leads page -> this campaign. */
async function addLeads(tenantId, pool, userId, campaignId, { leadIds }) {
  const ctx = await dialerContext(tenantId);
  await requireActiveCampaign(pool, campaignId);
  const leads = await dialerRepository.findLeadsByIds(pool, leadIds);
  const nameColumn = ctx.columns.find(isNameColumn);
  const seen = new Set();
  const contacts = [];
  for (const lead of leads) {
    const phone = toLocalNumber(lead.phone, ctx.countryCode);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const rowData = Object.fromEntries(ctx.columns.map((column) => [column, '']));
    rowData[ctx.phoneColumn] = phone;
    if (nameColumn) rowData[nameColumn] = lead.name || '';
    contacts.push({ phone, name: lead.name, leadId: lead.lead_id, rowData });
  }
  if (!contacts.length) {
    throw ApiError.badRequest('None of the chosen leads has a valid 10-digit phone number.', 'CALLING_DIALER_NO_NUMBERS');
  }

  const upload = await dialerRepository.insertUpload(pool, {
    campaignId, source: 'leads', status: 'draft', totalRows: leadIds.length, createLeads: false, createdBy: userId,
  });
  const added = await dialerRepository.insertContacts(pool, campaignId, upload.upload_id, contacts);
  await dialerRepository.updateUpload(pool, upload.upload_id, {
    status: added ? 'queued' : 'sent',
    validRows: added,
    invalidRows: leadIds.length - leads.length + (leads.length - seen.size),
    duplicateRows: contacts.length - added,
    error: added ? '' : 'These leads are already in the campaign.',
  });
  await dialerRepository.updateCampaign(pool, campaignId, {});
  return { campaignId, uploadId: upload.upload_id, queued: added, skipped: leadIds.length - added };
}

/** Leads page shortcut: a new campaign with the picked leads. */
async function addLeadsToNewCampaign(tenantId, pool, userId, { leadIds, name }) {
  const title = (name || `Leads ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`).trim();
  const campaign = await createCampaign(tenantId, pool, userId, { name: title });
  return addLeads(tenantId, pool, userId, campaign.campaignId, { leadIds });
}

// ── Sending to TCN (background) ──────────────────────────────────────────────

async function companyPool(tenantId) {
  return getTenantPool(tenantId, await resolveById(tenantId));
}

/** New leads for numbers that matched none (owner = the person who uploaded). */
async function createMissingLeads(pool, upload, ctx) {
  const missing = await dialerRepository.listUploadContactsWithoutLead(pool, upload.upload_id);
  let created = 0;
  const auth = { tenantPool: pool, userId: upload.created_by || null };
  for (const contact of missing) {
    try {
      const result = await crmRepository.createLead(auth, {
        name: contact.name || `Auto dialer ${contact.phone}`,
        phone: toE164(contact.phone, ctx.countryCode) || contact.phone,
        source: 'Auto Dialer',
        captureMethod: 'import',
        ownerUserId: upload.created_by || null,
        sourceDetails: { autoDialer: { campaignId: upload.campaign_id, uploadId: upload.upload_id } },
      });
      const leadId = result?.rows?.[0]?.lead_id;
      if (leadId) {
        await dialerRepository.setContactLead(pool, contact.contact_id, leadId);
        created += 1;
      }
    } catch (err) {
      console.error('[dialer] Could not create lead for a number', { uploadId: upload.upload_id, error: err.message });
    }
  }
  return created;
}

async function sendUpload(tenantId, pool, upload) {
  let ctx;
  try {
    ctx = await dialerContext(tenantId);
  } catch (err) {
    await dialerRepository.updateUpload(pool, upload.upload_id, { status: 'failed', error: err.message });
    return 0;
  }
  const campaign = await dialerRepository.findCampaign(pool, upload.campaign_id);
  if (!campaign?.provider_task_sid) {
    await dialerRepository.updateUpload(pool, upload.upload_id, { status: 'failed', error: 'The campaign is missing in the phone service.' });
    return 0;
  }

  const leadsCreated = upload.create_leads ? await createMissingLeads(pool, upload, ctx) : 0;
  const dialerConfig = { backoffice_url: ctx.dialer.backoffice_url };
  let error = '';
  let sentNow = 0;
  for (;;) {
    const batch = await dialerRepository.nextQueuedContacts(pool, upload.upload_id, PUSH_BATCH_SIZE);
    if (!batch.length) break;
    const ids = batch.map((c) => c.contact_id);
    try {
      await tcn.addDialerLeads(dialerConfig, ctx.token(), {
        ...campaignFields(ctx, campaign.name.slice(0, 120)),
        taskSid: campaign.provider_task_sid,
        rows: batch.map((c) => ctx.columns.map((column) => (column === ctx.phoneColumn ? c.phone : c.row_data?.[column] ?? ''))),
      });
      await dialerRepository.markContactsSent(pool, ids);
      sentNow += ids.length;
    } catch (err) {
      error = toDialerError(err).message;
      await dialerRepository.markContactsNotSent(pool, ids, error);
      // A refused login fails every batch the same way.
      if (err instanceof tcn.TcnError && err.code === 'TCN_DIALER_AUTH') {
        const rest = await dialerRepository.nextQueuedContacts(pool, upload.upload_id, MAX_ROWS);
        if (rest.length) await dialerRepository.markContactsNotSent(pool, rest.map((c) => c.contact_id), error);
        break;
      }
    }
  }

  const counts = await dialerRepository.countUploadContacts(pool, upload.upload_id);
  await dialerRepository.updateUpload(pool, upload.upload_id, {
    status: counts.sent > 0 ? 'sent' : 'failed',
    sentRows: counts.sent,
    leadsCreated,
    error,
  });
  await dialerRepository.updateCampaign(pool, upload.campaign_id, { pushed: sentNow > 0 });
  return sentNow;
}

/** Called by calling.worker.js: sends queued uploads to TCN for every company. */
async function processUploads() {
  let sent = 0;
  for (const tenantId of await callingRepository.listCallingTenantIds()) {
    try {
      const pool = await companyPool(tenantId);
      const uploads = await dialerRepository.claimQueuedUploads(pool);
      for (const upload of uploads) {
        try {
          sent += await sendUpload(tenantId, pool, upload);
        } catch (err) {
          console.error('[dialer] Upload could not be sent', { tenantId, uploadId: upload.upload_id, error: err.message });
          await dialerRepository.updateUpload(pool, upload.upload_id, { status: 'failed', error: 'Sending failed. Please try again.' }).catch(() => {});
        }
      }
      await dialerRepository.deleteStaleDraftUploads(pool).catch(() => {});
    } catch (err) {
      console.error('[dialer] Could not process uploads', { tenantId, error: err.message });
    }
  }
  return { sent };
}

// ── Results ──────────────────────────────────────────────────────────────────

/** Call status -> campaign number status. */
function contactStatusFor(callStatus, reason) {
  switch (callStatus) {
    case 'answered':
    case 'completed':
    case 'dropped':
      return 'connected';
    case 'busy':
      return 'busy';
    case 'blocked':
      return 'blocked';
    case 'failed':
      return /invalid/i.test(reason || '') ? 'invalid' : 'failed';
    case 'no_answer':
    case 'missed':
    case 'rejected':
    case 'canceled':
      return 'no_answer';
    default:
      return null;
  }
}

/**
 * Saves a call's result on the campaign number it belongs to (if any).
 * Returns the campaign id, so the call log can be linked to it.
 */
async function recordCallResult(pool, { phone, leadId, callId, callStatus, reason, result, taskSid, countAttempt = true }) {
  const status = contactStatusFor(callStatus, reason);
  const number = last10(phone);
  if (!status || (!number && !leadId)) return null;
  const contact = (taskSid && await dialerRepository.findContactForCall(pool, { phone: number, leadId, taskSid }))
    || await dialerRepository.findContactForCall(pool, { phone: number, leadId });
  if (!contact) return null;
  await dialerRepository.recordContactResult(pool, contact.contact_id, {
    status, result: (result || reason || '').slice(0, 160) || null, callId, countAttempt,
  });
  return contact.campaign_id;
}

// ── Export ───────────────────────────────────────────────────────────────────

const CONTACT_STATUS_LABEL = {
  queued: 'Waiting to send',
  sent: 'Waiting for call',
  connected: 'Connected',
  no_answer: 'No answer',
  busy: 'Busy',
  failed: 'Failed',
  invalid: 'Invalid number',
  blocked: 'Blocked',
  not_sent: 'Not sent',
};

async function exportContacts(pool, campaignId) {
  const campaign = await requireCampaign(pool, campaignId);
  const rows = await dialerRepository.listAllContacts(pool, campaignId);
  const extra = [...new Set(rows.flatMap((r) => Object.keys(r.row_data || {})))];
  const esc = (v) => {
    const text = String(v ?? '');
    // Leading = + - @ would run as a formula in Excel.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = ['Phone', 'Name', 'Result', 'Attempts', 'Last result', 'Last called', 'Sent', 'Error', ...extra];
  const lines = rows.map((r) => [
    r.phone, r.name || r.lead_name || '', CONTACT_STATUS_LABEL[r.status] || r.status, r.attempts,
    r.last_result || '', r.last_called_at ? new Date(r.last_called_at).toISOString() : '',
    r.sent_at ? new Date(r.sent_at).toISOString() : '', r.error || '',
    ...extra.map((key) => r.row_data?.[key] ?? ''),
  ].map(esc).join(','));
  const safeName = campaign.name.replace(/[^\w-]+/g, '_').slice(0, 60) || 'campaign';
  return { fileName: `${safeName}_results.csv`, csv: `${[header.map(esc).join(','), ...lines].join('\n')}\n` };
}

module.exports = {
  getSetup,
  listCampaigns,
  createCampaign,
  getCampaign,
  archiveCampaign,
  listContacts,
  readUploadFile,
  confirmUpload,
  addLeads,
  addLeadsToNewCampaign,
  processUploads,
  recordCallResult,
  exportContacts,
  _internals: { parseCsv, suggestColumnMap, contactStatusFor, templateColumns, cellText },
};
