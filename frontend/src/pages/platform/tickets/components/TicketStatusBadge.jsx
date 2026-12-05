/**
 * frontend/src/pages/platform/tickets/components/TicketStatusBadge.jsx
 *
 * Reusable pill badges for Ticket Status, Priority and SLA state.
 */

import React from 'react';

export const STATUS_BADGES = {
  OPEN: { label: 'Open', tone: 'info', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  IN_PROGRESS: { label: 'In Progress', tone: 'warn', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  PENDING_CLIENT: { label: 'Waiting for Client', tone: 'violet', color: 'var(--pa-violet, #7c3aed)', bg: 'var(--pa-violet-bg, #f5f3ff)', border: 'var(--pa-violet-line, #ddd6fe)' },
  RESOLVED: { label: 'Resolved', tone: 'ok', color: 'var(--pa-ok, #16a34a)', bg: 'var(--pa-ok-bg, #f0fdf4)', border: 'var(--pa-ok-line, #bbf7d0)' },
  CLOSED: { label: 'Closed', tone: 'muted', color: 'var(--pa-text-3, #64748b)', bg: 'var(--pa-fill-2, #f1f5f9)', border: 'var(--pa-line-3, #cbd5e1)' },
};

export const PRIORITY_BADGES = {
  low: { label: 'Low', tone: 'info', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  medium: { label: 'Medium', tone: 'warn', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  high: { label: 'High', tone: 'accent', color: 'var(--pa-accent-fg, #ea580c)', bg: 'var(--pa-accent-tint, #fff7ed)', border: 'var(--pa-accent-line, #fed7aa)' },
  urgent: { label: 'Urgent', tone: 'bad', color: 'var(--pa-bad, #dc2626)', bg: 'var(--pa-bad-bg, #fef2f2)', border: 'var(--pa-bad-line, #fecaca)' },
};

/** Status badge entry, tolerant of lower-case status values. */
export function statusBadgeFor(status) {
  return STATUS_BADGES[String(status || '').toUpperCase()] || STATUS_BADGES.OPEN;
}

/** Priority badge entry; "critical" is treated as urgent. */
export function priorityBadgeFor(priority) {
  const key = String(priority || 'medium').toLowerCase();
  return PRIORITY_BADGES[key === 'critical' ? 'urgent' : key] || PRIORITY_BADGES.medium;
}

export function TicketStatusBadge({ status, style = {} }) {
  const badge = statusBadgeFor(status);

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: '700',
        color: badge.color,
        background: badge.bg,
        border: `1px solid ${badge.border}`,
        textTransform: 'uppercase',
        letterSpacing: '0.02em',
        ...style,
      }}
    >
      {badge.label}
    </span>
  );
}

export function TicketPriorityBadge({ priority, style = {} }) {
  const badge = priorityBadgeFor(priority);

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: '700',
        color: badge.color,
        background: badge.bg,
        border: `1px solid ${badge.border}`,
        textTransform: 'capitalize',
        letterSpacing: '0.02em',
        ...style,
      }}
    >
      {badge.label}
    </span>
  );
}

/** SLA state of a ticket as { label, tone }; breaches take priority. */
export function slaStateFor(ticket) {
  if (!ticket) return { label: 'On Track', tone: 'ok' };
  const status = String(ticket.status || '').toUpperCase();
  const isDone = status === 'RESOLVED' || status === 'CLOSED';

  // A resolved ticket that missed a deadline is not "Fulfilled".
  if (ticket.resolution_sla_status === 'BREACHED') return { label: 'Resolution Breached', tone: 'bad' };
  if (ticket.first_response_sla_status === 'BREACHED') return { label: 'Response Breached', tone: 'bad' };
  if (isDone) return { label: 'Fulfilled', tone: 'ok' };
  if (ticket.escalation_level === 2) return { label: 'Concern Queue', tone: 'bad' };
  if (ticket.escalation_level === 1) {
    return {
      label: ticket.escalated_to_manager_name ? `Escalated: ${ticket.escalated_to_manager_name}` : 'Escalated to Manager',
      tone: 'accent',
    };
  }
  if (status === 'PENDING_CLIENT' || ticket.first_response_sla_status === 'PAUSED' || ticket.resolution_sla_status === 'PAUSED') {
    return { label: 'Paused (Client)', tone: 'violet' };
  }
  if (ticket.first_response_sla_status === 'AT_RISK' || ticket.resolution_sla_status === 'AT_RISK') {
    return { label: 'SLA At Risk', tone: 'warn' };
  }
  return { label: 'On Track', tone: 'ok' };
}

export function TicketSlaBadge({ ticket, style = {} }) {
  if (!ticket) return null;
  const { label, tone } = slaStateFor(ticket);

  return (
    <span id={`badge-sla-${ticket.ticket_id}`} className={`ui-chip ui-chip--${tone}`} style={style}>
      <span className="ui-chip-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export default TicketStatusBadge;
