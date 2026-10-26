/**
 * backend/src/modules/email/ticketEmails.js
 *
 * One producer per ticket email event. Every function:
 *   - takes the ticket operation's open transaction `client` (call BEFORE COMMIT),
 *   - uses a stable eventId (activity id, message id, SLA deadline or txid),
 *   - is wrapped by enqueueSafely, so it can never break the ticket operation.
 *
 * Internal notes are excluded by design: agentReplied() refuses isInternal.
 * In-app notifications (notifications.service.js) are unchanged and separate.
 */

const {
  ticketSnapshot,
  enqueueEmail,
  enqueueSafely,
  platformRecipients,
  superAdminRecipients,
  unassignedReplyRecipients,
  requesterRecipient,
  resolveClientPortalUrl,
  platformTicketsUrl,
} = require('./email.service');

const PREVIEW_LIMIT = 300;
const preview = (text) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > PREVIEW_LIMIT ? `${clean.slice(0, PREVIEW_LIMIT - 1)}…` : clean;
};
const subjectFor = (ticket, text) => `[${ticket.ticket_number}] ${text}`;

const ESCALATION_REASON_LABELS = {
  ALL_AGENTS_AT_MAX_WORKLOAD: 'All agents are at capacity',
  NO_ON_DUTY_MEMBER: 'No agents are on duty',
  NO_ELIGIBLE_MEMBER: 'No eligible agents in the department',
  ASSIGNEE_OFF_SHIFT_NO_COVERAGE: 'The assignee went off shift and nobody in the department is on duty',
};

const SLA_SUPER_ADMIN_REASONS = {
  SLA_MANAGER_GRACE_EXPIRED: {
    title: 'SLA escalation: manager grace expired',
    body: 'The reporting manager grace period expired without a response. The ticket is now in the Super Admin Concern Queue.',
  },
  SLA_RESOLUTION_BREACHED: {
    title: 'SLA escalation: resolution breached',
    body: 'The ticket breached its Resolution SLA and is now in the Super Admin Concern Queue.',
  },
  SLA_FIRST_RESPONSE_BREACHED_NO_ON_DUTY_MANAGER: {
    title: 'SLA escalation: no manager on duty',
    body: 'The ticket breached its First Response SLA and no reporting manager or department supervisor is currently on shift.',
  },
  SLA_FIRST_RESPONSE_BREACHED_NO_MANAGER: {
    title: 'SLA escalation: no reporting manager',
    body: 'The ticket breached its First Response SLA and the assignee has no active reporting manager.',
  },
};

// ── Client-facing ─────────────────────────────────────────────────────────

/** New (client) ticket received — confirmation to the requester. */
function ticketReceived(client, { ticket, activityId }) {
  return enqueueSafely(client, 'ticketReceived', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_RECEIVED',
      eventId: activityId,
      ticket,
      recipients: requesterRecipient(ticket),
      template: 'ticket_received',
      subject: subjectFor(ticket, 'We have received your ticket'),
      payload: { ticket: ticketSnapshot(ticket), portal_url: await resolveClientPortalUrl(client, ticket.tenant_id) },
    })
  );
}

/** Public agent reply. Internal notes NEVER produce an email. */
function agentReplied(client, { ticket, messageId, message, isInternal }) {
  if (isInternal) return Promise.resolve([]);
  return enqueueSafely(client, 'agentReplied', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_AGENT_REPLIED',
      eventId: messageId,
      ticket,
      recipients: requesterRecipient(ticket),
      template: 'agent_replied',
      subject: subjectFor(ticket, 'Support replied to your ticket'),
      payload: {
        ticket: ticketSnapshot(ticket),
        preview: preview(message),
        portal_url: await resolveClientPortalUrl(client, ticket.tenant_id),
      },
    })
  );
}

function waitingForClient(client, { ticket, eventId, message }) {
  return enqueueSafely(client, 'waitingForClient', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_WAITING_FOR_CLIENT',
      eventId,
      ticket,
      recipients: requesterRecipient(ticket),
      template: 'waiting_for_client',
      subject: subjectFor(ticket, 'Action required on your ticket'),
      payload: {
        ticket: ticketSnapshot(ticket),
        preview: preview(message),
        portal_url: await resolveClientPortalUrl(client, ticket.tenant_id),
      },
    })
  );
}

