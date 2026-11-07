/**
 * backend/src/modules/catalog/catalogDefaults.service.js
 *
 * Super Admin: each industry's default catalogue setup. A company gets its
 * industry's defaults the first time it opens the catalogue (or when it
 * chooses "Reset to industry defaults"); after that it owns its own copy.
 */

const defaultsRepository = require('./catalogDefaults.repository');
const catalogRepository = require('./catalog.repository');
const {
  normalizeOptions,
  normalizeTaxRates,
  normalizeFieldDefinitions,
  normalizeCategoryTree,
} = require('./catalog.utils');
const ApiError = require('../../common/errors/ApiError');

function toView(t) {
  return {
    ...t,
    field_definitions: normalizeFieldDefinitions(t.field_definitions),
    billing_types: normalizeOptions(t.billing_types),
    tax_rates: normalizeTaxRates(t.tax_rates),
    default_categories: normalizeCategoryTree(t.default_categories),
    item_types: (Array.isArray(t.item_types) ? t.item_types : []).map((it) => ({
      ...it,
      field_definitions: normalizeFieldDefinitions(it.field_definitions),
      billing_types: Array.isArray(it.billing_types) ? it.billing_types.map(String) : null,
      tax_rates: Array.isArray(it.tax_rates) ? it.tax_rates.map(Number) : null,
      active: it.active !== false,
    })),
  };
}

/** Product type names also fill the older single-name columns (first type). */
function withTypeNames(data) {
  const first = data.item_types?.[0];
  if (!first) return data;
  return {
    ...data,
    item_types: data.item_types.map((t) => ({ ...t, plural: t.name })),
    item_singular: first.name,
    item_plural: first.name,
  };
}

/** Every field: shared ones and each product type's own. */
function allFields(data) {
  return [...(data.field_definitions || []), ...(data.item_types || []).flatMap((t) => t.field_definitions || [])];
}

function assertSources(fields) {
  const known = new Set(catalogRepository.allLookupSources().map((s) => s.key));
  const bad = (fields || []).find((f) => f.type === 'lookup' && !known.has(f.source));
  if (bad) throw new ApiError(400, 'CATALOG_LOOKUP_UNKNOWN', `'${bad.label}' uses a list that doesn't exist.`);
}

async function assertCurrency(code) {
  if (!code) return;
  const currencies = await defaultsRepository.listCurrencies();
  if (!currencies.some((c) => c.code === code.toUpperCase())) {
    throw new ApiError(400, 'CATALOG_UNKNOWN_CURRENCY', `${code} is not in the currency list.`);
  }
}

/** Everything the defaults screen needs: industries, currencies, linked-list sources. */
async function getOverview() {
  const [templates, currencies] = await Promise.all([
    defaultsRepository.listTemplates(),
    defaultsRepository.listCurrencies(),
  ]);
  return {
    templates: templates.map(toView),
    currencies,
    lookupSources: catalogRepository.allLookupSources(),
  };
}

async function createTemplate(data) {
  if (await defaultsRepository.findTemplate(data.industry_key)) {
    throw new ApiError(409, 'CATALOG_TEMPLATE_EXISTS', `Defaults for '${data.industry_key}' already exist.`);
  }
  if (!data.item_types?.length) throw new ApiError(400, 'CATALOG_TEMPLATE_NO_TYPES', 'Add at least one product type.');
  assertSources(allFields(data));
  await assertCurrency(data.currency);
  const fields = (data.field_definitions || []).map((f, i) => ({ ...f, order: i + 1 }));
  return toView(await defaultsRepository.createTemplate(withTypeNames({ ...data, field_definitions: fields, currency: data.currency.toUpperCase() })));
}

async function updateTemplate(industryKey, data) {
  if (!(await defaultsRepository.findTemplate(industryKey))) {
    throw new ApiError(404, 'CATALOG_TEMPLATE_NOT_FOUND', 'These industry defaults were not found.');
  }
  if (data.item_types !== undefined && !data.item_types.length) {
    throw new ApiError(400, 'CATALOG_TEMPLATE_NO_TYPES', 'Keep at least one product type.');
  }
  assertSources(allFields(data));
  if (data.field_definitions) {
    data.field_definitions = data.field_definitions.map((f, i) => ({ ...f, order: i + 1 }));
  }
  if (data.currency) {
    await assertCurrency(data.currency);
    data.currency = data.currency.toUpperCase();
  }
  return toView(await defaultsRepository.updateTemplate(industryKey, withTypeNames(data)));
}

module.exports = {
  getOverview,
  createTemplate,
  updateTemplate,
};
