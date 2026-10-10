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
 * Records an attachment entry for a ticket or a message.
 */
async function createAttachment(dbClient, attachmentData) {
  const {
    ticket_id,
    file_name,
    file_size,
    file_type,
    storage_path,
    message_id = null,
  } = attachmentData;

  const res = await dbClient.query(
    `INSERT INTO platform_ticket_attachments (
       ticket_id,
       file_name,
       file_size,
       file_type,
       storage_path,
       message_id
     ) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING attachment_id, ticket_id, message_id, file_name, file_size, file_type, storage_path, created_at`,
    [ticket_id, file_name, file_size, file_type, storage_path, message_id]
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
       t.escalation_reason,
       t.assigned_to,
       u.platform_user_name AS assigned_to_name,
       u.platform_user_email AS assigned_to_email,
       pdm.max_workload AS assigned_to_max_workload,
       (
         SELECT COUNT(*)::int
         FROM platform_tickets wl
         WHERE wl.assigned_to = t.assigned_to
           AND wl.department_id = t.department_id
           AND wl.status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')
       ) AS assigned_to_current_workload,
       t.assigned_at,
       t.resolved_at,
       t.closed_at,
       t.resolution_notes,
       t.resolution_notes AS resolution_summary,
       t.created_at,
       t.updated_at
     FROM platform_tickets t
     INNER JOIN tenants ten ON ten.tenant_id = t.tenant_id
     LEFT JOIN platform_departments dept ON dept.department_id = t.department_id
     LEFT JOIN platform_ticket_categories cat ON cat.category_id = t.category_id
     LEFT JOIN platform_ticket_categories sub ON sub.category_id = t.sub_category_id
     LEFT JOIN platform_users u ON u.platform_user_id = t.assigned_to
     LEFT JOIN platform_department_members pdm ON pdm.platform_user_id = t.assigned_to AND pdm.department_id = t.department_id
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

  // Fetch attachments (submission attachments)
  const attRes = await masterDb.query(
    `SELECT attachment_id, ticket_id, file_name, file_size, file_type, storage_path, created_at
     FROM platform_ticket_attachments
     WHERE ticket_id = $1 AND message_id IS NULL
     ORDER BY created_at ASC`,
    [ticketId]
  );
  ticket.attachments = attRes.rows;

  // Fetch conversation messages (internal notes strictly hidden if tenantId is provided)
  const isInternalAllowed = !tenantId;
  ticket.messages = await findTicketMessages(ticketId, isInternalAllowed);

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
      t.assigned_to,
      u.platform_user_name AS assigned_to_name,
      t.escalation_reason,
      t.created_at,
      t.updated_at
    FROM platform_tickets t
    LEFT JOIN platform_users u ON u.platform_user_id = t.assigned_to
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
    assignedTo,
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

  if (assignedTo && assignedTo !== 'all') {
    conditions.push(`t.assigned_to = $${pIdx++}`);
    values.push(assignedTo);
  }

  if (status && status !== 'all') {
    conditions.push(`t.status = $${pIdx++}`);
    values.push(status.toUpperCase());
  }

  if (priority && priority !== 'all') {
    conditions.push(`t.priority = $${pIdx++}`);
    values.push(priority.toLowerCase());
  }

  // Handle Tab-based filtering: all | needs_review | unassigned | assigned | concern_queue
  if (tab === 'concern_queue') {
    conditions.push(`t.escalation_reason IS NOT NULL AND t.assigned_to IS NULL`);
  } else if (tab === 'needs_review' || (needs_triage !== undefined && String(needs_triage).toLowerCase() === 'true')) {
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

/**
 * Fetches all members of a department along with their live active ticket workload.
 * Statuses counted: OPEN, IN_PROGRESS, PENDING_CLIENT.
 * Orders deterministically by least workload first, then most headroom, then seniority, then id.
 *
 * @param {string} departmentId
 * @returns {Promise<Array>}
 */
async function getDepartmentMembersWithWorkload(departmentId) {
  const res = await masterDb.query(
    `SELECT
       m.department_member_id,
       m.department_id,
       m.platform_user_id,
       u.platform_user_name,
       u.platform_user_email,
       u.role,
       u.platform_user_status,
       m.is_active,
       m.is_eligible_for_assignment,
       m.max_workload,
       m.created_at,
       COALESCE(workload.active_count, 0)::int AS current_workload,
       GREATEST(0, m.max_workload - COALESCE(workload.active_count, 0))::int AS available_capacity
     FROM platform_department_members m
     INNER JOIN platform_users u ON u.platform_user_id = m.platform_user_id
     LEFT JOIN (
       SELECT assigned_to, department_id, COUNT(*)::int AS active_count
       FROM platform_tickets
       WHERE assigned_to IS NOT NULL
         AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')
       GROUP BY assigned_to, department_id
     ) workload ON workload.assigned_to = m.platform_user_id AND workload.department_id = m.department_id
     WHERE m.department_id = $1
     ORDER BY
       (CASE WHEN u.role = 'super_admin' THEN 1 ELSE 0 END) ASC,
       current_workload ASC,
       available_capacity DESC,
       m.created_at ASC,
       m.department_member_id ASC`,
    [departmentId]
  );

  return res.rows.map((row) => ({
    department_member_id: row.department_member_id,
    department_id: row.department_id,
    platform_user_id: row.platform_user_id,
    name: row.platform_user_name,
    email: row.platform_user_email,
    role: row.role,
    user_status: row.platform_user_status,
    is_active: Boolean(row.is_active),
    is_eligible_for_assignment: Boolean(row.is_eligible_for_assignment),
    max_workload: Number(row.max_workload),
    current_workload: Number(row.current_workload),
    available_capacity: Number(row.available_capacity),
    is_available:
      Boolean(row.is_active) &&
      Boolean(row.is_eligible_for_assignment) &&
      row.platform_user_status === 'active' &&
      Number(row.current_workload) < Number(row.max_workload),
  }));
}

/**
 * Row-locks a candidate member's department membership and re-counts live active workload
 * within a transaction to guarantee concurrency/capacity safety.
 *
 * @param {object} dbClient - Active pg client in transaction
 * @param {string} departmentId
 * @param {string} platformUserId
 * @returns {Promise<object|null>}
 */
async function getMemberWorkloadUnderLock(dbClient, departmentId, platformUserId) {
  const memberRes = await dbClient.query(
    `SELECT
       m.department_member_id,
       m.department_id,
       m.platform_user_id,
       m.is_active,
       m.is_eligible_for_assignment,
       m.max_workload,
       u.platform_user_name,
       u.platform_user_email,
       u.platform_user_status
     FROM platform_department_members m
     INNER JOIN platform_users u ON u.platform_user_id = m.platform_user_id
     WHERE m.department_id = $1 AND m.platform_user_id = $2
     FOR UPDATE OF m`,
    [departmentId, platformUserId]
  );

  if (!memberRes.rowCount) return null;
  const member = memberRes.rows[0];

  const countRes = await dbClient.query(
    `SELECT COUNT(*)::int AS live_workload
     FROM platform_tickets
     WHERE assigned_to = $1
       AND department_id = $2
       AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')`,
    [platformUserId, departmentId]
  );

  const liveWorkload = Number(countRes.rows[0].live_workload || 0);
  const maxWorkload = Number(member.max_workload);

  return {
    department_member_id: member.department_member_id,
    department_id: member.department_id,
    platform_user_id: member.platform_user_id,
    name: member.platform_user_name,
    email: member.platform_user_email,
    user_status: member.platform_user_status,
    is_active: Boolean(member.is_active),
    is_eligible_for_assignment: Boolean(member.is_eligible_for_assignment),
    max_workload: maxWorkload,
    live_workload: liveWorkload,
    available_capacity: Math.max(0, maxWorkload - liveWorkload),
    has_capacity: liveWorkload < maxWorkload,
  };
}

/**
 * Locks a ticket row FOR UPDATE inside an active transaction.
 * Guarantees that concurrent workers or manual assignments do not race on the same ticket.
 *
 * @param {object} dbClient
 * @param {string} ticketId
 * @returns {Promise<object|null>}
 */
async function lockTicketForAssignment(dbClient, ticketId) {
  const res = await dbClient.query(
    `SELECT
       t.ticket_id,
       t.ticket_number,
       t.department_id,
       t.assigned_to,
       t.status,
       t.needs_triage,
       t.escalation_reason,
       t.subject,
       d.department_name
     FROM platform_tickets t
     LEFT JOIN platform_departments d ON d.department_id = t.department_id
     WHERE t.ticket_id = $1
     FOR UPDATE OF t`,
    [ticketId]
  );

  return res.rows[0] || null;
}

/**
 * Updates assignment columns and status on a ticket within a transaction.
 *
 * @param {object} dbClient
 * @param {string} ticketId
 * @param {object} param2 - { assigned_to, status, assigned_at }
 * @returns {Promise<object>}
 */
async function updateTicketAssignment(dbClient, ticketId, { assigned_to, status, assigned_at = new Date() }) {
  const res = await dbClient.query(
    `UPDATE platform_tickets
     SET
       assigned_to = $1,
       assigned_at = $2,
       status = COALESCE($3, status),
       escalation_reason = NULL,
       updated_at = NOW()
     WHERE ticket_id = $4
     RETURNING *`,
    [assigned_to, assigned_at, status, ticketId]
  );

  return res.rows[0];
}

/**
 * Transactionally locks the department Round Robin cursor row within the active transaction.
 * Creates the cursor record idempotently if it does not yet exist.
 *
 * @param {object} dbClient - Active pg client in transaction
 * @param {string} departmentId
 * @returns {Promise<object>}
 */
async function acquireDepartmentAssignmentLock(dbClient, departmentId) {
  // 1. Ensure the department assignment state row exists idempotently
  await dbClient.query(
    `INSERT INTO platform_department_assignment_state (department_id)
     VALUES ($1)
     ON CONFLICT (department_id) DO NOTHING`,
    [departmentId]
  );

  // 2. Lock the department assignment state row FOR UPDATE
  const res = await dbClient.query(
    `SELECT department_id, last_assigned_member_id, updated_at
     FROM platform_department_assignment_state
     WHERE department_id = $1
     FOR UPDATE`,
    [departmentId]
  );

  return res.rows[0] || null;
}

/**
 * Advances the persistent Round Robin cursor for a department after successful assignment.
 *
 * @param {object} dbClient
 * @param {string} departmentId
 * @param {string} memberId - department_member_id of assigned agent
 * @returns {Promise<object>}
 */
async function updateDepartmentAssignmentState(dbClient, departmentId, memberId) {
  const res = await dbClient.query(
    `INSERT INTO platform_department_assignment_state (department_id, last_assigned_member_id, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (department_id)
     DO UPDATE SET
       last_assigned_member_id = EXCLUDED.last_assigned_member_id,
       updated_at = NOW()
     RETURNING *`,
    [departmentId, memberId]
  );

  return res.rows[0];
}

/**
 * Fetches all active, assignment-eligible department members ordered deterministically for the ring.
 * Order: created_at ASC, department_member_id ASC.
 *
 * @param {object} dbClientOrPool
 * @param {string} departmentId
 * @returns {Promise<Array>}
 */
async function getDepartmentMembersForAssignmentRing(dbClientOrPool, departmentId) {
  const db = dbClientOrPool || masterDb;
  const res = await db.query(
    `SELECT
       m.department_member_id,
       m.department_id,
       m.platform_user_id,
       u.platform_user_name,
       u.platform_user_email,
       u.role,
       u.platform_user_status,
       m.is_active,
       m.is_eligible_for_assignment,
       m.max_workload,
       m.created_at,
       COALESCE(workload.active_count, 0)::int AS current_workload
     FROM platform_department_members m
     INNER JOIN platform_users u ON u.platform_user_id = m.platform_user_id
     LEFT JOIN (
       SELECT assigned_to, department_id, COUNT(*)::int AS active_count
       FROM platform_tickets
       WHERE assigned_to IS NOT NULL
         AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')
       GROUP BY assigned_to, department_id
     ) workload ON workload.assigned_to = m.platform_user_id AND workload.department_id = m.department_id
     WHERE m.department_id = $1
       AND m.is_active = true
       AND m.is_eligible_for_assignment = true
       AND m.max_workload > 0
       AND u.platform_user_status = 'active'
     ORDER BY m.created_at ASC, m.department_member_id ASC`,
    [departmentId]
  );

  return res.rows.map((row) => ({
    department_member_id: row.department_member_id,
    department_id: row.department_id,
    platform_user_id: row.platform_user_id,
    name: row.platform_user_name,
    email: row.platform_user_email,
    role: row.role,
    user_status: row.platform_user_status,
    is_active: Boolean(row.is_active),
    is_eligible_for_assignment: Boolean(row.is_eligible_for_assignment),
    max_workload: Number(row.max_workload),
    current_workload: Number(row.current_workload),
  }));
}

/**
 * Row-locks the candidate member's membership row and re-counts live active workload
 * immediately before assignment to guarantee capacity safety under concurrency.
 *
 * @param {object} dbClient
 * @param {string} departmentId
 * @param {string} platformUserId
 * @param {string} departmentMemberId
 * @returns {Promise<object|null>}
 */
async function recheckMemberWorkloadUnderLock(dbClient, departmentId, platformUserId, departmentMemberId) {
  const memberRes = await dbClient.query(
    `SELECT
       m.department_member_id,
       m.department_id,
       m.platform_user_id,
       m.is_active,
       m.is_eligible_for_assignment,
       m.max_workload,
       u.platform_user_name,
       u.platform_user_email,
       u.platform_user_status
     FROM platform_department_members m
     INNER JOIN platform_users u ON u.platform_user_id = m.platform_user_id
     WHERE m.department_member_id = $1 AND m.department_id = $2
     FOR UPDATE OF m`,
    [departmentMemberId, departmentId]
  );

  if (!memberRes.rowCount) return null;
  const member = memberRes.rows[0];

  const countRes = await dbClient.query(
    `SELECT COUNT(*)::int AS live_workload
     FROM platform_tickets
     WHERE assigned_to = $1
       AND department_id = $2
       AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING_CLIENT')`,
    [platformUserId, departmentId]
  );

  const liveWorkload = Number(countRes.rows[0].live_workload || 0);
  const maxWorkload = Number(member.max_workload);

  return {
    department_member_id: member.department_member_id,
    department_id: member.department_id,
    platform_user_id: member.platform_user_id,
    name: member.platform_user_name,
    email: member.platform_user_email,
    user_status: member.platform_user_status,
    is_active: Boolean(member.is_active),
    is_eligible_for_assignment: Boolean(member.is_eligible_for_assignment),
    max_workload: maxWorkload,
    live_workload: liveWorkload,
    available_capacity: Math.max(0, maxWorkload - liveWorkload),
    has_capacity: liveWorkload < maxWorkload,
    is_available:
      Boolean(member.is_active) &&
      Boolean(member.is_eligible_for_assignment) &&
      member.platform_user_status === 'active' &&
      liveWorkload < maxWorkload,
  };
}

/**
 * Escalates an unassignable ticket to the Super Admin Concern Queue.
 *
 * @param {object} dbClient
 * @param {string} ticketId
 * @param {object} param2 - { escalation_reason, status }
 * @returns {Promise<object>}
 */
async function escalateTicketToSuperAdmin(dbClient, ticketId, { escalation_reason, status = 'OPEN' }) {
  const res = await dbClient.query(
    `UPDATE platform_tickets
     SET
       assigned_to = NULL,
       assigned_at = NULL,
       escalation_reason = $1,
       status = COALESCE($2, status),
       updated_at = NOW()
     WHERE ticket_id = $3
     RETURNING *`,
    [escalation_reason, status, ticketId]
  );

  return res.rows[0];
}

/**
 * Finds a single ticket attachment by its UUID.
 */
async function findAttachmentById(attachmentId) {
  const res = await masterDb.query(
    `SELECT a.attachment_id, a.ticket_id, a.file_name, a.file_size, a.file_type, a.storage_path, a.created_at,
            t.tenant_id, t.department_id, t.assigned_to, t.ticket_number
     FROM platform_ticket_attachments a
     INNER JOIN platform_tickets t ON t.ticket_id = a.ticket_id
     WHERE a.attachment_id = $1`,
    [attachmentId]
  );
  return res.rows[0] || null;
}

/**
 * Updates ticket status and resolution/closing timestamps atomically.
 */
async function updateTicketStatus(dbClient, ticketId, { status, resolution_notes = null, resolved_at = null, closed_at = null }) {
  const res = await dbClient.query(
    `UPDATE platform_tickets
     SET
       status = $1::varchar,
       resolution_notes = CASE WHEN $1::varchar = 'RESOLVED' THEN COALESCE($2, resolution_notes) ELSE resolution_notes END,
       resolved_at = CASE
         WHEN $1::varchar = 'RESOLVED' THEN COALESCE($3, NOW())
         WHEN $1::varchar = 'IN_PROGRESS' THEN NULL
         ELSE resolved_at
       END,
       closed_at = CASE WHEN $1::varchar = 'CLOSED' THEN COALESCE($4, NOW()) ELSE closed_at END,
       updated_at = NOW()
     WHERE ticket_id = $5
     RETURNING *`,
    [status, resolution_notes, resolved_at, closed_at, ticketId]
  );
  return res.rows[0];
}

/**
 * Creates a conversation message (public reply or internal note) within a ticket thread.
 */
async function createMessage(dbClient, messageData) {
  const {
    ticket_id,
    sender_type,
    sender_id = null,
    sender_name,
    sender_email = null,
    message,
    is_internal = false,
  } = messageData;

  const res = await dbClient.query(
    `INSERT INTO platform_ticket_messages (
       ticket_id,
       sender_type,
       sender_id,
       sender_name,
       sender_email,
       message,
       is_internal
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [ticket_id, sender_type, sender_id, sender_name, sender_email, message, is_internal]
  );

  return res.rows[0];
}

/**
 * Fetches all conversation messages for a ticket, with their attached files.
 * @param {string} ticketId
 * @param {boolean} includeInternal - If false, excludes internal staff notes (for client view).
 */
async function findTicketMessages(ticketId, includeInternal = true) {
  const internalClause = includeInternal ? '' : 'AND m.is_internal = false';
  const res = await masterDb.query(
    `SELECT
       m.message_id,
       m.ticket_id,
       m.sender_type,
       m.sender_id,
       m.sender_name,
       m.sender_email,
       m.message,
       m.is_internal,
       m.created_at,
       COALESCE(
         JSON_AGG(
           JSON_BUILD_OBJECT(
             'attachment_id', a.attachment_id,
             'ticket_id', a.ticket_id,
             'message_id', a.message_id,
             'file_name', a.file_name,
             'file_size', a.file_size,
             'file_type', a.file_type,
             'storage_path', a.storage_path,
             'created_at', a.created_at
           )
         ) FILTER (WHERE a.attachment_id IS NOT NULL),
         '[]'::json
       ) AS attachments
     FROM platform_ticket_messages m
     LEFT JOIN platform_ticket_attachments a ON a.message_id = m.message_id
     WHERE m.ticket_id = $1 ${internalClause}
     GROUP BY m.message_id
     ORDER BY m.created_at ASC`,
    [ticketId]
  );
  return res.rows;
}

module.exports = {
  findActiveClassification,
  createTicket,
  createActivity,
  createAttachment,
  findAttachmentById,
  findTicketById,
  findTicketsByTenant,
  findPlatformTickets,
  updateTicketClassification,
  findActiveTicketCategories,
  getDepartmentMembersWithWorkload,
  getMemberWorkloadUnderLock,
  updateTicketAssignment,
  updateTicketStatus,
  createMessage,
  findTicketMessages,
  acquireDepartmentAssignmentLock,
  updateDepartmentAssignmentState,
  getDepartmentMembersForAssignmentRing,
  recheckMemberWorkloadUnderLock,
  escalateTicketToSuperAdmin,
  lockTicketForAssignment,
};

