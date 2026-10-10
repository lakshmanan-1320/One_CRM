/**
 * backend/src/modules/tickets/tickets.service.js
 *
 * Core Business Logic Service for Support Tickets (Master DB).
 */

const fs = require('fs');
const path = require('path');
const masterDb = require('../../infrastructure/masterDb');
const ApiError = require('../../common/errors/ApiError');
const ticketsRepository = require('./tickets.repository');
const notificationsService = require('../notifications/notifications.service');
const shiftsService = require('../platform/shifts/shifts.service');

const UPLOADS_DIR = path.join(__dirname, '../../../uploads/tickets');

// Ensure upload directory exists
function ensureUploadDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

/**
 * Enriches ticket attachments with media type flags and download/preview URLs.
 */
function enrichAttachments(attachments, isPlatform = false) {
  if (!Array.isArray(attachments)) return [];
  const prefix = isPlatform ? '/api/platform/tickets/attachments' : '/api/tenant/tickets/attachments';
  return attachments.map((att) => {
    const isImage = Boolean(
      (att.file_type && att.file_type.startsWith('image/')) ||
      /\.(png|jpe?g|webp|gif|svg)$/i.test(att.file_name)
    );
    const isPdf = Boolean(
      att.file_type === 'application/pdf' ||
      /\.pdf$/i.test(att.file_name)
    );
    return {
      ...att,
      is_image: isImage,
      is_pdf: isPdf,
      download_url: `${prefix}/${att.attachment_id}/download`,
      preview_url: `${prefix}/${att.attachment_id}/download?inline=true`,
    };
  });
}

function enrichMessages(messages, isPlatform = false) {
  if (!Array.isArray(messages)) return [];
  return messages.map((m) => ({
    ...m,
    attachments: enrichAttachments(m.attachments, isPlatform),
  }));
}

async function saveMessageAttachments(client, ticketId, messageId, attachments) {
  const createdFiles = [];
  if (!Array.isArray(attachments) || attachments.length === 0) return createdFiles;
  ensureUploadDir();

  for (const att of attachments) {
    const base64Data = att.file_content_base64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const ext = path.extname(att.file_name) || '.bin';
    const fileKey = `${ticketId}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
    const filePath = path.join(UPLOADS_DIR, fileKey);

    fs.writeFileSync(filePath, buffer);
    createdFiles.push(filePath);

    await ticketsRepository.createAttachment(client, {
      ticket_id: ticketId,
      message_id: messageId,
      file_name: att.file_name,
      file_size: att.file_size || buffer.length,
      file_type: att.file_type || 'application/octet-stream',
      storage_path: `uploads/tickets/${fileKey}`,
    });
  }
  return createdFiles;
}


/**
 * Creates a support ticket submitted by a Client Admin.
 *
 * Derives internally:
 * - tenant_id (from auth token)
 * - requester info snapshot
 * - department_id (from category/sub-category binding)
 * - priority (from sub-category / category default)
 * - ticket_number (from sequence)
 * - status ('OPEN')
 * - assigned_to (NULL - Phase 5)
 */
async function createClientTicket(auth, payload) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  // Requester identity snapshot
  const requesterTenantUserId = auth.userId || null;
  const requesterName = auth.user?.user_name || 'Client Admin';
  const requesterEmail = auth.user?.email || 'admin@client.internal';

  const isOther = Boolean(payload.is_other) || !payload.category_id;

  let departmentId = null;
  let categoryId = null;
  let subCategoryId = null;
  let derivedPriority = null;
  let needsTriage = false;
  let category = null;
  let subCategory = null;

  if (isOther) {
    // Other / Not Listed issue: unclassified state
    departmentId = null;
    categoryId = null;
    subCategoryId = null;
    derivedPriority = null;
    needsTriage = true;
  } else {
    // 1. Validate Category and Sub-Category classification
    const classification = await ticketsRepository.findActiveClassification(
      payload.category_id,
      payload.sub_category_id || null
    );
    category = classification.category;
    subCategory = classification.subCategory;

    if (!category || !category.is_active) {
      throw ApiError.badRequest('Selected category does not exist or is inactive.', 'INVALID_CATEGORY');
    }

    if (category.parent_category_id) {
      throw ApiError.badRequest('Selected category must be a primary top-level category.', 'INVALID_CATEGORY');
    }

    if (!category.department_is_active) {
      throw ApiError.badRequest(
        `Department "${category.department_name}" is currently inactive.`,
        'INACTIVE_DEPARTMENT'
      );
    }

    if (payload.sub_category_id) {
      if (!subCategory || !subCategory.is_active) {
        throw ApiError.badRequest(
          'Selected sub-category does not exist or is inactive.',
          'INVALID_SUBCATEGORY'
        );
      }
      if (subCategory.parent_category_id !== payload.category_id) {
        throw ApiError.badRequest(
          'Selected sub-category does not belong to the chosen category.',
          'SUBCATEGORY_MISMATCH'
        );
      }
    }

    // 2. Derive Department & Priority
    departmentId = category.department_id;
    categoryId = category.category_id;
    subCategoryId = subCategory?.category_id || null;
    derivedPriority = (
      subCategory?.default_priority ||
      category.default_priority ||
      'medium'
    ).toLowerCase();
    needsTriage = false;
  }

  // 3. Execute atomic creation transaction
  const client = await masterDb.getClient();
  const createdFiles = [];

  try {
    await client.query('BEGIN');

    // Insert core ticket
    const ticket = await ticketsRepository.createTicket(client, {
      tenant_id: tenantId,
      requester_tenant_user_id: requesterTenantUserId,
      requester_name: requesterName,
      requester_email: requesterEmail,
      department_id: departmentId,
      category_id: categoryId,
      sub_category_id: subCategoryId,
      subject: payload.subject.trim(),
      description: payload.description.trim(),
      priority: derivedPriority,
      status: 'OPEN',
      needs_triage: needsTriage,
    });

    // Record initial activity
    const activityDetails = isOther
      ? {
          ticket_number: ticket.ticket_number,
          subject: ticket.subject,
          priority: null,
          needs_triage: true,
          note: 'Submitted under Other / Not Listed. Awaiting review.',
        }
      : {
          ticket_number: ticket.ticket_number,
          subject: ticket.subject,
          priority: derivedPriority,
          department_name: category.department_name,
          category_name: category.category_name,
          sub_category_name: subCategory?.category_name || null,
        };

    await ticketsRepository.createActivity(client, {
      ticket_id: ticket.ticket_id,
      actor_type: 'client_user',
      actor_id: requesterTenantUserId,
      actor_name: requesterName,
      activity_type: 'TICKET_CREATED',
      details: activityDetails,
    });

    // Process file attachments if provided
    if (Array.isArray(payload.attachments) && payload.attachments.length > 0) {
      ensureUploadDir();

      for (const att of payload.attachments) {
        // Strip data:mime/type;base64, prefix if present
        const base64Data = att.file_content_base64.replace(/^data:[^;]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        const ext = path.extname(att.file_name) || '.bin';
        const fileKey = `${ticket.ticket_id}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
        const filePath = path.join(UPLOADS_DIR, fileKey);

        fs.writeFileSync(filePath, buffer);
        createdFiles.push(filePath);

        await ticketsRepository.createAttachment(client, {
          ticket_id: ticket.ticket_id,
          file_name: att.file_name,
          file_size: att.file_size || buffer.length,
          file_type: att.file_type || 'application/octet-stream',
          storage_path: `uploads/tickets/${fileKey}`,
        });
      }
    }

    await client.query('COMMIT');

    // Trigger department-based automatic assignment for classified tickets
    if (!isOther && ticket.department_id) {
      await tryAutoAssignTicket(ticket.ticket_id).catch((err) => {
        console.error('[createClientTicket] Auto-assignment error:', err);
      });
    } else if (isOther) {
      // Event B: Needs Review ticket -> Notify active Super Admins
      await notificationsService.notifyTicketNeedsReview({ ticket }).catch((err) => {
        console.error('[createClientTicket] Notify Needs Review error:', err);
      });
    }

    // Return complete enriched ticket
    return await ticketsRepository.findTicketById(ticket.ticket_id);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    // Clean up created files on failure
    createdFiles.forEach((f) => {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (_) {}
    });
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Lists tickets for the authenticated Client Admin.
 */
