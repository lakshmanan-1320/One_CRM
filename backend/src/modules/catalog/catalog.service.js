/**
 * backend/src/modules/catalog/catalog.service.js
 *
 * Business logic for the dynamic Products & Services catalogue.
 *
 * Nothing about a product is written in code. Each company owns:
 *   - product types (catalogTypes.service): Course, Study Material, Hostel...
 *     each with its own fields, code prefix and allowed billing types;
 *   - categories (tree), optionally limited to some product types;
 *   - shared settings: currency, billing types, tax rates, shared fields.
 * The first time a company opens the catalogue its industry's defaults
 * (Master DB, edited by the Super Admin) are copied in.
 */

const ExcelJS = require('exceljs');
const catalogRepository = require('./catalog.repository');
const typesRepository = require('./catalogTypes.repository');
const defaultsRepository = require('./catalogDefaults.repository');
const typesService = require('./catalogTypes.service');
const { validateCustomFields } = require('./catalog.validation');
const {
  normalizeOptions,
  normalizeTaxRates,
  normalizeFieldDefinitions,
  normalizeCategoryTree,
  hasOption,
  findOption,
  formatItemCode,
  prefixFromName,
  toKey,
} = require('./catalog.utils');
const ApiError = require('../../common/errors/ApiError');

const FALLBACK_INDUSTRY = 'general';

// ── Settings & industry defaults ─────────────────────────────────────────────

/** Settings with every list in its normal shape. */
function normalizeSettings(row) {
  return {
    ...row,
    field_definitions: normalizeFieldDefinitions(row.field_definitions),
    billing_types: normalizeOptions(row.billing_types),
    tax_rates: normalizeTaxRates(row.tax_rates),
  };
}

/** Product types of a template; older templates had one item name + fields. */
function templateTypes(template) {
  const list = Array.isArray(template.item_types) && template.item_types.length
    ? template.item_types
    : [{
      key: toKey(template.item_singular),
      name: template.item_singular,
      plural: template.item_plural,
      code_prefix: template.code_prefix,
      field_definitions: template.field_definitions,
      billing_types: null,
      active: true,
    }];
  return list.filter((t) => t && t.name).map((t) => ({
    key: t.key || toKey(t.name),
    name: t.name,
    plural: t.name,
    code_prefix: t.code_prefix || prefixFromName(t.name),
    field_definitions: normalizeFieldDefinitions(t.field_definitions),
    billing_types: Array.isArray(t.billing_types) ? t.billing_types.map(String) : null,
    tax_rates: Array.isArray(t.tax_rates) ? t.tax_rates.map(Number) : null,
    active: t.active !== false,
  }));
}

/** The company's industry defaults (or the general ones), or null when none exist. */
async function findIndustryDefaults(tenantId) {
  const industry = await defaultsRepository.findTenantIndustry(tenantId).catch(() => null);
  let template = industry ? await defaultsRepository.findTemplate(industry) : null;
  if (!template || template.is_active === false) template = await defaultsRepository.findTemplate(FALLBACK_INDUSTRY);
  if (!template) return null;
  const types = templateTypes(template);
  const hasNewShape = Array.isArray(template.item_types) && template.item_types.length > 0;
  return {
    industry_key: template.industry_key,
    industry_name: template.industry_name,
    item_singular: types[0]?.name || template.item_singular,
    item_plural: types[0]?.plural || template.item_plural,
    currency: template.currency,
    // Shared fields (older templates kept everything on their single type).
    field_definitions: hasNewShape ? normalizeFieldDefinitions(template.field_definitions) : [],
    billing_types: normalizeOptions(template.billing_types),
    tax_rates: normalizeTaxRates(template.tax_rates),
    code_prefix: types[0]?.code_prefix || null,
    item_types: types,
    default_categories: normalizeCategoryTree(template.default_categories),
  };
}

/**
 * Adds the categories (and sub-categories) that don't exist yet, linking them
 * to the product types they're for. Returns how many were added.
 */
async function seedCategories(pool, tree, typeIdsByKey = new Map(), parentId = null) {
  let added = 0;
  let order = 1;
  for (const node of tree) {
    let category = await catalogRepository.findCategoryByName(pool, node.name, parentId);
    if (!category) {
      try {
        category = await catalogRepository.createCategory(pool, { name: node.name, parent_id: parentId, sort_order: order });
        added += 1;
        const typeIds = (node.types || []).map((k) => typeIdsByKey.get(k)).filter(Boolean);
        if (typeIds.length) await catalogRepository.setCategoryTypes(pool, category.category_id, typeIds);
      } catch (err) {
        // Same name added a moment ago by another request (unique index).
        if (err.code !== '23505') throw err;
        category = await catalogRepository.findCategoryByName(pool, node.name, parentId);
      }
    }
    order += 1;
    if (node.children?.length) added += await seedCategories(pool, node.children, typeIdsByKey, category.category_id);
  }
  return added;
}

/** Creates the industry's product types when the company has none. Map(key -> type_id). */
async function seedTypes(pool, types) {
  const map = new Map();
  if ((await typesRepository.countTypes(pool)) > 0) {
    (await typesRepository.listTypes(pool)).forEach((t) => map.set(t.type_key, t.type_id));
    return map;
  }
  let order = 1;
  for (const t of types) {
    try {
      const created = await typesRepository.createType(pool, {
        type_key: t.key, name: t.name, plural: t.plural, code_prefix: t.code_prefix,
        field_definitions: t.field_definitions, billing_types: t.billing_types, tax_rates: t.tax_rates, is_active: t.active, sort_order: order,
      });
      map.set(created.type_key, created.type_id);
    } catch (err) {
      if (err.code !== '23505') throw err;
    }
    order += 1;
  }
  return map;
}

