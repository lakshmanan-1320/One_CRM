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
const schema050SupportCache = new Map();
const schema053SupportCache = new Map();

function _clearSchemaCache() {
  schemaSupportCache.clear();
  schema050SupportCache.clear();
  schema053SupportCache.clear();
}

async function check053Schema(pool) {
  if (!pool) return false;
  const dbKey = pool.options?.database || 'unknown';
  if (schema053SupportCache.has(dbKey)) {
    return schema053SupportCache.get(dbKey);
  }
  try {
    const res = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'deleted_at' LIMIT 1"
    );
    const has053 = res.rows.some(r => r.column_name === "deleted_at");
    schema053SupportCache.set(dbKey, has053);
    return has053;
  } catch (err) {
    return false;
  }
}

async function check050Schema(pool) {
  if (!pool) return false;
  const dbKey = pool.options?.database || 'unknown';
  if (schema050SupportCache.has(dbKey)) {
    return schema050SupportCache.get(dbKey);
  }
  try {
    const res = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'external_id' LIMIT 1`
    );
    const has050 = res.rows.some(r => r.column_name === "external_id");
    schema050SupportCache.set(dbKey, has050);
    return has050;
  } catch (err) {
    return false;
  }
}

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
      JSON.stringify(data.customFields || data.custom_fields || {})
    ];
    return pool.query(legacySql, params);
  }

  const businessType = data.businessType === 'B2B' ? 'B2B' : 'B2C';
  const companyName = businessType === 'B2B' ? (data.companyName || null) : null;
  const captureMethod = data.captureMethod || 'manual';

  const has050 = await check050Schema(pool);

  if (has050) {
    const sql = `
      INSERT INTO leads(
        name, email, phone, source_id, source, status, owner_user_id,
        lead_type_id, business_type, company_name, job_title, capture_method,
        source_details, next_follow_up_at, notes, created_by, custom_fields, captured_at,
        external_id, integration_id
      )
      VALUES(
        $1, $2, $3, $4, $5, COALESCE($6, 'new'), $7,
        $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17, now(),
        $18, $19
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
      JSON.stringify(data.customFields || data.custom_fields || {}),
      data.externalId || data.external_id || null,
      data.integrationId || data.integration_id || null
    ];

    return pool.query(sql, params);
  }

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
    JSON.stringify(data.customFields || data.custom_fields || {})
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
      (data.customFields || data.custom_fields) ? JSON.stringify(data.customFields || data.custom_fields) : null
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
    (data.customFields || data.custom_fields) ? JSON.stringify(data.customFields || data.custom_fields) : null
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
  const has053 = await check053Schema(pool);
  if (has053) {
    const sql = `UPDATE leads SET deleted_at = NOW(), deleted_by = $2, updated_at = NOW()
                 WHERE lead_id = $1 AND deleted_at IS NULL AND (${visibleClause.replaceAll('owner_user_id', 'leads.owner_user_id')})
                 RETURNING lead_id AS id`;
    return pool.query(sql, [id, auth?.userId || null, ...visibleParams]);
  }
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

  const has041 = await checkLeadsSchema(auth.tenantPool);
  const has050 = await check050Schema(auth.tenantPool);

  const systemUnions = [
    `SELECT CONCAT('sys_create_', l.lead_id)::text AS id, 'system_created'::text AS event_type,
            'Lead Created'::text AS title,
            CONCAT('Captured via ', COALESCE(l.capture_method, l.source, 'manual form')) AS description,
            l.created_at AS occurred_at, u.user_name AS actor_name, l.status AS status
       FROM leads l LEFT JOIN users u ON u.user_id = l.created_by
      WHERE l.lead_id = $1`
  ];

  if (has041) {
systemUnions.push(`
  SELECT lah.history_id::text AS id, 'system_assigned'::text AS event_type,
         CASE WHEN lah.previous_owner_id IS NULL THEN 'Lead Assigned' ELSE 'Lead Reassigned' END AS title,
         CONCAT('Assigned to ', COALESCE(to_u.user_name, 'user'), CASE WHEN lah.reason IS NOT NULL AND lah.reason <> '' THEN CONCAT(' - ', lah.reason) ELSE '' END) AS description,
         lah.created_at AS occurred_at, by_u.user_name AS actor_name, lah.assignment_method AS status
    FROM lead_assignment_history lah
    LEFT JOIN users to_u ON to_u.user_id = lah.new_owner_id
    LEFT JOIN users by_u ON by_u.user_id = lah.assigned_by
   WHERE lah.lead_id = $1
`);
    systemUnions.push(`
      SELECT CONCAT('sys_conv_', l.lead_id)::text AS id, 'system_converted'::text AS event_type,
             'Lead Converted'::text AS title,
             'Lead successfully converted to Contact, Account, and Deal'::text AS description,
             COALESCE(l.converted_at, l.updated_at) AS occurred_at, u.user_name AS actor_name, 'converted'::text AS status
        FROM leads l LEFT JOIN users u ON u.user_id = l.owner_user_id
       WHERE l.lead_id = $1 AND l.status = 'converted'
    `);
  }

  if (has050) {
    systemUnions.push(`
      SELECT ie.event_id::text AS id, 'system_integration'::text AS event_type,
             CONCAT('Integration Ingestion (', li.provider_code, ')') AS title,
             COALESCE(ie.error_message, 'Payload received and verified') AS description,
             ie.received_at AS occurred_at, li.name AS actor_name, ie.status AS status
        FROM integration_events ie
JOIN integrations li ON li.integration_id = ie.integration_id
       WHERE (ie.payload_redacted->>'leadId' = $1::text OR ie.payload_redacted->>'lead_id' = $1::text OR ie.lead_id = $1)
    `);
  }

  const systemSql = systemUnions.length > 0 ? `UNION ALL ${systemUnions.join(' UNION ALL ')}` : '';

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
       ${systemSql}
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

  const has053 = await check053Schema(pool);
  const softDel = has053 ? 'l.deleted_at IS NULL' : 'TRUE';
  const baseCond = visibleClause ? `(${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})` : 'TRUE';
  const whereSql = `WHERE ${baseCond} AND ${softDel}`;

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

    const has053 = await check053Schema(pool);
    const softDelClause = has053 ? 'AND deleted_at IS NULL' : '';
    const leadRes = await client.query(has053 ? "SELECT * FROM leads WHERE lead_id = $1 AND deleted_at IS NULL FOR UPDATE" : "SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE", [leadId]);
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

    const assignmentScope = ['own', 'direct_reports', 'team', 'role_tree', 'all'].includes(auth.permissionScope)
      ? auth.permissionScope
      : 'own';
    let candidatesQuery = `
      SELECT u.user_id, u.user_name, u.email
      FROM users u
      LEFT JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_status = 'active'
        AND u.user_id IN (SELECT visible.user_id FROM tenant_visible_user_ids($1,$2) AS visible(user_id))
    `;
    const candidatesParams = [auth.userId, assignmentScope];

    if (eligibleRoles && eligibleUsers) {
      const roleParam = candidatesParams.length + 1;
      const userParam = candidatesParams.length + 2;
      candidatesParams.push(eligibleRoles, eligibleUsers);
      candidatesQuery += ` AND (r.role_code = ANY($${roleParam}::text[]) OR u.user_id = ANY($${userParam}::uuid[]))`;
    } else if (eligibleRoles) {
      const roleParam = candidatesParams.length + 1;
      candidatesParams.push(eligibleRoles);
      candidatesQuery += ` AND r.role_code = ANY($${roleParam}::text[])`;
    } else if (eligibleUsers) {
      const userParam = candidatesParams.length + 1;
      candidatesParams.push(eligibleUsers);
      candidatesQuery += ` AND u.user_id = ANY($${userParam}::uuid[])`;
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

    const leadRes = await client.query(
      'SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE',
      [leadId]
    );

    if (!leadRes.rowCount) {
      throw ApiError.notFound('Lead not found', 'LEAD_NOT_FOUND');
    }

    const lead = leadRes.rows[0];

    // Prevent duplicate conversion
    if (lead.status === 'converted' && lead.contact_id) {
      const existingConvRes = await client.query(
        `SELECT *
         FROM lead_conversions
         WHERE lead_id = $1
         ORDER BY converted_at DESC
         LIMIT 1`,
        [leadId]
      );

      await client.query('COMMIT');

      return {
        alreadyConverted: true,
        leadId,
        contactId: lead.contact_id,
        accountId: lead.account_id,
        dealId: existingConvRes.rows[0]?.deal_id || null,
        conversion: existingConvRes.rows[0] || null
      };
    }

    // Resolve Account: existing Lead account or explicitly selected Account
    let resolvedAccountId = options.accountId || lead.account_id || null;

    if (options.accountId) {
      const accountCheck = await client.query(
        'SELECT account_id FROM accounts WHERE account_id = $1',
        [options.accountId]
      );

      if (!accountCheck.rowCount) {
        throw ApiError.notFound('Selected account not found', 'ACCOUNT_NOT_FOUND');
      }
    }

    // Create Account only when explicitly requested
    const targetCompanyName = options.companyName?.trim() || lead.company_name;

    if (
      !resolvedAccountId &&
      options.createAccount === true &&
      targetCompanyName
    ) {
      const accMatch = await client.query(
        `SELECT account_id
         FROM accounts
         WHERE LOWER(company_name) = LOWER($1)
         LIMIT 1`,
        [targetCompanyName]
      );

      if (accMatch.rowCount) {
        resolvedAccountId = accMatch.rows[0].account_id;
      } else {
        const newAccRes = await client.query(
          `INSERT INTO accounts (
            company_name,
            email,
            phone,
            owner_user_id,
            status
          )
          VALUES ($1, $2, $3, $4, 'active')
          RETURNING account_id, company_name`,
          [
            targetCompanyName,
            lead.email || null,
            lead.phone || null,
            lead.owner_user_id || auth.userId
          ]
        );

        resolvedAccountId = newAccRes.rows[0].account_id;
      }
    }

    // Always create Contact
    const contactCustomFields = {
      job_title: lead.job_title || null,
      converted_from_lead_id: lead.lead_id,
      lead_source: lead.source || null
    };

    const contactRes = await client.query(
      `INSERT INTO contacts (
        name,
        email,
        phone,
        account_id,
        owner_user_id,
        status,
        custom_fields
      )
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

    // Maintain Account-Contact relationship
    if (resolvedAccountId) {
      await client.query(
        `INSERT INTO account_contacts (
          tenant_id,
          account_id,
          contact_id,
          is_primary
        )
        VALUES ($1, $2, $3, TRUE)
        ON CONFLICT (account_id, contact_id) DO NOTHING`,
        [
          auth.tenantId,
          resolvedAccountId,
          contact.contact_id
        ]
      );
    }

    // Create Deal only when a Deal name is provided
    let deal = null;

    const dealName = options.dealName?.trim();

    if (dealName) {
      const dealAmount = options.dealAmount === undefined ||
        options.dealAmount === null ||
        options.dealAmount === ''
        ? 0
        : Number(options.dealAmount);

      if (!Number.isFinite(dealAmount) || dealAmount < 0) {
        throw new Error('Deal amount must be a valid non-negative number');
      }

      const dealRes = await client.query(
        `INSERT INTO deals (
          name,
          amount,
          account_id,
          contact_id,
          owner_user_id,
          status
        )
        VALUES ($1, $2, $3, $4, $5, 'open')
        RETURNING *`,
        [
          dealName,
          dealAmount,
          resolvedAccountId,
          contact.contact_id,
          lead.owner_user_id || auth.userId
        ]
      );

      deal = dealRes.rows[0];
    }

    // Preserve original Lead and update conversion details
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

    // Record conversion history
    const mappingSnapshot = {
      lead_id: lead.lead_id,
      lead_name: lead.name,
      lead_email: lead.email,
      business_type: lead.business_type,
      company_name: targetCompanyName || null,
      created_contact_id: contact.contact_id,
      linked_account_id: resolvedAccountId,
      created_deal_id: deal?.deal_id || null
    };

    const convRes = await client.query(
      `INSERT INTO lead_conversions (
        lead_id,
        contact_id,
        account_id,
        deal_id,
        converted_by,
        converted_at,
        mapping_snapshot
      )
      VALUES ($1, $2, $3, $4, $5, NOW(), $6)
      RETURNING *`,
      [
        leadId,
        contact.contact_id,
        resolvedAccountId,
        deal?.deal_id || null,
        auth.userId,
        JSON.stringify(mappingSnapshot)
      ]
    );

    // Preserve assignment history
    await client.query(
      `INSERT INTO lead_assignment_history (
        lead_id,
        previous_owner_id,
        new_owner_id,
        assigned_by,
        assignment_method,
        reason
      )
      VALUES ($1, $2, $2, $3, 'conversion', 'Converted to Contact')`,
      [leadId, lead.owner_user_id, auth.userId]
    );

    await client.query('COMMIT');

    return {
      success: true,
      alreadyConverted: false,
      leadId,
      contact,
      contactId: contact.contact_id,
      accountId: resolvedAccountId,
      deal,
      dealId: deal?.deal_id || null,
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

  const has053 = await check053Schema(pool);
  const recycleBinProjection = has053
    ? '(l.deleted_at IS NOT NULL) AS is_deleted'
    : 'false AS is_deleted';

  let sql = `
    SELECT l.lead_id, l.name, l.email, l.phone, l.status, l.created_at,
           u.user_name AS owner_name, ${recycleBinProjection}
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

  const defaults = {
    lead_call_outcomes: leadsConfig.callOutcomes,
    lead_interaction_types: leadsConfig.interactionTypes,
    lead_followup_priorities: leadsConfig.followupPriorities,
    lead_snooze_reasons: leadsConfig.snoozeReasons,
    lead_snooze_presets: leadsConfig.snoozePresets
  };
  let operationalSettings = {};
  try {
    const settingsRes = await pool.query(
      'SELECT setting_key, setting_value FROM tenant_settings WHERE setting_key = ANY($1::text[])',
      [Object.keys(defaults)]
    );
    operationalSettings = Object.fromEntries(settingsRes.rows.map((row) => [row.setting_key, row.setting_value]));
  } catch (err) {
    operationalSettings = {};
  }

  return {
    statuses: leadsLifecycle.LEAD_STATUSES,
    businessTypes: leadsLifecycle.BUSINESS_TYPES,
    captureMethods: leadsLifecycle.CAPTURE_METHODS,
    sources,
    callOutcomes: operationalSettings.lead_call_outcomes || defaults.lead_call_outcomes,
    interactionTypes: operationalSettings.lead_interaction_types || defaults.lead_interaction_types,
    followupPriorities: operationalSettings.lead_followup_priorities || defaults.lead_followup_priorities,
    snoozeReasons: operationalSettings.lead_snooze_reasons || defaults.lead_snooze_reasons,
    snoozePresets: operationalSettings.lead_snooze_presets || defaults.lead_snooze_presets,
    reminderOptions: leadsConfig.reminderOptions,
    isLegacySchema: false
  };
}


/**
 * Get active form schema for manual lead form (ordered by display_order).
 */
async function getFormSchema(auth) {
  const pool = auth.tenantPool;
  const hasSchema = await checkLeadsSchema(pool);
  if (!hasSchema) {
    return [
      { field_key: 'name', label: 'Lead Name', field_type: 'text', required: true, is_system: true, is_fixed: true, display_order: 1, active: true },
      { field_key: 'email', label: 'Email Address', field_type: 'text', required: false, is_system: true, is_fixed: true, display_order: 2, active: true },
      { field_key: 'phone', label: 'Phone Number', field_type: 'text', required: false, is_system: true, is_fixed: true, display_order: 3, active: true }
    ];
  }
  const { rows } = await pool.query(
    `SELECT field_id, module_code, entity_type, field_key, label, field_type,
            required, is_system, is_fixed, is_platform_locked, display_order, placeholder, help_text,
            options, default_value, validation_rules, active
     FROM field_definitions
     WHERE entity_type = 'leads' AND active = true
     ORDER BY display_order ASC, created_at ASC`
  );
  return rows.map(mapFieldRow);
}

function mapFieldRow(row) {
  if (!row) return row;
  const config = (row.validation_rules && typeof row.validation_rules === 'object') ? row.validation_rules : {};
  return {
    ...row,
    config
  };
}

/**
 * Get all lead form fields for admin management (active and inactive).
 */
async function getFormFields(auth) {
  const pool = auth.tenantPool;
  const { rows } = await pool.query(
    `SELECT field_id, module_code, entity_type, field_key, label, field_type,
            required, is_system, is_fixed, is_platform_locked, display_order, placeholder, help_text,
            options, default_value, validation_rules, active
     FROM field_definitions
     WHERE entity_type = 'leads'
     ORDER BY display_order ASC, created_at ASC`
  );
  return rows.map(mapFieldRow);
}

async function getFieldDefinitionById(auth, fieldId) {
  const pool = auth.tenantPool;
  const { rows } = await pool.query(
    `SELECT * FROM field_definitions WHERE field_id = $1 AND entity_type = 'leads'`,
    [fieldId]
  );
  return mapFieldRow(rows[0]) || null;
}

async function getFieldDefinitionByKey(auth, fieldKey) {
  const pool = auth.tenantPool;
  const { rows } = await pool.query(
    `SELECT * FROM field_definitions WHERE field_key = $1 AND entity_type = 'leads'`,
    [fieldKey]
  );
  return mapFieldRow(rows[0]) || null;
}

async function createFormField(auth, fieldData) {
  const pool = auth.tenantPool;
  const maxOrderRes = await pool.query(
    `SELECT COALESCE(MAX(display_order), 0) AS max_order FROM field_definitions WHERE entity_type = 'leads'`
  );
  const nextOrder = (maxOrderRes.rows[0]?.max_order || 0) + 1;
  const displayOrder = fieldData.display_order !== undefined ? Number(fieldData.display_order) : nextOrder;

  const config = fieldData.config || (fieldData.options && typeof fieldData.options === 'object' && !Array.isArray(fieldData.options) ? fieldData.options : {});
  const validationRules = { ...(fieldData.validation_rules || {}), ...config };

  const sql = `
    INSERT INTO field_definitions(
      module_code, entity_type, field_key, label, field_type,
      required, is_system, is_fixed, display_order, placeholder,
      help_text, options, default_value, validation_rules, active
    )
    VALUES(
      'leads', 'leads', $1, $2, $3,
      $4, false, false, $5, $6,
      $7, $8, $9, $10, $11
    )
    RETURNING *
  `;
  const params = [
    fieldData.field_key,
    fieldData.label,
    fieldData.field_type,
    Boolean(fieldData.required),
    displayOrder,
    fieldData.placeholder || null,
    fieldData.help_text || null,
    JSON.stringify(fieldData.options || []),
    fieldData.default_value !== undefined ? JSON.stringify(fieldData.default_value) : null,
    JSON.stringify(validationRules),
    fieldData.active !== undefined ? Boolean(fieldData.active) : true
  ];
  const { rows } = await pool.query(sql, params);
  return mapFieldRow(rows[0]);
}

async function updateFormField(auth, fieldId, fieldData) {
  const pool = auth.tenantPool;
  const config = fieldData.config || (fieldData.options && typeof fieldData.options === 'object' && !Array.isArray(fieldData.options) ? fieldData.options : undefined);
  const validationRules = (config !== undefined || fieldData.validation_rules !== undefined)
    ? JSON.stringify({ ...(fieldData.validation_rules || {}), ...(config || {}) })
    : null;

  const sql = `
    UPDATE field_definitions
    SET label = COALESCE($2, label),
        placeholder = CASE WHEN $3::varchar IS NOT NULL THEN $3::varchar ELSE placeholder END,
        help_text = CASE WHEN $4::text IS NOT NULL THEN $4::text ELSE help_text END,
        options = CASE WHEN $5::jsonb IS NOT NULL THEN $5::jsonb ELSE options END,
        default_value = CASE WHEN $6::jsonb IS NOT NULL THEN $6::jsonb ELSE default_value END,
        display_order = COALESCE($7, display_order),
        active = COALESCE($8, active),
        required = COALESCE($9, required),
        field_type = COALESCE($10, field_type),
        validation_rules = CASE WHEN $11::jsonb IS NOT NULL THEN $11::jsonb ELSE validation_rules END,
        updated_at = NOW()
    WHERE field_id = $1 AND entity_type = 'leads'
    RETURNING *
  `;
  const params = [
    fieldId,
    fieldData.label !== undefined ? fieldData.label : null,
    fieldData.placeholder !== undefined ? fieldData.placeholder : null,
    fieldData.help_text !== undefined ? fieldData.help_text : null,
    fieldData.options !== undefined ? JSON.stringify(fieldData.options) : null,
    fieldData.default_value !== undefined ? JSON.stringify(fieldData.default_value) : null,
    fieldData.display_order !== undefined ? Number(fieldData.display_order) : null,
    fieldData.active !== undefined ? Boolean(fieldData.active) : null,
    fieldData.required !== undefined ? Boolean(fieldData.required) : null,
    fieldData.field_type !== undefined ? fieldData.field_type : null,
    validationRules
  ];
  const { rows } = await pool.query(sql, params);
  return mapFieldRow(rows[0]) || null;
}

async function deleteFormField(auth, fieldId) {
  const pool = auth.tenantPool;
  const { rows } = await pool.query(
    `DELETE FROM field_definitions WHERE field_id = $1 AND entity_type = 'leads' RETURNING *`,
    [fieldId]
  );
  return rows[0] || null;
}

async function reorderFormFields(auth, orderItems) {
  const pool = auth.tenantPool;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const item of orderItems) {
      if (item.field_id && typeof item.display_order === 'number') {
        await client.query(
          `UPDATE field_definitions SET display_order = $2, updated_at = NOW()
           WHERE field_id = $1 AND entity_type = 'leads'`,
          [item.field_id, item.display_order]
        );
      }
    }
    await client.query('COMMIT');
    const { rows } = await client.query(
      `SELECT * FROM field_definitions WHERE entity_type = 'leads' ORDER BY display_order ASC`
    );
    return rows.map(mapFieldRow);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function getFormSettings(auth) {
  const pool = auth.tenantPool;
  try {
    const res = await pool.query(
      `SELECT setting_value FROM tenant_settings WHERE setting_key = 'lead_form_settings'`
    );
    let formSettings = { active: true };
    if (res.rows.length > 0 && res.rows[0].setting_value) {
      formSettings = { ...formSettings, ...res.rows[0].setting_value };
    }
    return formSettings;
  } catch (err) {
    return { active: true };
  }
}

async function updateFormSettings(auth, settings) {
  const pool = auth.tenantPool;
  const current = await getFormSettings(auth);
  const updated = { ...current, ...settings };
  const res = await pool.query(
    `INSERT INTO tenant_settings (setting_key, setting_value, updated_at)
     VALUES ('lead_form_settings', $1::jsonb, NOW())
     ON CONFLICT (setting_key) DO UPDATE
     SET setting_value = EXCLUDED.setting_value, updated_at = NOW()
     RETURNING setting_value`,
    [JSON.stringify(updated)]
  );
  return res.rows[0].setting_value;
}


// ─── LEAD MANAGEMENT FEATURES (L2 - L6) ────────────────────────────────────

/**
 * L2: Get counts for scopes: all, my, unassigned, team
 */
async function getLeadCounts(auth, visibleClause = 'TRUE', visibleParams = []) {
  const pool = auth.tenantPool;
  if (!pool) return { all: 0, my: 0, unassigned: 0, team: 0 };
  const has053 = await check053Schema(pool);
  const softDel = has053 ? 'AND l.deleted_at IS NULL' : '';
  const userId = auth.userId;

  const sql = `
    SELECT
      COUNT(*)::int AS all_count,
      COUNT(*) FILTER (WHERE l.owner_user_id = $1)::int AS my_count,
      COUNT(*) FILTER (WHERE l.owner_user_id IS NULL)::int AS unassigned_count,
      COUNT(*) FILTER (WHERE l.owner_user_id IS NOT NULL AND l.owner_user_id != $1)::int AS team_count
    FROM leads l
    WHERE (${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')}) ${softDel}
  `;
  const res = await pool.query(sql, [userId, ...visibleParams]);
  const row = res.rows[0] || {};
  return {
    all: row.all_count || 0,
    my: row.my_count || 0,
    unassigned: row.unassigned_count || 0,
    team: row.team_count || 0
  };
}

/**
 * L2: Team Leads view: group by team member with per-member status counts
 */
async function getTeamLeadsProgress(auth, visibleClause = 'TRUE', visibleParams = []) {
  const pool = auth.tenantPool;
  if (!pool) return [];
  const has053 = await check053Schema(pool);
  const softDel = has053 ? 'AND l.deleted_at IS NULL' : '';

  const whereClause = visibleClause && visibleClause !== 'TRUE'
    ? `WHERE u.user_status = 'active' AND (${visibleClause.replaceAll('owner_user_id', 'u.user_id')})`
    : `WHERE u.user_status = 'active'`;

  const sql = `
    SELECT
      u.user_id,
      u.user_name,
      u.email,
      u.reports_to_user_id,
      mgr.user_name AS manager_name,
      mgr.email AS manager_email,
      COUNT(l.lead_id)::int AS total_leads,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'new')::int AS new_count,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'contacted')::int AS contacted_count,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'in_progress')::int AS in_progress_count,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'qualified')::int AS qualified_count,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'disqualified')::int AS disqualified_count,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'won')::int AS won_count,
      COUNT(l.lead_id) FILTER (WHERE l.status = 'lost')::int AS lost_count
    FROM users u
    LEFT JOIN users mgr ON mgr.user_id = u.reports_to_user_id
    LEFT JOIN leads l ON l.owner_user_id = u.user_id ${softDel}
    ${whereClause}
    GROUP BY u.user_id, u.user_name, u.email, u.reports_to_user_id, mgr.user_name, mgr.email
    ORDER BY total_leads DESC, u.user_name ASC
  `;
  const paramsToPass = whereClause.includes('$1') ? visibleParams : [];
  const res = await pool.query(sql, paramsToPass);
  return res.rows.map(r => ({
    userId: r.user_id,
    userName: r.user_name,
    email: r.email,
    reportsToUserId: r.reports_to_user_id,
    managerName: r.manager_name || 'Unassigned / Top Level',
    managerEmail: r.manager_email,
    totalLeads: r.total_leads,
    statusCounts: {
      new: r.new_count,
      contacted: r.contacted_count,
      in_progress: r.in_progress_count,
      qualified: r.qualified_count,
      disqualified: r.disqualified_count,
      won: r.won_count,
      lost: r.lost_count
    }
  }));
}

/**
 * Helper: Recomputes next_followup_at on a lead
 */
async function recomputeLeadNextFollowup(pool, leadId) {
  const has053 = await check053Schema(pool);
  if (!has053) return null;
  const sql = `
    UPDATE leads
    SET next_followup_at = (
      SELECT MIN(scheduled_at)
      FROM follow_ups
      WHERE entity_type = 'lead'
        AND entity_id = $1
        AND status IN ('pending', 'scheduled', 'open', 'in_progress')
        AND is_active = true
    )
    WHERE lead_id = $1
    RETURNING next_followup_at
  `;
  const res = await pool.query(sql, [leadId]);
  return res.rows[0]?.next_followup_at || null;
}

/**
 * L3: My follow-ups list
 */
async function getMyFollowUps(auth, filter = 'all') {
  const pool = auth.tenantPool;
  if (!pool) return [];
  const params = [auth.userId];
  const conditions = [
    "f.owner_user_id = $1",
    "f.entity_type = 'lead'",
    "f.is_active = true"
  ];

  if (filter === 'today' || filter === 'due_today' || filter === 'due-today') {
    conditions.push("f.scheduled_at >= CURRENT_DATE AND f.scheduled_at < CURRENT_DATE + INTERVAL '1 day'");
  } else if (filter === 'overdue') {
    conditions.push("f.scheduled_at < NOW() AND f.status IN ('pending', 'scheduled', 'open')");
  } else if (filter === 'upcoming') {
    conditions.push("f.scheduled_at >= NOW() AND f.status IN ('pending', 'scheduled', 'open')");
  }

  const sql = `
    SELECT
      f.*,
      l.name AS lead_name,
      l.email AS lead_email,
      l.phone AS lead_phone,
      l.status AS lead_status,
      l.company_name AS lead_company_name
    FROM follow_ups f
    JOIN leads l ON l.lead_id = f.entity_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY f.scheduled_at ASC
    LIMIT 100
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

/**
 * L3: Create follow-up on a lead
 */
async function createLeadFollowUp(auth, leadId, data) {
  const pool = auth.tenantPool;
  const scheduledAt = data.scheduledAt || data.scheduled_at;
  if (!scheduledAt) throw ApiError.badRequest('Scheduled time is required', 'SCHEDULED_AT_REQUIRED');

  const sql = `
    INSERT INTO follow_ups (
      owner_user_id, entity_type, entity_id, scheduled_at, status, notes, channel, priority, is_active
    )
    VALUES ($1, 'lead', $2, $3, 'pending', $4, $5, $6, true)
    RETURNING *
  `;
  const res = await pool.query(sql, [
    data.ownerUserId || auth.userId,
    leadId,
    scheduledAt,
    data.notes || '',
    data.channel || 'call',
    data.priority || 'medium'
  ]);
  const followUp = res.rows[0];
  await recomputeLeadNextFollowup(pool, leadId);
  return followUp;
}

/**
 * L3: Update follow-up status (e.g. mark completed)
 */
async function updateFollowUpStatus(auth, followUpId, status) {
  const pool = auth.tenantPool;
  const isCompleted = status === 'completed' || status === 'done';
  const newStatus = isCompleted ? 'completed' : status;

  const sql = `
    UPDATE follow_ups
    SET status = $2,
        completed_at = CASE WHEN $2 = 'completed' THEN NOW() ELSE completed_at END
    WHERE follow_up_id = $1
    RETURNING *
  `;
  const res = await pool.query(sql, [followUpId, newStatus]);
  if (!res.rowCount) throw ApiError.notFound('Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  const followUp = res.rows[0];
  await recomputeLeadNextFollowup(pool, followUp.entity_id);
  return followUp;
}

/**
 * L3: Snooze follow-up with reason
 */
async function snoozeFollowUp(auth, followUpId, newScheduledAt, reason) {
  const pool = auth.tenantPool;
  if (!newScheduledAt) throw ApiError.badRequest('New scheduled time is required', 'SCHEDULED_AT_REQUIRED');

  const noteAddition = reason ? ` [Snoozed: ${reason}]` : ' [Snoozed]';
  const sql = `
    UPDATE follow_ups
    SET scheduled_at = $2,
        notes = COALESCE(notes, '') || $3,
        status = 'pending'
    WHERE follow_up_id = $1
    RETURNING *
  `;
  const res = await pool.query(sql, [followUpId, newScheduledAt, noteAddition]);
  if (!res.rowCount) throw ApiError.notFound('Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  const followUp = res.rows[0];
  await recomputeLeadNextFollowup(pool, followUp.entity_id);
  return followUp;
}

/**
 * L4: Quick Action: Add note on a lead
 */
async function createLeadNote(auth, leadId, body) {
  const pool = auth.tenantPool;
  if (!body || !body.trim()) throw ApiError.badRequest('Note body is required', 'NOTE_BODY_REQUIRED');
  const sql = `
    INSERT INTO notes (created_by, entity_type, entity_id, body)
    VALUES ($1, 'lead', $2, $3)
    RETURNING note_id AS id, created_by, entity_type, entity_id, body, created_at
  `;
  const res = await pool.query(sql, [auth.userId || null, leadId, body.trim()]);
  return res.rows[0];
}

/**
 * L4: Quick Action: Log call on a lead
 */
async function createLeadCall(auth, leadId, data) {
  const pool = auth.tenantPool;
  const sql = `
    INSERT INTO calls (user_id, lead_id, entity_type, entity_id, direction, outcome, notes, started_at)
    VALUES ($1, $2, 'lead', $2, $3, $4, $5, $6)
    RETURNING call_id AS id, user_id, lead_id, direction, outcome, notes, started_at, created_at
  `;
  const res = await pool.query(sql, [
    auth.userId || null,
    leadId,
    data.direction || 'outbound',
    data.outcome || 'Connected',
    data.notes || '',
    data.startedAt || new Date()
  ]);
  return res.rows[0];
}

/**
 * L5: Bulk Assign Leads with 1 audit entry per lead
 */
async function bulkAssignLeads(auth, leadIds = [], newOwnerId, reason = 'Bulk assignment', visibleClause = 'TRUE', visibleParams = []) {
  const pool = auth.tenantPool;
  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    throw ApiError.badRequest('leadIds array is required', 'LEAD_IDS_REQUIRED');
  }
  if (!newOwnerId) {
    throw ApiError.badRequest('newOwnerId is required', 'NEW_OWNER_REQUIRED');
  }

  const client = await pool.connect();
  const assigned = [];
  try {
    await client.query('BEGIN');

    // A manager may only reassign leads to an active user in the same visible subtree.
    const targetScope = visibleClause.replaceAll('owner_user_id', 'users.user_id');
    const targetRes = await client.query(
      `SELECT user_id FROM users WHERE user_id = $1 AND user_status = 'active' AND (${targetScope})`,
      [newOwnerId, ...visibleParams]
    );
    if (!targetRes.rowCount) {
      throw ApiError.badRequest('New assignee must be an active user in your team scope', 'INVALID_ASSIGNEE');
    }

    for (const id of leadIds) {
      const checkSql = `
        SELECT lead_id, owner_user_id
        FROM leads
        WHERE lead_id = $1 AND (${visibleClause.replaceAll('owner_user_id', 'leads.owner_user_id')})
        FOR UPDATE
      `;
      const leadRes = await client.query(checkSql, [id, ...visibleParams]);
      if (!leadRes.rowCount) continue;

      const prevOwner = leadRes.rows[0].owner_user_id;
      await client.query(
        'UPDATE leads SET owner_user_id = $2, updated_at = NOW() WHERE lead_id = $1',
        [id, newOwnerId]
      );

      await client.query(
        `INSERT INTO lead_assignment_history (lead_id, previous_owner_id, new_owner_id, assigned_by, assignment_method, reason)
         VALUES ($1, $2, $3, $4, 'bulk', $5)`,
        [id, prevOwner, newOwnerId, auth.userId || null, reason]
      );
      assigned.push(id);
    }
    await client.query('COMMIT');
    return { success: true, count: assigned.length, assignedLeadIds: assigned };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * L5: Export Leads to CSV using field definitions
 */
async function exportLeadsCsv(auth, filters = {}, visibleClause = 'TRUE', visibleParams = [], limit = 5000) {
  const pool = auth.tenantPool;
  const has053 = await check053Schema(pool);
  const conditions = [`(${visibleClause.replaceAll('owner_user_id', 'l.owner_user_id')})`];
  if (has053) {
    conditions.push('l.deleted_at IS NULL');
  }
  const queryParams = [...visibleParams];

  if (filters.status) {
    queryParams.push(filters.status);
    conditions.push(`l.status = ${queryParams.length}`);
  }
  if (filters.search) {
    queryParams.push(`%${filters.search.trim()}%`);
    const sIdx = queryParams.length;
    conditions.push(`(l.name ILIKE ${sIdx} OR l.email ILIKE ${sIdx} OR l.phone ILIKE ${sIdx} OR l.company_name ILIKE ${sIdx})`);
  }

  const maxRows = Math.min(parseInt(limit || 5000, 10), 10000);
  queryParams.push(maxRows);
  const limitIdx = queryParams.length;

  const sql = `
    SELECT
      l.lead_id,
      l.name,
      l.email,
      l.phone,
      l.company_name,
      l.status,
      l.source,
      u.user_name AS owner_name,
      l.next_followup_at,
      l.created_at
    FROM leads l
    LEFT JOIN users u ON u.user_id = l.owner_user_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY l.created_at DESC
    LIMIT ${limitIdx}
  `;
  const res = await pool.query(sql, queryParams);

  const headers = ['ID', 'Name', 'Email', 'Phone', 'Company', 'Status', 'Source', 'Owner', 'Next Followup', 'Created At'];
  const rows = [headers.join(',')];
  for (const r of res.rows) {
    const row = [
      `"${r.lead_id || ''}"`,
      `"${(r.name || '').replace(/"/g, '""')}"`,
      `"${(r.email || '').replace(/"/g, '""')}"`,
      `"${(r.phone || '').replace(/"/g, '""')}"`,
      `"${(r.company_name || '').replace(/"/g, '""')}"`,
      `"${(r.status || '').replace(/"/g, '""')}"`,
      `"${(r.source || '').replace(/"/g, '""')}"`,
      `"${(r.owner_name || '').replace(/"/g, '""')}"`,
      `"${r.next_followup_at ? new Date(r.next_followup_at).toISOString() : ''}"`,
      `"${r.created_at ? new Date(r.created_at).toISOString() : ''}"`
    ];
    rows.push(row.join(','));
  }
  return rows.join('\r\n');
}

