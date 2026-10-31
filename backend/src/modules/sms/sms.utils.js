/**
 * src/modules/sms/sms.utils.js
 *
 * Pure helpers shared by the SMS services: phone formatting and template
 * variables. No I/O, so they are unit-tested directly.
 */

/** Communication -> SMS entry in the tenant navigation catalog (per-user access). */
const SMS_MENU_KEY = 'communication';
const SMS_SUBMENU_KEY = 'sms';

/** Values a template variable can be filled from. `''` = typed by the sender. */
const VARIABLE_SOURCES = [
  { value: 'lead.name', label: "Lead's name" },
  { value: 'lead.phone', label: "Lead's phone" },
  { value: 'lead.email', label: "Lead's email" },
  { value: 'lead.status', label: "Lead's status" },
  { value: 'lead.source', label: "Lead's source" },
  { value: 'user.name', label: "Sender's name" },
  { value: 'company.name', label: 'Company name' },
  { value: '', label: 'Typed by the sender' },
];

/**
 * Converts a typed number to the international digits-only form providers
 * expect (e.g. "+91 98765-43210" or "09876543210" -> "919876543210").
 * @returns {string|null} null when it cannot be a valid mobile number
 */
function normalizeMobile(input, defaultCountryCode = '91') {
  const raw = String(input || '').trim();
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  const country = String(defaultCountryCode || '').replace(/\D/g, '');

  if (raw.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (country && digits.length === 11 && digits.startsWith('0')) {
    digits = country + digits.slice(1);
  } else if (country && digits.length === 10) {
    digits = country + digits;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

function humanizeKey(key) {
  const match = /^var(\d+)$/i.exec(key);
  if (match) return `Value ${match[1]}`;
  return String(key).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function guessSource(key) {
  const k = String(key).toLowerCase();
  if (k === 'fn' || k === 'f0') return 'lead.name';
  if (k === 'sn') return '';
  if (k === 'f1') return 'company.name';
  if (/company|org|brand|business/.test(k)) return 'company.name';
  if (/agent|sender|executive|staff|user/.test(k)) return 'user.name';
  if (/phone|mobile/.test(k)) return 'lead.phone';
  if (/email|mail/.test(k)) return 'lead.email';
  if (/name/.test(k)) return 'lead.name';
  return '';
}

/** Default variable settings for keys found in a new template. */
function defaultVariables(keys) {
  return keys.map((key) => ({ key, label: humanizeKey(key), mapTo: guessSource(key) }));
}

/** Pre-filled values for a template from the lead / sender / company context. */
function resolveVariables(variables, context) {
  const lookup = {
    'lead.name': context.lead?.name,
    'lead.phone': context.lead?.phone,
    'lead.email': context.lead?.email,
    'lead.status': context.lead?.status,
    'lead.source': context.lead?.source,
    'user.name': context.userName,
    'company.name': context.companyName,
  };
  return Object.fromEntries((variables || []).map((v) => [v.key, v.mapTo ? String(lookup[v.mapTo] ?? '') : '']));
}

/** Template text with ##key## and {key} placeholders replaced. */
function renderTemplate(body, values) {
  let str = String(body || '');
  // Standard CRM ##key## format
  str = str.replace(/##\s*([A-Za-z0-9_]+)\s*##/g, (_, key) => String(values?.[key] ?? ''));
  // Bracket formats: {#var#}, {var}, and BulkSMS positional {F0######}, {fn######}
  str = str.replace(/\{(?:#?\s*([A-Za-z0-9_]+)\s*#?|(F\d+|fn|sn)#*)\}/gi, (match, k1, k2) => {
    const key = k1 || k2;
    return values?.[key] !== undefined ? String(values[key]) : match;
  });
  return str;
}

/** Variables appear as ##name##, {#var#}, {var}, or BulkSMS {F0###}, {fn###}. */
function extractVariables(body) {
  const keys = new Set();
  const text = String(body || '');
  for (const match of text.matchAll(/##\s*([A-Za-z0-9_]+)\s*##/g)) keys.add(match[1]);
  for (const match of text.matchAll(/\{#?\s*([A-Za-z0-9_]+)\s*#?\}/g)) keys.add(match[1]);
  for (const match of text.matchAll(/\{(F\d+|fn|sn)#*\}/gi)) keys.add(match[1]);
  return [...keys];
}

module.exports = {
  SMS_MENU_KEY,
  SMS_SUBMENU_KEY,
  VARIABLE_SOURCES,
  normalizeMobile,
  humanizeKey,
  guessSource,
  extractVariables,
  defaultVariables,
  resolveVariables,
  renderTemplate,
};