/**
 * The company's settings. The first time (or after an upgrade) the industry
 * defaults fill whatever is still empty: billing types, tax rates, product
 * types and (if there are none) categories.
 */
async function ensureSettings(pool, tenantId) {
  const row = await catalogRepository.findCatalogSettings(pool);
  if (row?.defaults_applied_at || !tenantId) {
    return normalizeSettings(row || (await catalogRepository.getCatalogSettings(pool)));
  }

  const defaults = await findIndustryDefaults(tenantId);
  if (!defaults) return normalizeSettings(row || (await catalogRepository.getCatalogSettings(pool)));

  const saved = row
    ? await catalogRepository.applyDefaultsToSettings(pool, row.setting_id, defaults, 'fill')
    : await catalogRepository.insertCatalogSettings(pool, { ...defaults, defaults_applied_at: new Date() });
  // Another request set things up at the same moment: use its result.
  if (!saved) return normalizeSettings(await catalogRepository.getCatalogSettings(pool));

  const typeIds = await seedTypes(pool, defaults.item_types);
  if ((await catalogRepository.countCategories(pool)) === 0) {
    await seedCategories(pool, defaults.default_categories, typeIds);
  }
  return normalizeSettings(saved);
}

/** Shared settings for product actions. */
async function loadSettings(pool) {
  return normalizeSettings(await catalogRepository.getCatalogSettings(pool));
}

/**
 * Everything the catalogue screens need: shared settings, product types,
 * the company's industry, currencies and linked-list sources.
 */
/** What a person may do in the catalogue (Client Admins: everything). */
const CATALOG_AREAS = { products: 'products_services', categories: 'categories', settings: 'settings' };
const CATALOG_ACTIONS = ['view', 'create', 'edit', 'delete'];

async function getPermissions(pool, auth) {
  const all = (value) => Object.fromEntries(Object.keys(CATALOG_AREAS).map((area) => [
    area, Object.fromEntries(CATALOG_ACTIONS.map((a) => [a, value])),
  ]));
  if (!auth || auth.type !== 'tenant') return all(false);
  if (auth.panel === 'client_admin') return all(true);
  const grants = new Set((await catalogRepository.findCatalogGrants(pool, auth.userId)).map((g) => `${g.submenu_key}.${g.action_code}`));
  return Object.fromEntries(Object.entries(CATALOG_AREAS).map(([area, submenu]) => [
    area, Object.fromEntries(CATALOG_ACTIONS.map((a) => [a, grants.has(`${submenu}.${a}`)])),
  ]));
}

async function getSettings(pool, tenantId, auth = null) {
  const settings = await ensureSettings(pool, tenantId);
  const [industry, currencies, lookupSources, types] = await Promise.all([
    findIndustryDefaults(tenantId).catch(() => null),
    defaultsRepository.listCurrencies().catch(() => []),
    catalogRepository.listLookupSources(pool),
    typesService.listTypes(pool),
  ]);
  return {
    ...settings,
    types,
    permissions: await getPermissions(pool, auth),
    tenant_industry: industry?.industry_key || null,
    tenant_industry_name: industry?.industry_name || null,
    options: { currencies, lookup_sources: lookupSources },
  };
}

/** Updates shared settings: currency, billing types, tax rates, shared fields. */
async function updateSettings(pool, data) {
  if (data.field_definitions) {
    await typesService.assertLookupSources(pool, data.field_definitions);
    // A shared field must not reuse a key a product type already uses.
    const typeKeys = new Map();
    (await typesService.listTypes(pool)).forEach((t) => t.field_definitions.forEach((f) => typeKeys.set(f.key, t.name)));
    const clash = data.field_definitions.find((f) => typeKeys.has(f.key));
    if (clash) {
      throw new ApiError(400, 'CATALOG_FIELD_KEY_IN_TYPE', `'${clash.label}' uses the key '${clash.key}', which the product type '${typeKeys.get(clash.key)}' already uses.`);
    }
    data.field_definitions = data.field_definitions.map((f, i) => ({ ...f, order: i + 1 }));
  }
  if (data.currency) data.currency = data.currency.toUpperCase();
  return normalizeSettings(await catalogRepository.updateCatalogSettings(pool, data));
}

/** Options of a linked list field: [{ value, label }]. */
async function getLookupOptions(pool, source) {
  const options = await catalogRepository.findLookupOptions(pool, source);
  if (!options) throw new ApiError(404, 'CATALOG_LOOKUP_NOT_FOUND', 'This list is not available.');
  return options;
}

// ── Categories ───────────────────────────────────────────────────────────────

async function getCategories(pool, options = {}) {
  return catalogRepository.getCategories(pool, { activeOnly: options.activeOnly === 'true' || options.activeOnly === true });
}

async function assertParent(pool, parentId, categoryId = null) {
  if (!parentId) return;
  if (parentId === categoryId) {
    throw new ApiError(400, 'CATEGORY_PARENT_SELF', 'A category cannot be inside itself.');
  }
  const all = await catalogRepository.getCategories(pool);
  const byId = new Map(all.map((c) => [c.category_id, c]));
  if (!byId.has(parentId)) throw new ApiError(404, 'CATEGORY_PARENT_NOT_FOUND', 'The parent category was not found.');
  // Moving a category under one of its own sub-categories would make a loop.
  let cursor = byId.get(parentId);
  while (cursor && categoryId) {
    if (cursor.category_id === categoryId) {
      throw new ApiError(400, 'CATEGORY_PARENT_LOOP', 'A category cannot be moved inside one of its own sub-categories.');
    }
    cursor = cursor.parent_id ? byId.get(cursor.parent_id) : null;
  }
}

