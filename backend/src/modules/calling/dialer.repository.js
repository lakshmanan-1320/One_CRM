/**
 * backend/src/modules/calling/dialer.repository.js
 *
 * Auto dialer data in the company database: campaigns (one TCN Lead Drip
 * campaign each), uploads (a file or picked leads) and contacts (every number
 * and how its last call went). All functions take the company's `pool`.
 */

const CAMPAIGN_COLUMNS = `
  c.campaign_id, c.provider_task_sid, c.name, c.description, c.status, c.lead_count,
  c.created_by, c.created_at, c.updated_at, c.last_pushed_at
`;

/** Per-campaign number counts by result. */
const STATS_SELECT = `
  COUNT(*)::int AS total,
  COUNT(*) FILTER (WHERE status = 'queued')::int AS queued,
  COUNT(*) FILTER (WHERE status = 'sent')::int AS waiting,
  COUNT(*) FILTER (WHERE status = 'connected')::int AS connected,
  COUNT(*) FILTER (WHERE status = 'no_answer')::int AS no_answer,
  COUNT(*) FILTER (WHERE status = 'busy')::int AS busy,
  COUNT(*) FILTER (WHERE status IN ('failed', 'invalid'))::int AS failed,
  COUNT(*) FILTER (WHERE status = 'blocked')::int AS blocked,
  COUNT(*) FILTER (WHERE status = 'not_sent')::int AS not_sent
`;

const EMPTY_STATS = { total: 0, queued: 0, waiting: 0, connected: 0, no_answer: 0, busy: 0, failed: 0, blocked: 0, not_sent: 0 };

// ── Campaigns ────────────────────────────────────────────────────────────────

async function listCampaigns(pool) {
  const { rows } = await pool.query(
    `SELECT ${CAMPAIGN_COLUMNS}, u.user_name AS created_by_name, s.*
       FROM call_campaigns c
       LEFT JOIN users u ON u.user_id = c.created_by
       LEFT JOIN LATERAL (
         SELECT ${STATS_SELECT} FROM call_campaign_contacts WHERE campaign_id = c.campaign_id
       ) s ON TRUE
      ORDER BY c.created_at DESC`
  );
  return rows;
}

async function findCampaign(pool, campaignId) {
  const { rows } = await pool.query(
    `SELECT ${CAMPAIGN_COLUMNS}, u.user_name AS created_by_name
       FROM call_campaigns c
       LEFT JOIN users u ON u.user_id = c.created_by
      WHERE c.campaign_id = $1`,
    [campaignId]
  );
  return rows[0] || null;
}

async function insertCampaign(pool, { taskSid, name, description, createdBy }) {
  const { rows } = await pool.query(
    `INSERT INTO call_campaigns (provider_task_sid, name, description, created_by, status)
     VALUES ($1, $2, $3, $4, 'active')
     RETURNING campaign_id`,
    [taskSid, name, description || null, createdBy || null]
  );
  return findCampaign(pool, rows[0].campaign_id);
}

async function updateCampaign(pool, campaignId, { status, pushed }) {
  await pool.query(
    `UPDATE call_campaigns SET
       status = COALESCE($2, status),
       last_pushed_at = CASE WHEN $3 THEN NOW() ELSE last_pushed_at END,
       lead_count = (SELECT COUNT(*) FROM call_campaign_contacts WHERE campaign_id = $1),
       updated_at = NOW()
     WHERE campaign_id = $1`,
    [campaignId, status || null, Boolean(pushed)]
  );
}

async function campaignStats(pool, campaignId) {
  const { rows } = await pool.query(
    `SELECT ${STATS_SELECT} FROM call_campaign_contacts WHERE campaign_id = $1`,
    [campaignId]
  );
  return rows[0] || { ...EMPTY_STATS };
}

// ── Uploads ──────────────────────────────────────────────────────────────────

const UPLOAD_COLUMNS = `
  upload_id, campaign_id, source, file_name, status, total_rows, valid_rows, invalid_rows,
  duplicate_rows, sent_rows, leads_created, column_map, create_leads, error, created_by, created_at, updated_at
`;

