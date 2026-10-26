/**
 * frontend/src/pages/platform/tickets/components/TicketStatusBadge.jsx
 *
 * Reusable pill badges for Ticket Status and Priority.
 */

import React from 'react';

export const STATUS_BADGES = {
  OPEN: { label: 'Open', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  IN_PROGRESS: { label: 'In Progress', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  PENDING_CLIENT: { label: 'Waiting for Client', color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
  RESOLVED: { label: 'Resolved', color: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0' },
  CLOSED: { label: 'Closed', color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1' },
};

export const PRIORITY_BADGES = {
  low: { label: 'Low', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  medium: { label: 'Medium', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  high: { label: 'High', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' },
  urgent: { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
};

export function TicketStatusBadge({ status, style = {} }) {
  const badge = STATUS_BADGES[status] || STATUS_BADGES.OPEN;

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
  const normalized = (priority || 'medium').toLowerCase();
  const badge = PRIORITY_BADGES[normalized] || PRIORITY_BADGES.medium;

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

export function TicketSlaBadge({ ticket, style = {} }) {
  if (!ticket) return null;

  let label = 'On Track';
  let color = '#15803d';
  let bg = '#f0fdf4';
  let border = '#bbf7d0';
  let dotColor = '#22c55e';

  const isDone = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED';

  // Breaches take priority: a resolved ticket that missed a deadline is not "Fulfilled".
  if (ticket.resolution_sla_status === 'BREACHED') {
    label = 'Resolution Breached';
    color = '#dc2626';
    bg = '#fef2f2';
    border = '#fecaca';
    dotColor = '#ef4444';
  } else if (ticket.first_response_sla_status === 'BREACHED') {
    label = 'Response Breached';
    color = '#dc2626';
    bg = '#fef2f2';
    border = '#fecaca';
    dotColor = '#ef4444';
  } else if (isDone) {
    label = 'Fulfilled';
    color = '#15803d';
    bg = '#f0fdf4';
    border = '#bbf7d0';
    dotColor = '#22c55e';
  } else if (ticket.escalation_level === 2) {
    label = 'Concern Queue';
    color = '#b91c1c';
    bg = '#fef2f2';
    border = '#fecaca';
    dotColor = '#ef4444';
  } else if (ticket.escalation_level === 1) {
    label = ticket.escalated_to_manager_name
      ? `Escalated: ${ticket.escalated_to_manager_name}`
      : 'Escalated to Manager';
    color = '#c2410c';
    bg = '#fff7ed';
    border = '#fed7aa';
    dotColor = '#f97316';
  } else if (ticket.status === 'PENDING_CLIENT' || ticket.first_response_sla_status === 'PAUSED' || ticket.resolution_sla_status === 'PAUSED') {
    label = 'Paused (Client)';
    color = '#6b21a8';
    bg = '#f3e8ff';
    border = '#e9d5ff';
    dotColor = '#a855f7';
  } else if (ticket.first_response_sla_status === 'AT_RISK' || ticket.resolution_sla_status === 'AT_RISK') {
    label = 'SLA At Risk';
    color = '#b45309';
    bg = '#fffbeb';
    border = '#fef3c7';
    dotColor = '#f59e0b';
  }

  return (
    <span
      id={`badge-sla-${ticket.ticket_id}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '3px 8px',
        borderRadius: '999px',
        fontSize: '11px',
        fontWeight: '700',
        color,
        background: bg,
        border: `1px solid ${border}`,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
      <span>{label}</span>
    </span>
  );
}

export default TicketStatusBadge;
