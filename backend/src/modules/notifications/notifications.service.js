/**
 * backend/src/modules/notifications/notifications.service.js
 *
 * Business logic service for Ticket In-App Notifications.
 * Handles notification creation, recipient determination, DB persistence,
 * and Socket.IO real-time emission after successful persistence.
 */

const masterDb = require('../../infrastructure/masterDb');
const notificationsRepository = require('./notifications.repository');
const socketEmitter = require('../../realtime/socket.emitter');
const {
  getPlatformUserRoom,
  getSuperAdminRoom,
  getTenantUserRoom,
} = require('../../realtime/socket.rooms');
const {
  NOTIFICATION_NEW,
  NOTIFICATION_READ,
  NOTIFICATION_READ_ALL,
} = require('../../realtime/socket.events');

/**
 * Extracts recipient context from req.auth.
 */
function resolveAuthRecipient(auth) {
  if (auth.type === 'platform') {
    return {
      recipientType: 'platform_user',
      recipientId: auth.platformUserId,
      tenantId: null,
    };
  }
  return {
    recipientType: 'tenant_user',
    recipientId: auth.userId,
    tenantId: auth.tenantId,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. NOTIFICATION EVENT EMITTERS (Called by ticket operations)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Event A & D: Ticket assigned or reassigned to an agent.
 */
async function notifyTicketAssigned({ ticket, assignedToUserId, isReassignment = false, dbClient = null }) {
  if (!assignedToUserId) return null;
  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'platform_user',
    recipient_id: assignedToUserId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: isReassignment ? 'TICKET_REASSIGNED' : 'TICKET_ASSIGNED',
    title: isReassignment ? 'Ticket reassigned to you' : 'New ticket assigned to you',
    message: isReassignment
      ? `Ticket ${ticket.ticket_number} has been reassigned to you.`
      : `${ticket.ticket_number} has been assigned to you.`,
    metadata: { priority: ticket.priority, subject: ticket.subject },
  });

  // Post-commit Socket.IO emission to the agent's multi-session room
  const targetRoom = getPlatformUserRoom(assignedToUserId);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * Event B: Unclassified 'Other / Not Listed' ticket submitted -> Notify Super Admins.
 */
async function notifyTicketNeedsReview({ ticket, dbClient = null }) {
  const db = dbClient || masterDb;
  const superAdminIds = await notificationsRepository.findActiveSuperAdminIds();
  if (!superAdminIds || superAdminIds.length === 0) return [];

  const items = superAdminIds.map((adminId) => ({
    recipient_type: 'platform_user',
    recipient_id: adminId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_NEEDS_REVIEW',
    title: 'Ticket needs review',
    message: `${ticket.ticket_number} requires classification.`,
    metadata: { subject: ticket.subject, requester_name: ticket.requester_name },
  }));

  const createdNotifications = await notificationsRepository.createBatchNotifications(db, items);

  // Post-commit Socket.IO emission to the server-authorized Super Admin room
  if (createdNotifications.length > 0) {
    socketEmitter.emitToRoom(getSuperAdminRoom(), NOTIFICATION_NEW, createdNotifications[0]);
  }

  return createdNotifications;
}

/**
 * Event: Ticket escalated to Super Admin Concern Queue (ALL_AGENTS_AT_MAX_WORKLOAD / NO_ON_DUTY_MEMBER / NO_ELIGIBLE_MEMBER).
 */
async function notifyTicketEscalatedToSuperAdmin({ ticket, reason, dbClient = null }) {
  const db = dbClient || masterDb;
  const superAdminIds = await notificationsRepository.findActiveSuperAdminIds();
  if (!superAdminIds || superAdminIds.length === 0) return [];

  const reasonLabels = {
    ALL_AGENTS_AT_MAX_WORKLOAD: 'All agents at capacity',
    NO_ON_DUTY_MEMBER: 'No agents on duty',
    NO_ELIGIBLE_MEMBER: 'No eligible agents',
    ASSIGNEE_OFF_SHIFT_NO_COVERAGE: 'Assignee off shift, nobody on duty',
  };

  const reasonLabel = reasonLabels[reason] || reason;
  const items = superAdminIds.map((adminId) => ({
    recipient_type: 'platform_user',
    recipient_id: adminId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_ESCALATED_TO_SUPER_ADMIN',
    title: 'Ticket escalated to Concern Queue',
    message: `${ticket.ticket_number} requires attention: ${reasonLabel}.`,
    metadata: {
      reason,
      subject: ticket.subject,
      department_id: ticket.department_id,
      department_name: ticket.department_name,
    },
  }));

  const createdNotifications = await notificationsRepository.createBatchNotifications(db, items);

  if (createdNotifications.length > 0) {
    socketEmitter.emitToRoom(getSuperAdminRoom(), NOTIFICATION_NEW, createdNotifications[0]);
  }

  return createdNotifications;
}

/**
 * SLA Event: First Response SLA breached -> Notify Reporting Manager (Sukumar).
 */
async function notifySlaFirstResponseEscalatedToManager({
  ticket,
  managerUserId,
  assignedUserName,
  graceMinutes,
  dbClient = null,
}) {
  if (!managerUserId) return null;
  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'platform_user',
    recipient_id: managerUserId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'SLA_MANAGER_ESCALATION',
    title: 'SLA Breach: Action Required',
    message: `Ticket ${ticket.ticket_number} (assigned to ${assignedUserName || 'team member'}) has breached First Response SLA. Grace period: ${graceMinutes} mins.`,
    metadata: {
      priority: ticket.priority,
      subject: ticket.subject,
      assigned_user_name: assignedUserName,
      grace_minutes: graceMinutes,
      escalation_level: 1,
    },
  });

  const targetRoom = getPlatformUserRoom(managerUserId);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * SLA Event: Ticket escalated to Super Admin Concern Queue
 * (Manager grace expired, Resolution SLA breached, or First Response breached without manager).
 */
