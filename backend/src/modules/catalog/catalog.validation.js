/**
 * backend/src/modules/catalog/catalog.validation.js
 *
 * Request schemas and the dynamic custom-field validator for
 * Products & Services / Catalogue. Lists (dropdown options, billing types,
 * tax rates) are data: they come from the company's catalogue settings.
 */

const { z } = require('zod');
const {
  normalizeOptions,
  normalizeTaxRates,
  normalizeCategoryTree,
  hasOption,
} = require('./catalog.utils');

const fieldTypeEnum = z.enum([
  'text',
  'textarea',
  'number',
  'currency',
  'select',
  'multiselect',
  'date',
  'boolean',
  'lookup',
]);

/** An option: "Online" or { value, label, active }. */
const optionInput = z.union([
  z.string().trim().min(1).max(120),
  z.object({
    value: z.union([z.string().trim().max(120), z.number()]).optional(),
    label: z.string().trim().min(1, 'Every option needs a name').max(120),
    active: z.boolean().optional(),
  }),
]);

const optionList = z.array(optionInput).max(200).transform(normalizeOptions);
const taxRateList = z.array(z.union([
  z.number().min(0).max(100),
  z.object({
    value: z.coerce.number().min(0, 'Tax rate must be 0 or more').max(100, 'Tax rate must be 100 or less'),
    label: z.string().trim().min(1).max(60),
    active: z.boolean().optional(),
  }),
])).max(50).transform(normalizeTaxRates);

const dynamicFieldDefSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9_]+$/, 'Field key must be lowercase letters, numbers, and underscores only'),
  label: z.string().trim().min(1).max(100),
  type: fieldTypeEnum,
  required: z.boolean().default(false),
  show_in_table: z.boolean().default(false),
  show_in_filter: z.boolean().default(false),
  options: optionList.optional().default([]),
  // Linked list: which part of the CRM the options come from.
  source: z.string().max(60).optional().nullable(),
  placeholder: z.string().max(160).optional().nullable(),
  order: z.number().int().optional().default(0),
}).superRefine((field, ctx) => {
  if ((field.type === 'select' || field.type === 'multiselect') && field.options.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: `'${field.label}' needs at least one option.` });
  }
  if (field.type === 'lookup' && !field.source) {
    ctx.addIssue({ code: 'custom', path: ['source'], message: `Choose where '${field.label}' gets its options from.` });
  }
});

const fieldList = z.array(dynamicFieldDefSchema).max(60).superRefine((fields, ctx) => {
  const seen = new Set();
  fields.forEach((f, i) => {
    if (seen.has(f.key)) ctx.addIssue({ code: 'custom', path: [i, 'key'], message: `Two fields use the key '${f.key}'.` });
    seen.add(f.key);
  });
});

const codePrefix = z.string().trim().max(10)
  .regex(/^[A-Za-z0-9]*$/, 'Code prefix can only have letters and numbers')
  .transform((v) => v.toUpperCase());

const updateCatalogSettingsSchema = z.object({
  item_singular: z.string().trim().min(1).max(80).optional(),
  item_plural: z.string().trim().min(1).max(80).optional(),
  currency: z.string().trim().min(3).max(10).optional(),
  allow_categories: z.boolean().optional(),
  field_definitions: fieldList.optional(),
  billing_types: optionList.optional(),
  tax_rates: taxRateList.optional(),
  code_prefix: codePrefix.optional(),
});

/** Billing types a product type may use (values); null = all of them. */
const allowedBillingTypes = z.array(z.string().trim().min(1).max(60)).max(50).nullable();

/** Tax rates a product type may use (numbers); null = all of them. */
const allowedTaxRates = z.array(z.coerce.number().min(0).max(100)).max(50).nullable();

const typeNames = {
  name: z.string().trim().min(1, 'Enter a name for this product type').max(80),
  // Not asked for any more: the name is used everywhere (kept for older data).
  plural: z.string().trim().max(80).optional(),
};

/** A product type: Course, Study Material, Hostel... */
const itemTypeSchema = z.object({
  ...typeNames,
  code_prefix: codePrefix.optional(),
  field_definitions: fieldList.optional().default([]),
  billing_types: allowedBillingTypes.optional(),
  tax_rates: allowedTaxRates.optional(),
  is_active: z.boolean().optional(),
});

