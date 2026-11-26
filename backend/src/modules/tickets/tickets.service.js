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
// Transactional email outbox: enqueue with the ticket's client BEFORE COMMIT.
const ticketEmails = require('../email/ticketEmails');
const { transactionEventId } = require('../email/email.service');
const shiftsService = require('../platform/shifts/shifts.service');
const slaService = require('../platform/sla/sla.service');
const slaCalendar = require('../platform/sla/slaCalendar');
const socketEmitter = require('../../realtime/socket.emitter');
const { getTicketRoom, getPlatformUserRoom, getTenantUserRoom } = require('../../realtime/socket.rooms');
const { TICKET_MESSAGE_NEW, TICKET_MESSAGE_READ } = require('../../realtime/socket.events');

const UPLOADS_DIR = path.join(__dirname, '../../../uploads/tickets');

/**
 * Shift-aware True Round Robin traversal (shared by auto-assignment and shift
 * handover). Starts after the department cursor, skips off-duty members and
 * `excludeUserIds`, and re-checks live capacity under row lock.
 */
async function traverseRoundRobinRing({ client, ticket, ringMembers, lastAssignedMemberId, excludeUserIds = [], at = new Date() }) {
  const ringSize = ringMembers.length;
  let startIdx = 0;
  if (lastAssignedMemberId) {
    const cursorIdx = ringMembers.findIndex((m) => m.department_member_id === lastAssignedMemberId);
    if (cursorIdx !== -1) startIdx = (cursorIdx + 1) % ringSize;
  }

  let onDutyCount = 0;
  for (let step = 0; step < ringSize; step++) {
    const candidate = ringMembers[(startIdx + step) % ringSize];
    if (excludeUserIds.includes(candidate.platform_user_id)) continue;

    // SHIFT = ELIGIBILITY (Dynamic Shift Management is the source of truth)
    const dutyStatus = await shiftsService.isUserCurrentlyOnShift(candidate.platform_user_id, at);
    if (!dutyStatus || !dutyStatus.on_duty) continue;
    onDutyCount++;

    // Pre-assignment atomic concurrency lock & live workload re-check
    const lockedCandidate = await ticketsRepository.recheckMemberWorkloadUnderLock(
      client,
      ticket.department_id,
      candidate.platform_user_id,
      candidate.department_member_id
    );
    if (!lockedCandidate || !lockedCandidate.is_available) continue;

    return { winningCandidate: candidate, winningCandidateLiveInfo: lockedCandidate, onDutyCount, ringSize };
  }
  return { winningCandidate: null, winningCandidateLiveInfo: null, onDutyCount, ringSize };
}

/**
 * Shift handover: moves a ticket from an assignee who went off shift to the
 * next on-duty member of the same department (Round Robin). With nobody on
 * duty, the ticket stays put and Super Admins are alerted ONCE per assignee.
 * Safe to call repeatedly (re-validates everything under row lock).
 */