/**
 * L6: Recycle Bin list
 */
async function getRecycleBinLeads(auth, { page = 1, limit = 25 } = {}) {
  const pool = auth.tenantPool;
  const has053 = await check053Schema(pool);
  if (!has053) {
    throw ApiError.badRequest(
      'Tenant database requires an upgrade to support Recycle Bin features.',
      'TENANT_SCHEMA_UPGRADE_REQUIRED'
    );
  }

  const countSql = 'SELECT COUNT(*)::int AS total FROM leads WHERE deleted_at IS NOT NULL';
  const countRes = await pool.query(countSql);
  const total = countRes.rows[0]?.total || 0;

  const p = Math.max(1, parseInt(page, 10));
  const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
  const offset = (p - 1) * l;

  const sql = `
    SELECT
      l.*,
      l.lead_id AS id,
      u.user_name AS deleted_by_name,
      owner.user_name AS owner_name
    FROM leads l
    LEFT JOIN users u ON u.user_id = l.deleted_by
    LEFT JOIN users owner ON owner.user_id = l.owner_user_id
    WHERE l.deleted_at IS NOT NULL
    ORDER BY l.deleted_at DESC
    LIMIT $1 OFFSET $2
  `;
  const res = await pool.query(sql, [l, offset]);
  return {
    leads: res.rows,
    total,
    page: p,
    limit: l,
    totalPages: Math.ceil(total / l) || 1
  };
}

