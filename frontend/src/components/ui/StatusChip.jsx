import React from 'react';

/**
 * One status → tone map for the Super Admin area (replaces per-page maps).
 * Tones: ok, warn, bad, info, accent, muted.
 */
const TONES = {
  ok: ['active', 'resolved', 'closed', 'completed', 'done', 'paid', 'success', 'approved', 'enabled', 'online', 'connected', 'won', 'converted', 'healthy', 'met', 'answered', 'delivered', 'sent'],
  warn: ['pending', 'in_progress', 'in progress', 'waiting', 'on_hold', 'on hold', 'trial', 'review', 'awaiting', 'scheduled', 'medium', 'due', 'queued', 'processing', 'draft', 'warning', 'at_risk', 'at risk'],
  bad: ['inactive', 'suspended', 'failed', 'rejected', 'cancelled', 'canceled', 'expired', 'overdue', 'breached', 'critical', 'urgent', 'high', 'lost', 'error', 'disabled', 'blocked', 'missed', 'deleted', 'offline'],
  info: ['open', 'new', 'assigned', 'reopened', 'info', 'low', 'upcoming'],
};

export function toneFor(status) {
  const key = String(status || '').trim().toLowerCase();
  if (!key) return 'muted';
  const found = Object.entries(TONES).find(([, list]) => list.includes(key) || list.includes(key.replace(/[-\s]+/g, '_')));
  return found ? found[0] : 'muted';
}

export function prettyStatus(status) {
  const text = String(status || '').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return text ? text.replace(/\b\w/g, (c) => c.toUpperCase()) : '—';
}

export function StatusChip({ status, tone, label, dot = true, className = '' }) {
  const resolved = tone || toneFor(status);
  return (
    <span className={`ui-chip ui-chip--${resolved} ${className}`}>
      {dot && <span className="ui-chip-dot" aria-hidden="true" />}
      {label ?? prettyStatus(status)}
    </span>
  );
}

export default StatusChip;
