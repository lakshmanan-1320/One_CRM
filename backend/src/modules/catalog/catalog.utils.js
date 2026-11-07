/**
 * backend/src/modules/catalog/catalog.utils.js
 *
 * Pure helpers for the dynamic catalogue: option lists, field definitions,
 * item codes. No database access, so they are easy to test.
 */

/** "Online" or { value, label, active } -> { value, label, active } */
function toOption(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object') {
    const text = String(raw).trim();
    return text ? { value: text, label: text, active: true } : null;
  }
  const label = String(raw.label ?? raw.value ?? '').trim();
  const value = raw.value !== undefined && raw.value !== null && String(raw.value).trim() !== ''
    ? raw.value
    : label;
  if (!label && (value === '' || value === null || value === undefined)) return null;
  return { value, label: label || String(value), active: raw.active !== false };
}

/** Normalises a list of options and drops duplicates (same value). */
function normalizeOptions(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const opt = toOption(raw);
    if (!opt) continue;
    const key = String(opt.value).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(opt);
  }
  return out;
}

/** Tax rates keep numeric values. */
function normalizeTaxRates(list) {
  return normalizeOptions(list)
    .map((o) => ({ ...o, value: Number(o.value) }))
    .filter((o) => Number.isFinite(o.value) && o.value >= 0 && o.value <= 100);
}

const OPTION_TYPES = new Set(['select', 'multiselect']);

/** Field definitions with options in the { value, label, active } shape, sorted by order. */
function normalizeFieldDefinitions(defs) {
  if (!Array.isArray(defs)) return [];
  return defs
    .filter((d) => d && d.key)
    .map((d, i) => ({
      ...d,
      options: OPTION_TYPES.has(d.type) ? normalizeOptions(d.options) : [],
      order: Number.isFinite(Number(d.order)) ? Number(d.order) : i + 1,
    }))
    .sort((a, b) => a.order - b.order);
}

/** Does the list contain this value? Inactive options count only when allowInactive. */
function hasOption(options, value, { allowInactive = false } = {}) {
  if (value === undefined || value === null || value === '') return false;
  const wanted = String(value).toLowerCase();
  return (options || []).some((o) => String(o.value).toLowerCase() === wanted && (allowInactive || o.active !== false));
}

/** Finds an option by value or by label (used by Excel import), active ones only. */
function findOption(options, text) {
  if (text === undefined || text === null || String(text).trim() === '') return null;
  const wanted = String(text).trim().toLowerCase();
  return (options || []).find((o) => o.active !== false
    && (String(o.value).toLowerCase() === wanted || String(o.label).toLowerCase() === wanted)) || null;
}

/** "crs" + 7 -> "CRS-0007" */
function formatItemCode(prefix, number) {
  const clean = String(prefix || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'ITEM';
  return `${clean}-${String(number).padStart(4, '0')}`;
}

/** First 3 letters of the item name: "Course" -> "COU". */
function prefixFromName(name) {
  return String(name || '').replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'ITEM';
}

/**
 * Default categories may be names or { name, children: [...], types: [type keys] }.
 * Returns [{ name, children, types? }]; types is kept only when given.
 */
function normalizeCategoryTree(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim() ? { name: entry.trim(), children: [] } : null;
      if (!entry || !String(entry.name || '').trim()) return null;
      const node = { name: String(entry.name).trim(), children: normalizeCategoryTree(entry.children) };
      const types = Array.isArray(entry.types) ? entry.types.map(String).filter(Boolean) : [];
      if (types.length) node.types = types;
      return node;
    })
    .filter(Boolean);
}

/** "Study Material" -> "study_material" */
function toKey(text, fallback = 'product') {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || fallback;
}

module.exports = {
  toOption,
  normalizeOptions,
  normalizeTaxRates,
  normalizeFieldDefinitions,
  hasOption,
  findOption,
  formatItemCode,
  prefixFromName,
  normalizeCategoryTree,
  toKey,
};