async function listClientTickets(auth, query) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const { status, needs_triage, search, page = 1, limit = 20 } = query;
  const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

  return ticketsRepository.findTicketsByTenant(tenantId, {
    status,
    needs_triage,
    search,
    limit: parseInt(limit, 10),
    offset,
  });
}

/**
 * Retrieves ticket details for Client Admin (enforcing tenant ownership).
 */
async function getClientTicketById(auth, ticketId) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  // Client Admin isolation: Strip internal assignee and internal workload routing details
  const sanitized = { ...ticket };
  delete sanitized.assigned_to;
  delete sanitized.assigned_to_name;
  delete sanitized.assigned_to_email;

  if (Array.isArray(sanitized.activities)) {
    sanitized.activities = sanitized.activities
      .filter((a) => a.activity_type !== 'TICKET_ASSIGNMENT_SKIPPED')
      .map((a) => {
        if (a.activity_type === 'TICKET_ASSIGNED' || a.activity_type === 'TICKET_REASSIGNED') {
          return {
            ...a,
            actor_name: 'Support Operations',
            actor_type: 'platform',
            activity_type: 'TICKET_ASSIGNED',
            details: {},
          };
        }
        return a;
      });
  }

  if (Array.isArray(sanitized.attachments)) {
    sanitized.attachments = enrichAttachments(sanitized.attachments, false);
  }

  if (Array.isArray(sanitized.messages)) {
    sanitized.messages = enrichMessages(sanitized.messages, false);
  }

  return sanitized;
}

/**
 * Lists all tickets across the platform for Super Admin.
 */
async function listSuperAdminTickets(auth, query) {
  const tenantId = query.tenant_id || query.tenantId;
  const departmentId = query.department_id || query.departmentId;
  const needs_triage = query.needs_triage !== undefined ? query.needs_triage : query.needsTriage;
  const tab = query.tab || query.queue;
  const assigned = query.assigned || query.assigned_status;
  const assignedTo = query.assigned_to || query.assignedTo;
  const { status, priority, search, page = 1, limit = 20 } = query;
  const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

  return ticketsRepository.findPlatformTickets({
    tenantId,
    departmentId,
    status,
    priority,
    needs_triage,
    tab,
    assigned,
    assignedTo,
    search,
    limit: parseInt(limit, 10),
    offset,
  });
}

/**
 * Retrieves ticket details for Super Admin review.
 */
async function getSuperAdminTicketById(auth, ticketId) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  if (Array.isArray(ticket.attachments)) {
    ticket.attachments = enrichAttachments(ticket.attachments, true);
  }

  if (Array.isArray(ticket.messages)) {
    ticket.messages = enrichMessages(ticket.messages, true);
  }

  return ticket;
}

/**
 * Classifies an unclassified ticket ("Needs Review") by Super Admin.
 *
 * Atomically updates:
 * - category_id
 * - sub_category_id
 * - department_id (derived)
 * - priority (derived)
 * - needs_triage = false
 *
 * Records TICKET_CLASSIFIED activity.
 * Stops after classification (no Phase 5 assignment).
 */