async function notifySlaSuperAdminEscalation({
  ticket,
  reason,
  assignedUserName = null,
  managerUserId = null,
  managerUserName = null,
  dbClient = null,
}) {
  const db = dbClient || masterDb;
  const superAdminIds = await notificationsRepository.findActiveSuperAdminIds();
  if (!superAdminIds || superAdminIds.length === 0) return [];

  const reasonTitles = {
    SLA_MANAGER_GRACE_EXPIRED: 'SLA Escalation: Manager Grace Expired',
    SLA_RESOLUTION_BREACHED: 'SLA Escalation: Resolution Breached',
    SLA_FIRST_RESPONSE_BREACHED_NO_MANAGER: 'SLA Escalation: No Reporting Manager',
    SLA_FIRST_RESPONSE_BREACHED_NO_ON_DUTY_MANAGER: 'SLA Escalation: No Manager On Duty',
  };

  const reasonMessages = {
    SLA_MANAGER_GRACE_EXPIRED: `Ticket ${ticket.ticket_number} (assigned to ${assignedUserName || 'agent'}) exceeded manager grace period and is now in Super Admin Concern Queue.`,
    SLA_RESOLUTION_BREACHED: `Ticket ${ticket.ticket_number} has breached Resolution SLA and is now in Super Admin Concern Queue.`,
    SLA_FIRST_RESPONSE_BREACHED_NO_MANAGER: `Ticket ${ticket.ticket_number} breached First Response SLA with no reporting manager configured.`,
    SLA_FIRST_RESPONSE_BREACHED_NO_ON_DUTY_MANAGER: `Ticket ${ticket.ticket_number} breached First Response SLA and no manager or supervisor is on shift.`,
  };

  const title = reasonTitles[reason] || 'Ticket Escalated to Concern Queue';
  const message = reasonMessages[reason] || `${ticket.ticket_number} has escalated: ${reason}.`;

  const items = superAdminIds.map((adminId) => ({
    recipient_type: 'platform_user',
    recipient_id: adminId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'SLA_SUPER_ADMIN_ESCALATION',
    title,
    message,
    metadata: {
      reason,
      priority: ticket.priority,
      subject: ticket.subject,
      assigned_user_name: assignedUserName,
      manager_user_name: managerUserName,
      escalation_level: 2,
    },
  }));

  const createdNotifications = await notificationsRepository.createBatchNotifications(db, items);

  if (createdNotifications.length > 0) {
    socketEmitter.emitToRoom(getSuperAdminRoom(), NOTIFICATION_NEW, createdNotifications[0]);
  }

  // Also notify manager if Resolution SLA breached so the manager is kept informed
  if (reason === 'SLA_RESOLUTION_BREACHED' && managerUserId) {
    try {
      const managerNotif = await notificationsRepository.createNotification(db, {
        recipient_type: 'platform_user',
        recipient_id: managerUserId,
        tenant_id: null,
        ticket_id: ticket.ticket_id,
        ticket_number: ticket.ticket_number,
        notification_type: 'SLA_RESOLUTION_BREACHED_MANAGER',
        title: 'SLA Resolution Breached',
        message: `Ticket ${ticket.ticket_number} (assigned to ${assignedUserName || 'team member'}) has breached Resolution SLA.`,
        metadata: {
          priority: ticket.priority,
          subject: ticket.subject,
          assigned_user_name: assignedUserName,
          escalation_level: 2,
        },
      });
      socketEmitter.emitToRoom(getPlatformUserRoom(managerUserId), NOTIFICATION_NEW, managerNotif);
    } catch (err) {
      console.error('[notifySlaSuperAdminEscalation] Error notifying manager of resolution breach:', err.message);
    }
  }

  return createdNotifications;
}