const updateItemTypeSchema = itemTypeSchema.partial().extend({
  field_definitions: fieldList.optional(),
});

const reorderTypesSchema = z.object({
  entries: z.array(z.object({ type_id: z.string().uuid(), sort_order: z.number().int().min(0) })).min(1).max(200),
});

/** Default categories: names, or { name, children, types } (types = product type keys). */
const categoryTreeInput = z.array(z.union([
  z.string().trim().min(1).max(160),
  z.object({
    name: z.string().trim().min(1).max(160),
    children: z.array(z.any()).optional(),
    types: z.array(z.string().max(60)).optional(),
  }),
])).max(100).transform(normalizeCategoryTree);

/** Super Admin: one product type in an industry's defaults. */
const templateItemTypeSchema = z.object({
  key: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/, 'Product type keys use lowercase letters, numbers and underscores'),
  ...typeNames,
  code_prefix: codePrefix.optional(),
  field_definitions: fieldList.optional().default([]),
  billing_types: allowedBillingTypes.optional().default(null),
  tax_rates: allowedTaxRates.optional().default(null),
  active: z.boolean().optional().default(true),
});

const templateItemTypes = z.array(templateItemTypeSchema).max(30).superRefine((types, ctx) => {
  const seen = new Set();
  types.forEach((t, i) => {
    if (seen.has(t.key)) ctx.addIssue({ code: 'custom', path: [i, 'key'], message: `Two product types use the key '${t.key}'.` });
    seen.add(t.key);
  });
});

/** Super Admin: one industry's default catalogue setup. */
const industryTemplateSchema = z.object({
  industry_key: z.string().trim().min(2).max(80)
    .regex(/^[a-z0-9_]+$/, 'Industry key must be lowercase letters, numbers, and underscores only'),
  industry_name: z.string().trim().min(2).max(120),
  // Kept for older screens; the product types carry the names now.
  item_singular: z.string().trim().min(1).max(80).optional(),
  item_plural: z.string().trim().min(1).max(80).optional(),
  item_types: templateItemTypes.optional().default([]),
  // Fields every product type gets.
  field_definitions: fieldList.optional().default([]),
  default_categories: categoryTreeInput.optional().default([]),
  billing_types: optionList.optional().default([]),
  tax_rates: taxRateList.optional().default([]),
  code_prefix: codePrefix.optional(),
  currency: z.string().trim().min(3).max(10),
  is_active: z.boolean().optional(),
});

const updateIndustryTemplateSchema = industryTemplateSchema.omit({ industry_key: true }).partial().extend({
  item_types: templateItemTypes.optional(),
  field_definitions: fieldList.optional(),
});

const createCategorySchema = z.object({
  parent_id: z.string().uuid().optional().nullable(),
  // Product types this category is used for; empty = all types.
  type_ids: z.array(z.string().uuid()).max(100).optional(),
  name: z.string().trim().min(1).max(160),
  code: z.string().max(100).optional().nullable(),
  description: z.string().optional().nullable(),
  sort_order: z.number().int().optional(),
  is_active: z.boolean().optional().default(true),
});

const updateCategorySchema = createCategorySchema.partial().extend({
  is_active: z.boolean().optional(),
});

const reorderCategoriesSchema = z.object({
  entries: z.array(z.object({
    category_id: z.string().uuid(),
    sort_order: z.number().int().min(0),
  })).min(1).max(500),
});

const createItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(250),
  code: z.string().max(100).optional().nullable(),
  // Product type; may be left out when the company has only one.
  type_id: z.string().uuid().optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  item_type: z.string().max(60).optional(),
  description: z.string().optional().nullable(),
  base_price: z.coerce.number().min(0, 'Price must be greater than or equal to 0').optional().default(0),
  // Blank = the company's default currency.
  currency: z.string().max(10).optional().nullable(),
  // Blank = the product type's first allowed tax rate (decided in the service).
  tax_rate: z.coerce.number().min(0).max(100).optional(),
  // Must be one of the company's billing types (checked in the service).
  billing_type: z.string().max(60).optional().nullable(),
  status: z.enum(['active', 'inactive', 'archived']).optional().default('active'),
  custom_fields: z.record(z.any()).optional().default({}),
  metadata: z.record(z.any()).optional().default({}),
});

const updateItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(250).optional(),
  code: z.string().max(100).optional().nullable(),
  type_id: z.string().uuid().optional(),
  category_id: z.string().uuid().optional().nullable(),
  item_type: z.string().max(60).optional(),
  description: z.string().optional().nullable(),
  base_price: z.coerce.number().min(0, 'Price must be greater than or equal to 0').optional(),
  currency: z.string().max(10).optional().nullable(),
  tax_rate: z.coerce.number().min(0).max(100).optional(),
  billing_type: z.string().max(60).optional().nullable(),
  status: z.enum(['active', 'inactive', 'archived']).optional(),
  custom_fields: z.record(z.any()).optional(),
  metadata: z.record(z.any()).optional(),
});

const setItemStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'archived']),
});

const linkLeadItemSchema = z.object({
  itemId: z.string().uuid('Valid item ID required'),
  quantity: z.coerce.number().int().min(1).optional().default(1),
  quotedPrice: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const isBlank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * Checks an item's custom fields against the company's field definitions.
 * previous: the item's saved values. A value that was already saved stays
 * valid even if its option has since been switched off.
 * Linked-list values are checked separately (they need the database).
 */
function validateCustomFields(customFields = {}, fieldDefinitions = [], { previous = {} } = {}) {
  if (!Array.isArray(fieldDefinitions) || fieldDefinitions.length === 0) {
    return { isValid: true, errors: [] };
  }

  const errors = [];
  const fields = customFields || {};

  for (const rawDef of fieldDefinitions) {
    // Options may still be plain text (older settings): normalise them.
    const def = { ...rawDef, options: normalizeOptions(rawDef.options) };
    const val = fields[def.key];

    if (isBlank(val)) {
      if (def.required) errors.push(`'${def.label}' is required.`);
      continue;
    }

    const wasSaved = (v) => {
      const old = previous?.[def.key];
      return Array.isArray(old) ? old.map(String).includes(String(v)) : String(old) === String(v);
    };
    const allowed = (v) => hasOption(def.options, v) || (wasSaved(v) && hasOption(def.options, v, { allowInactive: true }));

    if (def.type === 'number' || def.type === 'currency') {
      if (isNaN(Number(val))) errors.push(`'${def.label}' must be a valid number.`);
    } else if (def.type === 'select') {
      if (!allowed(val)) errors.push(`'${val}' is not in allowed options for '${def.label}'.`);
    } else if (def.type === 'multiselect') {
      const list = Array.isArray(val) ? val : [val];
      const bad = list.filter((v) => !allowed(v));
      if (bad.length) errors.push(`'${bad.join(', ')}' ${bad.length === 1 ? 'is' : 'are'} not in allowed options for '${def.label}'.`);
    } else if (def.type === 'boolean') {
      if (typeof val !== 'boolean' && val !== 'true' && val !== 'false' && val !== 0 && val !== 1) {
        errors.push(`'${def.label}' must be yes or no.`);
      }
    } else if (def.type === 'date') {
      if (Number.isNaN(Date.parse(val))) errors.push(`'${def.label}' must be a date.`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Express middleware helper for schema validation.
 */
function validate(schema, source = 'body') {
  return (req, res, next) => {
    try {
      const data = source === 'query' ? req.query : req.body;
      const parsed = schema.parse(data);
      if (source === 'query') {
        req.query = parsed;
      } else {
        req.body = parsed;
      }
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: err.errors.map((e) => e.message).join(' '),
            details: err.errors,
          },
        });
      }
      next(err);
    }
  };
}

module.exports = {
  updateCatalogSettingsSchema,
  itemTypeSchema,
  updateItemTypeSchema,
  reorderTypesSchema,
  industryTemplateSchema,
  updateIndustryTemplateSchema,
  createCategorySchema,
  updateCategorySchema,
  reorderCategoriesSchema,
  createItemSchema,
  updateItemSchema,
  setItemStatusSchema,
  linkLeadItemSchema,
  validateCustomFields,
  validate,
};