async function classifyTicket(auth, ticketId, payload) {
  const existingTicket = await ticketsRepository.findTicketById(ticketId);
  if (!existingTicket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  // State Lock: Closed tickets are terminal records and cannot be reclassified
  if (existingTicket.status === 'CLOSED') {
    throw ApiError.badRequest('Closed tickets cannot be reclassified.', 'TICKET_CLOSED');
  }

  // Role Capability: Only Managers and Super Admins can reclassify tickets
  const role = auth?.role || auth?.user?.role || auth?.roleCode;
  const isSuperAdmin = auth?.panel === 'super_admin' || role === 'super_admin';
  const isManager = role === 'manager';
  if (!isSuperAdmin && !isManager) {
    throw ApiError.forbidden('Only Managers and Super Admins can reclassify tickets.', 'ROLE_FORBIDDEN');
  }

  // 1. Validate Category and Sub-Category classification
  const { category, subCategory } = await ticketsRepository.findActiveClassification(
    payload.category_id,
    payload.sub_category_id || null
  );

  if (!category || !category.is_active) {
    throw ApiError.badRequest('Selected category does not exist or is inactive.', 'INVALID_CATEGORY');
  }

  if (category.parent_category_id) {
    throw ApiError.badRequest('Selected category must be a primary top-level category.', 'INVALID_CATEGORY');
  }

  if (!category.department_is_active) {
    throw ApiError.badRequest(
      `Department "${category.department_name}" is currently inactive.`,
      'INACTIVE_DEPARTMENT'
    );
  }

  if (payload.sub_category_id) {
    if (!subCategory || !subCategory.is_active) {
      throw ApiError.badRequest(
        'Selected sub-category does not exist or is inactive.',
        'INVALID_SUBCATEGORY'
      );
    }
    // Validation Rule #6: Selected sub-category must belong to selected category
    if (subCategory.parent_category_id !== payload.category_id) {
      throw ApiError.badRequest(
        'Selected sub-category does not belong to the chosen category.',
        'SUBCATEGORY_MISMATCH'
      );
    }
  }

  // 2. Check if category actually changed (prevent duplicate reclassification activity)
  const isAlreadyClassified = Boolean(existingTicket.category_id);
  const isSameClassification =
    existingTicket.category_id === payload.category_id &&
    (existingTicket.sub_category_id || null) === (payload.sub_category_id || null);

  if (isAlreadyClassified && isSameClassification) {
    // If ticket was already classified with the exact same category, do NOT record a duplicate TICKET_RECLASSIFIED activity.
    // If ticket is still unassigned, attempt auto-assignment now (e.g. if capacity opened up).
    if (!existingTicket.assigned_to) {
      await tryAutoAssignTicket(ticketId).catch((err) => {
        console.error('[classifyTicket] Auto-assignment error:', err);
      });
    }
    return await ticketsRepository.findTicketById(ticketId);
  }

  // 3. Derive Department and Priority
  const departmentId = category.department_id;
  const derivedPriority = (
    subCategory?.default_priority ||
    category.default_priority ||
    'medium'
  ).toLowerCase();

  const departmentChanged = Boolean(
    existingTicket.department_id && existingTicket.department_id !== departmentId
  );

  // 4. Atomic update transaction
  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    await ticketsRepository.updateTicketClassification(client, ticketId, {
      department_id: departmentId,
      category_id: payload.category_id,
      sub_category_id: payload.sub_category_id || null,
      priority: derivedPriority,
    });

    // If department changed, clear previous department assignment
    if (departmentChanged && existingTicket.assigned_to) {
      await ticketsRepository.updateTicketAssignment(client, ticketId, {
        assigned_to: null,
        assigned_at: null,
        status: 'OPEN',
      });
    }

    const actorId = auth.platformUserId || auth.userId || null;
    const actorName = auth.user?.platform_user_name || auth.user?.user_name || 'Super Admin';

    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'platform_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: isAlreadyClassified ? 'TICKET_RECLASSIFIED' : 'TICKET_CLASSIFIED',
      details: {
        previous_department_name: existingTicket.department_name || null,
        previous_category_name: existingTicket.category_name || null,
        previous_sub_category_name: existingTicket.sub_category_name || null,
        previous_priority: existingTicket.priority || null,
        department_id: departmentId,
        department_name: category.department_name,
        category_id: category.category_id,
        category_name: category.category_name,
        sub_category_id: subCategory?.category_id || null,
        sub_category_name: subCategory?.category_name || null,
        priority: derivedPriority,
      },
    });

    await client.query('COMMIT');

    // Trigger department-based automatic assignment after successful classification
    await tryAutoAssignTicket(ticketId).catch((err) => {
      console.error('[classifyTicket] Auto-assignment error:', err);
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return await ticketsRepository.findTicketById(ticketId);
}

/**
 * Fetches active categories and their active sub-categories for ticket creation.
 */
async function listClientCategories() {
  return ticketsRepository.findActiveTicketCategories();
}

/**
 * Production-grade Shift-Aware True Round Robin Ticket Auto-Assignment Engine.
 *
 * Core Principles:
 *   SHIFT       = ELIGIBILITY   (User must be actively ON_DUTY in IST)
 *   WORKLOAD    = CAPACITY      (User must have live_workload < max_workload)
 *   ROUND ROBIN = SELECTION ORDER (Traverse deterministic ring starting after last_assigned_member_id)
 *   FALLBACK    = SUPER ADMIN CONCERN QUEUE (Routes with explicit machine reason: NO_ELIGIBLE_MEMBER, NO_ON_DUTY_MEMBER, ALL_AGENTS_AT_MAX_WORKLOAD)
 *
 * Concurrency & Transactional Guarantees:
 *   1. Locks ticket row with FOR UPDATE to prevent race conditions with manual assignment or concurrent worker cycles.
 *   2. Idempotently ensures and locks department assignment state row FOR UPDATE to serialize Round Robin per department.
 *   3. Re-checks candidate member live workload under row-level lock FOR UPDATE OF m before assigning.
 *   4. Commits transaction FIRST, and emits notifications STRICTLY post-commit.
 *
 * @param {string} ticketId
 * @returns {Promise<object>}
 */
async function tryAutoAssignTicket(ticketId) {
  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    // 1. Transactionally lock the ticket row FOR UPDATE to prevent race conditions
    const ticket = await ticketsRepository.lockTicketForAssignment(client, ticketId);
    if (!ticket) {
      await client.query('ROLLBACK');
      return { success: false, reason: 'TICKET_NOT_FOUND' };
    }

    // Terminal and unclassified states
    if (ticket.status === 'CLOSED') {
      await client.query('ROLLBACK');
      return { success: false, reason: 'TICKET_CLOSED' };
    }

    if (ticket.needs_triage) {
      await client.query('ROLLBACK');
      return { success: false, reason: 'NEEDS_REVIEW' };
    }

    if (!ticket.department_id) {
      await client.query('ROLLBACK');
      return { success: false, reason: 'NO_DEPARTMENT' };
    }

    // Already assigned check (e.g. manual assignment happened concurrently)
    if (ticket.assigned_to) {
      await client.query('ROLLBACK');
      return { success: true, already_assigned: true, assigned_to: ticket.assigned_to };
    }

    // 2. Transactionally ensure and lock the department assignment state row to serialize Round Robin per department
    const cursorState = await ticketsRepository.acquireDepartmentAssignmentLock(client, ticket.department_id);
    const lastAssignedMemberId = cursorState?.last_assigned_member_id || null;

    // 3. Fetch all active, assignment-eligible department members in deterministic ring order
    // Order: created_at ASC, department_member_id ASC
    const ringMembers = await ticketsRepository.getDepartmentMembersForAssignmentRing(client, ticket.department_id);

    // If department has no active eligible members
    if (ringMembers.length === 0) {
      const reason = 'NO_ELIGIBLE_MEMBER';
      await ticketsRepository.escalateTicketToSuperAdmin(client, ticketId, {
        escalation_reason: reason,
        status: 'OPEN',
      });

      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'system',
        actor_id: null,
        actor_name: 'Round Robin Engine',
        activity_type: 'TICKET_ESCALATED_TO_SUPER_ADMIN',
        details: {
          reason,
          explanation: `No active, assignment-eligible members exist in ${ticket.department_name || 'department'}.`,
          department_id: ticket.department_id,
          department_name: ticket.department_name,
          assignment_method: 'ROUND_ROBIN',
          assignment_status: 'ESCALATED_TO_SUPER_ADMIN',
          on_duty_count: 0,
          total_department_members: 0,
        },
      });

      // COMMIT TRANSACTION BEFORE EMITTING NOTIFICATIONS
      await client.query('COMMIT');

      // Post-commit notification emission
      await notificationsService
        .notifyTicketEscalatedToSuperAdmin({
          ticket,
          reason,
        })
        .catch((err) => console.error('[tryAutoAssignTicket] Escalation notification error:', err));

      return { success: false, reason, escalated: true };
    }

    // 4. Compute starting index based on persistent cursor
    const ringSize = ringMembers.length;
    let startIdx = 0;
    if (lastAssignedMemberId) {
      const cursorIdx = ringMembers.findIndex((m) => m.department_member_id === lastAssignedMemberId);
      if (cursorIdx !== -1) {
        startIdx = (cursorIdx + 1) % ringSize;
      }
    }

    // 5. Traverse the Round Robin ring starting after cursor
    let onDutyCount = 0;
    let winningCandidate = null;
    let winningCandidateLiveInfo = null;

    for (let step = 0; step < ringSize; step++) {
      const currIdx = (startIdx + step) % ringSize;
      const candidate = ringMembers[currIdx];

      // A. SHIFT = ELIGIBILITY (Reuse Dynamic Shift Management source of truth)
      const dutyStatus = await shiftsService.isUserCurrentlyOnShift(candidate.platform_user_id);
      if (!dutyStatus || !dutyStatus.on_duty) {
        continue; // Candidate is OFF_DUTY, skip in rotation
      }

      onDutyCount++;

      // B. WORKLOAD = CAPACITY (Initial screening check)
      if (candidate.current_workload >= candidate.max_workload) {
        continue; // Full capacity, skip in rotation
      }

      // C. Pre-assignment atomic concurrency lock & live workload re-check
      const lockedCandidate = await ticketsRepository.recheckMemberWorkloadUnderLock(
        client,
        ticket.department_id,
        candidate.platform_user_id,
        candidate.department_member_id
      );

      if (!lockedCandidate || !lockedCandidate.is_available) {
        continue; // Concurrently filled or altered, skip to next in ring
      }

      // Candidate is ON_DUTY, has verified capacity under lock, and is next in Round Robin!
      winningCandidate = candidate;
      winningCandidateLiveInfo = lockedCandidate;
      break;
    }

    // 6. Outcome evaluation
    if (winningCandidate) {
      // SUCCESS: Assign ticket and update persistent Round Robin cursor
      const newStatus = ticket.status === 'OPEN' ? 'IN_PROGRESS' : ticket.status;

      await ticketsRepository.updateTicketAssignment(client, ticketId, {
        assigned_to: winningCandidate.platform_user_id,
        assigned_at: new Date(),
        status: newStatus,
      });

      // Advance persistent Round Robin cursor to winning member
      await ticketsRepository.updateDepartmentAssignmentState(
        client,
        ticket.department_id,
        winningCandidate.department_member_id
      );

      // Audit log: TICKET_AUTO_ASSIGNED
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'system',
        actor_id: null,
        actor_name: 'Round Robin Engine',
        activity_type: 'TICKET_AUTO_ASSIGNED',
        details: {
          assignment_method: 'ROUND_ROBIN',
          department_id: ticket.department_id,
          department_name: ticket.department_name,
          assigned_to: winningCandidate.platform_user_id,
          assigned_to_name: winningCandidate.name,
          assigned_to_email: winningCandidate.email,
          department_member_id: winningCandidate.department_member_id,
          workload_at_assignment: winningCandidateLiveInfo.live_workload + 1,
          max_workload: winningCandidate.max_workload,
          shift_status: 'ON_DUTY',
        },
      });

      // Backward-compatible TICKET_ASSIGNED event
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'system',
        actor_id: null,
        actor_name: 'Round Robin Engine',
        activity_type: 'TICKET_ASSIGNED',
        details: {
          assignment_method: 'ROUND_ROBIN',
          reason: 'Shift-aware Round Robin rotation',
          department_id: ticket.department_id,
          department_name: ticket.department_name,
          assigned_to: winningCandidate.platform_user_id,
          assigned_to_name: winningCandidate.name,
          assigned_to_email: winningCandidate.email,
          workload_at_assignment: winningCandidateLiveInfo.live_workload + 1,
          max_workload: winningCandidate.max_workload,
        },
      });

      // COMMIT TRANSACTION BEFORE EMITTING NOTIFICATIONS
      await client.query('COMMIT');

      // Post-commit notification emission
      await notificationsService
        .notifyTicketAssigned({
          ticket: { ...ticket, assigned_to: winningCandidate.platform_user_id },
          assignedToUserId: winningCandidate.platform_user_id,
          isReassignment: false,
        })
        .catch((err) => console.error('[tryAutoAssignTicket] Notification error:', err));

      return {
        success: true,
        assigned_to: winningCandidate.platform_user_id,
        assigned_to_name: winningCandidate.name,
      };
    }

    // NO AGENT CAN ACCEPT: Route to Super Admin Concern Queue
    // Determine the precise failure reason:
    // If ring had members but zero were on duty -> NO_ON_DUTY_MEMBER
    // If at least one member was on duty, but all were at capacity -> ALL_AGENTS_AT_MAX_WORKLOAD
    const reason = onDutyCount === 0 ? 'NO_ON_DUTY_MEMBER' : 'ALL_AGENTS_AT_MAX_WORKLOAD';

    await ticketsRepository.escalateTicketToSuperAdmin(client, ticketId, {
      escalation_reason: reason,
      status: 'OPEN',
    });

    // DO NOT advance the Round Robin cursor!

    // Audit log: TICKET_ESCALATED_TO_SUPER_ADMIN
    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'system',
      actor_id: null,
      actor_name: 'Round Robin Engine',
      activity_type: 'TICKET_ESCALATED_TO_SUPER_ADMIN',
      details: {
        reason,
        department_id: ticket.department_id,
        department_name: ticket.department_name,
        assignment_method: 'ROUND_ROBIN',
        assignment_status: 'ESCALATED_TO_SUPER_ADMIN',
        on_duty_count: onDutyCount,
        total_department_members: ringSize,
      },
    });

    // COMMIT TRANSACTION BEFORE EMITTING NOTIFICATIONS
    await client.query('COMMIT');

    // Post-commit notification emission
    await notificationsService
      .notifyTicketEscalatedToSuperAdmin({
        ticket,
        reason,
      })
      .catch((err) => console.error('[tryAutoAssignTicket] Escalation notification error:', err));

    return {
      success: false,
      reason,
      escalated: true,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(`[tryAutoAssignTicket] Transaction error for ticket ${ticketId}:`, err);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Super Admin manual ticket assignment & reassignment.
 *
 * @param {object} auth
 * @param {string} ticketId
 * @param {object} payload - { platform_user_id, override_capacity, override_shift, override_reason }
 */
async function manualAssignTicket(auth, ticketId, payload) {
  const role = auth?.role || auth?.user?.role || auth?.roleCode;
  const isSuperAdmin = auth?.panel === 'super_admin' || role === 'super_admin';
  const isManager = role === 'manager';
  if (!isSuperAdmin && !isManager) {
    throw ApiError.forbidden('Only Managers and Super Admins can manually assign tickets.', 'ROLE_FORBIDDEN');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  // State Lock: Closed tickets cannot be reassigned
  if (ticket.status === 'CLOSED') {
    throw ApiError.badRequest('Closed tickets cannot be reassigned.', 'TICKET_CLOSED');
  }

  if (!ticket.department_id) {
    throw ApiError.badRequest('Ticket must be classified into a department before it can be assigned.', 'UNCLASSIFIED_TICKET');
  }

  const { platform_user_id, override_capacity = false, override_shift = false, override_reason } = payload;

  // 1. Verify target user belongs to ticket's department (Department Isolation)
  const members = await ticketsRepository.getDepartmentMembersWithWorkload(ticket.department_id);
  const targetMember = members.find((m) => m.platform_user_id === platform_user_id);

  if (!targetMember) {
    throw ApiError.badRequest(
      `Target user does not belong to the ticket's assigned department (${ticket.department_name || 'Assigned Department'}).`,
      'DEPARTMENT_MISMATCH'
    );
  }

  if (!targetMember.is_active || targetMember.user_status !== 'active') {
    throw ApiError.badRequest('Target user account or department membership is inactive.', 'INACTIVE_MEMBER');
  }

  const isTargetManager = targetMember.role === 'manager';

  // 2. Shift Check & Explicit Shift Override
  const dutyStatus = await shiftsService.isUserCurrentlyOnShift(platform_user_id);
  const isOffDuty = !dutyStatus || !dutyStatus.on_duty;
  if (isOffDuty && !override_shift && !override_capacity) {
    throw ApiError.badRequest(
      `User ${targetMember.name} is currently OFF_DUTY. Enable Admin Override to proceed.`,
      'OFF_DUTY_MEMBER'
    );
  }

  // 3. Capacity Check & Admin Override
  // Supervisory staff (Managers) taking manual escalations are exempt from frontline auto-assign capacity limits
  const isAtCapacity = !isTargetManager && targetMember.current_workload >= targetMember.max_workload;
  if (isAtCapacity && !override_capacity) {
    throw ApiError.badRequest(
      `User ${targetMember.name} has reached maximum workload (${targetMember.current_workload}/${targetMember.max_workload}). Enable Admin Override to proceed.`,
      'CAPACITY_EXCEEDED'
    );
  }

  const hasOverride = (isAtCapacity && override_capacity) || (isOffDuty && (override_shift || override_capacity));
  const assignmentMethod = hasOverride ? 'ADMIN_OVERRIDE' : 'MANUAL';
  const isReassignment = Boolean(ticket.assigned_to);
  const previousAssigneeId = ticket.assigned_to;
  const previousAssigneeName = ticket.assigned_to_name;

  // 4. Status transition rule:
  // Initial assignment of OPEN unassigned ticket -> IN_PROGRESS.
  // Reassignment preserves existing status.
  const newStatus = (!ticket.assigned_to && ticket.status === 'OPEN') ? 'IN_PROGRESS' : ticket.status;
  const assignedAt = new Date(); // Timestamp of current assignment

  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    await ticketsRepository.updateTicketAssignment(client, ticketId, {
      assigned_to: platform_user_id,
      assigned_at: assignedAt,
      status: newStatus,
    });

    const actorId = auth.platformUserId || auth.userId || null;
    const actorName = auth.user?.platform_user_name || auth.user?.user_name || 'Super Admin';

    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'platform_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: isReassignment ? 'TICKET_REASSIGNED' : 'TICKET_ASSIGNED',
      details: {
        assignment_method: assignmentMethod,
        department_id: ticket.department_id,
        department_name: ticket.department_name,
        previous_assignee: previousAssigneeId || null,
        previous_assignee_name: previousAssigneeName || null,
        assigned_to: platform_user_id,
        assigned_to_name: targetMember.name,
        assigned_to_email: targetMember.email,
        workload_at_assignment: targetMember.current_workload + 1,
        max_workload: targetMember.max_workload,
        shift_status: isOffDuty ? 'OFF_DUTY' : 'ON_DUTY',
        shift_name: dutyStatus?.shift?.shift_name || null,
        override_shift: isOffDuty && Boolean(override_shift || override_capacity),
        override_reason: override_reason || null,
      },
    });

    // COMMIT TRANSACTION FIRST
    await client.query('COMMIT');

    // Event D: Notify newly assigned agent (STRICTLY AFTER COMMIT)
    if (platform_user_id !== previousAssigneeId) {
      await notificationsService
        .notifyTicketAssigned({
          ticket: { ...ticket, assigned_to: platform_user_id },
          assignedToUserId: platform_user_id,
          isReassignment,
        })
        .catch((err) => console.error('[manualAssignTicket] Notification error:', err));
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return await ticketsRepository.findTicketById(ticketId);
}

/**
 * Returns assignable department members for a ticket along with live workload, capacity,
 * and dynamic shift status (ON_DUTY / OFF_DUTY).
 *
 * @param {string} ticketId
 * @returns {Promise<Array>}
 */
async function getAssignableMembers(ticketId) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  if (ticket.status === 'CLOSED' || !ticket.department_id) {
    return [];
  }

  const members = await ticketsRepository.getDepartmentMembersWithWorkload(ticket.department_id);

  // Attach dynamic duty status for each member
  return Promise.all(
    members.map(async (member) => {
      const duty = await shiftsService.isUserCurrentlyOnShift(member.platform_user_id);
      return {
        ...member,
        is_on_duty: Boolean(duty?.on_duty),
        duty_status: duty?.status || 'OFF_DUTY',
        shift_name: duty?.shift?.shift_name || null,
      };
    })
  );
}