async function assertTypeIds(pool, typeIds) {
  if (!typeIds?.length) return;
  const known = new Set((await typesRepository.listTypes(pool)).map((t) => t.type_id));
  if (typeIds.some((id) => !known.has(id))) throw new ApiError(404, 'CATALOG_TYPE_NOT_FOUND', 'One of the chosen product types was not found.');
}

async function createCategory(pool, data) {
  const { type_ids: typeIds, ...fields } = data;
  await assertParent(pool, fields.parent_id || null);
  await assertTypeIds(pool, typeIds);
  if (await catalogRepository.findCategoryByName(pool, fields.name, fields.parent_id || null)) {
    throw new ApiError(409, 'CATEGORY_DUPLICATE', `A category named '${fields.name}' already exists here.`);
  }
  let sortOrder = fields.sort_order;
  if (sortOrder === undefined) {
    const siblings = (await catalogRepository.getCategories(pool)).filter((c) => (c.parent_id || null) === (fields.parent_id || null));
    sortOrder = siblings.length + 1;
  }
  const created = await catalogRepository.createCategory(pool, { ...fields, sort_order: sortOrder });
  if (typeIds?.length) await catalogRepository.setCategoryTypes(pool, created.category_id, typeIds);
  return created;
}

async function updateCategory(pool, categoryId, data) {
  const { type_ids: typeIds, ...fields } = data;
  const existing = await catalogRepository.getCategoryById(pool, categoryId);
  if (!existing) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  if (fields.parent_id !== undefined) await assertParent(pool, fields.parent_id, categoryId);
  await assertTypeIds(pool, typeIds);
  if (fields.name && fields.name.toLowerCase() !== existing.name.toLowerCase()) {
    const parentId = fields.parent_id !== undefined ? fields.parent_id : existing.parent_id;
    const clash = await catalogRepository.findCategoryByName(pool, fields.name, parentId || null);
    if (clash && clash.category_id !== categoryId) {
      throw new ApiError(409, 'CATEGORY_DUPLICATE', `A category named '${fields.name}' already exists here.`);
    }
  }
  const updated = await catalogRepository.updateCategory(pool, categoryId, fields);
  if (typeIds !== undefined) await catalogRepository.setCategoryTypes(pool, categoryId, typeIds);
  return updated;
}

async function reorderCategories(pool, entries) {
  await catalogRepository.reorderCategories(pool, entries);
  return catalogRepository.getCategories(pool);
}

/** Deletes a category only when nothing uses it. */
async function deleteCategory(pool, categoryId) {
  const existing = await catalogRepository.getCategoryById(pool, categoryId);
  if (!existing) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  const usage = await catalogRepository.countCategoryUsage(pool, categoryId);
  if (usage.children > 0) {
    throw new ApiError(409, 'CATEGORY_HAS_CHILDREN', `'${existing.name}' has ${usage.children} sub-categor${usage.children === 1 ? 'y' : 'ies'}. Move or delete them first.`);
  }
  if (usage.items > 0) {
    throw new ApiError(409, 'CATEGORY_IN_USE', `'${existing.name}' has ${usage.items} item${usage.items === 1 ? '' : 's'}. Move them to another category first.`);
  }
  return catalogRepository.deleteCategory(pool, categoryId);
}

// ── Products ─────────────────────────────────────────────────────────────────

/**
 * The product's type. Left out = the only type the company has switched on.
 * A switched-off type is accepted only for a product that already has it.
 */
async function resolveType(pool, typeId, previousTypeId = null) {
  if (typeId) {
    const type = typesService.normalizeType(await typesRepository.findType(pool, typeId));
    if (!type) throw new ApiError(404, 'CATALOG_TYPE_NOT_FOUND', 'The chosen product type was not found.');
    if (!type.is_active && type.type_id !== previousTypeId) {
      throw new ApiError(400, 'CATALOG_TYPE_OFF', `'${type.name}' is switched off.`);
    }
    return type;
  }
  if (previousTypeId) return typesService.normalizeType(await typesRepository.findType(pool, previousTypeId));
  const active = await typesService.listTypes(pool, { activeOnly: true });
  if (active.length === 1) return active[0];
  if (!active.length) return null;
  throw new ApiError(400, 'CATALOG_TYPE_REQUIRED', 'Choose what kind of product this is.');
}

/** Fields a product of this type has: shared fields first, then the type's own. */
function fieldsFor(settings, type) {
  return [...settings.field_definitions, ...(type?.field_definitions || [])];
}

/** Billing types a product of this type may use. */
function billingTypesFor(settings, type) {
  if (!type || !Array.isArray(type.billing_types)) return settings.billing_types;
  const allowed = new Set(type.billing_types.map(String));
  return settings.billing_types.filter((o) => allowed.has(String(o.value)));
}

/**
 * Billing type: one of the allowed billing types. Blank = the first one.
 * A value already saved on the item stays valid even if switched off since.
 */