/**
 * Event C: Super Admin classifies ticket and auto-assigns to an agent.
 */
async function notifyTicketClassifiedAndAssigned({ ticket, assignedToUserId, dbClient = null }) {
  if (!assignedToUserId) return null;
  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'platform_user',
    recipient_id: assignedToUserId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_CLASSIFIED_AND_ASSIGNED',
    title: 'Ticket assigned to you',
    message: `${ticket.ticket_number} has been classified and assigned to you.`,
    metadata: { priority: ticket.priority, subject: ticket.subject },
  });

  const targetRoom = getPlatformUserRoom(assignedToUserId);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * Event E: Client replies in a ticket conversation thread.
 * Notifies the assigned employee, or if unassigned, active department members (or Super Admins).
 */
async function notifyClientReplied({ ticket, clientName, preview, dbClient = null }) {
  const db = dbClient || masterDb;

  let recipientIds = [];
  if (ticket.assigned_to) {
    recipientIds = [ticket.assigned_to];
  } else if (ticket.department_id) {
    try {
      const memRes = await db.query(
        `SELECT platform_user_id
         FROM platform_department_members
         WHERE department_id = $1 AND is_active = true`,
        [ticket.department_id]
      );
      recipientIds = memRes.rows.map((r) => r.platform_user_id);
    } catch (deptErr) {
      console.error('[notifyClientReplied] Failed to query department members:', deptErr.message);
    }
  }

  // Fallback to active super admins if no assigned agent or department members
  if (recipientIds.length === 0) {
    recipientIds = await notificationsRepository.findActiveSuperAdminIds();
  }

  if (recipientIds.length === 0) return null;

  const items = recipientIds.map((userId) => ({
    recipient_type: 'platform_user',
    recipient_id: userId,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_CLIENT_REPLIED',
    title: 'Client replied to ticket',
    message: `Client ${clientName || 'user'} replied to ${ticket.ticket_number}.`,
    metadata: {
      preview: preview ? preview.slice(0, 100) : null,
      client_name: clientName || 'Client User',
      subject: ticket.subject || null,
      status: ticket.status || 'IN_PROGRESS',
    },
  }));

  const createdNotifications = await notificationsRepository.createBatchNotifications(db, items);

  // Emit real-time notification to each recipient's personal socket room
  for (let i = 0; i < recipientIds.length; i++) {
    const userId = recipientIds[i];
    const notif = createdNotifications[i];
    if (notif) {
      socketEmitter.emitToRoom(getPlatformUserRoom(userId), NOTIFICATION_NEW, notif);
    }
  }

  return createdNotifications[0] || null;
}