/**
 * Retrieves a ticket attachment file for streaming or download.
 */
async function getAttachment(auth, attachmentId) {
  const attachment = await ticketsRepository.findAttachmentById(attachmentId);
  if (!attachment) {
    throw ApiError.notFound('Attachment not found.', 'ATTACHMENT_NOT_FOUND');
  }

  // Tenant access verification: If tenant user, verify they own the ticket
  if (auth.type === 'tenant') {
    if (attachment.tenant_id !== auth.tenantId) {
      throw ApiError.forbidden('Access denied to this attachment.', 'FORBIDDEN');
    }
  }

  // Resolve absolute file path safely
  const projectRoot = path.join(__dirname, '../../..');
  let absolutePath = path.resolve(projectRoot, attachment.storage_path);

  if (!fs.existsSync(absolutePath)) {
    // Fallback: check directly inside UPLOADS_DIR by filename
    const fallbackPath = path.join(UPLOADS_DIR, path.basename(attachment.storage_path));
    if (fs.existsSync(fallbackPath)) {
      absolutePath = fallbackPath;
    } else {
      throw ApiError.notFound('Attachment file not found on server storage.', 'FILE_NOT_FOUND');
    }
  }

  return {
    attachment,
    filePath: absolutePath,
  };
}

/**
 * Updates platform ticket status.
 * Allowed transitions:
 *   OPEN -> IN_PROGRESS
 *   IN_PROGRESS -> PENDING_CLIENT
 *   PENDING_CLIENT -> IN_PROGRESS
 *   IN_PROGRESS -> RESOLVED (requires resolution_notes)
 *   RESOLVED -> CLOSED
 *   RESOLVED -> IN_PROGRESS
 */
