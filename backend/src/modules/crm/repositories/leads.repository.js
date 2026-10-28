/**
 * src/modules/crm/repositories/leads.repository.js
 *
 * Safe Leads Management Repository supporting:
 * - Full backward compatibility for unmigrated tenants (using original 16 columns)
 * - Schema drift protection (clear TENANT_SCHEMA_UPGRADE_REQUIRED on new-feature endpoints)
 * - B2B/B2C data model (company_name, business_type)
 * - Rich filtering, search, and pagination
 * - Summary KPI metrics
 * - Lead sources listing and toggle
 * - Manual and concurrency-safe Round Robin assignment
 * - Transactional conversion to Contacts & Accounts (reusing lead_conversions)
 * - Duplicate detection
 */

const ApiError = require('../../../common/errors/ApiError');
const leadsConfig = require('../../../config/leads.config');
const leadsLifecycle = require('../../../config/leads.lifecycle');

// Schema cache per tenant database to prevent redundant queries
const schemaSupportCache = new Map();

async function checkLeadsSchema(pool) {
  if (!pool) return false;
  const dbKey = pool.options?.database || 'unknown';
  if (schemaSupportCache.has(dbKey)) {
    return schemaSupportCache.get(dbKey);
  }

  try {
    const res = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'leads' AND column_name = 'business_type'
      LIMIT 1;
    `);
    const hasSchema = res.rowCount > 0;
    schemaSupportCache.set(dbKey, hasSchema);
    return hasSchema;
  } catch (err) {
    return false;
  }
}

function ensureSchema(hasSchema) {
  if (!hasSchema) {
    throw ApiError.badRequest(
      'This tenant database has not been upgraded with Leads Management features (migration 041 pending). Please contact Super Admin to run tenant database migrations.',
      'TENANT_SCHEMA_UPGRADE_REQUIRED'
    );
  }
}

/**
 * List paginated leads with filters, search, and visibility scope.
 * Fully supports legacy unmigrated tenants with original 16 columns.
 */
async function listLeads(auth, filters = {}, visibleClause = 'TRUE', visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { leads: [], total: 0, page: 1, limit: 25, totalPages: 0 };

  const hasSchema = await checkLeadsSchema(pool);

  // If 041 is not applied, execute query using only original 16 columns
  if (!hasSchema) {
    const conditions = [`(${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})`];
    const queryParams = [...visibleParams];

    if (filters.status) {
      queryParams.push(filters.status);
      conditions.push(`l.status = $${queryParams.length}`);
    }

    if (filters.leadTypeId) {
      queryParams.push(filters.leadTypeId);
      conditions.push(`l.lead_type_id = $${queryParams.length}`);
    }

    if (filters.ownerUserId) {
      queryParams.push(filters.ownerUserId);
      conditions.push(`l.owner_user_id = $${queryParams.length}`);
    }

    if (filters.unassignedOnly === true || filters.unassignedOnly === 'true') {
      conditions.push(`l.owner_user_id IS NULL`);
    }

    if (filters.search) {
      queryParams.push(`%${filters.search.trim()}%`);
      const sIdx = queryParams.length;
      conditions.push(`(l.name ILIKE $${sIdx} OR l.email ILIKE $${sIdx} OR l.phone ILIKE $${sIdx})`);
    }

    const whereClause = conditions.join(' AND ');
    const countSql = `SELECT COUNT(*)::int AS total FROM leads l WHERE ${whereClause}`;
    const countRes = await pool.query(countSql, queryParams);
    const total = countRes.rows[0]?.total || 0;

    const page = Math.max(1, parseInt(filters.page || 1, 10));
    const limit = Math.max(1, Math.min(leadsConfig.maxPageSize, parseInt(filters.limit || leadsConfig.defaultPageSize, 10)));
    const offset = (page - 1) * limit;

    const dataParams = [...queryParams, limit, offset];
    const limitIdx = queryParams.length + 1;
    const offsetIdx = queryParams.length + 2;

    const sql = `
      SELECT l.*, l.lead_id AS id
      FROM leads l
      WHERE ${whereClause}
      ORDER BY l.created_at DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `;
    const res = await pool.query(sql, dataParams);
    return {
      leads: res.rows,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      schemaUpgraded: false
    };
  }

  // Upgraded schema (041)
  const conditions = [`(${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})`];
  const queryParams = [...visibleParams];

  if (filters.status) {
    queryParams.push(filters.status);
    conditions.push(`l.status = $${queryParams.length}`);
  }

  if (filters.sourceId) {
    queryParams.push(filters.sourceId);
    conditions.push(`l.source_id = $${queryParams.length}`);
  }

  if (filters.source) {
    queryParams.push(filters.source);
    conditions.push(`(l.source = $${queryParams.length} OR ls.source_code = $${queryParams.length})`);
  }

  if (filters.businessType) {
    queryParams.push(filters.businessType);
    conditions.push(`l.business_type = $${queryParams.length}`);
  }

  if (filters.ownerUserId) {
    queryParams.push(filters.ownerUserId);
    conditions.push(`l.owner_user_id = $${queryParams.length}`);
  }

  if (filters.unassignedOnly === true || filters.unassignedOnly === 'true') {
    conditions.push(`l.owner_user_id IS NULL`);
  }

  if (filters.search) {
    queryParams.push(`%${filters.search.trim()}%`);
    const sIdx = queryParams.length;
    conditions.push(`(
      l.name ILIKE $${sIdx} OR
      l.email ILIKE $${sIdx} OR
      l.phone ILIKE $${sIdx} OR
      l.company_name ILIKE $${sIdx}
    )`);
  }

  const whereClause = conditions.join(' AND ');

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM leads l
    LEFT JOIN lead_sources ls ON ls.lead_source_id = l.source_id
    WHERE ${whereClause}
  `;
  const countRes = await pool.query(countSql, queryParams);
  const total = countRes.rows[0]?.total || 0;

  const page = Math.max(1, parseInt(filters.page || 1, 10));
  const limit = Math.max(1, Math.min(100, parseInt(filters.limit || 25, 10)));
  const offset = (page - 1) * limit;

  const dataParams = [...queryParams, limit, offset];
  const limitIdx = queryParams.length + 1;
  const offsetIdx = queryParams.length + 2;

  const dataSql = `
    SELECT
      l.*,
      l.lead_id AS id,
      ls.name AS source_name,
      ls.source_code,
      lt.name AS lead_type_name,
      owner.user_name AS owner_name,
      owner.email AS owner_email,
      creator.user_name AS created_by_name
    FROM leads l
    LEFT JOIN lead_sources ls ON ls.lead_source_id = l.source_id
    LEFT JOIN lead_types lt ON lt.lead_type_id = l.lead_type_id
    LEFT JOIN users owner ON owner.user_id = l.owner_user_id
    LEFT JOIN users creator ON creator.user_id = l.created_by
    WHERE ${whereClause}
    ORDER BY l.created_at DESC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;

  const dataRes = await pool.query(dataSql, dataParams);

  return {
    leads: dataRes.rows,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    schemaUpgraded: true
  };
}

/**
 * Get single lead details with joined relations.
 * Safe for both old schema and 041 schema.
 */
async function getLeadById(auth, leadId, visibleClause = 'TRUE', visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return null;

  const hasSchema = await checkLeadsSchema(pool);
  const queryParams = [leadId, ...visibleParams];

  if (!hasSchema) {
    const sql = `
      SELECT
        l.*,
        l.lead_id AS id,
        owner.user_name AS owner_name,
        owner.email AS owner_email
      FROM leads l
      LEFT JOIN users owner ON owner.user_id = l.owner_user_id
      WHERE l.lead_id = $1 AND (${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})
      LIMIT 1
    `;
    const res = await pool.query(sql, queryParams);
    if (!res.rowCount) return null;
    const lead = res.rows[0];
    lead.assignment_history = [];
    return lead;
  }

  const sql = `
    SELECT
      l.*,
      l.lead_id AS id,
      ls.name AS source_name,
      ls.source_code,
      lt.name AS lead_type_name,
      owner.user_name AS owner_name,
      owner.email AS owner_email,
      creator.user_name AS created_by_name,
      cont.name AS converted_contact_name,
      acc.company_name AS converted_account_name
    FROM leads l
    LEFT JOIN lead_sources ls ON ls.lead_source_id = l.source_id
    LEFT JOIN lead_types lt ON lt.lead_type_id = l.lead_type_id
    LEFT JOIN users owner ON owner.user_id = l.owner_user_id
    LEFT JOIN users creator ON creator.user_id = l.created_by
    LEFT JOIN contacts cont ON cont.contact_id = l.contact_id
    LEFT JOIN accounts acc ON acc.account_id = l.account_id
    WHERE l.lead_id = $1 AND (${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})
    LIMIT 1
  `;

  const res = await pool.query(sql, queryParams);
  if (!res.rowCount) return null;

  const lead = res.rows[0];

  const historySql = `
    SELECT
      h.*,
      prev.user_name AS previous_owner_name,
      new_u.user_name AS new_owner_name,
      assigner.user_name AS assigned_by_name
    FROM lead_assignment_history h
    LEFT JOIN users prev ON prev.user_id = h.previous_owner_id
    LEFT JOIN users new_u ON new_u.user_id = h.new_owner_id
    LEFT JOIN users assigner ON assigner.user_id = h.assigned_by
    WHERE h.lead_id = $1
    ORDER BY h.created_at DESC
  `;
  const histRes = await pool.query(historySql, [leadId]);
  lead.assignment_history = histRes.rows;

  return lead;
}

/**
 * Create a new lead. Supports both legacy & 041 schema.
 */
async function createLead(auth, data, { client } = {}) {
  const pool = client || auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);

  if (!hasSchema) {
    const legacySql = `
      INSERT INTO leads(
        name, email, phone, source, status, owner_user_id,
        contact_id, account_id, custom_fields, captured_at
      )
      VALUES($1, $2, $3, $4, COALESCE($5, 'new'), $6, $7, $8, $9, now())
      RETURNING *, lead_id AS id
    `;
    const owner = data.ownerUserId || auth.userId;
    const params = [
      data.name,
      data.email || null,
      data.phone || null,
      data.source || null,
      data.status || null,
      owner,
      data.contactId || null,
      data.accountId || null,
      JSON.stringify(data.customFields || {})
    ];
    return pool.query(legacySql, params);
  }

  const businessType = data.businessType === 'B2B' ? 'B2B' : 'B2C';
  const companyName = businessType === 'B2B' ? (data.companyName || null) : null;
  const captureMethod = data.captureMethod || 'manual';

  const sql = `
    INSERT INTO leads(
      name, email, phone, source_id, source, status, owner_user_id,
      lead_type_id, business_type, company_name, job_title, capture_method,
      source_details, next_follow_up_at, notes, created_by, custom_fields, captured_at
    )
    VALUES(
      $1, $2, $3, $4, $5, COALESCE($6, 'new'), $7,
      $8, $9, $10, $11, $12,
      $13, $14, $15, $16, $17, now()
    )
    RETURNING *, lead_id AS id
  `;

  const params = [
    data.name,
    data.email || null,
    data.phone || null,
    data.sourceId || null,
    data.source || null,
    data.status || 'new',
    data.ownerUserId || null,
    data.leadTypeId || null,
    businessType,
    companyName,
    data.jobTitle || null,
    captureMethod,
    JSON.stringify(data.sourceDetails || {}),
    data.nextFollowUpAt || null,
    data.notes || null,
    auth.userId || null,
    JSON.stringify(data.customFields || {})
  ];

  return pool.query(sql, params);
}

/**
 * Update an existing lead. Supports both legacy & 041 schema.
 */
async function updateLead(auth, id, data, visibleClause = 'TRUE', visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);

  if (!hasSchema) {
    const legacyValues = [
      id,
      data.name ?? null,
      data.email ?? null,
      data.phone ?? null,
      data.source ?? null,
      data.status ?? null,
      data.ownerUserId ?? null,
      data.customFields ? JSON.stringify(data.customFields) : null
    ];

    const legacySql = `
      UPDATE leads
      SET name = COALESCE($2, name),
          email = COALESCE($3, email),
          phone = COALESCE($4, phone),
          source = COALESCE($5, source),
          status = COALESCE($6, status),
          owner_user_id = COALESCE($7, owner_user_id),
          custom_fields = COALESCE($8, custom_fields),
          updated_at = now()
      WHERE lead_id = $1 AND (${visibleClause.replaceAll('owner_user_id', 'leads.owner_user_id')})
      RETURNING *, lead_id AS id
    `;
    const allParams = [...legacyValues, ...visibleParams];
    return pool.query(legacySql, allParams);
  }

  const values = [
    id,
    data.name ?? null,
    data.email ?? null,
    data.phone ?? null,
    data.source ?? null,
    data.sourceId ?? null,
    data.status ?? null,
    data.ownerUserId !== undefined ? data.ownerUserId : null,
    data.leadTypeId ?? null,
    data.businessType ?? null,
    data.companyName !== undefined ? data.companyName : null,
    data.jobTitle !== undefined ? data.jobTitle : null,
    data.nextFollowUpAt !== undefined ? data.nextFollowUpAt : null,
    data.notes !== undefined ? data.notes : null,
    data.lostReason !== undefined ? data.lostReason : null,
    data.disqualificationReason !== undefined ? data.disqualificationReason : null,
    data.customFields ? JSON.stringify(data.customFields) : null
  ];

  const sql = `
    UPDATE leads
    SET name = COALESCE($2, name),
        email = COALESCE($3, email),
        phone = COALESCE($4, phone),
        source = COALESCE($5, source),
        source_id = COALESCE($6, source_id),
        status = COALESCE($7, status),
        owner_user_id = CASE WHEN $8::uuid IS NOT NULL THEN $8::uuid ELSE owner_user_id END,
        lead_type_id = COALESCE($9, lead_type_id),
        business_type = COALESCE($10, business_type),
        company_name = CASE WHEN $11::varchar IS NOT NULL THEN $11::varchar ELSE company_name END,
        job_title = CASE WHEN $12::varchar IS NOT NULL THEN $12::varchar ELSE job_title END,
        next_follow_up_at = CASE WHEN $13::timestamptz IS NOT NULL THEN $13::timestamptz ELSE next_follow_up_at END,
        notes = CASE WHEN $14::text IS NOT NULL THEN $14::text ELSE notes END,
        lost_reason = CASE WHEN $15::text IS NOT NULL THEN $15::text ELSE lost_reason END,
        disqualification_reason = CASE WHEN $16::text IS NOT NULL THEN $16::text ELSE disqualification_reason END,
        custom_fields = COALESCE($17, custom_fields),
        updated_at = now()
    WHERE lead_id = $1 AND (${visibleClause.replaceAll('owner_user_id', 'leads.owner_user_id')})
    RETURNING *, lead_id AS id
  `;

  const allParams = [...values, ...visibleParams];
  return pool.query(sql, allParams);
}

/**
 * Delete a lead.
 */
async function deleteLead(auth, id, visibleClause = 'TRUE', visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  const sql = `DELETE FROM leads WHERE lead_id = $1 AND (${visibleClause.replaceAll('owner_user_id', 'leads.owner_user_id')}) RETURNING lead_id AS id`;
  const params = [id, ...visibleParams];
  return pool.query(sql, params);
}

async function getLeadTimeline(auth, id, visibility) {
  const lead = await auth.tenantPool.query(
    `SELECT l.lead_id AS id, l.name, l.email, l.phone, l.status, l.source,
            l.score, l.custom_fields, l.created_at, l.updated_at, l.captured_at,
            l.lead_type_id, lt.name AS lead_type_name,
            l.owner_user_id, owner.user_name AS assigned_to_name,
            COALESCE(l.custom_fields->>'location', l.custom_fields->>'city',
                     l.custom_fields->'address'->>'city', contact.custom_fields->>'location',
                     contact.custom_fields->>'city', contact.custom_fields->'address'->>'city') AS location,
            COALESCE(l.custom_fields->>'interest', l.custom_fields->>'product_interest',
                     l.custom_fields->>'service_interest') AS interest
       FROM leads l
       LEFT JOIN lead_types lt ON lt.lead_type_id = l.lead_type_id
       LEFT JOIN users owner ON owner.user_id = l.owner_user_id
       LEFT JOIN contacts contact ON contact.contact_id = l.contact_id
      WHERE l.lead_id=$1 AND (${visibility.clause})`,
    [id, ...visibility.params]
  );
  if (!lead.rowCount) return null;
  const [events, documents] = await Promise.all([auth.tenantPool.query(
    `SELECT * FROM (
       SELECT a.activity_id::text AS id, 'activity'::text AS event_type,
              COALESCE(a.subject,a.activity_type,'Activity') AS title, a.description,
              a.activity_at AS occurred_at, u.user_name AS actor_name, NULL::text AS status
         FROM activities a LEFT JOIN users u ON u.user_id=a.owner_user_id
        WHERE a.entity_type='lead' AND a.entity_id=$1
       UNION ALL
       SELECT t.task_id::text,'task',t.title,t.description,t.created_at,u.user_name,t.status
         FROM tasks t LEFT JOIN users u ON u.user_id=t.created_by
        WHERE t.entity_type='lead' AND t.entity_id=$1
       UNION ALL
       SELECT f.follow_up_id::text,'follow_up','Follow-up',f.notes,f.scheduled_at,u.user_name,f.status
         FROM follow_ups f LEFT JOIN users u ON u.user_id=f.owner_user_id
        WHERE f.entity_type='lead' AND f.entity_id=$1
       UNION ALL
       SELECT n.note_id::text,'note','Note',n.body,n.created_at,u.user_name,NULL::text
         FROM notes n LEFT JOIN users u ON u.user_id=n.created_by
        WHERE n.entity_type='lead' AND n.entity_id=$1
       UNION ALL
       SELECT c.call_id::text,'call',COALESCE(c.outcome,'Call'),c.notes,COALESCE(c.started_at,c.created_at),u.user_name,c.direction
         FROM calls c LEFT JOIN users u ON u.user_id=c.user_id
        WHERE c.lead_id=$1 OR (c.entity_type='lead' AND c.entity_id=$1)
       UNION ALL
       SELECT m.meeting_record_id::text,'meeting',m.topic,m.join_url,m.start_time,u.user_name,
              CASE WHEN m.is_active THEN 'active' ELSE 'inactive' END
         FROM meeting_records m LEFT JOIN users u ON u.user_id=m.assigned_to
        WHERE m.lead_id=$1
       UNION ALL
       SELECT e.email_id::text,'email',COALESCE(e.subject,'Email'),e.body,COALESCE(e.sent_at,e.created_at),u.user_name,e.direction
         FROM emails e LEFT JOIN users u ON u.user_id=e.user_id
        WHERE e.lead_id=$1
       UNION ALL
       SELECT msg.message_id::text,'message',COALESCE(msg.channel,'Message'),msg.body,msg.sent_at,u.user_name,msg.direction
         FROM messages msg LEFT JOIN users u ON u.user_id=msg.user_id
        WHERE msg.lead_id=$1
     ) timeline
     ORDER BY occurred_at DESC NULLS LAST LIMIT 1000`, [id]
  ), auth.tenantPool.query(
    `SELECT d.document_id::text AS id, d.original_name, d.mime_type,
            d.size_bytes, d.created_at AS occurred_at, u.user_name AS actor_name
       FROM documents d
       LEFT JOIN users u ON u.user_id = d.uploaded_by
      WHERE d.entity_type = 'lead' AND d.entity_id = $1
      ORDER BY d.created_at DESC`, [id]
  )]);
  const documentEvents = documents.rows.map((document) => ({
    id: document.id,
    event_type: 'document',
    title: document.original_name,
    description: document.mime_type || 'Lead document',
    occurred_at: document.occurred_at,
    actor_name: document.actor_name,
    status: null,
    size_bytes: document.size_bytes,
  }));
  return { lead: lead.rows[0], events: [...events.rows, ...documentEvents].sort((a, b) => new Date(b.occurred_at || 0) - new Date(a.occurred_at || 0)) };
}
/**
 * Summary metrics / KPIs for Leads dashboard cards. Requires 041 schema.
 */
async function getLeadMetrics(auth, visibleClause = 'TRUE', visibleParams = [], { client } = {}) {
  const pool = client || auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const whereSql = visibleClause ? `WHERE (${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})` : '';

  const sql = `
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE l.status = 'new')::int AS new_count,
      COUNT(*) FILTER (WHERE l.status = 'assigned')::int AS assigned_count,
      COUNT(*) FILTER (WHERE l.status = 'contacted')::int AS contacted_count,
      COUNT(*) FILTER (WHERE l.status = 'qualified')::int AS qualified_count,
      COUNT(*) FILTER (WHERE l.status = 'nurturing')::int AS nurturing_count,
      COUNT(*) FILTER (WHERE l.status = 'converted')::int AS converted_count,
      COUNT(*) FILTER (WHERE l.status = 'lost')::int AS lost_count,
      COUNT(*) FILTER (WHERE l.status = 'disqualified')::int AS disqualified_count,
      COUNT(*) FILTER (WHERE l.owner_user_id IS NULL)::int AS unassigned_count,
      COUNT(*) FILTER (WHERE l.business_type = 'B2B')::int AS b2b_count,
      COUNT(*) FILTER (WHERE l.business_type = 'B2C')::int AS b2c_count
    FROM leads l
    ${whereSql}
  `;

  const res = await pool.query(sql, visibleParams);
  const row = res.rows[0] || {};
  const total = parseInt(row.total || 0, 10);
  const converted = parseInt(row.converted_count || 0, 10);
  const conversionRate = total > 0 ? Number(((converted / total) * 100).toFixed(1)) : 0;

  return {
    total,
    new: parseInt(row.new_count || 0, 10),
    assigned: parseInt(row.assigned_count || 0, 10),
    contacted: parseInt(row.contacted_count || 0, 10),
    qualified: parseInt(row.qualified_count || 0, 10),
    nurturing: parseInt(row.nurturing_count || 0, 10),
    converted,
    lost: parseInt(row.lost_count || 0, 10),
    disqualified: parseInt(row.disqualified_count || 0, 10),
    unassigned: parseInt(row.unassigned_count || 0, 10),
    b2b: parseInt(row.b2b_count || 0, 10),
    b2c: parseInt(row.b2c_count || 0, 10),
    conversionRate
  };
}

/**
 * List configurable lead sources. Requires 041 schema.
 */
async function getLeadSources(auth, { client } = {}) {
  const pool = client || auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const sql = `
    SELECT lead_source_id, source_code, name, source_type, active, created_at
    FROM lead_sources
    ORDER BY active DESC, name ASC
  `;
  const res = await pool.query(sql);
  return res.rows;
}

/**
 * Toggle lead source active state. Requires 041 schema.
 */
async function toggleLeadSource(auth, sourceId, active, { client } = {}) {
  const pool = client || auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const sql = `
    UPDATE lead_sources
    SET active = $2
    WHERE lead_source_id = $1
    RETURNING lead_source_id, source_code, name, source_type, active
  `;
  const res = await pool.query(sql, [sourceId, active]);
  return res.rows[0];
}

/**
 * Get active users eligible for lead assignment. Requires 041 schema.
 */
async function getEligibleAssignees(auth, { client } = {}) {
  const pool = client || auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const sql = `
    SELECT
      u.user_id,
      u.user_name,
      u.email,
      r.role_id,
      r.role_name,
      r.role_code
    FROM users u
    JOIN roles r ON r.role_id = u.role_id
    WHERE u.user_status = 'active'
    ORDER BY r.hierarchy_level ASC, u.user_name ASC
  `;
  const res = await pool.query(sql);
  return res.rows;
}

/**
 * Manual lead assignment with audit history record. Requires 041 schema.
 */
async function assignLeadManual(auth, leadId, newOwnerId, reason = null) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const leadRes = await client.query('SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE', [leadId]);
    if (!leadRes.rowCount) {
      throw ApiError.notFound('Lead not found', 'LEAD_NOT_FOUND');
    }
    const lead = leadRes.rows[0];
    const previousOwnerId = lead.owner_user_id;

    if (newOwnerId) {
      const userRes = await client.query(
        "SELECT user_id, user_name, user_status FROM users WHERE user_id = $1",
        [newOwnerId]
      );
      if (!userRes.rowCount || userRes.rows[0].user_status !== 'active') {
        throw ApiError.badRequest('Assigned user must be an active tenant user', 'INVALID_ASSIGNEE');
      }
    }

    const newStatus = (lead.status === 'new' && newOwnerId) ? 'assigned' : lead.status;
    const updateRes = await client.query(
      `UPDATE leads
       SET owner_user_id = $2,
           status = $3,
           updated_at = NOW()
       WHERE lead_id = $1
       RETURNING *, lead_id AS id`,
      [leadId, newOwnerId, newStatus]
    );

    await client.query(
      `INSERT INTO lead_assignment_history(
        lead_id, previous_owner_id, new_owner_id, assigned_by, assignment_method, reason
      ) VALUES ($1, $2, $3, $4, 'manual', $5)`,
      [leadId, previousOwnerId, newOwnerId, auth.userId, reason || 'Manual assignment']
    );

    await client.query('COMMIT');
    return updateRes.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Concurrency-safe Round Robin lead assignment. Requires 041 schema.
 */
async function assignLeadRoundRobin(auth, leadId) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Transactionally lock the active round-robin rule
    const ruleRes = await client.query(
      `SELECT * FROM lead_assignment_rules
       WHERE is_active = true AND rule_type = 'round_robin'
       FOR UPDATE LIMIT 1`
    );

    let rule = ruleRes.rows[0];
    if (!rule) {
      await client.query(
        `INSERT INTO lead_assignment_rules(rule_name, rule_type, is_active, eligible_role_codes)
         VALUES ('Default Round Robin', 'round_robin', true, '["employee", "manager"]')
         ON CONFLICT DO NOTHING`
      );
      const reLock = await client.query(
        `SELECT * FROM lead_assignment_rules
         WHERE is_active = true AND rule_type = 'round_robin'
         FOR UPDATE LIMIT 1`
      );
      rule = reLock.rows[0];
    }

    if (!rule) {
      throw ApiError.badRequest('No active round-robin assignment rule configured', 'NO_ROUND_ROBIN_RULE');
    }

    // 2. Lock lead row FOR UPDATE
    const leadRes = await client.query('SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE', [leadId]);
    if (!leadRes.rowCount) {
      throw ApiError.notFound('Lead not found', 'LEAD_NOT_FOUND');
    }
    const lead = leadRes.rows[0];

    // Preserve existing manual assignment if already assigned
    if (lead.owner_user_id) {
      await client.query('COMMIT');
      return {
        lead,
        alreadyAssigned: true,
        assignedTo: { user_id: lead.owner_user_id }
      };
    }

    const previousOwnerId = lead.owner_user_id;

    // 3. Find active eligible users honoring both eligible_role_codes and eligible_user_ids
    const eligibleRoles = Array.isArray(rule.eligible_role_codes) && rule.eligible_role_codes.length > 0
      ? rule.eligible_role_codes
      : null;
    const eligibleUsers = Array.isArray(rule.eligible_user_ids) && rule.eligible_user_ids.length > 0
      ? rule.eligible_user_ids
      : null;

    let candidatesQuery = `
      SELECT u.user_id, u.user_name, u.email
      FROM users u
      LEFT JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_status = 'active'
    `;
    const candidatesParams = [];

    if (eligibleRoles && eligibleUsers) {
      candidatesParams.push(eligibleRoles, eligibleUsers);
      candidatesQuery += ` AND (r.role_code = ANY($1::text[]) OR u.user_id = ANY($2::uuid[]))`;
    } else if (eligibleRoles) {
      candidatesParams.push(eligibleRoles);
      candidatesQuery += ` AND r.role_code = ANY($1::text[])`;
    } else if (eligibleUsers) {
      candidatesParams.push(eligibleUsers);
      candidatesQuery += ` AND u.user_id = ANY($1::uuid[])`;
    } else {
      // Neither roles nor specific users specified in rule configuration: no candidates
      candidatesQuery += ` AND FALSE`;
    }

    candidatesQuery += ` ORDER BY u.created_at ASC, u.user_id ASC`;
    const candidatesRes = await client.query(candidatesQuery, candidatesParams);

    const candidates = candidatesRes.rows;
    if (candidates.length === 0) {
      // If no eligible active users exist, leave lead unassigned
      await client.query('COMMIT');
      return {
        lead,
        success: false,
        reason: 'NO_ELIGIBLE_USERS',
        unassigned: true
      };
    }

    // 4. Traverse Round Robin ring starting after cursor
    const ringSize = candidates.length;
    let startIdx = 0;
    if (rule.last_assigned_user_id) {
      const cursorIdx = candidates.findIndex((c) => c.user_id === rule.last_assigned_user_id);
      if (cursorIdx !== -1) {
        startIdx = (cursorIdx + 1) % ringSize;
      }
    }

    const winner = candidates[startIdx];

    // 5. Update lead assignment
    const newStatus = lead.status === 'new' ? 'assigned' : lead.status;
    const updateRes = await client.query(
      `UPDATE leads
       SET owner_user_id = $2,
           status = $3,
           updated_at = NOW()
       WHERE lead_id = $1
       RETURNING *, lead_id AS id`,
      [leadId, winner.user_id, newStatus]
    );

    // 6. Advance Round Robin cursor
    await client.query(
      `UPDATE lead_assignment_rules
       SET last_assigned_user_id = $2,
           assignment_count = assignment_count + 1,
           updated_at = NOW()
       WHERE rule_id = $1`,
      [rule.rule_id, winner.user_id]
    );

    // 7. Record assignment history
    await client.query(
      `INSERT INTO lead_assignment_history(
        lead_id, previous_owner_id, new_owner_id, assigned_by, assignment_method, reason
      ) VALUES ($1, $2, $3, $4, 'round_robin', 'Round Robin auto-assignment')`,
      [leadId, previousOwnerId, winner.user_id, auth.userId]
    );

    await client.query('COMMIT');
    return {
      lead: updateRes.rows[0],
      assignedTo: winner,
      method: 'round_robin',
      success: true
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Get Round Robin assignment rules. Requires 041 schema.
 */
async function getAssignmentRules(auth) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const res = await pool.query(`SELECT * FROM lead_assignment_rules ORDER BY created_at ASC`);
  return res.rows;
}

/**
 * Update a Round Robin assignment rule. Requires 041 schema.
 */
async function updateAssignmentRule(auth, ruleId, data) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const sql = `
    UPDATE lead_assignment_rules
    SET
      rule_name = COALESCE($2, rule_name),
      is_active = COALESCE($3, is_active),
      eligible_role_codes = COALESCE($4, eligible_role_codes),
      eligible_user_ids = COALESCE($5, eligible_user_ids),
      updated_at = NOW()
    WHERE rule_id = $1
    RETURNING *
  `;
  const params = [
    ruleId,
    data.ruleName || null,
    data.isActive !== undefined ? data.isActive : null,
    data.eligibleRoleCodes ? JSON.stringify(data.eligibleRoleCodes) : null,
    data.eligibleUserIds ? JSON.stringify(data.eligibleUserIds) : null
  ];

  const res = await pool.query(sql, params);
  return res.rows[0];
}

/**
 * Transactional and idempotent lead conversion to Contact & Account. Requires 041 schema.
 */
async function convertLead(auth, leadId, options = {}) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  ensureSchema(hasSchema);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const leadRes = await client.query('SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE', [leadId]);
    if (!leadRes.rowCount) {
      throw ApiError.notFound('Lead not found', 'LEAD_NOT_FOUND');
    }
    const lead = leadRes.rows[0];

    // Idempotency check: if already converted, return existing conversion details without creating new records
    if (lead.status === 'converted' && lead.contact_id) {
      const existingConvRes = await client.query(
        'SELECT * FROM lead_conversions WHERE lead_id = $1 ORDER BY converted_at DESC LIMIT 1',
        [leadId]
      );
      await client.query('COMMIT');
      return {
        alreadyConverted: true,
        leadId,
        contactId: lead.contact_id,
        accountId: lead.account_id,
        conversion: existingConvRes.rows[0] || null
      };
    }

    let resolvedAccountId = options.accountId || lead.account_id || null;

    const isB2B = lead.business_type === 'B2B';
    const targetCompanyName = options.companyName || lead.company_name;

    if (isB2B && targetCompanyName && !resolvedAccountId) {
      const accMatch = await client.query(
        'SELECT account_id FROM accounts WHERE LOWER(company_name) = LOWER($1) LIMIT 1',
        [targetCompanyName.trim()]
      );

      if (accMatch.rowCount) {
        resolvedAccountId = accMatch.rows[0].account_id;
      } else {
        const newAccRes = await client.query(
          `INSERT INTO accounts (company_name, email, phone, owner_user_id, status)
           VALUES ($1, $2, $3, $4, 'active')
           RETURNING account_id, company_name`,
          [
            targetCompanyName.trim(),
            lead.email || null,
            lead.phone || null,
            lead.owner_user_id || auth.userId
          ]
        );
        resolvedAccountId = newAccRes.rows[0].account_id;
      }
    }

    const contactCustomFields = {
      job_title: lead.job_title || null,
      converted_from_lead_id: lead.lead_id,
      lead_source: lead.source || null
    };

    const contactRes = await client.query(
      `INSERT INTO contacts (name, email, phone, account_id, owner_user_id, status, custom_fields)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)
       RETURNING *`,
      [
        lead.name,
        lead.email || null,
        lead.phone || null,
        resolvedAccountId,
        lead.owner_user_id || auth.userId,
        JSON.stringify(contactCustomFields)
      ]
    );
    const contact = contactRes.rows[0];

    await client.query(
      `UPDATE leads
       SET status = 'converted',
           contact_id = $2,
           account_id = $3,
           converted_at = NOW(),
           updated_at = NOW()
       WHERE lead_id = $1`,
      [leadId, contact.contact_id, resolvedAccountId]
    );

    const mappingSnapshot = {
      lead_id: lead.lead_id,
      lead_name: lead.name,
      lead_email: lead.email,
      business_type: lead.business_type,
      company_name: targetCompanyName,
      created_contact_id: contact.contact_id,
      linked_account_id: resolvedAccountId
    };

    const convRes = await client.query(
      `INSERT INTO lead_conversions (
        lead_id, contact_id, account_id, converted_by, converted_at, mapping_snapshot
      ) VALUES ($1, $2, $3, $4, NOW(), $5)
      RETURNING *`,
      [leadId, contact.contact_id, resolvedAccountId, auth.userId, JSON.stringify(mappingSnapshot)]
    );

    await client.query(
      `INSERT INTO lead_assignment_history (
        lead_id, previous_owner_id, new_owner_id, assigned_by, assignment_method, reason
      ) VALUES ($1, $2, $2, $3, 'conversion', 'Converted to Contact')`,
      [leadId, lead.owner_user_id, auth.userId]
    );

    await client.query('COMMIT');
    return {
      success: true,
      leadId,
      contact,
      contactId: contact.contact_id,
      accountId: resolvedAccountId,
      conversion: convRes.rows[0]
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Check for duplicate leads within tenant. Never auto-merges; returns matches.
 */
async function checkDuplicateLeads(auth, { email, phone, excludeLeadId = null }) {
  const pool = auth.tenantPool;
  if (!pool || (!email && !phone)) {
    return { hasDuplicates: false, matches: [] };
  }

  const conditions = [];
  const params = [];

  if (email && email.trim()) {
    params.push(email.trim().toLowerCase());
    conditions.push(`LOWER(l.email) = $${params.length}`);
  }

  if (phone && phone.trim()) {
    params.push(phone.trim());
    conditions.push(`l.phone = $${params.length}`);
  }

  if (conditions.length === 0) {
    return { hasDuplicates: false, matches: [] };
  }

  let sql = `
    SELECT l.lead_id, l.name, l.email, l.phone, l.status, l.created_at,
           u.user_name AS owner_name
    FROM leads l
    LEFT JOIN users u ON u.user_id = l.owner_user_id
    WHERE (${conditions.join(' OR ')})
  `;

  if (excludeLeadId) {
    params.push(excludeLeadId);
    sql += ` AND l.lead_id != $${params.length}`;
  }

  sql += ` ORDER BY l.created_at DESC LIMIT ${leadsConfig.maxDuplicateMatches}`;

  const res = await pool.query(sql, params);
  return {
    hasDuplicates: res.rowCount > 0,
    matches: res.rows
  };
}


/**
 * Single source of truth metadata for Leads workspace.
 * Returns statuses, transitions, business types, capture methods, and active sources.
 */
async function getLeadMeta(auth) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);

  if (!hasSchema) {
    return {
      statuses: leadsLifecycle.LEGACY_LEAD_STATUSES,
      businessTypes: ['B2C'],
      captureMethods: ['manual'],
      sources: [],
      isLegacySchema: true
    };
  }

  let sources = [];
  try {
    const srcRes = await pool.query(
      'SELECT lead_source_id, source_code, name, source_type, active, configuration FROM lead_sources ORDER BY name ASC'
    );
    sources = srcRes.rows;
  } catch (err) {
    sources = [];
  }

  return {
    statuses: leadsLifecycle.LEAD_STATUSES,
    businessTypes: leadsLifecycle.BUSINESS_TYPES,
    captureMethods: leadsLifecycle.CAPTURE_METHODS,
    sources,
    isLegacySchema: false
  };
}

module.exports = {
  getLeadMeta,
  checkLeadsSchema,
  listLeads,
  getLeadById,
  createLead,
  updateLead,
  deleteLead,
  getLeadTimeline,
  getLeadMetrics,
  getLeadSources,
  toggleLeadSource,
  getEligibleAssignees,
  assignLeadManual,
  assignLeadRoundRobin,
  getAssignmentRules,
  updateAssignmentRule,
  convertLead,
  checkDuplicateLeads
};