/**
 * Event F: Agent sends a public reply to client.
 * (STRICT RULE: If isInternal === true, client is NEVER notified).
 */
async function notifyAgentReplied({ ticket, isInternal = false, preview, dbClient = null }) {
  if (isInternal) {
    // Internal notes are strictly staff-only -> zero client notifications
    return null;
  }
  if (!ticket.requester_tenant_user_id || !ticket.tenant_id) {
    return null;
  }

  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'tenant_user',
    recipient_id: ticket.requester_tenant_user_id,
    tenant_id: ticket.tenant_id,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_AGENT_REPLIED',
    title: 'Support replied to your ticket',
    message: `Support replied to your ticket ${ticket.ticket_number}.`,
    metadata: { preview: preview ? preview.slice(0, 100) : null },
  });

  const targetRoom = getTenantUserRoom(ticket.tenant_id, ticket.requester_tenant_user_id);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * Event G: Agent marks ticket as Waiting for Client (PENDING_CLIENT).
 */
async function notifyWaitingForClient({ ticket, preview, dbClient = null }) {
  if (!ticket.requester_tenant_user_id || !ticket.tenant_id) {
    return null;
  }

  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'tenant_user',
    recipient_id: ticket.requester_tenant_user_id,
    tenant_id: ticket.tenant_id,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_WAITING_FOR_CLIENT',
    title: 'Action required on your ticket',
    message: `Support is waiting for information from you on ${ticket.ticket_number}.`,
    metadata: { preview: preview ? preview.slice(0, 100) : null },
  });

  const targetRoom = getTenantUserRoom(ticket.tenant_id, ticket.requester_tenant_user_id);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * Event H: Agent resolves ticket (RESOLVED).
 */
async function notifyTicketResolved({ ticket, resolutionSummary, dbClient = null }) {
  if (!ticket.requester_tenant_user_id || !ticket.tenant_id) {
    return null;
  }

  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'tenant_user',
    recipient_id: ticket.requester_tenant_user_id,
    tenant_id: ticket.tenant_id,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_RESOLVED',
    title: 'Ticket resolved',
    message: `Your ticket ${ticket.ticket_number} has been resolved.`,
    metadata: { resolution_summary: resolutionSummary ? resolutionSummary.slice(0, 150) : null },
  });

  const targetRoom = getTenantUserRoom(ticket.tenant_id, ticket.requester_tenant_user_id);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * Event I: Client reopens resolved ticket.
 */
async function notifyTicketReopened({ ticket, clientName, reopenReason, dbClient = null }) {
  if (!ticket.assigned_to) return null;
  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'platform_user',
    recipient_id: ticket.assigned_to,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_REOPENED',
    title: 'Ticket reopened by client',
    message: `${ticket.ticket_number} was reopened by the client.`,
    metadata: { reopen_reason: reopenReason ? reopenReason.slice(0, 150) : null },
  });

  const targetRoom = getPlatformUserRoom(ticket.assigned_to);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

/**
 * Event J: Client accepts & closes ticket (CLOSED).
 */
async function notifyTicketClosed({ ticket, clientName, dbClient = null }) {
  if (!ticket.assigned_to) return null;
  const db = dbClient || masterDb;

  const notification = await notificationsRepository.createNotification(db, {
    recipient_type: 'platform_user',
    recipient_id: ticket.assigned_to,
    tenant_id: null,
    ticket_id: ticket.ticket_id,
    ticket_number: ticket.ticket_number,
    notification_type: 'TICKET_CLOSED',
    title: 'Ticket closed by client',
    message: `${ticket.ticket_number} was closed by the client.`,
    metadata: {},
  });

  const targetRoom = getPlatformUserRoom(ticket.assigned_to);
  socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);

  return notification;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. USER REST API OPERATIONS
// ─────────────────────────────────────────────────────────────────────────────