async function updatePlatformTicketStatus(auth, ticketId, payload) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  // Authorization check
  if (auth.user?.role !== 'super_admin') {
    const isAssignee = ticket.assigned_to === auth.platformUserId;
    let isDeptMember = false;
    if (ticket.department_id) {
      const memCheck = await masterDb.query(
        `SELECT 1 FROM platform_department_members
         WHERE platform_user_id = $1 AND department_id = $2 AND is_active = true`,
        [auth.platformUserId, ticket.department_id]
      );
      isDeptMember = memCheck.rowCount > 0;
    }
    if (!isAssignee && !isDeptMember) {
      throw ApiError.forbidden(
        'You are not authorized to update status for tickets in another department.',
        'FORBIDDEN_TICKET_ACCESS'
      );
    }
  }

  const currentStatus = ticket.status;
  const targetStatus = payload.status;

  const ALLOWED_PLATFORM_TRANSITIONS = {
    OPEN: ['IN_PROGRESS'],
    IN_PROGRESS: ['PENDING_CLIENT', 'RESOLVED'],
    PENDING_CLIENT: ['IN_PROGRESS'],
    RESOLVED: ['CLOSED', 'IN_PROGRESS'],
    CLOSED: [],
  };

  const allowedNext = ALLOWED_PLATFORM_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(targetStatus)) {
    throw ApiError.badRequest(
      `Invalid status transition from ${currentStatus} to ${targetStatus}.`,
      'INVALID_STATUS_TRANSITION'
    );
  }

  // A ticket cannot be in progress without an assigned agent
  if (targetStatus === 'IN_PROGRESS' && !ticket.assigned_to) {
    throw ApiError.badRequest(
      'Cannot set an unassigned ticket to In Progress. Please assign an agent first.',
      'TICKET_UNASSIGNED'
    );
  }

  // Role Capability: Only Managers and Super Admins can transition a ticket to CLOSED
  if (targetStatus === 'CLOSED') {
    const role = auth?.role || auth?.user?.role || auth?.roleCode;
    const isSuperAdmin = auth?.panel === 'super_admin' || role === 'super_admin';
    const isManager = role === 'manager';
    if (!isSuperAdmin && !isManager) {
      throw ApiError.forbidden(
        'Support agents can resolve tickets. Only Managers or Super Admins can officially close a ticket.',
        'ROLE_FORBIDDEN'
      );
    }
  }

  const resolutionNotes = (payload.resolution_notes || payload.resolutionSummary || payload.resolution_summary || '').trim();

  if (targetStatus === 'RESOLVED' && resolutionNotes.length < 10) {
    throw ApiError.badRequest(
      'Resolution notes are required (minimum 10 characters) when resolving a ticket.',
      'RESOLUTION_NOTES_REQUIRED'
    );
  }

  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    await ticketsRepository.updateTicketStatus(client, ticketId, {
      status: targetStatus,
      resolution_notes: resolutionNotes || null,
      resolved_at: targetStatus === 'RESOLVED' ? new Date() : null,
      closed_at: targetStatus === 'CLOSED' ? new Date() : null,
    });

    const actorId = auth.platformUserId || auth.userId || null;
    const actorName = auth.user?.platform_user_name || auth.user?.user_name || 'Super Admin';

    if (targetStatus === 'RESOLVED') {
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_RESOLVED',
        details: {
          from_status: currentStatus,
          to_status: 'RESOLVED',
          resolution_notes: payload.resolution_notes.trim(),
          resolved_at: new Date(),
        },
      });
    } else if (targetStatus === 'CLOSED') {
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_CLOSED',
        details: {
          from_status: currentStatus,
          to_status: 'CLOSED',
          closed_at: new Date(),
        },
      });
    } else if (targetStatus === 'IN_PROGRESS' && currentStatus === 'RESOLVED') {
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_REOPENED',
        details: {
          from_status: 'RESOLVED',
          to_status: 'IN_PROGRESS',
          reason: payload.reason || 'Reopened by Support',
        },
      });
    } else {
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_STATUS_CHANGED',
        details: {
          from_status: currentStatus,
          to_status: targetStatus,
          reason: payload.reason || (targetStatus === 'PENDING_CLIENT' ? 'WAITING_FOR_CLIENT' : null),
        },
      });
    }

    // Event H: Notify client when ticket is resolved
    if (targetStatus === 'RESOLVED') {
      await notificationsService.notifyTicketResolved({
        ticket: { ...ticket, status: 'RESOLVED' },
        resolutionSummary: resolutionNotes,
        dbClient: client,
      });
    } else if (targetStatus === 'PENDING_CLIENT') {
      // Event G: Notify client when marked Waiting for Client
      await notificationsService.notifyWaitingForClient({
        ticket: { ...ticket, status: 'PENDING_CLIENT' },
        preview: payload.reason || '',
        dbClient: client,
      });
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return await getSuperAdminTicketById(auth, ticketId);
}

