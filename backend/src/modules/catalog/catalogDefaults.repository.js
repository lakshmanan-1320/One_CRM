/**
 * backend/src/modules/catalog/catalogDefaults.repository.js
 *
 * Master DB access for the catalogue: each industry's default catalogue setup
 * (industry_catalog_templates), the currency list and the company's industry.
 */

// Loaded on first use, so the catalogue service can be unit-tested without a Master DB.
let masterDbInstance = null;
const masterDb = {
  query: (...args) => {
    if (!masterDbInstance) masterDbInstance = require('../../infrastructure/masterDb');
    return masterDbInstance.query(...args);
  },
};

const TEMPLATE_COLUMNS = `template_id, industry_key, industry_name, item_singular, item_plural, pricing_model,
  field_definitions, default_categories, billing_types, tax_rates, code_prefix, currency, is_active, item_types, updated_at`;

async function listTemplates() {
  const { rows } = await masterDb.query(
    `SELECT ${TEMPLATE_COLUMNS} FROM industry_catalog_templates ORDER BY industry_name`
  );
  return rows;
}

async function findTemplate(industryKey) {
  const { rows } = await masterDb.query(
    `SELECT ${TEMPLATE_COLUMNS} FROM industry_catalog_templates WHERE industry_key = $1`,
    [industryKey]
  );
  return rows[0] || null;
}

async function createTemplate(data) {
  const { rows } = await masterDb.query(
    `INSERT INTO industry_catalog_templates
       (industry_key, industry_name, item_singular, item_plural, field_definitions, default_categories,
        billing_types, tax_rates, code_prefix, currency, is_active, item_types)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, true), $12)
     RETURNING ${TEMPLATE_COLUMNS}`,
    [
      data.industry_key, data.industry_name, data.item_singular, data.item_plural,
      JSON.stringify(data.field_definitions || []), JSON.stringify(data.default_categories || []),
      JSON.stringify(data.billing_types || []), JSON.stringify(data.tax_rates || []),
      data.code_prefix || null, data.currency, data.is_active,
      JSON.stringify(data.item_types || []),
    ]
  );
  return rows[0];
}

async function updateTemplate(industryKey, data) {
  const json = (v) => (v === undefined ? null : JSON.stringify(v));
  const { rows } = await masterDb.query(
    `UPDATE industry_catalog_templates SET
       industry_name      = COALESCE($2, industry_name),
       item_singular      = COALESCE($3, item_singular),
       item_plural        = COALESCE($4, item_plural),
       field_definitions  = COALESCE($5::jsonb, field_definitions),
       default_categories = COALESCE($6::jsonb, default_categories),
       billing_types      = COALESCE($7::jsonb, billing_types),
       tax_rates          = COALESCE($8::jsonb, tax_rates),
       code_prefix        = COALESCE($9, code_prefix),
       currency           = COALESCE($10, currency),
       is_active          = COALESCE($11, is_active),
       item_types         = COALESCE($12::jsonb, item_types),
       updated_at         = NOW()
     WHERE industry_key = $1
     RETURNING ${TEMPLATE_COLUMNS}`,
    [
      industryKey, data.industry_name ?? null, data.item_singular ?? null, data.item_plural ?? null,
      json(data.field_definitions), json(data.default_categories), json(data.billing_types), json(data.tax_rates),
      data.code_prefix ?? null, data.currency ?? null, data.is_active ?? null,
      json(data.item_types),
    ]
  );
  return rows[0] || null;
}

async function listCurrencies() {
  const { rows } = await masterDb.query(
    `SELECT code, name, symbol FROM platform_currencies WHERE is_active = true ORDER BY sort_order, code`
  );
  return rows;
}

/** The company's industry as chosen by the Super Admin (e.g. "education"), or null. */
async function findTenantIndustry(tenantId) {
  if (!tenantId) return null;
  const { rows } = await masterDb.query(
    `SELECT NULLIF(LOWER(TRIM(COALESCE(NULLIF(industry_type, ''), settings->>'industry'))), '') AS industry
       FROM tenants WHERE tenant_id = $1`,
    [tenantId]
  );
  return rows[0]?.industry || null;
}

module.exports = {
  listTemplates,
  findTemplate,
  createTemplate,
  updateTemplate,
  listCurrencies,
  findTenantIndustry,
};