function ticketResolved(client, { ticket, eventId, resolutionSummary }) {
  return enqueueSafely(client, 'ticketResolved', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_RESOLVED',
      eventId,
      ticket,
      recipients: requesterRecipient(ticket),
      template: 'ticket_resolved',
      subject: subjectFor(ticket, 'Your ticket has been resolved'),
      payload: {
        ticket: ticketSnapshot(ticket),
        resolution_summary: preview(resolutionSummary),
        portal_url: await resolveClientPortalUrl(client, ticket.tenant_id),
      },
    })
  );
}

// ── Staff-facing ──────────────────────────────────────────────────────────

function ticketNeedsReview(client, { ticket, activityId }) {
  return enqueueSafely(client, 'ticketNeedsReview', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_NEEDS_REVIEW',
      eventId: activityId,
      ticket,
      recipients: await superAdminRecipients(client),
      template: 'ticket_needs_review',
      subject: subjectFor(ticket, 'New ticket needs classification'),
      payload: { ticket: ticketSnapshot(ticket), app_url: platformTicketsUrl() },
    })
  );
}

function ticketAssigned(client, { ticket, assigneeId, isReassignment = false, activityId }) {
  return enqueueSafely(client, 'ticketAssigned', async () =>
    enqueueEmail(client, {
      eventType: isReassignment ? 'TICKET_REASSIGNED' : 'TICKET_ASSIGNED',
      eventId: activityId,
      ticket,
      recipients: await platformRecipients(client, [assigneeId]),
      template: 'ticket_assigned',
      subject: subjectFor(ticket, isReassignment ? 'Ticket reassigned to you' : 'New ticket assigned to you'),
      payload: { ticket: ticketSnapshot(ticket), is_reassignment: isReassignment, app_url: platformTicketsUrl() },
    })
  );
}

function ticketEscalated(client, { ticket, reason, activityId }) {
  return enqueueSafely(client, 'ticketEscalated', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_ESCALATED_TO_SUPER_ADMIN',
      eventId: activityId,
      ticket,
      recipients: await superAdminRecipients(client),
      template: 'ticket_escalated',
      subject: subjectFor(ticket, 'Ticket escalated to Concern Queue'),
      payload: {
        ticket: ticketSnapshot(ticket),
        reason,
        reason_label: ESCALATION_REASON_LABELS[reason] || reason,
        app_url: platformTicketsUrl(),
      },
    })
  );
}

/** SLA first-response breach → reporting manager. Keyed by the breached deadline. */
function slaManagerEscalation(client, { ticket, manager, assignedUserName, graceMinutes }) {
  return enqueueSafely(client, 'slaManagerEscalation', async () =>
    enqueueEmail(client, {
      eventType: 'SLA_MANAGER_ESCALATION',
      eventId: `${ticket.ticket_id}:${new Date(ticket.first_response_due_at).toISOString()}`,
      ticket,
      recipients: await platformRecipients(client, [manager.platform_user_id]),
      template: 'sla_manager_escalation',
      subject: subjectFor(ticket, 'SLA breach: action required'),
      payload: {
        ticket: ticketSnapshot(ticket),
        assigned_user_name: assignedUserName || null,
        grace_minutes: graceMinutes,
        app_url: platformTicketsUrl(),
      },
    })
  );
}

/**
 * SLA escalation to Super Admins (and the manager on a resolution breach).
 * Keyed by reason + the deadline that was breached, so cron re-runs are no-ops.
 */