/**
 * Client Admin closes a resolved ticket.
 */
async function closeClientTicket(auth, ticketId) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  if (ticket.status !== 'RESOLVED') {
    throw ApiError.badRequest(
      `Ticket cannot be closed from status ${ticket.status}. Only RESOLVED tickets can be closed.`,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    await ticketsRepository.updateTicketStatus(client, ticketId, {
      status: 'CLOSED',
      closed_at: new Date(),
    });

    const actorId = auth.userId || null;
    const actorName = auth.user?.user_name || 'Client Admin';

    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'client_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: 'TICKET_CLOSED',
      details: {
        from_status: 'RESOLVED',
        to_status: 'CLOSED',
        closed_at: new Date(),
      },
    });

    // Event J: Notify assigned agent that client closed the ticket
    await notificationsService.notifyTicketClosed({
      ticket: { ...ticket, status: 'CLOSED' },
      clientName: actorName,
      dbClient: client,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return await getClientTicketById(auth, ticketId);
}

/**
 * Client Admin reopens a resolved ticket.
 */
async function reopenClientTicket(auth, ticketId, payload) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  if (ticket.status !== 'RESOLVED') {
    throw ApiError.badRequest(
      `Ticket cannot be reopened from status ${ticket.status}. Only RESOLVED tickets can be reopened.`,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const reason = payload.reason.trim();
  const actorId = auth.userId || null;
  const actorName = auth.user?.user_name || 'Client Admin';
  const actorEmail = auth.user?.email || null;

  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');

    // Status moves to IN_PROGRESS, assigned agent is preserved so workload recalculates automatically
    await ticketsRepository.updateTicketStatus(client, ticketId, {
      status: 'IN_PROGRESS',
    });

    // Record activity
    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'client_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: 'TICKET_REOPENED',
      details: {
        from_status: 'RESOLVED',
        to_status: 'IN_PROGRESS',
        reason,
      },
    });

    // Also record reopen message in conversation thread
    await ticketsRepository.createMessage(client, {
      ticket_id: ticketId,
      sender_type: 'client_user',
      sender_id: actorId,
      sender_name: actorName,
      sender_email: actorEmail,
      message: `[Ticket Reopened] Reason: ${reason}`,
      is_internal: false,
    });

    // Event I: Notify assigned agent that ticket was reopened by client
    await notificationsService.notifyTicketReopened({
      ticket: { ...ticket, status: 'IN_PROGRESS' },
      clientName: actorName,
      reopenReason: reason,
      dbClient: client,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return await getClientTicketById(auth, ticketId);
}

/**
 * Platform user adds a message (Public Reply or Internal Note).
 * Optionally marks ticket as WAITING FOR CLIENT (PENDING_CLIENT).
 */
async function addPlatformTicketMessage(auth, ticketId, payload) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  // Authorization check
  if (auth.user?.role !== 'super_admin') {
    const isAssignee = ticket.assigned_to === auth.platformUserId;
    let isDeptMember = false;
    if (ticket.department_id) {
      const memCheck = await masterDb.query(
        `SELECT 1 FROM platform_department_members
         WHERE platform_user_id = $1 AND department_id = $2 AND is_active = true`,
        [auth.platformUserId, ticket.department_id]
      );
      isDeptMember = memCheck.rowCount > 0;
    }
    if (!isAssignee && !isDeptMember) {
      throw ApiError.forbidden(
        'You are not authorized to message on tickets in another department.',
        'FORBIDDEN_TICKET_ACCESS'
      );
    }
  }

  const actorId = auth.platformUserId || auth.userId || null;
  const actorName = auth.user?.platform_user_name || auth.user?.user_name || 'Support Staff';
  const actorEmail = auth.user?.platform_user_email || null;
  const isInternal = Boolean(payload.is_internal);
  const markWaiting = Boolean(payload.mark_waiting_for_client);

  const client = await masterDb.getClient();
  const createdFiles = [];
  try {
    await client.query('BEGIN');

    // 1. Create message
    const msg = await ticketsRepository.createMessage(client, {
      ticket_id: ticketId,
      sender_type: 'platform_user',
      sender_id: actorId,
      sender_name: actorName,
      sender_email: actorEmail,
      message: payload.message.trim(),
      is_internal: isInternal,
    });

    // 2. Handle attachments
    if (Array.isArray(payload.attachments) && payload.attachments.length > 0) {
      const files = await saveMessageAttachments(client, ticketId, msg.message_id, payload.attachments);
      createdFiles.push(...files);
    }

    // 3. If markWaiting is true and current status is IN_PROGRESS:
    if (markWaiting && ticket.status === 'IN_PROGRESS') {
      await ticketsRepository.updateTicketStatus(client, ticketId, {
        status: 'PENDING_CLIENT',
      });
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_STATUS_CHANGED',
        details: {
          from_status: 'IN_PROGRESS',
          to_status: 'PENDING_CLIENT',
          reason: 'WAITING_FOR_CLIENT',
        },
      });
    }

    // 4. Record note/reply activity
    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'platform_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: isInternal ? 'TICKET_NOTE_ADDED' : 'TICKET_REPLY_SENT',
      details: {
        message_id: msg.message_id,
        preview: payload.message.trim().substring(0, 100),
        is_internal: isInternal,
        mark_waiting: markWaiting,
      },
    });

    // Event F / G: Notify client on public messages (internal notes emit ZERO notifications)
    if (!isInternal) {
      if (markWaiting && ticket.status === 'IN_PROGRESS') {
        await notificationsService.notifyWaitingForClient({
          ticket: { ...ticket, status: 'PENDING_CLIENT' },
          preview: payload.message,
          dbClient: client,
        });
      } else {
        await notificationsService.notifyAgentReplied({
          ticket,
          isInternal: false,
          preview: payload.message,
          dbClient: client,
        });
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    for (const f of createdFiles) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch (_) {}
      }
    }
    throw err;
  } finally {
    client.release();
  }

  return await getSuperAdminTicketById(auth, ticketId);
}

