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

export default TicketStatusBadge;
