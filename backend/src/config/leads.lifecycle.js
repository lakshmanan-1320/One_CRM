/**
 * src/config/leads.lifecycle.js
 *
 * Single source of truth for Lead statuses, allowed state transitions,
 * reason requirements, business types, and capture methods.
 */

const LEAD_STATUSES = [
  {
    code: 'new',
    label: 'New',
    color: 'blue',
    requiresReason: false,
    allowedTransitions: ['contacted', 'qualified', 'lost', 'disqualified', 'assigned']
  },
  {
    code: 'contacted',
    label: 'Contacted',
    color: 'amber',
    requiresReason: false,
    allowedTransitions: ['qualified', 'proposal', 'negotiation', 'lost', 'disqualified']
  },
  {
    code: 'qualified',
    label: 'Qualified',
    color: 'indigo',
    requiresReason: false,
    allowedTransitions: ['proposal', 'negotiation', 'won', 'lost', 'disqualified', 'converted']
  },
  {
    code: 'proposal',
    label: 'Proposal',
    color: 'purple',
    requiresReason: false,
    allowedTransitions: ['negotiation', 'won', 'lost', 'disqualified']
  },
  {
    code: 'negotiation',
    label: 'Negotiation',
    color: 'cyan',
    requiresReason: false,
    allowedTransitions: ['won', 'lost', 'disqualified', 'converted']
  },
  {
    code: 'won',
    label: 'Won',
    color: 'emerald',
    requiresReason: false,
    allowedTransitions: ['converted']
  },
  {
    code: 'lost',
    label: 'Lost',
    color: 'rose',
    requiresReason: true,
    reasonField: 'lostReason',
    allowedTransitions: ['new', 'contacted']
  },
  {
    code: 'disqualified',
    label: 'Disqualified',
    color: 'gray',
    requiresReason: true,
    reasonField: 'disqualificationReason',
    allowedTransitions: ['new']
  },
  {
    code: 'converted',
    label: 'Converted',
    color: 'emerald',
    isTerminal: true,
    requiresReason: false,
    allowedTransitions: []
  }
];

const LEGACY_LEAD_STATUSES = [
  { code: 'new', label: 'New', color: 'blue', allowedTransitions: ['contacted', 'qualified', 'lost', 'won'] },
  { code: 'contacted', label: 'Contacted', color: 'amber', allowedTransitions: ['qualified', 'lost', 'won'] },
  { code: 'qualified', label: 'Qualified', color: 'indigo', allowedTransitions: ['lost', 'won'] },
  { code: 'lost', label: 'Lost', color: 'rose', requiresReason: false, allowedTransitions: [] },
  { code: 'won', label: 'Won', color: 'emerald', requiresReason: false, allowedTransitions: [] }
];

const BUSINESS_TYPES = ['B2B', 'B2C'];
const CAPTURE_METHODS = ['manual', 'import', 'api', 'web_form'];

function getStatusDefinition(statusCode) {
  return LEAD_STATUSES.find((s) => s.code === statusCode) || null;
}

function isValidStatusTransition(fromStatus, toStatus) {
  if (fromStatus === toStatus) return true;
  if (fromStatus === 'converted') return false;
  const def = getStatusDefinition(fromStatus);
  if (!def) return true;
  return def.allowedTransitions.includes(toStatus);
}

module.exports = {
  LEAD_STATUSES,
  LEGACY_LEAD_STATUSES,
  BUSINESS_TYPES,
  CAPTURE_METHODS,
  getStatusDefinition,
  isValidStatusTransition
};
