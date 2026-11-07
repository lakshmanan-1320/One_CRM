/**
 * frontend/src/features/catalog/catalogHelpers.js
 *
 * Small shared helpers for the catalogue screens.
 */

/** Field types a company or Super Admin can choose for a custom field. */
export const FIELD_TYPES = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Amount' },
  { value: 'select', label: 'Dropdown (one choice)' },
  { value: 'multiselect', label: 'Dropdown (many choices)' },
  { value: 'date', label: 'Date' },
  { value: 'boolean', label: 'Yes / No' },
  { value: 'lookup', label: 'Linked list (from the CRM)' },
];

export const fieldTypeLabel = (type) => FIELD_TYPES.find((t) => t.value === type)?.label || type;

export const hasOptions = (type) => type === 'select' || type === 'multiselect';

export const activeOptions = (options) => (options || []).filter((o) => o.active !== false);

/** Saved value -> label ("one_time" -> "One-time fee"). */
export function optionLabel(options, value) {
  if (value === undefined || value === null || value === '') return '';
  return (options || []).find((o) => String(o.value) === String(value))?.label ?? String(value);
}

/** How a custom field value is shown in tables. */
export function fieldDisplay(field, value, lookupLabels = {}) {
  if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) return '—';
  if (field.type === 'select') return optionLabel(field.options, value);
  if (field.type === 'multiselect') return (Array.isArray(value) ? value : [value]).map((v) => optionLabel(field.options, v)).join(', ');
  if (field.type === 'boolean') return value === true || value === 'true' ? 'Yes' : 'No';
  if (field.type === 'lookup') return lookupLabels[field.source]?.[String(value)] || String(value);
  return String(value);
}

/** "Delivery Mode" -> "delivery_mode" */
export const toFieldKey = (label) => String(label || '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '')
  .slice(0, 50);

/** Flat category list -> [{ ...category, depth }] in tree order (parents before children). */
export function flattenCategoryTree(categories) {
  const list = categories || [];
  const ids = new Set(list.map((c) => c.category_id));
  const byParent = new Map();
  list.forEach((c) => {
    const parent = c.parent_id && ids.has(c.parent_id) ? c.parent_id : null;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(c);
  });
  byParent.forEach((children) => children.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name)));

  const out = [];
  const walk = (parentId, depth, seen) => {
    (byParent.get(parentId) || []).forEach((c) => {
      if (seen.has(c.category_id)) return;
      seen.add(c.category_id);
      out.push({ ...c, depth });
      walk(c.category_id, depth + 1, seen);
    });
  };
  walk(null, 0, new Set());
  return out;
}

/** Ids of a category and everything under it (so it can't be moved inside itself). */
export function descendantIds(categories, categoryId) {
  const result = new Set([categoryId]);
  let added = true;
  while (added) {
    added = false;
    (categories || []).forEach((c) => {
      if (c.parent_id && result.has(c.parent_id) && !result.has(c.category_id)) {
        result.add(c.category_id);
        added = true;
      }
    });
  }
  return result;
}

/** Fields a product of this type has: shared fields first, then the type's own. */
export function fieldsForType(settings, type) {
  return [...(settings?.field_definitions || []), ...(type?.field_definitions || [])];
}

/** Billing types a product of this type may use (all when the type sets none). */
export function billingTypesForType(settings, type) {
  const all = settings?.billing_types || [];
  if (!type || !Array.isArray(type.billing_types)) return all;
  const allowed = new Set(type.billing_types.map(String));
  return all.filter((o) => allowed.has(String(o.value)));
}

/** Tax rates a product of this type may use (all when the type sets none). */
export function taxRatesForType(settings, type) {
  const all = settings?.tax_rates || [];
  if (!type || !Array.isArray(type.tax_rates)) return all;
  const allowed = new Set(type.tax_rates.map(Number));
  return all.filter((o) => allowed.has(Number(o.value)));
}

/** Categories that can be used for this product type (no types set = every type). */
export function categoriesForType(categories, typeId) {
  if (!typeId) return categories || [];
  return (categories || []).filter((c) => !c.type_ids?.length || c.type_ids.includes(typeId));
}

/** Map(category_id -> products in it and in all its sub-categories). */
export function categoryTotals(categories) {
  const list = categories || [];
  const children = new Map();
  list.forEach((c) => {
    if (!c.parent_id) return;
    if (!children.has(c.parent_id)) children.set(c.parent_id, []);
    children.get(c.parent_id).push(c.category_id);
  });
  const own = new Map(list.map((c) => [c.category_id, Number(c.item_count) || 0]));
  const totals = new Map();
  const total = (id, seen = new Set()) => {
    if (totals.has(id)) return totals.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    const sum = (own.get(id) || 0) + (children.get(id) || []).reduce((acc, childId) => acc + total(childId, seen), 0);
    totals.set(id, sum);
    return sum;
  };
  list.forEach((c) => total(c.category_id));
  return totals;
}

/** Ids of a category and everything under it. */
export function withSubCategories(categories, categoryId) {
  return descendantIds(categories, categoryId);
}

/** Extra list columns a person picked, remembered in this browser (per product type). */
export function loadColumnChoice(scope) {
  try {
    const raw = window.localStorage.getItem(`catalog.columns.${scope}`);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveColumnChoice(scope, keys) {
  try {
    window.localStorage.setItem(`catalog.columns.${scope}`, JSON.stringify(keys));
  } catch {
    // Storage unavailable (private window): the choice just isn't remembered.
  }
}

/**
 * May this person do `action` in a catalogue area? Areas: products, categories,
 * settings; actions: view, create, edit, delete. Comes from GET /catalog/settings
 * (Client Admins have everything). Hidden until the settings have loaded.
 */
export function canDo(settings, area, action) {
  return Boolean(settings?.permissions?.[area]?.[action]);
}

/** Fields that can filter the products list: "Use as filter", shared + the type's (or every active type's). */
export function filterableFields(settings, type) {
  const types = type ? [type] : (settings?.types || []).filter((t) => t.is_active);
  const seen = new Set();
  return [...(settings?.field_definitions || []), ...types.flatMap((t) => t.field_definitions || [])].filter((f) => {
    if (!f.show_in_filter || seen.has(f.key)) return false;
    seen.add(f.key);
    return true;
  });
}

/** Strips editor-only flags before saving a list of options. */
export const stripDraftFlags = (list) => (list || []).map(({ _new, ...o }) => o);

export function formatMoney(amount, currency) {
  const value = Number(amount) || 0;
  if (!currency) return value.toLocaleString();
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString()}`;
  }
}