async function insertUpload(pool, upload) {
  const { rows } = await pool.query(
    `INSERT INTO call_campaign_uploads
       (campaign_id, source, file_name, status, total_rows, headers, raw_rows, create_leads, created_by)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
     RETURNING ${UPLOAD_COLUMNS}`,
    [
      upload.campaignId, upload.source, upload.fileName || null, upload.status, upload.totalRows || 0,
      upload.headers ? JSON.stringify(upload.headers) : null,
      upload.rawRows ? JSON.stringify(upload.rawRows) : null,
      upload.createLeads !== false, upload.createdBy || null,
    ]
  );
  return rows[0];
}

/** With the file's rows (only needed while matching columns). */
async function findUploadWithRows(pool, campaignId, uploadId) {
  const { rows } = await pool.query(
    `SELECT ${UPLOAD_COLUMNS}, headers, raw_rows FROM call_campaign_uploads
      WHERE upload_id = $1 AND campaign_id = $2`,
    [uploadId, campaignId]
  );
  return rows[0] || null;
}

async function listUploads(pool, campaignId) {
  const { rows } = await pool.query(
    `SELECT cu.upload_id, cu.source, cu.file_name, cu.status, cu.total_rows, cu.valid_rows, cu.invalid_rows,
            cu.duplicate_rows, cu.sent_rows, cu.leads_created, cu.error, cu.created_at, cu.updated_at,
            u.user_name AS created_by_name
       FROM call_campaign_uploads cu
       LEFT JOIN users u ON u.user_id = cu.created_by
      WHERE cu.campaign_id = $1 AND cu.status <> 'draft'
      ORDER BY cu.created_at DESC
      LIMIT 50`,
    [campaignId]
  );
  return rows;
}

async function updateUpload(pool, uploadId, fields) {
  const { rows } = await pool.query(
    `UPDATE call_campaign_uploads SET
       status = COALESCE($2, status),
       valid_rows = COALESCE($3, valid_rows),
       invalid_rows = COALESCE($4, invalid_rows),
       duplicate_rows = COALESCE($5, duplicate_rows),
       sent_rows = COALESCE($6, sent_rows),
       leads_created = COALESCE($7, leads_created),
       column_map = COALESCE($8::jsonb, column_map),
       create_leads = COALESCE($9, create_leads),
       error = CASE WHEN $10::text IS NULL THEN error ELSE NULLIF($10::text, '') END,
       raw_rows = CASE WHEN $11 THEN NULL ELSE raw_rows END,
       updated_at = NOW()
     WHERE upload_id = $1
     RETURNING ${UPLOAD_COLUMNS}`,
    [
      uploadId, fields.status ?? null, fields.validRows ?? null, fields.invalidRows ?? null,
      fields.duplicateRows ?? null, fields.sentRows ?? null, fields.leadsCreated ?? null,
      fields.columnMap ? JSON.stringify(fields.columnMap) : null,
      fields.createLeads ?? null, fields.error ?? null, Boolean(fields.clearRows),
    ]
  );
  return rows[0] || null;
}

/** Takes queued uploads for sending (safe if two workers run at once). */
async function claimQueuedUploads(pool, limit = 3) {
  const { rows } = await pool.query(
    `UPDATE call_campaign_uploads SET status = 'sending', updated_at = NOW()
      WHERE upload_id IN (
        SELECT upload_id FROM call_campaign_uploads
         WHERE status = 'queued'
            OR (status = 'sending' AND updated_at < NOW() - INTERVAL '15 minutes')
         ORDER BY created_at
         LIMIT $1
         FOR UPDATE SKIP LOCKED)
     RETURNING ${UPLOAD_COLUMNS}`,
    [limit]
  );
  return rows;
}

/** Throws away file uploads whose columns were never matched. */
async function deleteStaleDraftUploads(pool, hours = 24) {
  await pool.query(
    `DELETE FROM call_campaign_uploads
      WHERE status = 'draft' AND created_at < NOW() - make_interval(hours => $1::int)`,
    [hours]
  );
}

// ── Contacts ─────────────────────────────────────────────────────────────────

