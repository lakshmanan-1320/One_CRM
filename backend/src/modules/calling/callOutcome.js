/**
 * backend/src/modules/calling/callOutcome.js
 *
 * How a phone call ended, in words people understand. Turns TCN's call result
 * text / numbers and the phone network's SIP codes into one of our call statuses
 * plus a short reason, and lists who can end a call.
 */

/** Statuses a call can finish in. Once set, the softphone can't change them. */
const TERMINAL_STATUSES = new Set([
  'completed', 'no_answer', 'busy', 'failed', 'blocked', 'canceled', 'dropped', 'missed', 'rejected', 'unknown',
]);

/** Statuses that count as "not connected" on Activities -> Calls. */
const NOT_CONNECTED_STATUSES = ['missed', 'no_answer', 'no-answer', 'busy', 'canceled', 'rejected', 'failed', 'blocked', 'dropped'];

const ENDED_BY = ['agent', 'customer', 'system'];

/** Status filter choices on Activities -> Calls (labels live in the frontend). */
const CALL_STATUS_FILTERS = [
  'completed', 'answered', 'ringing', 'no_answer', 'busy', 'missed', 'rejected', 'canceled', 'failed', 'blocked', 'dropped', 'unknown',
];

/** Reason code -> text shown on the call log. */
const REASONS = {
  agent_hangup: 'You ended the call',
  customer_hangup: 'Customer hung up',
  agent_canceled: 'You hung up before it was answered',
  no_answer: 'Rang with no answer',
  busy: "Customer's line was busy",
  declined_by_customer: 'Customer declined the call',
  invalid_number: 'Invalid number',
  unreachable: 'Number not reachable',
  network_error: 'Network error',
  connection_lost: 'Your connection was lost during the call',
  agent_declined: 'You declined the call',
  agent_busy: 'You were on another call',
  not_picked: 'Not picked up',
  caller_hung_up: 'Caller hung up while ringing',
  app_closed: "The app was closed during the call. Waiting for the phone service's result",
  provider_failed: 'The phone service could not connect the call',
  call_completed: 'Call completed',
};

const REASON_CODES = Object.keys(REASONS);

const reasonText = (code) => REASONS[code] || null;

/** The reason to use when the softphone didn't say why. */
function defaultReason(status, endedBy) {
  switch (status) {
    case 'completed': return endedBy === 'agent' ? 'agent_hangup' : 'customer_hangup';
    case 'canceled': return 'agent_canceled';
    case 'no_answer': return 'no_answer';
    case 'busy': return 'busy';
    case 'dropped': return 'connection_lost';
    case 'rejected': return 'agent_declined';
    case 'missed': return 'not_picked';
    case 'failed': return 'provider_failed';
    default: return null;
  }
}

/** Who ended it, when the softphone didn't say. */
function defaultEndedBy(status) {
  if (status === 'canceled' || status === 'rejected') return 'agent';
  if (status === 'completed' || status === 'missed') return 'customer';
  return 'system';
}

/**
 * Phone network (SIP) code -> what happened. Standard SIP meanings; TCN has not
 * confirmed which codes it reports, so unknown codes return null and the raw
 * number is still saved on the call.
 */
function fromSipCode(code) {
  const sip = Number(code);
  if (!Number.isFinite(sip) || sip < 300) return null;
  if (sip === 486 || sip === 600) return { status: 'busy', reason: 'busy' };
  if (sip === 603) return { status: 'no_answer', reason: 'declined_by_customer' };
  if (sip === 408 || sip === 480) return { status: 'no_answer', reason: sip === 480 ? 'unreachable' : 'no_answer' };
  if ([404, 410, 484, 604].includes(sip)) return { status: 'failed', reason: 'invalid_number' };
  if (sip === 487) return { status: 'canceled', reason: 'agent_canceled' };
  if (sip >= 500) return { status: 'failed', reason: 'network_error' };
  return { status: 'failed', reason: 'provider_failed' };
}

/** TCN's numeric result codes. Only 2100 is confirmed so far. */
const RESULT_CODES = { 2100: 'answered linkcall' };

/**
 * TCN's call result ("Answered Linkcall", "Busy", 2100 ...) -> status + reason.
 * Unknown results count as missed (inbound) / no answer, as TCN's guide advises.
 */
function fromProviderResult(raw, talkSeconds, { inbound = false } = {}) {
  const text = String(raw ?? '');
  const result = (/^\d+$/.test(text) ? RESULT_CODES[text] || text : text).toLowerCase();
  const notConnected = inbound ? { status: 'missed', reason: 'not_picked' } : { status: 'no_answer', reason: 'no_answer' };

  if (/no.?answer|missed|timeout|unanswered|abandon/.test(result)) return notConnected;
  if (/busy/.test(result)) return { status: 'busy', reason: 'busy' };
  if (/reject|declin/.test(result)) return inbound ? { status: 'rejected', reason: 'agent_declined' } : { status: 'no_answer', reason: 'declined_by_customer' };
  if (/cancel/.test(result)) return { status: 'canceled', reason: 'agent_canceled' };
  if (/invalid|disconnected number|not in service/.test(result)) return { status: 'failed', reason: 'invalid_number' };
  if (/dnc|do not call|scrub|compliance/.test(result)) return { status: 'blocked', reason: null };
  if (/fail|error|unreachable/.test(result)) return { status: 'failed', reason: 'provider_failed' };
  if (result.includes('answer')) return talkSeconds > 0 ? { status: 'completed', reason: null } : { status: 'answered', reason: null };
  return notConnected;
}

module.exports = {
  TERMINAL_STATUSES,
  NOT_CONNECTED_STATUSES,
  ENDED_BY,
  CALL_STATUS_FILTERS,
  REASON_CODES,
  reasonText,
  defaultReason,
  defaultEndedBy,
  fromSipCode,
  fromProviderResult,
};