function resolveBillingType(settings, value, previous, type = null) {
  const list = billingTypesFor(settings, type);
  if (!list.length) return value || null;
  if (value === undefined || value === null || value === '') {
    return list.find((o) => o.active !== false)?.value ?? null;
  }
  if (hasOption(list, value) || (previous !== undefined && String(previous) === String(value))) return value;
  throw new ApiError(400, 'CATALOG_INVALID_BILLING_TYPE', `'${value}' is not one of the billing types for ${type ? `'${type.name}'` : 'your products'}.`);
}

/** Tax rates a product of this type may use (all when the type sets none). */
function taxRatesFor(settings, type) {
  if (!type || !Array.isArray(type.tax_rates)) return settings.tax_rates;
  const allowed = new Set(type.tax_rates.map(Number));
  return settings.tax_rates.filter((o) => allowed.has(Number(o.value)));
}

/**
 * Tax rate: one of the allowed tax rates (or any 0–100 when the company has
 * none). Blank = the first allowed one. A rate already saved on the product
 * stays valid even if it was switched off or disallowed since.
 */
function resolveTaxRate(settings, value, previous, type = null) {
  const list = taxRatesFor(settings, type);
  const num = Number(value) || 0;
  if (!settings.tax_rates.length) return num;
  if (hasOption(list, num) || (previous !== undefined && previous !== null && Number(previous) === num)) return num;
  if (value === undefined || value === null || value === '') return list.find((o) => o.active !== false)?.value ?? 0;
  throw new ApiError(400, 'CATALOG_INVALID_TAX_RATE', `${num}% is not one of the tax rates for ${type ? `'${type.name}'` : 'your products'}.`);
}

/** Linked-list values must exist in their CRM list. */
async function validateLookupValues(pool, fieldDefinitions, customFields, previous = {}) {
  const errors = [];
  for (const def of fieldDefinitions.filter((f) => f.type === 'lookup')) {
    const val = customFields?.[def.key];
    if (val === undefined || val === null || val === '') continue;
    if (previous?.[def.key] !== undefined && String(previous[def.key]) === String(val)) continue;
    const options = await catalogRepository.findLookupOptions(pool, def.source);
    if (!options) errors.push(`The list for '${def.label}' is not available.`);
    else if (!options.some((o) => String(o.value) === String(val))) errors.push(`'${def.label}' has a value that no longer exists.`);
  }
  return errors;
}

async function assertCustomFields(pool, fields, customFields, previous = {}) {
  if (!fields.length) return;
  const { errors } = validateCustomFields(customFields || {}, fields, { previous });
  errors.push(...(await validateLookupValues(pool, fields, customFields, previous)));
  if (errors.length) throw new ApiError(400, 'DYNAMIC_FIELD_VALIDATION_ERROR', errors.join(' '));
}

/** Only this type's fields are kept (values of other types' fields are dropped). */
function pickFields(fields, customFields) {
  const keys = new Set(fields.map((f) => f.key));
  return Object.fromEntries(Object.entries(customFields || {}).filter(([k]) => keys.has(k)));
}

/** Next free code from the type's prefix and counter (e.g. CRS-0007). */
async function generateItemCode(pool, settings, type = null) {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const next = type
      ? await typesRepository.takeNextTypeCode(pool, type.type_id)
      : await catalogRepository.takeNextCodeNumber(pool);
    if (!next || next.number === undefined || next.number === null) break;
    const code = formatItemCode(next.code_prefix || prefixFromName(next.name || next.item_singular), next.number);
    if (!(await catalogRepository.findItemByCode(pool, code))) return code;
  }
  return formatItemCode(type?.code_prefix || settings.code_prefix || prefixFromName(type?.name || settings.item_singular), Date.now() % 1000000);
}

/** The category must exist and be allowed for this product type. */
async function assertCategory(pool, categoryId, type) {
  if (!categoryId) return;
  const category = await catalogRepository.getCategoryById(pool, categoryId);
  if (!category) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'The chosen category was not found.');
  if (type) {
    const typeIds = await catalogRepository.findCategoryTypeIds(pool, categoryId);
    if (typeIds.length && !typeIds.includes(type.type_id)) {
      throw new ApiError(400, 'CATEGORY_NOT_FOR_TYPE', `'${category.name}' is not used for '${type.name}'.`);
    }
  }
}

/**
 * Filters on fields marked "Use as filter", from query parameters:
 *   cf_<key>=value            dropdown, linked list, yes/no, text (exact match)
 *   cf_<key>=value            multi-choice (contains the value), text (contains the words)
 *   cf_<key>_min / _max       number, amount
 * Only filterable fields of the shared list and the chosen type (or of all
 * types when none is chosen) are used; anything else is ignored.
 */
async function parseCustomFilters(pool, settings, query) {
  const keys = Object.keys(query || {}).filter((k) => k.startsWith('cf_'));
  if (!keys.length) return [];
  const types = await typesService.listTypes(pool);
  const scope = query.type_id ? types.filter((t) => t.type_id === query.type_id) : types.filter((t) => t.is_active);
  const fields = new Map();
  [...settings.field_definitions, ...scope.flatMap((t) => t.field_definitions)]
    .filter((f) => f.show_in_filter)
    .forEach((f) => fields.set(f.key, f));

  const filters = [];
  for (const param of keys) {
    const raw = query[param];
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    const value = String(raw).trim();
    const range = param.match(/^cf_(.+)_(min|max)$/);
    if (range && fields.has(range[1]) && ['number', 'currency'].includes(fields.get(range[1]).type)) {
      if (Number.isFinite(Number(value))) filters.push({ key: range[1], op: range[2], value: Number(value) });
      continue;
    }
    const field = fields.get(param.slice(3));
    if (!field || ['number', 'currency'].includes(field.type)) continue;
    const op = field.type === 'multiselect' ? 'has' : (field.type === 'text' || field.type === 'textarea') ? 'like' : 'eq';
    filters.push({ key: field.key, op, value });
  }
  return filters;
}

