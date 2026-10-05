/**
 * backend/src/modules/tickets/tickets.repository.js
 *
 * Database access layer for Platform Tickets (Master DB).
 */

const masterDb = require('../../infrastructure/masterDb');

/**
 * Validates category and sub-category existence, active status, and hierarchy.
 *
 * @param {string} categoryId
 * @param {string|null} subCategoryId
 * @returns {Promise<{ category: Object, subCategory: Object|null }>}
 */
async function findActiveClassification(categoryId, subCategoryId = null) {
  // 1. Fetch parent category
  const catRes = await masterDb.query(
    `SELECT
       c.category_id,
       c.department_id,
       c.parent_category_id,
       c.category_name,
       c.category_code,
       c.default_priority,
       c.is_active,
       d.department_name,
       d.department_code,
       d.is_active AS department_is_active
     FROM platform_ticket_categories c
     INNER JOIN platform_departments d ON d.department_id = c.department_id
     WHERE c.category_id = $1`,
    [categoryId]
  );

  if (!catRes.rowCount) {
    return { category: null, subCategory: null };
  }

  const category = catRes.rows[0];

  let subCategory = null;
  if (subCategoryId) {
    const subRes = await masterDb.query(
      `SELECT
         sub.category_id,
         sub.department_id,
         sub.parent_category_id,
         sub.category_name,
         sub.category_code,
         sub.default_priority,
         sub.is_active
       FROM platform_ticket_categories sub
       WHERE sub.category_id = $1`,
      [subCategoryId]
    );

    if (subRes.rowCount) {
      subCategory = subRes.rows[0];
    }
  }

  return { category, subCategory };
}

/**
 * Creates a ticket within a transaction client or default pool.
 */
async function createTicket(dbClient, ticketData) {
  const {
    tenant_id,
    requester_tenant_user_id,
    requester_name,
    requester_email,
    department_id,
    category_id,
    sub_category_id,
    subject,
    description,
    priority,
    status = 'OPEN',
    needs_triage = false,
  } = ticketData;

  const res = await dbClient.query(
    `INSERT INTO platform_tickets (
       tenant_id,
       requester_tenant_user_id,
       requester_name,
       requester_email,
       department_id,
       category_id,
       sub_category_id,
       subject,
       description,
       priority,
       status,
       needs_triage
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING
       ticket_id,
       ticket_number,
       tenant_id,
       requester_tenant_user_id,
       requester_name,
       requester_email,
       department_id,
       category_id,
       sub_category_id,
       subject,
       description,
       priority,
       status,
       needs_triage,
       assigned_to,
       created_at,
       updated_at`,
    [
      tenant_id,
      requester_tenant_user_id,
      requester_name,
      requester_email,
      department_id,
      category_id,
      sub_category_id,
      subject,
      description,
      priority,
      status,
      Boolean(needs_triage),
    ]
  );

  return res.rows[0];
}

/**
 * Records an activity/timeline entry for a ticket.
 */