async function handoverTicket(ticketId, { fromUserId, now = new Date() }) {
  const client = await masterDb.getClient();
  try {
    await client.query('BEGIN');
    const ticket = await ticketsRepository.lockTicketForAssignment(client, ticketId);
    if (!ticket || ticket.assigned_to !== fromUserId || !['OPEN', 'IN_PROGRESS'].includes(ticket.status) || !ticket.department_id) {
      await client.query('ROLLBACK');
      return { handed_over: false, reason: 'STATE_CHANGED' };
    }
    const fromDuty = await shiftsService.isUserCurrentlyOnShift(fromUserId, now);
    if (fromDuty?.on_duty) {
      await client.query('ROLLBACK');
      return { handed_over: false, reason: 'ASSIGNEE_ON_DUTY' };
    }

    const fromUser = (await client.query(
      'SELECT platform_user_name FROM platform_users WHERE platform_user_id = $1', [fromUserId]
    )).rows[0];
    const cursorState = await ticketsRepository.acquireDepartmentAssignmentLock(client, ticket.department_id);
    const ringMembers = await ticketsRepository.getDepartmentMembersForAssignmentRing(client, ticket.department_id);
    const { winningCandidate } = await traverseRoundRobinRing({
      client,
      ticket,
      ringMembers,
      lastAssignedMemberId: cursorState?.last_assigned_member_id || null,
      excludeUserIds: [fromUserId],
      at: now,
    });

    if (winningCandidate) {
      await ticketsRepository.updateTicketAssignment(client, ticketId, {
        assigned_to: winningCandidate.platform_user_id,
        assigned_at: now,
        status: ticket.status,
      });
      await ticketsRepository.updateDepartmentAssignmentState(client, ticket.department_id, winningCandidate.department_member_id);
      await ticketsRepository.updateTicketSlaState(client, ticketId, { handover_alerted_assignee: null });
      const activity = await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'system',
        actor_id: null,
        actor_name: 'Shift Handover',
        activity_type: 'SHIFT_HANDOVER',
        details: {
          reason: 'ASSIGNEE_OFF_SHIFT',
          from_user_id: fromUserId,
          from_user_name: fromUser?.platform_user_name || null,
          to_user_id: winningCandidate.platform_user_id,
          to_user_name: winningCandidate.name,
          department_id: ticket.department_id,
          department_name: ticket.department_name,
        },
      });
      await ticketEmails.ticketHandover(client, {
        ticket,
        toUserId: winningCandidate.platform_user_id,
        fromUserName: fromUser?.platform_user_name || null,
        activityId: activity.activity_id,
      });
      await client.query('COMMIT');

      await notificationsService
        .notifyTicketAssigned({
          ticket: { ...ticket, assigned_to: winningCandidate.platform_user_id },
          assignedToUserId: winningCandidate.platform_user_id,
          isReassignment: true,
        })
        .catch((err) => console.error('[handoverTicket] Notification error:', err));
      return { handed_over: true, to_user_id: winningCandidate.platform_user_id, to_user_name: winningCandidate.name };
    }

    // Nobody on duty in the department: alert once per assignee, keep the ticket.
    const { handover_alerted_assignee: alertedFor } = (await client.query(
      'SELECT handover_alerted_assignee FROM platform_tickets WHERE ticket_id = $1', [ticketId]
    )).rows[0];
    if (alertedFor === fromUserId) {
      await client.query('ROLLBACK');
      return { handed_over: false, reason: 'NO_COVERAGE', alerted: false };
    }
    const reason = 'ASSIGNEE_OFF_SHIFT_NO_COVERAGE';
    await ticketsRepository.updateTicketSlaState(client, ticketId, { handover_alerted_assignee: fromUserId });
    const activity = await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'system',
      actor_id: null,
      actor_name: 'Shift Handover',
      activity_type: 'SHIFT_HANDOVER_NO_COVERAGE',
      details: {
        reason,
        from_user_id: fromUserId,
        from_user_name: fromUser?.platform_user_name || null,
        department_id: ticket.department_id,
        department_name: ticket.department_name,
      },
    });
    await ticketEmails.ticketEscalated(client, { ticket, reason, activityId: activity.activity_id });
    await client.query('COMMIT');

    await notificationsService
      .notifyTicketEscalatedToSuperAdmin({ ticket, reason })
      .catch((err) => console.error('[handoverTicket] Escalation notification error:', err));
    return { handed_over: false, reason: 'NO_COVERAGE', alerted: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Calendar snapshot + at-risk moments stored with freshly calculated deadlines. */
function slaSnapshotUpdates(slaDeadlines) {
  return {
    sla_calendar: JSON.stringify(slaDeadlines.sla_calendar),
    first_response_at_risk_at: slaDeadlines.first_response_at_risk_at,
    resolution_at_risk_at: slaDeadlines.resolution_at_risk_at,
  };
}

/**
 * Reopen (RESOLVED -> IN_PROGRESS): the resolution SLA restarts from `now` with
 * the priority's normal resolution target on the ticket's calendar, and any old
 * escalation is cleared so at-risk / breach / manager escalation work again.
 * Returns the SLA updates plus what the previous result was (for the activity).
 */
async function buildReopenSlaUpdates(ticket, now, db) {
  const policy = await slaService.findPolicyCached(ticket.priority);
  const calendar = await slaService.calendarForTicket(ticket, db);
  const resMinutes = Number(policy.resolution_time_minutes) || 240;
  const resolutionDueAt = slaCalendar.addWorkingMinutes(now, resMinutes, calendar);
  return {
    updates: {
      resolution_due_at: resolutionDueAt,
      resolution_at_risk_at: slaCalendar.addWorkingMinutes(now, resMinutes * 0.75, calendar),
      resolution_sla_status: 'ON_TRACK',
      escalation_level: 0,
      escalated_to_manager_id: null,
      manager_escalated_at: null,
      manager_response_due_at: null,
      super_admin_escalated_at: null,
      escalation_reason: null,
      sla_paused_at: null,
      reopen_count: (Number(ticket.reopen_count) || 0) + 1,
      reopened_at: now,
      ...(ticket.sla_calendar ? {} : { sla_calendar: JSON.stringify(calendar) }),
    },
    sla: {
      previous_resolution_sla_status: ticket.resolution_sla_status || null,
      previous_resolution_due_at: ticket.resolution_due_at || null,
      new_resolution_due_at: resolutionDueAt,
      resolution_target_minutes: resMinutes,
    },
  };
}

/**
 * Resume after PENDING_CLIENT: the working minutes left at pause time are
 * re-applied from now on the ticket's stored calendar.
 */
async function buildSlaResumeUpdates(ticket, now, db) {
  const updates = {};
  const policy = await slaService.findPolicyCached(ticket.priority);
  const calendar = await slaService.calendarForTicket(ticket, db);
  const pausedAt = ticket.sla_paused_at;

  if (ticket.first_response_sla_status === 'PAUSED' && !ticket.first_responded_at && ticket.first_response_due_at) {
    const r = slaService.replanPausedClock({
      dueAt: ticket.first_response_due_at, pausedAt, now,
      targetMinutes: Number(policy.first_response_time_minutes) || 60, calendar,
    });
    updates.first_response_due_at = r.due_at;
    updates.first_response_at_risk_at = r.at_risk_at;
    updates.first_response_sla_status = r.status;
  }

  if (ticket.resolution_sla_status === 'PAUSED' && ticket.resolution_due_at) {
    const r = slaService.replanPausedClock({
      dueAt: ticket.resolution_due_at, pausedAt, now,
      targetMinutes: Number(policy.resolution_time_minutes) || 240, calendar,
    });
    updates.resolution_due_at = r.due_at;
    updates.resolution_at_risk_at = r.at_risk_at;
    updates.resolution_sla_status = r.status;
  }

  if (ticket.escalation_level === 1 && ticket.manager_response_due_at) {
    updates.manager_response_due_at = slaService.replanPausedClock({
      dueAt: ticket.manager_response_due_at, pausedAt, now,
      targetMinutes: Number(policy.manager_grace_time_minutes) || 60, calendar,
    }).due_at;
  }

  if (!ticket.sla_calendar) updates.sla_calendar = JSON.stringify(calendar);
  return updates;
}

// Supervisory ticket authority (reclassify / manual assign / close) comes from
// the actor's platform role flag, loaded by the auth middleware.
const ticketAccess = require('./ticketAccess');

function isSupervisoryActor(auth) {
  return auth?.type === 'platform' && auth?.user?.is_supervisory === true;
}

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

    // 3a. SLA deadlines on the department's support-hours calendar (or 24×7 policy)
    const slaDeadlines = await slaService.calculateDynamicSlaDeadlines(derivedPriority, new Date(), {
      departmentId,
      db: client,
    });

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
      first_response_due_at: isOther ? null : slaDeadlines.first_response_due_at,
      resolution_due_at: isOther ? null : slaDeadlines.resolution_due_at,
      first_response_sla_status: 'ON_TRACK',
      resolution_sla_status: 'ON_TRACK',
    });

    if (!isOther) {
      await ticketsRepository.updateTicketSlaState(client, ticket.ticket_id, slaSnapshotUpdates(slaDeadlines));
    }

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
          first_response_due_at: slaDeadlines.first_response_due_at,
          resolution_due_at: slaDeadlines.resolution_due_at,
        };

    const createdActivity = await ticketsRepository.createActivity(client, {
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

    // Email outbox (same transaction): receipt to requester; review request to Super Admins
    await ticketEmails.ticketReceived(client, { ticket, activityId: createdActivity.activity_id });
    if (isOther) {
      await ticketEmails.ticketNeedsReview(client, { ticket, activityId: createdActivity.activity_id });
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
async function getClientTicketRequesterScope(auth) {
  if (auth.panel === 'client_admin' || auth.user?.is_client_admin) return null;
  if (!auth.userId || !auth.tenantPool) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }
  const requested = auth.permission?.scope || auth.permissionScope || 'own';
  const scope = ['own', 'direct_reports', 'team', 'role_tree', 'all'].includes(requested) ? requested : 'own';
  const { rows } = await auth.tenantPool.query(
    `SELECT visible.user_id FROM tenant_visible_user_ids($1::uuid,$2::text) AS visible(user_id)`,
    [auth.userId, scope]
  );
  return rows.map((row) => row.user_id);
}

async function listClientTickets(auth, query) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const { status, needs_triage, search, page = 1, limit = 20 } = query;
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (safePage - 1) * safeLimit;

  const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
  const result = await ticketsRepository.findTicketsByTenant(tenantId, {
    status,
    needs_triage,
    search,
    requesterTenantUserIds,
    limit: safeLimit,
    offset,
  });

  return {
    ...result,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(result.total / safeLimit) || 1,
  };
}

/**
 * Retrieves ticket details for Client Admin (enforcing tenant ownership).
 */
async function getClientTicketById(auth, ticketId) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId, requesterTenantUserIds);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  // Client Admin isolation: Strip internal assignee and internal workload routing details
  const sanitized = { ...ticket };
  delete sanitized.assigned_to;
  delete sanitized.assigned_to_name;
  delete sanitized.assigned_to_email;

  // Client Portal isolation: Only show external milestone activities to clients
  const CLIENT_VISIBLE_ACTIVITIES = new Set([
    'TICKET_CREATED',
    'TICKET_ASSIGNED',
    'TICKET_REASSIGNED',
    // Replies live in the Live Chat only, not in the activity timeline
    'TICKET_STATUS_CHANGED',
    'TICKET_RESOLVED',
    'TICKET_CLOSED',
    'TICKET_REOPENED',
    'SLA_TIMER_PAUSED',
    'SLA_TIMER_RESUMED',
  ]);

  if (Array.isArray(sanitized.activities)) {
    const mapped = [];
    for (const a of sanitized.activities) {
      if (!CLIENT_VISIBLE_ACTIVITIES.has(a.activity_type)) {
        continue; // Hide internal events (TICKET_AUTO_ASSIGNED, TICKET_ESCALATED_TO_SUPER_ADMIN, SLA metrics, internal notes)
      }
      let cleaned = a;
      if (a.activity_type === 'TICKET_ASSIGNED' || a.activity_type === 'TICKET_REASSIGNED') {
        cleaned = {
          ...a,
          actor_name: 'Support Operations',
          actor_type: 'platform',
          activity_type: 'TICKET_ASSIGNED',
          details: {},
        };
      }

      // Deduplicate consecutive identical activities for client stream
      const prev = mapped[mapped.length - 1];
      if (
        prev &&
        prev.activity_type === cleaned.activity_type &&
        (prev.created_at === cleaned.created_at ||
          Math.abs(new Date(prev.created_at).getTime() - new Date(cleaned.created_at).getTime()) < 1000)
      ) {
        continue;
      }
      mapped.push(cleaned);
    }
    sanitized.activities = mapped;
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
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (safePage - 1) * safeLimit;

  const scope = await ticketAccess.getTicketScope(auth);

  const result = await ticketsRepository.findPlatformTickets({
    scope,
    tenantId,
    departmentId,
    status,
    priority,
    needs_triage,
    tab,
    assigned,
    assignedTo,
    search,
    limit: safeLimit,
    offset,
  });

  // Enrich current page tickets with real-time assignee duty & shift status
  const assignedUserIds = [...new Set((result.tickets || []).map((t) => t.assigned_to).filter(Boolean))];
  if (assignedUserIds.length > 0) {
    const dutyMap = {};
    await Promise.all(
      assignedUserIds.map(async (uid) => {
        try {
          const duty = await shiftsService.isUserCurrentlyOnShift(uid);
          dutyMap[uid] = {
            is_on_duty: Boolean(duty?.on_duty),
            duty_status: duty?.status || 'OFF_DUTY',
            shift_name: duty?.shift?.shift_name || null,
            start_time: duty?.shift?.start_time ? duty.shift.start_time.slice(0, 5) : null,
            end_time: duty?.shift?.end_time ? duty.shift.end_time.slice(0, 5) : null,
          };
        } catch (e) {
          dutyMap[uid] = null;
        }
      })
    );
    result.tickets.forEach((t) => {
      if (t.assigned_to && dutyMap[t.assigned_to]) {
        t.assignee_duty = dutyMap[t.assigned_to];
      }
    });
  }

  return {
    ...result,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(result.total / safeLimit) || 1,
  };
}