async function listItems(pool, query = {}, tenantId = null) {
  const limit = Math.min(Number(query.limit) || 20, 100);
  const offset = Number(query.offset) || 0;

  const [settings, categories, result, activeCountRes, inactiveCountRes, types] = await Promise.all([
    ensureSettings(pool, tenantId),
    catalogRepository.getCategories(pool, { activeOnly: true }),
    loadSettings(pool).then((s) => parseCustomFilters(pool, s, query))
      .then((customFilters) => catalogRepository.findItems(pool, { ...query, customFilters, limit, offset })),
    catalogRepository.findItems(pool, { status: 'active', limit: 1, type_id: query.type_id }),
    catalogRepository.findItems(pool, { status: 'inactive', limit: 1, type_id: query.type_id }),
    typesService.listTypes(pool),
  ]);

  return {
    items: result.items,
    total: result.total,
    limit,
    offset,
    settings: { ...settings, types },
    categories,
    metrics: {
      totalItems: result.total,
      activeItems: activeCountRes.total,
      inactiveItems: inactiveCountRes.total,
      totalCategories: categories.length,
    },
  };
}

async function getItemById(pool, itemId) {
  const item = await catalogRepository.findItemById(pool, itemId);
  if (!item) throw new ApiError(404, 'ITEM_NOT_FOUND', 'Catalogue item not found');
  return { item, settings: await loadSettings(pool) };
}

/** Creates a product. Every list value is checked against the company's setup. */
async function createItem(pool, data) {
  const settings = await loadSettings(pool);
  const type = await resolveType(pool, data.type_id);
  const fields = fieldsFor(settings, type);
  await assertCustomFields(pool, fields, data.custom_fields);
  await assertCategory(pool, data.category_id, type);
  // Checked before a code number is taken, so a refused product uses none.
  const billingType = resolveBillingType(settings, data.billing_type, undefined, type);
  const taxRate = resolveTaxRate(settings, data.tax_rate, undefined, type);

  let code = data.code ? data.code.trim() : null;
  if (code) {
    if (await catalogRepository.findItemByCode(pool, code)) {
      throw new ApiError(409, 'DUPLICATE_ITEM_CODE', `Item code '${code}' already exists.`);
    }
  } else {
    code = await generateItemCode(pool, settings, type);
  }

  return catalogRepository.createItem(pool, {
    ...data,
    code,
    type_id: type?.type_id || null,
    item_type: type?.type_key || data.item_type || 'product',
    custom_fields: pickFields(fields, data.custom_fields),
    currency: (data.currency || settings.currency || '').toUpperCase() || null,
    billing_type: billingType,
    tax_rate: taxRate,
  });
}

async function updateItem(pool, itemId, data) {
  const existing = await catalogRepository.findItemById(pool, itemId);
  if (!existing) throw new ApiError(404, 'ITEM_NOT_FOUND', 'Catalogue item not found');

  if (data.code && data.code.trim().toLowerCase() !== (existing.code || '').toLowerCase()) {
    const duplicate = await catalogRepository.findItemByCode(pool, data.code.trim());
    if (duplicate && duplicate.item_id !== itemId) {
      throw new ApiError(409, 'DUPLICATE_ITEM_CODE', `Item code '${data.code}' is already used by another item.`);
    }
  }

  const settings = await loadSettings(pool);
  const type = await resolveType(pool, data.type_id, existing.type_id);
  const typeChanged = Boolean(type && type.type_id !== existing.type_id);
  const fields = fieldsFor(settings, type);
  const previous = existing.custom_fields || {};

  const patch = { ...data };
  if (data.custom_fields || typeChanged) {
    const merged = { ...previous, ...(data.custom_fields || {}) };
    await assertCustomFields(pool, fields, merged, typeChanged ? {} : previous);
    patch.custom_fields = pickFields(fields, merged);
  }
  if (data.category_id !== undefined || typeChanged) {
    await assertCategory(pool, data.category_id !== undefined ? data.category_id : existing.category_id, type);
  }
  if (type) {
    patch.type_id = type.type_id;
    patch.item_type = type.type_key;
  }
  if (data.billing_type !== undefined || typeChanged) {
    patch.billing_type = resolveBillingType(settings, data.billing_type !== undefined ? data.billing_type : existing.billing_type, typeChanged ? undefined : existing.billing_type, type);
  }
  if (data.tax_rate !== undefined || typeChanged) {
    patch.tax_rate = resolveTaxRate(settings, data.tax_rate !== undefined ? data.tax_rate : existing.tax_rate, typeChanged ? undefined : existing.tax_rate, type);
  }
  if (data.currency !== undefined) patch.currency = (data.currency || settings.currency || existing.currency).toUpperCase();

  return catalogRepository.updateItem(pool, itemId, patch);
}

async function setItemStatus(pool, itemId, status) {
  const existing = await catalogRepository.findItemById(pool, itemId);
  if (!existing) throw new ApiError(404, 'ITEM_NOT_FOUND', 'Catalogue item not found');
  return catalogRepository.setItemStatus(pool, itemId, status);
}