/** Numbers already in the campaign (10 digits). */
async function existingPhones(pool, campaignId, phones) {
  if (!phones.length) return new Set();
  const { rows } = await pool.query(
    'SELECT phone FROM call_campaign_contacts WHERE campaign_id = $1 AND phone = ANY($2::text[])',
    [campaignId, phones]
  );
  return new Set(rows.map((row) => row.phone));
}

/** Existing leads by the last 10 digits of their phone: Map(phone -> lead). */
async function findLeadsByPhones(pool, phones) {
  if (!phones.length) return new Map();
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (p) lead_id, name, p
       FROM (SELECT lead_id, name, created_at,
                    RIGHT(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 10) AS p
               FROM leads) l
      WHERE p = ANY($1::text[])
      ORDER BY p, created_at DESC`,
    [phones]
  );
  return new Map(rows.map((row) => [row.p, row]));
}

async function findLeadsByIds(pool, leadIds) {
  const { rows } = await pool.query(
    'SELECT lead_id, name, phone FROM leads WHERE lead_id = ANY($1::uuid[])',
    [leadIds]
  );
  return rows;
}

/** Adds numbers to a campaign; numbers already in it are skipped. Returns how many were added. */
async function insertContacts(pool, campaignId, uploadId, contacts) {
  if (!contacts.length) return 0;
  const { rowCount } = await pool.query(
    // created_at steps by a microsecond per row so the list is sent (and dialled) in file order.
    `INSERT INTO call_campaign_contacts (campaign_id, upload_id, lead_id, phone, name, row_data, created_at)
     SELECT $1, $2, NULLIF(x.item->>'lead_id', '')::uuid, x.item->>'phone', x.item->>'name',
            COALESCE(x.item->'row_data', '{}'::jsonb), NOW() + (x.n * INTERVAL '1 microsecond')
       FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS x(item, n)
     ON CONFLICT (campaign_id, phone) DO NOTHING`,
    [campaignId, uploadId, JSON.stringify(contacts.map((c) => ({
      lead_id: c.leadId || null, phone: c.phone, name: c.name || null, row_data: c.rowData || {},
    })))]
  );
  return rowCount;
}

async function listUploadContactsWithoutLead(pool, uploadId) {
  const { rows } = await pool.query(
    `SELECT contact_id, phone, name FROM call_campaign_contacts
      WHERE upload_id = $1 AND lead_id IS NULL AND status = 'queued'`,
    [uploadId]
  );
  return rows;
}

async function setContactLead(pool, contactId, leadId) {
  await pool.query('UPDATE call_campaign_contacts SET lead_id = $2 WHERE contact_id = $1', [contactId, leadId]);
}

async function nextQueuedContacts(pool, uploadId, limit) {
  const { rows } = await pool.query(
    `SELECT contact_id, phone, name, lead_id, row_data FROM call_campaign_contacts
      WHERE upload_id = $1 AND status = 'queued'
      ORDER BY created_at, contact_id
      LIMIT $2`,
    [uploadId, limit]
  );
  return rows;
}

async function markContactsSent(pool, contactIds) {
  await pool.query(
    `UPDATE call_campaign_contacts SET status = 'sent', sent_at = NOW(), error = NULL
      WHERE contact_id = ANY($1::uuid[])`,
    [contactIds]
  );
}

async function markContactsNotSent(pool, contactIds, error) {
  await pool.query(
    `UPDATE call_campaign_contacts SET status = 'not_sent', error = $2
      WHERE contact_id = ANY($1::uuid[])`,
    [contactIds, error]
  );
}

async function countUploadContacts(pool, uploadId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE status = 'queued')::int AS queued,
            COUNT(*) FILTER (WHERE status <> 'queued' AND status <> 'not_sent')::int AS sent,
            COUNT(*) FILTER (WHERE status = 'not_sent')::int AS not_sent
       FROM call_campaign_contacts WHERE upload_id = $1`,
    [uploadId]
  );
  return rows[0];
}

const CONTACT_STATUS_FILTER = {
  waiting: ['queued', 'sent'],
  connected: ['connected'],
  no_answer: ['no_answer'],
  busy: ['busy'],
  failed: ['failed', 'invalid', 'not_sent'],
  blocked: ['blocked'],
};