/**
 * Returns real-time duty status for all department members.
 *
 * @param {object} query - { departmentId }
 * @returns {Promise<Array>}
 */
async function getLiveDutyRoster(query = {}) {
  const departmentId = query.departmentId || query.department_id || undefined;
  return shiftsService.getRoster({ departmentId });
}

/**
 * Retrieves ticket details for Super Admin review.
 */
async function getSuperAdminTicketById(auth, ticketId) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }
  await ticketAccess.assertTicketAccess(auth, ticket);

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
  await ticketAccess.assertTicketAccess(auth, existingTicket, 'You can only reclassify tickets of your own departments.');

  // State Lock: Closed tickets are terminal records and cannot be reclassified
  if (existingTicket.status === 'CLOSED') {
    throw ApiError.badRequest('Closed tickets cannot be reclassified.', 'TICKET_CLOSED');
  }

  // Role Capability: Only Managers and Super Admins can reclassify tickets
  const role = auth?.role || auth?.user?.role || auth?.roleCode;
  const isSuperAdmin = auth?.panel === 'super_admin' || role === 'super_admin';
  const isManager = isSupervisoryActor(auth);
  if (!isSuperAdmin && !isManager) {
    throw ApiError.forbidden('Only supervisory roles and Super Admins can reclassify tickets.', 'ROLE_FORBIDDEN');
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

  // A manager classifies a Needs Review ticket into their own departments only (claims it).
  // Reclassifying a ticket that already has a department may move it anywhere (hand-off).
  if (!existingTicket.department_id && !isSuperAdmin) {
    const scope = await ticketAccess.getTicketScope(auth);
    if (!ticketAccess.canClaimDepartment(scope, category.department_id)) {
      throw ApiError.forbidden(
        `You can classify Needs Review tickets into your own departments only. "${category.department_name}" is another department.`,
        'CLAIM_OTHER_DEPARTMENT'
      );
    }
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

    // SLA deadlines for the classified priority on the (new) department's calendar
    const slaDeadlines = await slaService.calculateDynamicSlaDeadlines(derivedPriority, new Date(), {
      departmentId,
      db: client,
    });

    await ticketsRepository.updateTicketClassification(client, ticketId, {
      department_id: departmentId,
      category_id: payload.category_id,
      sub_category_id: payload.sub_category_id || null,
      priority: derivedPriority,
      first_response_due_at: slaDeadlines.first_response_due_at,
      resolution_due_at: slaDeadlines.resolution_due_at,
      first_response_sla_status: 'ON_TRACK',
      resolution_sla_status: 'ON_TRACK',
    });
    await ticketsRepository.updateTicketSlaState(client, ticketId, slaSnapshotUpdates(slaDeadlines));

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
async function listClientCategories(auth = null) {
  const categories = await ticketsRepository.findActiveTicketCategories();
  if (!auth || auth.type !== 'platform') return categories;
  // can_claim: may this user classify a Needs Review ticket into this category?
  const scope = await ticketAccess.getTicketScope(auth);
  return categories.map((c) => ({ ...c, can_claim: ticketAccess.canClaimDepartment(scope, c.department_id) }));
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
      const isAlreadyEscalated = ticket.escalated_to_super_admin && ticket.escalation_reason === reason;

      if (!isAlreadyEscalated) {
        await ticketsRepository.escalateTicketToSuperAdmin(client, ticketId, {
          escalation_reason: reason,
          status: 'OPEN',
        });

        const escalationActivity = await ticketsRepository.createActivity(client, {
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

        await ticketEmails.ticketEscalated(client, { ticket, reason, activityId: escalationActivity.activity_id });
      }

      // COMMIT TRANSACTION BEFORE EMITTING NOTIFICATIONS
      await client.query('COMMIT');

      // Post-commit notification emission (only on new escalation)
      if (!isAlreadyEscalated) {
        await notificationsService
          .notifyTicketEscalatedToSuperAdmin({
            ticket,
            reason,
          })
          .catch((err) => console.error('[tryAutoAssignTicket] Escalation notification error:', err));
      }

      return { success: false, reason, escalated: true };
    }

    // 4–5. Traverse the Round Robin ring starting after the persistent cursor
    const { winningCandidate, winningCandidateLiveInfo, onDutyCount, ringSize } = await traverseRoundRobinRing({
      client,
      ticket,
      ringMembers,
      lastAssignedMemberId,
    });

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

      // Single canonical assignment event (prevent duplicate TICKET_AUTO_ASSIGNED)
      const assignmentActivity = await ticketsRepository.createActivity(client, {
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
          department_member_id: winningCandidate.department_member_id,
          workload_at_assignment: winningCandidateLiveInfo.live_workload + 1,
          max_workload: winningCandidate.max_workload,
          shift_status: 'ON_DUTY',
        },
      });

      await ticketEmails.ticketAssigned(client, {
        ticket,
        assigneeId: winningCandidate.platform_user_id,
        isReassignment: false,
        activityId: assignmentActivity.activity_id,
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
    const reason = onDutyCount === 0 ? 'NO_ON_DUTY_MEMBER' : 'NO_ELIGIBLE_MEMBER';
    const isAlreadyEscalated = ticket.escalated_to_super_admin && ticket.escalation_reason === reason;

    if (!isAlreadyEscalated) {
      await ticketsRepository.escalateTicketToSuperAdmin(client, ticketId, {
        escalation_reason: reason,
        status: 'OPEN',
      });

      // Audit log: TICKET_ESCALATED_TO_SUPER_ADMIN
      const escalationActivity = await ticketsRepository.createActivity(client, {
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

      await ticketEmails.ticketEscalated(client, { ticket, reason, activityId: escalationActivity.activity_id });
    }

    // COMMIT TRANSACTION BEFORE EMITTING NOTIFICATIONS
    await client.query('COMMIT');

    // Post-commit notification emission (only if newly escalated)
    if (!isAlreadyEscalated) {
      await notificationsService
        .notifyTicketEscalatedToSuperAdmin({
          ticket,
          reason,
        })
        .catch((err) => console.error('[tryAutoAssignTicket] Escalation notification error:', err));
    }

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
  const isManager = isSupervisoryActor(auth);
  if (!isSuperAdmin && !isManager) {
    throw ApiError.forbidden('Only supervisory roles and Super Admins can manually assign tickets.', 'ROLE_FORBIDDEN');
  }

  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }
  await ticketAccess.assertTicketAccess(auth, ticket, 'You can only reassign tickets of your own departments.');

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

  // 2. Shift check: assigning to someone off shift needs an explicit admin override
  //    (Super Admin / manager ticks "Assign anyway" and usually calls the person).
  const dutyStatus = await shiftsService.isUserCurrentlyOnShift(platform_user_id);
  const isOffDuty = !dutyStatus || !dutyStatus.on_duty;
  const hasOverride = isOffDuty && Boolean(override_shift || override_capacity);
  if (isOffDuty && !hasOverride) {
    throw ApiError.badRequest(
      `${targetMember.name} is off shift. Tick "Assign anyway (admin override)" to assign the ticket to them.`,
      'OFF_DUTY_MEMBER'
    );
  }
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
      // Admin override to someone off shift: shift handover must not move it away again.
      assignment_override: hasOverride,
    });

    const actorId = auth.platformUserId || auth.userId || null;
    const actorName = auth.user?.platform_user_name || auth.user?.user_name || 'Super Admin';

    // If ticket was in Level 1 Manager Escalation, this assignment/reassignment de-escalates the ticket
    if (ticket.escalation_level === 1) {
      await ticketsRepository.updateTicketSlaState(client, ticketId, {
        escalation_level: 0,
        manager_response_due_at: null,
      });
      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'ESCALATION_RESOLVED',
        details: {
          reason: 'MANAGER_REASSIGNED_TICKET',
          new_assigned_to: platform_user_id,
          new_assigned_to_name: targetMember.name,
        },
      });
    }

    const assignmentActivity = await ticketsRepository.createActivity(client, {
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
        override_shift: hasOverride,
        override_reason: override_reason || null,
      },
    });

    if (platform_user_id !== previousAssigneeId) {
      await ticketEmails.ticketAssigned(client, {
        ticket,
        assigneeId: platform_user_id,
        isReassignment,
        activityId: assignmentActivity.activity_id,
      });
    }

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
async function getAssignableMembers(ticketId, auth = null) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }
  if (auth) await ticketAccess.assertTicketAccess(auth, ticket);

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
    const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
    if (requesterTenantUserIds && !requesterTenantUserIds.includes(attachment.requester_tenant_user_id)) {
      throw ApiError.forbidden('Access denied to this attachment.', 'FORBIDDEN');
    }
  } else {
    await ticketAccess.assertTicketAccess(auth, attachment, 'Access denied to this attachment.');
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
  await ticketAccess.assertTicketAccess(auth, ticket, 'You are not authorized to update status for tickets in another department.');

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
    const isManager = isSupervisoryActor(auth);
    if (!isSuperAdmin && !isManager) {
      throw ApiError.forbidden(
        'Support agents can resolve tickets. Only supervisory roles or Super Admins can officially close a ticket.',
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
    const now = new Date();

    if (targetStatus === 'RESOLVED') {
      // 1. Resolution SLA evaluation & stop active escalations
      let resStatus = ticket.resolution_sla_status;
      const isLate = ticket.resolution_due_at && now > new Date(ticket.resolution_due_at);
      if (ticket.resolution_sla_status !== 'BREACHED') {
        resStatus = isLate ? 'BREACHED' : 'FULFILLED';
      }

      await ticketsRepository.updateTicketSlaState(client, ticketId, {
        resolution_sla_status: resStatus,
        escalation_level: 0,
        manager_response_due_at: null,
      });

      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: resStatus === 'BREACHED' ? 'SLA_RESOLUTION_BREACHED' : 'SLA_RESOLUTION_FULFILLED',
        details: {
          resolved_at: now,
          resolution_due_at: ticket.resolution_due_at,
          outcome: resStatus,
        },
      });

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
          resolved_at: now,
        },
      });
    } else if (targetStatus === 'PENDING_CLIENT') {
      // 2. Selective Pause for waiting on client
      const pauseUpdates = { sla_paused_at: now };
      if (['ON_TRACK', 'AT_RISK'].includes(ticket.first_response_sla_status) && !ticket.first_responded_at) {
        pauseUpdates.first_response_sla_status = 'PAUSED';
      }
      if (['ON_TRACK', 'AT_RISK'].includes(ticket.resolution_sla_status)) {
        pauseUpdates.resolution_sla_status = 'PAUSED';
      }
      await ticketsRepository.updateTicketSlaState(client, ticketId, pauseUpdates);

      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'SLA_TIMER_PAUSED',
        details: { paused_at: now, reason: 'WAITING_FOR_CLIENT' },
      });

      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_STATUS_CHANGED',
        details: {
          from_status: currentStatus,
          to_status: 'PENDING_CLIENT',
          reason: payload.reason || 'WAITING_FOR_CLIENT',
        },
      });
    } else if (currentStatus === 'PENDING_CLIENT' && targetStatus === 'IN_PROGRESS') {
      // 3. Unified Resume when ticket returns to IN_PROGRESS
      if (ticket.sla_paused_at) {
        const diffSeconds = Math.max(0, Math.floor((now.getTime() - new Date(ticket.sla_paused_at).getTime()) / 1000));
        const totalPaused = (Number(ticket.total_paused_seconds) || 0) + diffSeconds;
        const resumeUpdates = { sla_paused_at: null, total_paused_seconds: totalPaused };

        // Re-plan paused clocks on the ticket's own SLA calendar.
        Object.assign(resumeUpdates, await buildSlaResumeUpdates(ticket, now, client));

        await ticketsRepository.updateTicketSlaState(client, ticketId, resumeUpdates);

        await ticketsRepository.createActivity(client, {
          ticket_id: ticketId,
          actor_type: 'platform_user',
          actor_id: actorId,
          actor_name: actorName,
          activity_type: 'SLA_TIMER_RESUMED',
          details: { paused_seconds: diffSeconds, total_paused_seconds: totalPaused },
        });
      }

      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'TICKET_STATUS_CHANGED',
        details: {
          from_status: currentStatus,
          to_status: targetStatus,
          reason: payload.reason || 'RESUMED_IN_PROGRESS',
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
          closed_at: now,
        },
      });
    } else if (targetStatus === 'IN_PROGRESS' && currentStatus === 'RESOLVED') {
      // Fresh resolution SLA from the reopen moment (same target as a new ticket)
      const reopenSla = await buildReopenSlaUpdates(ticket, now, client);
      await ticketsRepository.updateTicketSlaState(client, ticketId, reopenSla.updates);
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
          reopen_count: reopenSla.updates.reopen_count,
          ...reopenSla.sla,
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
          reason: payload.reason || null,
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

    // Email outbox (same transaction), keyed by this transaction's id
    if (targetStatus === 'RESOLVED') {
      await ticketEmails.ticketResolved(client, {
        ticket,
        eventId: await transactionEventId(client),
        resolutionSummary: resolutionNotes,
      });
    } else if (targetStatus === 'PENDING_CLIENT') {
      await ticketEmails.waitingForClient(client, {
        ticket,
        eventId: await transactionEventId(client),
        message: payload.reason || '',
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

  const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId, requesterTenantUserIds);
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

    const closedActivity = await ticketsRepository.createActivity(client, {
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

    await ticketEmails.ticketClosed(client, { ticket, activityId: closedActivity.activity_id, clientName: actorName });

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

  const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId, requesterTenantUserIds);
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

    // Fresh resolution SLA from the reopen moment (same target as a new ticket)
    const reopenSla = await buildReopenSlaUpdates(ticket, new Date(), client);
    await ticketsRepository.updateTicketSlaState(client, ticketId, reopenSla.updates);

    // Record activity
    const reopenedActivity = await ticketsRepository.createActivity(client, {
      ticket_id: ticketId,
      actor_type: 'client_user',
      actor_id: actorId,
      actor_name: actorName,
      activity_type: 'TICKET_REOPENED',
      details: {
        from_status: 'RESOLVED',
        to_status: 'IN_PROGRESS',
        reason,
        reopen_count: reopenSla.updates.reopen_count,
        ...reopenSla.sla,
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

    await ticketEmails.ticketReopened(client, {
      ticket,
      activityId: reopenedActivity.activity_id,
      clientName: actorName,
      reason,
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
  await ticketAccess.assertTicketAccess(auth, ticket, 'You are not authorized to message on tickets in another department.');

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

    const now = new Date();

    // 3. First Response SLA tracking & Level 1 de-escalation on staff public reply
    if (!isInternal) {
      const slaUpdates = {};

      if (!ticket.first_responded_at) {
        slaUpdates.first_responded_at = now;
        const isLate = ticket.first_response_due_at && now > new Date(ticket.first_response_due_at);
        const frtStatus = isLate ? 'BREACHED' : 'FULFILLED';
        slaUpdates.first_response_sla_status = frtStatus;

        await ticketsRepository.createActivity(client, {
          ticket_id: ticketId,
          actor_type: 'platform_user',
          actor_id: actorId,
          actor_name: actorName,
          activity_type: isLate ? 'SLA_FIRST_RESPONSE_BREACHED' : 'SLA_FIRST_RESPONSE_FULFILLED',
          details: {
            first_responded_at: now,
            first_response_due_at: ticket.first_response_due_at,
            outcome: frtStatus,
          },
        });
      }

      // If ticket was in Level 1 Manager Escalation, public reply de-escalates the ticket
      if (ticket.escalation_level === 1) {
        slaUpdates.escalation_level = 0;
        slaUpdates.manager_response_due_at = null;

        await ticketsRepository.createActivity(client, {
          ticket_id: ticketId,
          actor_type: 'platform_user',
          actor_id: actorId,
          actor_name: actorName,
          activity_type: 'ESCALATION_RESOLVED',
          details: {
            reason: 'STAFF_REPLY_SENT',
            actor_name: actorName,
          },
        });
      }

      if (Object.keys(slaUpdates).length > 0) {
        await ticketsRepository.updateTicketSlaState(client, ticketId, slaUpdates);
      }
    }

    // 4. If markWaiting is true and current status is IN_PROGRESS:
    if (markWaiting && ticket.status === 'IN_PROGRESS') {
      await ticketsRepository.updateTicketStatus(client, ticketId, {
        status: 'PENDING_CLIENT',
      });

      // Selective Pause for active clocks
      const pauseUpdates = { sla_paused_at: now };
      if (['ON_TRACK', 'AT_RISK'].includes(ticket.first_response_sla_status) && !ticket.first_responded_at) {
        pauseUpdates.first_response_sla_status = 'PAUSED';
      }
      if (['ON_TRACK', 'AT_RISK'].includes(ticket.resolution_sla_status)) {
        pauseUpdates.resolution_sla_status = 'PAUSED';
      }
      await ticketsRepository.updateTicketSlaState(client, ticketId, pauseUpdates);

      await ticketsRepository.createActivity(client, {
        ticket_id: ticketId,
        actor_type: 'platform_user',
        actor_id: actorId,
        actor_name: actorName,
        activity_type: 'SLA_TIMER_PAUSED',
        details: { paused_at: now, reason: 'WAITING_FOR_CLIENT' },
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

    // 5. Record note/reply activity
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

    // Email outbox: public replies only — internal notes produce no email.
    if (!isInternal) {
      if (markWaiting && ticket.status === 'IN_PROGRESS') {
        await ticketEmails.waitingForClient(client, { ticket, eventId: msg.message_id, message: payload.message });
      } else {
        await ticketEmails.agentReplied(client, { ticket, messageId: msg.message_id, message: payload.message, isInternal });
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

  const updatedTicket = await getSuperAdminTicketById(auth, ticketId);

  // Broadcast to ticket room for real-time live chat (only for public messages)
  try {
    if (!isInternal) {
      const fullMsg = updatedTicket.messages?.find((m) => m.message_id === msg.message_id) || msg;
      const chatPayload = {
        ticket_id: ticketId,
        message: fullMsg,
        ticket_status: updatedTicket.status,
      };

      // 1. Broadcast to ticket room for any open widgets
      socketEmitter.emitToRoom(getTicketRoom(ticketId), TICKET_MESSAGE_NEW, chatPayload);

      // 2. Also emit directly to client user room so client chat badges update
      if (ticket.tenant_id && ticket.requester_tenant_user_id) {
        socketEmitter.emitToRoom(
          getTenantUserRoom(ticket.tenant_id, ticket.requester_tenant_user_id),
          TICKET_MESSAGE_NEW,
          chatPayload
        );
      }
    }
  } catch (emitErr) {
    console.error('[addPlatformTicketMessage] Socket emission failed:', emitErr.message);
  }

  return updatedTicket;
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

  const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId, requesterTenantUserIds);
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

    // 3. Automatic transition: PENDING_CLIENT -> IN_PROGRESS on client reply + Resume SLA timers
    if (ticket.status === 'PENDING_CLIENT') {
      await ticketsRepository.updateTicketStatus(client, ticketId, {
        status: 'IN_PROGRESS',
      });

      if (ticket.sla_paused_at) {
        const now = new Date();
        const diffSeconds = Math.max(0, Math.floor((now.getTime() - new Date(ticket.sla_paused_at).getTime()) / 1000));
        const totalPaused = (Number(ticket.total_paused_seconds) || 0) + diffSeconds;
        const resumeUpdates = { sla_paused_at: null, total_paused_seconds: totalPaused };

        // Re-plan paused clocks on the ticket's own SLA calendar.
        Object.assign(resumeUpdates, await buildSlaResumeUpdates(ticket, now, client));

        await ticketsRepository.updateTicketSlaState(client, ticketId, resumeUpdates);

        await ticketsRepository.createActivity(client, {
          ticket_id: ticketId,
          actor_type: 'client_user',
          actor_id: actorId,
          actor_name: actorName,
          activity_type: 'SLA_TIMER_RESUMED',
          details: { paused_seconds: diffSeconds, total_paused_seconds: totalPaused },
        });
      }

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

    // Event E: Notify assigned employee or department members that client replied
    await notificationsService.notifyClientReplied({
      ticket: { ...ticket, status: 'IN_PROGRESS' },
      clientName: actorName,
      preview: payload.message,
      dbClient: client,
    });

    await ticketEmails.clientReplied(client, {
      ticket,
      messageId: msg.message_id,
      clientName: actorName,
      message: payload.message,
    });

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

  const updatedTicket = await getClientTicketById(auth, ticketId);

  // Broadcast to ticket room and assigned employee / department rooms for real-time live chat & badge updates
  try {
    const fullMsg = updatedTicket.messages?.find((m) => m.message_id === msg.message_id) || msg;
    const chatPayload = {
      ticket_id: ticketId,
      message: fullMsg,
      ticket_status: updatedTicket.status,
    };

    // 1. Broadcast to ticket room for any active chat widgets
    socketEmitter.emitToRoom(getTicketRoom(ticketId), TICKET_MESSAGE_NEW, chatPayload);

    // 2. Also emit to assigned employee's personal room
    if (ticket.assigned_to) {
      socketEmitter.emitToRoom(getPlatformUserRoom(ticket.assigned_to), TICKET_MESSAGE_NEW, chatPayload);
    } else if (ticket.department_id) {
      // If unassigned in department, emit to active department members
      try {
        const memRes = await masterDb.query(
          `SELECT platform_user_id FROM platform_department_members WHERE department_id = $1 AND is_active = true`,
          [ticket.department_id]
        );
        memRes.rows.forEach((r) => {
          socketEmitter.emitToRoom(getPlatformUserRoom(r.platform_user_id), TICKET_MESSAGE_NEW, chatPayload);
        });
      } catch (memErr) {
        console.error('[addClientTicketReply] Failed to emit to department members:', memErr.message);
      }
    }
  } catch (emitErr) {
    console.error('[addClientTicketReply] Socket emission failed:', emitErr.message);
  }

  return updatedTicket;
}

/**
 * Client marks all support messages on a ticket as read.
 */
async function markClientTicketAsRead(auth, ticketId) {
  const tenantId = auth.tenantId;
  if (!tenantId) {
    throw ApiError.unauthorized('Authenticated client context is required.', 'NO_TENANT_CONTEXT');
  }

  const requesterTenantUserIds = await getClientTicketRequesterScope(auth);
  const ticket = await ticketsRepository.findTicketById(ticketId, tenantId, requesterTenantUserIds);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found or access denied.', 'TICKET_NOT_FOUND');
  }

  const updatedMessages = await ticketsRepository.markTicketMessagesAsRead(null, ticketId, 'client_user');
  if (updatedMessages.length > 0) {
    socketEmitter.emitToRoom(getTicketRoom(ticketId), TICKET_MESSAGE_READ, {
      ticket_id: ticketId,
      reader_type: 'client_user',
      read_at: new Date().toISOString(),
      message_ids: updatedMessages.map((m) => m.message_id),
    });
  }

  return { success: true, count: updatedMessages.length };
}

/**
 * Platform staff marks all client messages on a ticket as read.
 */
async function markPlatformTicketAsRead(auth, ticketId) {
  const ticket = await ticketsRepository.findTicketById(ticketId);
  if (!ticket) {
    throw ApiError.notFound('Ticket not found.', 'TICKET_NOT_FOUND');
  }

  // Authorization check
  await ticketAccess.assertTicketAccess(auth, ticket, 'You are not authorized to access tickets in another department.');

  const updatedMessages = await ticketsRepository.markTicketMessagesAsRead(null, ticketId, 'platform_user');
  if (updatedMessages.length > 0) {
    socketEmitter.emitToRoom(getTicketRoom(ticketId), TICKET_MESSAGE_READ, {
      ticket_id: ticketId,
      reader_type: 'platform_user',
      read_at: new Date().toISOString(),
      message_ids: updatedMessages.map((m) => m.message_id),
    });
  }

  return { success: true, count: updatedMessages.length };
}

module.exports = {
  handoverTicket,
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
  markClientTicketAsRead,
  markPlatformTicketAsRead,
  getLiveDutyRoster,
};