function slaSuperAdminEscalation(client, { ticket, reason, deadline, assignedUserName, managerUserId, managerUserName }) {
  return enqueueSafely(client, 'slaSuperAdminEscalation', async () => {
    const info = SLA_SUPER_ADMIN_REASONS[reason] || { title: 'Ticket escalated to Concern Queue', body: reason };
    const eventId = `${ticket.ticket_id}:${reason}:${deadline ? new Date(deadline).toISOString() : 'none'}`;
    const payload = {
      ticket: ticketSnapshot(ticket),
      reason,
      reason_title: info.title,
      reason_body: info.body,
      assigned_user_name: assignedUserName || null,
      manager_name: managerUserName || null,
      app_url: platformTicketsUrl(),
    };
    const superAdmins = await superAdminRecipients(client);
    const ids = await enqueueEmail(client, {
      eventType: 'SLA_SUPER_ADMIN_ESCALATION',
      eventId,
      ticket,
      recipients: superAdmins,
      template: 'sla_super_admin_escalation',
      subject: subjectFor(ticket, info.title),
      payload,
    });
    // Keep the manager informed of a resolution breach (unless already emailed as Super Admin).
    if (reason === 'SLA_RESOLUTION_BREACHED' && managerUserId && !superAdmins.some((r) => r.id === managerUserId)) {
      ids.push(...await enqueueEmail(client, {
        eventType: 'SLA_RESOLUTION_BREACHED_MANAGER',
        eventId,
        ticket,
        recipients: await platformRecipients(client, [managerUserId]),
        template: 'sla_super_admin_escalation',
        subject: subjectFor(ticket, 'SLA resolution breached'),
        payload,
      }));
    }
    return ids;
  });
}

/**
 * Client reply → assigned agent; when unassigned, designated department
 * recipients, falling back to active Super Admins (not the whole department).
 */
function clientReplied(client, { ticket, messageId, clientName, message }) {
  return enqueueSafely(client, 'clientReplied', async () => {
    let recipients = ticket.assigned_to ? await platformRecipients(client, [ticket.assigned_to]) : [];
    if (!recipients.length) recipients = await unassignedReplyRecipients(client, ticket.department_id);
    return enqueueEmail(client, {
      eventType: 'TICKET_CLIENT_REPLIED',
      eventId: messageId,
      ticket,
      recipients,
      template: 'client_replied',
      subject: subjectFor(ticket, 'New client reply'),
      payload: {
        ticket: ticketSnapshot(ticket),
        client_name: clientName || null,
        preview: preview(message),
        assigned: Boolean(ticket.assigned_to),
        app_url: platformTicketsUrl(),
      },
    });
  });
}

/** Shift handover: ticket moved to an on-duty agent because the assignee went off shift. */
function ticketHandover(client, { ticket, toUserId, fromUserName, activityId }) {
  return enqueueSafely(client, 'ticketHandover', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_HANDOVER',
      eventId: activityId,
      ticket,
      recipients: await platformRecipients(client, [toUserId]),
      template: 'ticket_handover',
      subject: subjectFor(ticket, 'Ticket handed over to you (shift change)'),
      payload: { ticket: ticketSnapshot(ticket), from_user_name: fromUserName || null, app_url: platformTicketsUrl() },
    })
  );
}

function ticketReopened(client, { ticket, activityId, clientName, reason }) {
  if (!ticket.assigned_to) return Promise.resolve([]);
  return enqueueSafely(client, 'ticketReopened', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_REOPENED',
      eventId: activityId,
      ticket,
      recipients: await platformRecipients(client, [ticket.assigned_to]),
      template: 'ticket_reopened',
      subject: subjectFor(ticket, 'Ticket reopened by client'),
      payload: { ticket: ticketSnapshot(ticket), client_name: clientName || null, reason: preview(reason), app_url: platformTicketsUrl() },
    })
  );
}

function ticketClosed(client, { ticket, activityId, clientName }) {
  if (!ticket.assigned_to) return Promise.resolve([]);
  return enqueueSafely(client, 'ticketClosed', async () =>
    enqueueEmail(client, {
      eventType: 'TICKET_CLOSED',
      eventId: activityId,
      ticket,
      recipients: await platformRecipients(client, [ticket.assigned_to]),
      template: 'ticket_closed',
      subject: subjectFor(ticket, 'Ticket closed by client'),
      payload: { ticket: ticketSnapshot(ticket), client_name: clientName || null, app_url: platformTicketsUrl() },
    })
  );
}

module.exports = {
  ticketReceived,
  agentReplied,
  waitingForClient,
  ticketResolved,
  ticketNeedsReview,
  ticketAssigned,
  ticketEscalated,
  slaManagerEscalation,
  slaSuperAdminEscalation,
  clientReplied,
  ticketReopened,
  ticketHandover,
  ticketClosed,
};