async function createActivity(dbClient, activityData) {
  const {
    ticket_id,
    actor_type = 'client_user',
    actor_id = null,
    actor_name = null,
    activity_type,
    details = {},
  } = activityData;

  const res = await dbClient.query(
    `INSERT INTO platform_ticket_activities (
       ticket_id,
       actor_type,
       actor_id,
       actor_name,
       activity_type,
       details
     ) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      ticket_id,
      actor_type,
      actor_id,
      actor_name,
      activity_type,
      JSON.stringify(details),
    ]
  );

  return res.rows[0];
}

/**
 * Records an attachment entry for a ticket.
 */
async function createAttachment(dbClient, attachmentData) {
  const {
    ticket_id,
    file_name,
    file_size,
    file_type,
    storage_path,
  } = attachmentData;

  const res = await dbClient.query(
    `INSERT INTO platform_ticket_attachments (
       ticket_id,
       file_name,
       file_size,
       file_type,
       storage_path
     ) VALUES ($1, $2, $3, $4, $5)
     RETURNING attachment_id, ticket_id, file_name, file_size, file_type, storage_path, created_at`,
    [ticket_id, file_name, file_size, file_type, storage_path]
  );

  return res.rows[0];
}

/**
 * Finds a single ticket by its UUID with all associations.
 */
async function findTicketById(ticketId, tenantId = null) {
  const params = [ticketId];
  let tenantFilter = '';
  if (tenantId) {
    params.push(tenantId);
    tenantFilter = ' AND t.tenant_id = $2';
  }

  const res = await masterDb.query(
    `SELECT
       t.ticket_id,
       t.ticket_number,
       t.tenant_id,
       ten.tenant_name,
       ten.tenant_name AS client_name,
       ten.company_code AS client_company_code,
       t.requester_tenant_user_id,
       t.requester_name,
       t.requester_email,
       t.department_id,
       dept.department_name,
       dept.department_code,
       t.category_id,
       cat.category_name,
       cat.category_code,
       t.sub_category_id,
       sub.category_name AS sub_category_name,
       sub.category_code AS sub_category_code,
       t.subject,
       t.description,
       t.priority,
       t.status,
       t.needs_triage,
       t.assigned_to,
       u.platform_user_name AS assigned_to_name,
       t.assigned_at,
       t.resolved_at,
       t.closed_at,
       t.resolution_notes,
       t.created_at,
       t.updated_at
     FROM platform_tickets t
     INNER JOIN tenants ten ON ten.tenant_id = t.tenant_id
     LEFT JOIN platform_departments dept ON dept.department_id = t.department_id
     LEFT JOIN platform_ticket_categories cat ON cat.category_id = t.category_id
     LEFT JOIN platform_ticket_categories sub ON sub.category_id = t.sub_category_id
     LEFT JOIN platform_users u ON u.platform_user_id = t.assigned_to
     WHERE t.ticket_id = $1 ${tenantFilter}`,
    params
  );

  if (!res.rowCount) return null;
  const ticket = res.rows[0];

  // Fetch activities
  const actRes = await masterDb.query(
    `SELECT activity_id, ticket_id, actor_type, actor_id, actor_name, activity_type, details, created_at
     FROM platform_ticket_activities
     WHERE ticket_id = $1
     ORDER BY created_at ASC`,
    [ticketId]
  );
  ticket.activities = actRes.rows;

  // Fetch attachments
  const attRes = await masterDb.query(
    `SELECT attachment_id, ticket_id, file_name, file_size, file_type, storage_path, created_at
     FROM platform_ticket_attachments
     WHERE ticket_id = $1
     ORDER BY created_at ASC`,
    [ticketId]
  );
  ticket.attachments = attRes.rows;

  return ticket;
}

/**
 * Lists tickets for a specific tenant (Client Admin portal).
 */
async function findTicketsByTenant(tenantId, options = {}) {
  const { status, needs_triage, search, limit = 50, offset = 0 } = options;
  const conditions = ['t.tenant_id = $1'];
  const values = [tenantId];
  let pIdx = 2;

  if (status && status !== 'all') {
    conditions.push(`t.status = $${pIdx++}`);
    values.push(status.toUpperCase());
  }

  if (needs_triage !== undefined && needs_triage !== null && needs_triage !== '') {
    conditions.push(`t.needs_triage = $${pIdx++}`);
    values.push(String(needs_triage).toLowerCase() === 'true');
  }

  if (search && search.trim()) {
    conditions.push(
      `(t.ticket_number ILIKE $${pIdx} OR t.subject ILIKE $${pIdx} OR cat.category_name ILIKE $${pIdx})`
    );
    values.push(`%${search.trim()}%`);
    pIdx++;
  }

  const whereClause = conditions.join(' AND ');

  const countRes = await masterDb.query(
    `SELECT COUNT(*)::int AS total
     FROM platform_tickets t
     LEFT JOIN platform_ticket_categories cat ON cat.category_id = t.category_id
     WHERE ${whereClause}`,
    values
  );

  const query = `
    SELECT
      t.ticket_id,
      t.ticket_number,
      t.tenant_id,
      t.requester_name,
      t.requester_email,
      t.department_id,
      dept.department_name,
      dept.department_code,
      t.category_id,
      cat.category_name,
      t.sub_category_id,
      sub.category_name AS sub_category_name,
      t.subject,
      t.priority,
      t.status,
      t.needs_triage,
      t.created_at,
      t.updated_at
    FROM platform_tickets t
    LEFT JOIN platform_departments dept ON dept.department_id = t.department_id
    LEFT JOIN platform_ticket_categories cat ON cat.category_id = t.category_id
    LEFT JOIN platform_ticket_categories sub ON sub.category_id = t.sub_category_id
    WHERE ${whereClause}
    ORDER BY t.created_at DESC
    LIMIT $${pIdx++} OFFSET $${pIdx++}
  `;

  values.push(limit, offset);
  const dataRes = await masterDb.query(query, values);

  return {
    total: countRes.rows[0].total,
    tickets: dataRes.rows,
  };
}

/**
 * Lists tickets across all clients (Super Admin platform).
 */
async function findPlatformTickets(options = {}) {
  const {
    tenantId,
    departmentId,
    status,
    priority,
    needs_triage,
    tab,
    assigned,
    search,
    limit = 50,
    offset = 0,
  } = options;

  const conditions = [];
  const values = [];
  let pIdx = 1;

  if (tenantId && tenantId !== 'all') {
    conditions.push(`t.tenant_id = $${pIdx++}`);
    values.push(tenantId);
  }

  if (departmentId && departmentId !== 'all') {
    conditions.push(`t.department_id = $${pIdx++}`);
    values.push(departmentId);
  }

  if (status && status !== 'all') {
    conditions.push(`t.status = $${pIdx++}`);
    values.push(status.toUpperCase());
  }

  if (priority && priority !== 'all') {
    conditions.push(`t.priority = $${pIdx++}`);
    values.push(priority.toLowerCase());
  }

  // Handle Tab-based filtering: all | needs_review | unassigned | assigned
  if (tab === 'needs_review' || (needs_triage !== undefined && String(needs_triage).toLowerCase() === 'true')) {
    conditions.push(`t.needs_triage = true`);
  } else if (tab === 'unassigned' || assigned === 'unassigned') {
    conditions.push(`t.assigned_to IS NULL AND t.needs_triage = false`);
  } else if (tab === 'assigned' || assigned === 'assigned') {
    conditions.push(`t.assigned_to IS NOT NULL`);
  } else if (needs_triage !== undefined && String(needs_triage).toLowerCase() === 'false') {
    conditions.push(`t.needs_triage = false`);
  }

  if (search && search.trim()) {
    conditions.push(
      `(t.ticket_number ILIKE $${pIdx} OR t.subject ILIKE $${pIdx} OR ten.tenant_name ILIKE $${pIdx} OR t.requester_name ILIKE $${pIdx})`
    );
    values.push(`%${search.trim()}%`);
    pIdx++;
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRes = await masterDb.query(
    `SELECT COUNT(*)::int AS total
     FROM platform_tickets t
     INNER JOIN tenants ten ON ten.tenant_id = t.tenant_id
     ${whereClause}`,
    values
  );

  const query = `
    SELECT
      t.ticket_id,
      t.ticket_number,
      t.tenant_id,
      ten.tenant_name,
      ten.tenant_name AS client_name,
      ten.company_code AS client_company_code,
      t.requester_name,
      t.requester_email,
      t.department_id,
      dept.department_name,
      dept.department_code,
      t.category_id,
      cat.category_name,
      t.sub_category_id,
      sub.category_name AS sub_category_name,
      t.subject,
      t.priority,
      t.status,
      t.needs_triage,
      t.assigned_to,
      u.platform_user_name AS assigned_to_name,
      t.created_at,
      t.updated_at
    FROM platform_tickets t
    INNER JOIN tenants ten ON ten.tenant_id = t.tenant_id
    LEFT JOIN platform_departments dept ON dept.department_id = t.department_id
    LEFT JOIN platform_ticket_categories cat ON cat.category_id = t.category_id
    LEFT JOIN platform_ticket_categories sub ON sub.category_id = t.sub_category_id
    LEFT JOIN platform_users u ON u.platform_user_id = t.assigned_to
    ${whereClause}
    ORDER BY t.created_at DESC
    LIMIT $${pIdx++} OFFSET $${pIdx++}
  `;

  values.push(limit, offset);
  const dataRes = await masterDb.query(query, values);

  return {
    total: countRes.rows[0].total,
    tickets: dataRes.rows,
  };
}

/**
 * Updates a ticket with classified Category, Sub-Category, Department, and Priority.
 * Resets needs_triage to false atomically.
 */
async function updateTicketClassification(dbClient, ticketId, { department_id, category_id, sub_category_id, priority }) {
  const res = await dbClient.query(
    `UPDATE platform_tickets
     SET
       department_id = $1,
       category_id = $2,
       sub_category_id = $3,
       priority = $4,
       needs_triage = false,
       updated_at = NOW()
     WHERE ticket_id = $5
     RETURNING
       ticket_id,
       ticket_number,
       tenant_id,
       department_id,
       category_id,
       sub_category_id,
       priority,
       status,
       needs_triage,
       updated_at`,
    [department_id, category_id, sub_category_id, priority, ticketId]
  );

  return res.rows[0];
}

/**
 * Fetches active categories and their active sub-categories for ticket creation.
 */
async function findActiveTicketCategories() {
  const res = await masterDb.query(
    `SELECT
       c.category_id,
       c.department_id,
       c.parent_category_id,
       c.category_name,
       c.category_code,
       c.description,
       c.default_priority,
       c.sort_order,
       d.department_name
     FROM platform_ticket_categories c
     LEFT JOIN platform_departments d ON d.department_id = c.department_id
     WHERE c.is_active = true
     ORDER BY c.sort_order ASC, c.category_name ASC`
  );

  const parents = [];
  const subsMap = {};

  res.rows.forEach((row) => {
    if (!row.parent_category_id) {
      parents.push({ ...row, sub_categories: [] });
    } else {
      if (!subsMap[row.parent_category_id]) {
        subsMap[row.parent_category_id] = [];
      }
      subsMap[row.parent_category_id].push(row);
    }
  });

  parents.forEach((p) => {
    p.sub_categories = subsMap[p.category_id] || [];
  });

  return parents;
}

module.exports = {
  findActiveClassification,
  createTicket,
  createActivity,
  createAttachment,
  findTicketById,
  findTicketsByTenant,
  findPlatformTickets,
  updateTicketClassification,
  findActiveTicketCategories,
};