/**
 * Client user sends a reply in the ticket thread.
 * If ticket is PENDING_CLIENT, automatically transitions to IN_PROGRESS.
 */
async function addClientTicketReply(auth, ticketId, payload) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  if (ticket.status === 'CLOSED') {
    throw ApiError.badRequest('Cannot reply to a closed ticket. Please reopen the ticket first.', 'TICKET_CLOSED');
  }

  const actorId = auth.userId || null;
  const actorName = auth.user?.user_name || 'Client User';
  const actorEmail = auth.user?.email || null;

  const client = await masterDb.getClient();
  const createdFiles = [];
  try {
    await client.query('BEGIN');

    // 1. Create message
    const msg = await ticketsRepository.createMessage(client, {
      ticket_id: ticketId,
      sender_type: 'client_user',
      sender_id: actorId,
      sender_name: actorName,
      sender_email: actorEmail,
      message: payload.message.trim(),
      is_internal: false,
    });

    // 2. Attachments
    if (Array.isArray(payload.attachments) && payload.attachments.length > 0) {
      const files = await saveMessageAttachments(client, ticketId, msg.message_id, payload.attachments);
      createdFiles.push(...files);
    }

    // 3. Automatic transition: PENDING_CLIENT -> IN_PROGRESS on client reply
    if (ticket.status === 'PENDING_CLIENT') {
      await ticketsRepository.updateTicketStatus(client, ticketId, {
        status: 'IN_PROGRESS',
      });
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'client_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_STATUS_CHANGED',
        details: {
          from_status: 'PENDING_CLIENT',
          to_status: 'IN_PROGRESS',
          reason: 'CLIENT_REPLIED',
        },
      });
    }

    // 4. Record client reply activity
    await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'client_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: 'TICKET_CLIENT_REPLIED',
      details: {
        message_id: msg.message_id,
        preview: payload.message.trim().substring(0, 100),
      },
    });

    // Event E: Notify assigned agent that client replied
    if (ticket.assigned_to) {
      await notificationsService.notifyClientReplied({
        ticket: { ...ticket, status: 'IN_PROGRESS' },
        clientName: actorName,
        preview: payload.message,
        dbClient: client,
      });
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    for (const f of createdFiles) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch (_) {}
      }
    }
    throw err;
  } finally {
    client.release();
  }

  return await getClientTicketById(auth, ticketId);
}

module.exports = {
  createClientTicket,
  listClientTickets,
  getClientTicketById,
  listSuperAdminTickets,
  getSuperAdminTicketById,
  classifyTicket,
  listClientCategories,
  tryAutoAssignTicket,
  manualAssignTicket,
  getAssignableMembers,
  getAttachment,
  updatePlatformTicketStatus,
  closeClientTicket,
  reopenClientTicket,
  addPlatformTicketMessage,
  addClientTicketReply,
};