async function deleteItem(pool, itemId) {
  const existing = await catalogRepository.findItemById(pool, itemId);
  if (!existing) throw new ApiError(404, 'ITEM_NOT_FOUND', 'Catalogue item not found');
  return catalogRepository.deleteItem(pool, itemId);
}

// ── Excel / CSV import & export ──────────────────────────────────────────────

/** Saved value -> what people see ("one_time" -> "One-time fee"). */
function labelFor(options, value) {
  if (value === undefined || value === null || value === '') return '';
  return (options || []).find((o) => String(o.value) === String(value))?.label ?? String(value);
}

function displayValue(field, value) {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'select') return labelFor(field.options, value);
  if (field.type === 'multiselect') return (Array.isArray(value) ? value : [value]).map((v) => labelFor(field.options, v)).join(', ');
  if (field.type === 'boolean') return value === true || value === 'true' ? 'Yes' : 'No';
  return value;
}

/** Excel sheet names: max 31 characters, none of * ? : \ / [ ]. */
function sheetName(text) {
  return String(text || 'Catalogue').replace(/[*?:\\/[\]]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Catalogue';
}

function styleHeader(worksheet, argb) {
  worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

/** One column per field label across the shared fields and the given types. */
function fieldColumns(settings, types) {
  const columns = [];
  const seen = new Set();
  [...settings.field_definitions, ...types.flatMap((t) => t.field_definitions)].forEach((f) => {
    const label = f.label.trim();
    if (seen.has(label.toLowerCase())) return;
    seen.add(label.toLowerCase());
    columns.push({ label, field: f });
  });
  return columns;
}

/** Sample sheet: standard columns + one column per field, with sample values from the setup. */
async function generateTemplateWorkbook(pool) {
  const [settings, categories, types] = await Promise.all([
    loadSettings(pool),
    catalogRepository.getCategories(pool, { activeOnly: true }),
    typesService.listTypes(pool, { activeOnly: true }),
  ]);
  const firstType = types[0] || null;
  // One type: "Course Name"; several types: just "Name".
  const singular = types.length === 1 ? firstType.name : (types.length ? '' : (settings.item_singular || ''));
  const firstActive = (list) => (list || []).find((o) => o.active !== false);
  const fields = fieldColumns(settings, types.length ? types : []);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ONE CRM';
  const worksheet = workbook.addWorksheet(sheetName(singular ? `${singular} Template` : 'Import Template'));

  const columns = [];
  if (types.length > 1) columns.push({ header: 'Type *', key: 'type', width: 18 });
  columns.push(
    { header: `${singular ? `${singular} ` : ''}Name *`, key: 'name', width: 30 },
    { header: 'Code', key: 'code', width: 18 },
    { header: 'Category', key: 'category', width: 25 },
    { header: 'Base Price', key: 'base_price', width: 16 },
    { header: 'Currency', key: 'currency', width: 12 },
    { header: 'Tax %', key: 'tax_rate', width: 10 },
  );
  if (settings.billing_types.length) columns.push({ header: 'Billing Type', key: 'billing_type', width: 20 });
  columns.push({ header: 'Description', key: 'description', width: 35 });
  fields.forEach(({ label, field }, i) => {
    columns.push({ header: `${label}${field.required ? ' *' : ''}`, key: `field_${i}`, width: 22 });
  });
  worksheet.columns = columns;
  styleHeader(worksheet, 'FF1E293B');

  const sampleFields = fieldsFor(settings, firstType);
  const sample = {
    type: firstType?.name || '',
    name: `Sample ${firstType?.name || singular}`,
    code: '',
    category: categories[0]?.name || '',
    base_price: 1500,
    currency: settings.currency || '',
    tax_rate: firstActive(taxRatesFor(settings, firstType))?.value ?? 0,
    billing_type: firstActive(billingTypesFor(settings, firstType))?.label || '',
    description: 'Short description.',
  };
  fields.forEach(({ field }, i) => {
    if (!sampleFields.some((f) => f.key === field.key)) return;
    const opt = firstActive(field.options);
    if ((field.type === 'select' || field.type === 'multiselect') && opt) sample[`field_${i}`] = opt.label;
    else if (field.type === 'number' || field.type === 'currency') sample[`field_${i}`] = 10;
    else if (field.type === 'boolean') sample[`field_${i}`] = 'Yes';
    else if (field.type === 'date') sample[`field_${i}`] = new Date().toISOString().slice(0, 10);
    else if (field.type !== 'lookup') sample[`field_${i}`] = field.placeholder?.replace(/^e\.g\.\s*/i, '') || '';
  });
  worksheet.addRow(sample);
  return workbook;
}

/** All products (matching the filters) with labels, not stored codes. */
async function generateExportWorkbook(pool, query = {}) {
  const [settings, result, types] = await Promise.all([
    loadSettings(pool),
    loadSettings(pool).then((s) => parseCustomFilters(pool, s, query))
      .then((customFilters) => catalogRepository.findItems(pool, { ...query, customFilters, limit: 10000, offset: 0 })),
    typesService.listTypes(pool),
  ]);
  const { items } = result;
  const typeById = new Map(types.map((t) => [t.type_id, t]));
  const fields = fieldColumns(settings, types);
  const plural = types.length === 1 ? types[0].plural : (types.length ? 'Products' : (settings.item_plural || 'Catalogue'));
  const singular = types.length === 1 ? types[0].name : (types.length ? '' : (settings.item_singular || ''));

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName(plural));
  const columns = [
    { header: 'Type', key: 'type', width: 18 },
    { header: `${singular ? `${singular} ` : ''}Name`, key: 'name', width: 30 },
    { header: 'Code', key: 'code', width: 18 },
    { header: 'Category', key: 'category_name', width: 25 },
    { header: 'Base Price', key: 'base_price', width: 16 },
    { header: 'Currency', key: 'currency', width: 12 },
    { header: 'Tax %', key: 'tax_rate', width: 10 },
    { header: 'Billing Type', key: 'billing_type', width: 20 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Description', key: 'description', width: 35 },
  ];
  fields.forEach(({ label }, i) => columns.push({ header: label, key: `field_${i}`, width: 22 }));
  worksheet.columns = columns;
  styleHeader(worksheet, 'FF0F172A');

  items.forEach((item) => {
    const type = typeById.get(item.type_id) || null;
    const row = {
      type: type?.name || item.type_name || '',
      name: item.name,
      code: item.code,
      category_name: item.category_name || '',
      base_price: Number(item.base_price) || 0,
      currency: item.currency,
      tax_rate: Number(item.tax_rate) || 0,
      billing_type: labelFor(settings.billing_types, item.billing_type),
      status: item.status === 'active' ? 'Active' : 'Inactive',
      description: item.description || '',
    };
    const custom = item.custom_fields || {};
    const own = new Set(fieldsFor(settings, type).map((f) => f.key));
    fields.forEach(({ field }, i) => {
      // A column whose label several types share shows this product's own field.
      const match = fieldsFor(settings, type).find((f) => f.label.trim().toLowerCase() === field.label.trim().toLowerCase());
      const use = match || (own.has(field.key) ? field : null);
      row[`field_${i}`] = use ? displayValue(use, custom[use.key]) : '';
    });
    worksheet.addRow(row);
  });
  return workbook;
}

const cellText = (v) => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object' && v.text !== undefined) return String(v.text).trim();
  if (typeof v === 'object' && v.result !== undefined) return String(v.result).trim();
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
};

/** Turns a cell into the stored value for a custom field (labels -> option values). */
function importFieldValue(field, raw) {
  const text = cellText(raw);
  if (!text) return undefined;
  if (field.type === 'select') return findOption(field.options, text)?.value ?? text;
  if (field.type === 'multiselect') {
    return text.split(',').map((t) => t.trim()).filter(Boolean).map((t) => findOption(field.options, t)?.value ?? t);
  }
  if (field.type === 'boolean') return ['yes', 'true', '1', 'y'].includes(text.toLowerCase());
  if (field.type === 'number' || field.type === 'currency') return Number(text);
  return text;
}

/** Bulk import from Excel/CSV. Labels or values are accepted for every list. */
async function importItemsFromBuffer(pool, fileBuffer, mimeType) {
  const workbook = new ExcelJS.Workbook();
  try {
    if (mimeType?.includes('csv')) {
      const { Readable } = require('stream');
      await workbook.csv.read(Readable.from(fileBuffer));
    } else {
      await workbook.xlsx.load(fileBuffer);
    }
  } catch {
    throw new ApiError(400, 'CATALOG_FILE_UNREADABLE', 'This file could not be read. Upload an Excel (.xlsx) or CSV file.');
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new ApiError(400, 'EMPTY_FILE', 'The uploaded file contains no sheets or data.');

  const [settings, categories, types] = await Promise.all([
    loadSettings(pool),
    catalogRepository.getCategories(pool),
    typesService.listTypes(pool),
  ]);
  const activeTypes = types.filter((t) => t.is_active);
  const nameHeaders = new Set(['item name', 'name', 'product name']);
  types.forEach((t) => {
    nameHeaders.add(`${t.name.toLowerCase()} name`);
    nameHeaders.add(`${t.plural.toLowerCase()} name`);
  });
  if (settings.item_singular) nameHeaders.add(`${settings.item_singular.toLowerCase()} name`);

  const categoryMap = new Map();
  categories.forEach((c) => {
    categoryMap.set(c.name.trim().toLowerCase(), c.category_id);
    if (c.code) categoryMap.set(c.code.trim().toLowerCase(), c.category_id);
  });

  const headers = [];
  worksheet.getRow(1).eachCell((cell, col) => {
    headers[col] = cellText(cell.value).replace(/\s*\*$/, '').trim().toLowerCase();
  });

  const pick = (row, names) => {
    for (const n of names) if (row[n] !== undefined && cellText(row[n]) !== '') return row[n];
    return undefined;
  };
  const pickName = (row) => {
    for (const [h, v] of Object.entries(row)) if (nameHeaders.has(h) && cellText(v) !== '') return cellText(v);
    return '';
  };

  const results = { totalRows: 0, importedCount: 0, errors: [] };

  for (let r = 2; r <= worksheet.rowCount; r += 1) {
    const row = {};
    let hasAnyValue = false;
    worksheet.getRow(r).eachCell((cell, col) => {
      if (!headers[col]) return;
      row[headers[col]] = cell.value;
      if (cellText(cell.value) !== '') hasAnyValue = true;
    });
    if (!hasAnyValue) continue;
    results.totalRows += 1;

    try {
      const name = pickName(row);
      if (!name) {
        results.errors.push(`Row ${r}: the name is missing.`);
        continue;
      }

      const code = cellText(pick(row, ['code', 'item code', 'sku']));
      const existing = code ? await catalogRepository.findItemByCode(pool, code) : null;

      // Product type: the Type column, the existing product's type, or the only type.
      const typeText = cellText(pick(row, ['type', 'product type']));
      let type = null;
      if (typeText) {
        type = typesService.normalizeType(await typesRepository.findTypeByKeyOrName(pool, typeText));
        if (!type) {
          results.errors.push(`Row ${r} (${name}): '${typeText}' is not one of your product types.`);
          continue;
        }
        // Same rule as the form: a switched-off type only for a product that already has it.
        if (!type.is_active && existing?.type_id !== type.type_id) {
          results.errors.push(`Row ${r} (${name}): the product type '${type.name}' is switched off.`);
          continue;
        }
      } else if (existing?.type_id) {
        type = typesService.normalizeType(await typesRepository.findType(pool, existing.type_id));
      } else if (activeTypes.length === 1) {
        [type] = activeTypes;
      } else if (activeTypes.length > 1) {
        results.errors.push(`Row ${r} (${name}): add the product type in the Type column.`);
        continue;
      }
      const fields = fieldsFor(settings, type);
      const fieldByHeader = new Map();
      fields.forEach((f) => {
        fieldByHeader.set(f.label.trim().toLowerCase(), f);
        fieldByHeader.set(f.key.toLowerCase(), f);
      });

      const catName = cellText(pick(row, ['category', 'category name', 'category code']));
      let categoryId = null;
      if (catName) {
        const key = catName.toLowerCase();
        if (!categoryMap.has(key)) {
          const created = await createCategory(pool, { name: catName });
          categoryMap.set(key, created.category_id);
        }
        categoryId = categoryMap.get(key);
        await assertCategory(pool, categoryId, type);
      }

      const billingText = cellText(pick(row, ['billing type', 'billing']));
      const billingList = billingTypesFor(settings, type);
      const billingOption = findOption(billingList, billingText);
      if (billingText && billingList.length && !billingOption) {
        results.errors.push(`Row ${r} (${name}): '${billingText}' is not one of the billing types for this product.`);
        continue;
      }

      const taxText = cellText(pick(row, ['tax %', 'tax', 'tax rate']));
      const taxOption = taxText ? findOption(settings.tax_rates, taxText.replace('%', '').trim()) : null;
      const taxRate = taxOption ? taxOption.value : Number(taxText.replace('%', '')) || 0;

      const customFields = {};
      Object.entries(row).forEach(([header, val]) => {
        const field = fieldByHeader.get(header);
        if (!field) return;
        const value = importFieldValue(field, val);
        if (value !== undefined) customFields[field.key] = value;
      });

      const previous = existing?.custom_fields || {};
      const merged = { ...previous, ...customFields };
      await assertCustomFields(pool, fields, merged, previous);

      // A row whose code exists updates that product.
      await catalogRepository.upsertItemByCode(pool, {
        name,
        category_id: categoryId,
        base_price: Number(cellText(pick(row, ['base price', 'price', 'fee']))) || 0,
        tax_rate: resolveTaxRate(settings, taxText ? taxRate : undefined, existing?.tax_rate, type),
        currency: String(cellText(pick(row, ['currency'])) || settings.currency || '').toUpperCase() || null,
        billing_type: resolveBillingType(settings, billingOption?.value ?? (billingText || null), existing?.billing_type, type),
        status: cellText(pick(row, ['status'])).toLowerCase() === 'inactive' ? 'inactive' : 'active',
        description: cellText(pick(row, ['description'])) || null,
        custom_fields: pickFields(fields, merged),
        code: existing?.code || code || (await generateItemCode(pool, settings, type)),
        type_id: type?.type_id || null,
        item_type: type?.type_key || 'product',
      });
      results.importedCount += 1;
    } catch (rowErr) {
      results.errors.push(`Row ${r}: ${rowErr.message}`);
    }
  }

  return results;
}

// ── Leads: items a lead is interested in ─────────────────────────────────────

async function getLeadItems(pool, leadId) {
  return catalogRepository.findLeadItems(pool, leadId);
}

async function linkLeadItem(pool, { leadId, itemId, quantity, quotedPrice, notes }) {
  if (!(await catalogRepository.leadExists(pool, leadId))) throw new ApiError(404, 'LEAD_NOT_FOUND', 'Lead not found.');
  const item = await catalogRepository.findItemById(pool, itemId);
  if (!item) throw new ApiError(404, 'ITEM_NOT_FOUND', 'Item not found');
  const price = quotedPrice !== undefined && quotedPrice !== null ? quotedPrice : item.base_price;
  return catalogRepository.linkLeadItem(pool, { leadId, itemId, quantity: quantity || 1, quotedPrice: price, notes });
}

async function unlinkLeadItem(pool, leadId, itemId) {
  return catalogRepository.unlinkLeadItem(pool, leadId, itemId);
}

module.exports = {
  getSettings,
  updateSettings,
  getLookupOptions,
  getCategories,
  createCategory,
  updateCategory,
  reorderCategories,
  deleteCategory,
  listItems,
  getItemById,
  createItem,
  updateItem,
  setItemStatus,
  deleteItem,
  generateTemplateWorkbook,
  generateExportWorkbook,
  importItemsFromBuffer,
  getLeadItems,
  linkLeadItem,
  unlinkLeadItem,
  _internals: {
    normalizeSettings, resolveBillingType, resolveTaxRate, taxRatesFor, labelFor, importFieldValue, seedCategories,
    billingTypesFor, fieldsFor, templateTypes, getPermissions,
  },
};
