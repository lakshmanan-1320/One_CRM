/**
 * frontend/src/features/calling/callStatus.js
 *
 * Plain-language labels for how a phone call went, shared by the softphone and
 * Activities -> Calls. Statuses come from the server (calling/callOutcome.js).
 */

/** status -> { label, tone }. tone: green | blue | amber | red | gray */
export const CALL_STATUS = {
  initiated: { label: 'Calling', tone: 'blue' },
  ringing: { label: 'Ringing', tone: 'blue' },
  answered: { label: 'In progress', tone: 'blue' },
  completed: { label: 'Completed', tone: 'green' },
  no_answer: { label: 'No answer', tone: 'amber' },
  'no-answer': { label: 'No answer', tone: 'amber' },
  busy: { label: 'Busy', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
  blocked: { label: 'Blocked', tone: 'red' },
  canceled: { label: 'Canceled', tone: 'gray' },
  dropped: { label: 'Dropped', tone: 'red' },
  missed: { label: 'Missed', tone: 'red' },
  rejected: { label: 'Declined', tone: 'gray' },
  unknown: { label: 'Not confirmed', tone: 'gray' },
};

export const ENDED_BY_LABEL = {
  agent: 'Telecaller',
  customer: 'Customer',
  system: 'System',
};

/** Timeline step -> label. */
export const CALL_EVENT_LABEL = {
  dialing: 'Dialing',
  ringing: 'Ringing',
  answered: 'Answered',
  on_hold: 'Put on hold',
  resumed: 'Taken off hold',
  ended: 'Call ended',
  provider_result: 'Result from phone service',
  recording_saved: 'Recording saved',
  closed_by_system: 'Closed automatically',
  transfer_started: 'Transfer started',
  transfer_completed: 'Transfer completed',
  transfer_cancelled: 'Transfer cancelled',
  conference_started: '3-Way Conference started',
};

const titleCase = (value) => String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const callStatusLabel = (status) => CALL_STATUS[status]?.label || titleCase(status) || 'Unknown';
export const callStatusTone = (status) => CALL_STATUS[status]?.tone || 'gray';
export const callEventLabel = (type) => CALL_EVENT_LABEL[type] || titleCase(type);

/**
 * A call's transfer (from the call log) -> { text, tone, conferenced }, or null.
 * transfer: { to, type: 'agent'|'number', status: started|completed|cancelled|failed|ended, conferenced }
 */
export function transferSummary(transfer) {
  if (!transfer?.status) return null;
  const to = transfer.to || (transfer.type === 'number' ? 'a number' : 'a colleague');

  // 3-Way Conference states
  if (transfer.conferenced) {
    if (transfer.status === 'completed') {
      return { text: `3-Way Conference with ${to}`, tone: 'green', conferenced: true };
    }
    if (transfer.status === 'started') {
      return { text: `3-Way Conference with ${to}`, tone: 'blue', conferenced: true };
    }
    if (transfer.status === 'cancelled') {
      return { text: `Conference with ${to} cancelled`, tone: 'amber', conferenced: true };
    }
    return { text: `3-Way Conference with ${to}`, tone: 'green', conferenced: true };
  }

  // Standard Transfer states
  if (transfer.status === 'completed') return { text: `Transferred to ${to}`, tone: 'green', conferenced: false };
  switch (transfer.status) {
    case 'started': return { text: `Transferring to ${to}`, tone: 'blue', conferenced: false };
    case 'cancelled': return { text: `Transfer to ${to} cancelled`, tone: 'amber', conferenced: false };
    case 'failed': return { text: `Transfer to ${to} failed`, tone: 'red', conferenced: false };
    default: return { text: `Transfer to ${to} — call ended`, tone: 'amber', conferenced: false };
  }
}

/** 75 -> "1m 15s", 0 -> "0s", null -> "—" */
export function formatSeconds(total) {
  if (total === null || total === undefined || Number.isNaN(Number(total))) return '—';
  const seconds = Math.max(0, Math.round(Number(total)));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

// ── Auto dialer ──────────────────────────────────────────────────────────────

/** Campaign number status -> { label, tone } */
export const DIALER_CONTACT_STATUS = {
  queued: { label: 'Waiting to send', tone: 'gray' },
  sent: { label: 'Waiting for call', tone: 'blue' },
  connected: { label: 'Connected', tone: 'green' },
  no_answer: { label: 'No answer', tone: 'amber' },
  busy: { label: 'Busy', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
  invalid: { label: 'Invalid number', tone: 'red' },
  blocked: { label: 'Blocked', tone: 'red' },
  not_sent: { label: 'Not sent', tone: 'red' },
};

/** Numbers list filters (server groups related statuses). */
export const DIALER_CONTACT_FILTERS = [
  { value: '', label: 'All' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'connected', label: 'Connected' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'busy', label: 'Busy' },
  { value: 'failed', label: 'Failed' },
  { value: 'blocked', label: 'Blocked' },
];

export const DIALER_UPLOAD_STATUS = {
  draft: { label: 'Not finished', tone: 'gray' },
  queued: { label: 'Waiting to send', tone: 'blue' },
  sending: { label: 'Sending', tone: 'blue' },
  sent: { label: 'Sent', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
};

export const DIALER_CAMPAIGN_STATUS = {
  active: { label: 'Active', tone: 'green' },
  archived: { label: 'Closed', tone: 'gray' },
  failed: { label: 'Failed', tone: 'red' },
};