async function listUserNotifications(auth, query = {}) {
  const { recipientType, recipientId, tenantId } = resolveAuthRecipient(auth);
  const limit = Math.min(Number(query.limit) || 20, 100);
  const offset = Number(query.offset) || 0;
  const unreadOnly = query.unread === 'true' || query.unread === true;
  const moduleFilter = query.module || undefined;

  return notificationsRepository.findUserNotifications(recipientType, recipientId, tenantId, {
    limit,
    offset,
    unread_only: unreadOnly,
    module: moduleFilter,
  });
}

/**
 * Generic notification creator for any CRM module (Calling, SMS, WhatsApp, Tasks, etc.).
 * Persists to platform_notifications and immediately emits via Socket.IO to the recipient's room.
 */
async function createGenericNotification(payload, { dbClient = null } = {}) {
  const db = dbClient || masterDb;
  const notification = await notificationsRepository.createNotification(db, payload);

  if (notification) {
    if (notification.recipient_type === 'platform_user') {
      const targetRoom = getPlatformUserRoom(notification.recipient_id);
      socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);
    } else if (notification.tenant_id && notification.recipient_id) {
      const targetRoom = getTenantUserRoom(notification.tenant_id, notification.recipient_id);
      socketEmitter.emitToRoom(targetRoom, NOTIFICATION_NEW, notification);
    }
  }

  return notification;
}

/**
 * Generic batch notification creator for multiple recipients.
 */
async function createBatchGenericNotifications(items, { dbClient = null } = {}) {
  if (!items || items.length === 0) return [];
  const db = dbClient || masterDb;
  const created = await notificationsRepository.createBatchNotifications(db, items);
  for (const notif of created) {
    if (notif.recipient_type === 'platform_user') {
      socketEmitter.emitToRoom(getPlatformUserRoom(notif.recipient_id), NOTIFICATION_NEW, notif);
    } else if (notif.tenant_id && notif.recipient_id) {
      socketEmitter.emitToRoom(getTenantUserRoom(notif.tenant_id, notif.recipient_id), NOTIFICATION_NEW, notif);
    }
  }
  return created;
}

async function getUnreadCount(auth) {
  const { recipientType, recipientId, tenantId } = resolveAuthRecipient(auth);
  const count = await notificationsRepository.countUnreadNotifications(recipientType, recipientId, tenantId);
  return { unreadCount: count };
}

async function markNotificationAsRead(auth, notificationId) {
  const { recipientType, recipientId, tenantId } = resolveAuthRecipient(auth);
  const updated = await notificationsRepository.markAsRead(
    recipientType,
    recipientId,
    tenantId,
    notificationId
  );

  if (updated) {
    const userRoom = recipientType === 'platform_user'
      ? getPlatformUserRoom(recipientId)
      : getTenantUserRoom(tenantId, recipientId);

    socketEmitter.emitToRoom(userRoom, NOTIFICATION_READ, { notificationId });
  }

  return updated;
}

async function markAllNotificationsAsRead(auth) {
  const { recipientType, recipientId, tenantId } = resolveAuthRecipient(auth);
  const count = await notificationsRepository.markAllAsRead(recipientType, recipientId, tenantId);

  const userRoom = recipientType === 'platform_user'
    ? getPlatformUserRoom(recipientId)
    : getTenantUserRoom(tenantId, recipientId);

  socketEmitter.emitToRoom(userRoom, NOTIFICATION_READ_ALL, { count });

  return { markedCount: count };
}

module.exports = {
  notifyTicketAssigned,
  notifyTicketNeedsReview,
  notifyTicketEscalatedToSuperAdmin,
  notifyTicketClassifiedAndAssigned,
  notifyClientReplied,
  notifyAgentReplied,
  notifyWaitingForClient,
  notifyTicketResolved,
  notifyTicketReopened,
  notifyTicketClosed,
  notifySlaFirstResponseEscalatedToManager,
  notifySlaSuperAdminEscalation,
  listUserNotifications,
  getUnreadCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  createGenericNotification,
  createBatchGenericNotifications,
};