async function listContacts(pool, campaignId, { status, search, page = 1, limit = 25 } = {}) {
  const conditions = ['cc.campaign_id = $1'];
  const params = [campaignId];
  if (status && CONTACT_STATUS_FILTER[status]) {
    params.push(CONTACT_STATUS_FILTER[status]);
    conditions.push(`cc.status = ANY($${params.length}::text[])`);
  }
  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    conditions.push(`(cc.phone ILIKE $${params.length} OR cc.name ILIKE $${params.length})`);
  }
  const where = conditions.join(' AND ');
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);

  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM call_campaign_contacts cc WHERE ${where}`, params),
    pool.query(
      `SELECT cc.contact_id, cc.lead_id, cc.phone, cc.name, cc.status, cc.attempts, cc.last_result,
              cc.last_called_at, cc.last_call_id, cc.error, cc.sent_at, cc.created_at, l.name AS lead_name
         FROM call_campaign_contacts cc
         LEFT JOIN leads l ON l.lead_id = cc.lead_id
        WHERE ${where}
        ORDER BY COALESCE(cc.last_called_at, cc.sent_at, cc.created_at) DESC, cc.contact_id
        LIMIT ${safeLimit} OFFSET ${(safePage - 1) * safeLimit}`,
      params
    ),
  ]);
  const total = countRows[0]?.total || 0;
  return {
    contacts: rows,
    pagination: { total, page: safePage, limit: safeLimit, totalPages: Math.ceil(total / safeLimit) || 1 },
  };
}

async function listAllContacts(pool, campaignId) {
  const { rows } = await pool.query(
    `SELECT cc.phone, cc.name, cc.status, cc.attempts, cc.last_result, cc.last_called_at, cc.error,
            cc.sent_at, cc.row_data, l.name AS lead_name
       FROM call_campaign_contacts cc
       LEFT JOIN leads l ON l.lead_id = cc.lead_id
      WHERE cc.campaign_id = $1
      ORDER BY cc.created_at, cc.contact_id`,
    [campaignId]
  );
  return rows;
}

/**
 * The campaign number a dialer call belongs to: sent in the last `days`,
 * matched on the 10-digit phone (and TCN's campaign number when known).
 */
async function findContactForCall(pool, { phone, leadId, taskSid, days = 7 }) {
  const { rows } = await pool.query(
    `SELECT cc.contact_id, cc.campaign_id
       FROM call_campaign_contacts cc
       JOIN call_campaigns c ON c.campaign_id = cc.campaign_id
      WHERE cc.sent_at > NOW() - make_interval(days => $4::int)
        AND (cc.phone = $1 OR ($2::uuid IS NOT NULL AND cc.lead_id = $2::uuid))
        AND ($3::text IS NULL OR c.provider_task_sid = $3::text)
      ORDER BY cc.sent_at DESC
      LIMIT 1`,
    [phone || '', leadId || null, taskSid ? String(taskSid) : null, days]
  );
  return rows[0] || null;
}

/** Saves how a call to a campaign number went. One TCN result = one attempt. */
async function recordContactResult(pool, contactId, { status, result, callId, countAttempt }) {
  await pool.query(
    `UPDATE call_campaign_contacts SET
       status = $2,
       last_result = COALESCE($3, last_result),
       last_call_id = COALESCE($4, last_call_id),
       last_called_at = NOW(),
       attempts = attempts + CASE WHEN $5 THEN 1 ELSE 0 END
     WHERE contact_id = $1`,
    [contactId, status, result || null, callId || null, Boolean(countAttempt)]
  );
}

module.exports = {
  EMPTY_STATS,
  listCampaigns,
  findCampaign,
  insertCampaign,
  updateCampaign,
  campaignStats,
  insertUpload,
  findUploadWithRows,
  listUploads,
  updateUpload,
  claimQueuedUploads,
  deleteStaleDraftUploads,
  existingPhones,
  findLeadsByPhones,
  findLeadsByIds,
  insertContacts,
  listUploadContactsWithoutLead,
  setContactLead,
  nextQueuedContacts,
  markContactsSent,
  markContactsNotSent,
  countUploadContacts,
  listContacts,
  listAllContacts,
  findContactForCall,
  recordContactResult,
};
