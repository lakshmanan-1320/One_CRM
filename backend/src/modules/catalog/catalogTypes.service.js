/**
 * backend/src/modules/catalog/catalogTypes.service.js
 *
 * Product types: each company decides what kinds of product it sells
 * (Course, Study Material, Hostel...). A type has its own fields, code
 * prefix/numbering and the billing types it may use.
 */

const typesRepository = require('./catalogTypes.repository');
const catalogRepository = require('./catalog.repository');
const { normalizeFieldDefinitions, normalizeOptions, normalizeTaxRates, toKey, prefixFromName } = require('./catalog.utils');
const ApiError = require('../../common/errors/ApiError');

/** A type with its lists in the normal shape. */
function normalizeType(row) {
  if (!row) return null;
  return {
    ...row,
    field_definitions: normalizeFieldDefinitions(row.field_definitions),
    billing_types: Array.isArray(row.billing_types) ? row.billing_types.map(String) : null,
    tax_rates: Array.isArray(row.tax_rates) ? row.tax_rates.map(Number) : null,
  };
}

/** Allowed tax rates must be among the company's tax rates. */
async function assertTaxRates(pool, values) {
  if (!values) return;
  const settings = await catalogRepository.getCatalogSettings(pool);
  const known = new Set(normalizeTaxRates(settings.tax_rates).map((o) => Number(o.value)));
  const unknown = values.find((v) => !known.has(Number(v)));
  if (unknown !== undefined) throw new ApiError(400, 'CATALOG_UNKNOWN_TAX_RATE', `${unknown}% is not one of your tax rates.`);
}

/** Linked-list fields must use a list that exists in this company's CRM. */
async function assertLookupSources(pool, fields) {
  const linked = (fields || []).filter((f) => f.type === 'lookup');
  if (!linked.length) return;
  const available = new Set((await catalogRepository.listLookupSources(pool)).map((s) => s.key));
  const missing = linked.find((f) => !available.has(f.source));
  if (missing) {
    throw new ApiError(400, 'CATALOG_LOOKUP_UNAVAILABLE', `The list '${missing.source}' used by '${missing.label}' isn't available in your CRM.`);
  }
}

/** Allowed billing types must be among the company's billing types. */
async function assertBillingTypes(pool, values) {
  if (!values) return;
  const settings = await catalogRepository.getCatalogSettings(pool);
  const known = new Set(normalizeOptions(settings.billing_types).map((o) => String(o.value)));
  const unknown = values.find((v) => !known.has(String(v)));
  if (unknown) throw new ApiError(400, 'CATALOG_UNKNOWN_BILLING_TYPE', `'${unknown}' is not one of your billing types.`);
}

/** Field keys must not clash with the shared fields every type has. */
async function assertNoSharedKeyClash(pool, fields) {
  if (!fields?.length) return;
  const settings = await catalogRepository.getCatalogSettings(pool);
  const shared = new Set(normalizeFieldDefinitions(settings.field_definitions).map((f) => f.key));
  const clash = fields.find((f) => shared.has(f.key));
  if (clash) throw new ApiError(400, 'CATALOG_FIELD_KEY_SHARED', `'${clash.label}' uses the key '${clash.key}', which a shared field already uses.`);
}

const numbered = (fields) => (fields || []).map((f, i) => ({ ...f, order: i + 1 }));

async function uniqueKey(pool, name) {
  const base = toKey(name);
  let key = base;
  for (let n = 2; await typesRepository.keyExists(pool, key); n += 1) key = `${base}_${n}`;
  return key;
}

function duplicateName(err, name) {
  if (err.code === '23505') return new ApiError(409, 'CATALOG_TYPE_DUPLICATE', `A product type named '${name}' already exists.`);
  return err;
}

async function listTypes(pool, { activeOnly = false } = {}) {
  return (await typesRepository.listTypes(pool, { activeOnly })).filter((r) => r?.type_id).map(normalizeType);
}

async function createType(pool, data) {
  await assertLookupSources(pool, data.field_definitions);
  await assertBillingTypes(pool, data.billing_types);
  await assertTaxRates(pool, data.tax_rates);
  await assertNoSharedKeyClash(pool, data.field_definitions);
  try {
    return normalizeType(await typesRepository.createType(pool, {
      ...data,
      type_key: await uniqueKey(pool, data.name),
      plural: data.name,
      code_prefix: data.code_prefix || prefixFromName(data.name),
      field_definitions: numbered(data.field_definitions),
    }));
  } catch (err) {
    throw duplicateName(err, data.name);
  }
}

async function updateType(pool, typeId, data) {
  const existing = await typesRepository.findType(pool, typeId);
  if (!existing) throw new ApiError(404, 'CATALOG_TYPE_NOT_FOUND', 'Product type not found.');
  if (data.field_definitions) {
    await assertLookupSources(pool, data.field_definitions);
    await assertNoSharedKeyClash(pool, data.field_definitions);
  }
  if (data.billing_types !== undefined) await assertBillingTypes(pool, data.billing_types);
  if (data.tax_rates !== undefined) await assertTaxRates(pool, data.tax_rates);
  if (data.is_active === false && existing.is_active) {
    const active = await typesRepository.listTypes(pool, { activeOnly: true });
    if (active.length <= 1) throw new ApiError(409, 'CATALOG_LAST_TYPE', 'Keep at least one product type switched on.');
  }
  try {
    return normalizeType(await typesRepository.updateType(pool, typeId, {
      ...data,
      plural: data.name || undefined,
      field_definitions: data.field_definitions ? numbered(data.field_definitions) : undefined,
    }));
  } catch (err) {
    throw duplicateName(err, data.name);
  }
}

async function reorderTypes(pool, entries) {
  await typesRepository.reorderTypes(pool, entries);
  return listTypes(pool);
}

/** Deletes a type nothing uses; otherwise it can only be switched off. */
async function deleteType(pool, typeId) {
  const existing = await typesRepository.findType(pool, typeId);
  if (!existing) throw new ApiError(404, 'CATALOG_TYPE_NOT_FOUND', 'Product type not found.');
  const used = await typesRepository.countAllItemsOfType(pool, typeId);
  if (used > 0) {
    throw new ApiError(409, 'CATALOG_TYPE_IN_USE', `${used} product${used === 1 ? ' uses' : 's use'} '${existing.name}'. Switch it off instead, so they keep their details.`);
  }
  if ((await typesRepository.countTypes(pool)) <= 1) {
    throw new ApiError(409, 'CATALOG_LAST_TYPE', 'You need at least one product type.');
  }
  return typesRepository.deleteType(pool, typeId);
}

module.exports = {
  normalizeType,
  assertLookupSources,
  listTypes,
  createType,
  updateType,
  reorderTypes,
  deleteType,
};