/**
 * L6: Restore soft-deleted lead
 */
async function restoreLead(auth, leadId) {
  const pool = auth.tenantPool;
  const has053 = await check053Schema(pool);
  if (!has053) {
    throw ApiError.badRequest(
      'Tenant database requires an upgrade to support Recycle Bin features.',
      'TENANT_SCHEMA_UPGRADE_REQUIRED'
    );
  }

  const sql = `
    UPDATE leads
    SET deleted_at = NULL, deleted_by = NULL, updated_at = NOW()
    WHERE lead_id = $1 AND deleted_at IS NOT NULL
    RETURNING lead_id AS id, name
  `;
  const res = await pool.query(sql, [leadId]);
  if (!res.rowCount) {
    throw ApiError.notFound('Deleted lead not found or already restored', 'LEAD_NOT_FOUND');
  }
  return res.rows[0];
}

/**
 * L6: Permanently delete lead and dependent relations
 */
async function permanentlyDeleteLead(auth, leadId) {
  const pool = auth.tenantPool;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const checkRes = await client.query('SELECT lead_id FROM leads WHERE lead_id = $1 FOR UPDATE', [leadId]);
    if (!checkRes.rowCount) {
      throw ApiError.notFound('Lead not found', 'LEAD_NOT_FOUND');
    }

    await client.query("DELETE FROM notes WHERE (entity_type = 'lead' AND entity_id = $1)", [leadId]).catch(() => {});
    await client.query("DELETE FROM follow_ups WHERE (entity_type = 'lead' AND entity_id = $1)", [leadId]).catch(() => {});
    await client.query("DELETE FROM tasks WHERE (entity_type = 'lead' AND entity_id = $1)", [leadId]).catch(() => {});
    await client.query("DELETE FROM calls WHERE (entity_type = 'lead' AND entity_id = $1) OR lead_id = $1", [leadId]).catch(() => {});
    await client.query("DELETE FROM lead_assignment_history WHERE lead_id = $1", [leadId]).catch(() => {});
    await client.query("DELETE FROM integration_events WHERE lead_id = $1", [leadId]).catch(() => {});
    await client.query("DELETE FROM activities WHERE (entity_type = 'lead' AND entity_id = $1)", [leadId]).catch(() => {});

    const delRes = await client.query('DELETE FROM leads WHERE lead_id = $1 RETURNING lead_id AS id', [leadId]);
    await client.query('COMMIT');
    return delRes.rows[0];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  check053Schema,
  getLeadCounts,
  getTeamLeadsProgress,
  recomputeLeadNextFollowup,
  getMyFollowUps,
  createLeadFollowUp,
  updateFollowUpStatus,
  snoozeFollowUp,
  createLeadNote,
  createLeadCall,
  bulkAssignLeads,
  exportLeadsCsv,
  getRecycleBinLeads,
  restoreLead,
  permanentlyDeleteLead,
  getFormSchema,
  getFormFields,
  getFormSettings,
  updateFormSettings,
  getFieldDefinitionById,
  getFieldDefinitionByKey,
  createFormField,
  updateFormField,
  deleteFormField,
  reorderFormFields,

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
  checkDuplicateLeads,
  _clearSchemaCache
};
