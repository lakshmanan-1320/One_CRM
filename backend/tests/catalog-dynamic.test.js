/**
 * tests/catalog-dynamic.test.js
 *
 * Dynamic catalogue rules: option lists, field checks, billing types, tax
 * rates, item codes and category trees. No database needed.
 * Run: npm run test:catalog
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeOptions,
  normalizeTaxRates,
  normalizeFieldDefinitions,
  hasOption,
  findOption,
  formatItemCode,
  normalizeCategoryTree,
} = require('../src/modules/catalog/catalog.utils');
const { validateCustomFields, updateCatalogSettingsSchema, industryTemplateSchema } = require('../src/modules/catalog/catalog.validation');
const { _internals } = require('../src/modules/catalog/catalog.service');

test('plain-text options become { value, label, active } and duplicates are dropped', () => {
  assert.deepEqual(normalizeOptions(['Online', { label: 'Hybrid' }, 'online', '']), [
    { value: 'Online', label: 'Online', active: true },
    { value: 'Hybrid', label: 'Hybrid', active: true },
  ]);
});

test('a renamed option keeps its stored value', () => {
  const [opt] = normalizeOptions([{ value: 'Online', label: 'Online (live)', active: false }]);
  assert.equal(opt.value, 'Online');
  assert.equal(opt.label, 'Online (live)');
  assert.equal(opt.active, false);
});

test('tax rates keep numbers between 0 and 100', () => {
  assert.deepEqual(normalizeTaxRates([{ value: '18', label: 'GST 18%' }, { value: 140, label: 'bad' }]).map((t) => t.value), [18]);
});

test('switched-off options are refused for new values but kept on saved ones', () => {
  const fields = normalizeFieldDefinitions([{ key: 'mode', label: 'Mode', type: 'select', options: [{ value: 'Online', label: 'Online', active: false }, 'Hybrid'] }]);
  assert.equal(validateCustomFields({ mode: 'Online' }, fields).isValid, false);
  assert.equal(validateCustomFields({ mode: 'Online' }, fields, { previous: { mode: 'Online' } }).isValid, true);
  assert.equal(validateCustomFields({ mode: 'Hybrid' }, fields).isValid, true);
});

test('multi-choice fields check every choice', () => {
  const fields = normalizeFieldDefinitions([{ key: 'langs', label: 'Languages', type: 'multiselect', options: ['English', 'Tamil'] }]);
  assert.equal(validateCustomFields({ langs: ['English', 'Tamil'] }, fields).isValid, true);
  const res = validateCustomFields({ langs: ['English', 'French'] }, fields);
  assert.equal(res.isValid, false);
  assert.match(res.errors[0], /French/);
});

test('required fields and an empty multi-choice', () => {
  const fields = normalizeFieldDefinitions([{ key: 'langs', label: 'Languages', type: 'multiselect', required: true, options: ['English'] }]);
  assert.equal(validateCustomFields({ langs: [] }, fields).isValid, false);
});

test('billing type must be one of the company list; blank takes the first one that is on', () => {
  const settings = { billing_types: normalizeOptions([{ value: 'old', label: 'Old', active: false }, { value: 'yearly', label: 'Per year' }]), tax_rates: [] };
  assert.equal(_internals.resolveBillingType(settings, ''), 'yearly');
  assert.equal(_internals.resolveBillingType(settings, 'yearly'), 'yearly');
  assert.throws(() => _internals.resolveBillingType(settings, 'old'), /not one of the billing types/);
  assert.equal(_internals.resolveBillingType(settings, 'old', 'old'), 'old');
  assert.equal(_internals.resolveBillingType({ billing_types: [] }, ''), null);
});

test('tax rate must be in the list when the company has one', () => {
  const settings = { tax_rates: normalizeTaxRates([{ value: 0, label: 'None' }, { value: 18, label: 'GST 18%' }]) };
  assert.equal(_internals.resolveTaxRate(settings, 18), 18);
  assert.throws(() => _internals.resolveTaxRate(settings, 7), /not one of the tax rates/);
  assert.equal(_internals.resolveTaxRate({ tax_rates: [] }, 7), 7);
});

test('item codes use the prefix and a padded number', () => {
  assert.equal(formatItemCode('crs', 7), 'CRS-0007');
  assert.equal(formatItemCode('', 12345), 'ITEM-12345');
});

test('Excel import accepts an option label or its value', () => {
  const options = normalizeOptions([{ value: 'one_time', label: 'One-time fee' }]);
  assert.equal(findOption(options, 'one-time fee').value, 'one_time');
  assert.equal(findOption(options, 'ONE_TIME').value, 'one_time');
  assert.equal(hasOption(options, 'weekly'), false);
  const field = normalizeFieldDefinitions([{ key: 'langs', label: 'L', type: 'multiselect', options: [{ value: 'en', label: 'English' }] }])[0];
  assert.deepEqual(_internals.importFieldValue(field, 'English, en'), ['en', 'en']);
});

test('a product type can limit the billing types it uses', () => {
  const settings = { billing_types: normalizeOptions([{ value: 'one_time', label: 'One-time' }, { value: 'monthly', label: 'Monthly' }]), tax_rates: [] };
  const hostel = { name: 'Hostel', billing_types: ['monthly'] };
  assert.deepEqual(_internals.billingTypesFor(settings, hostel).map((o) => o.value), ['monthly']);
  assert.equal(_internals.resolveBillingType(settings, '', undefined, hostel), 'monthly');
  assert.throws(() => _internals.resolveBillingType(settings, 'one_time', undefined, hostel), /Hostel/);
  assert.equal(_internals.billingTypesFor(settings, { billing_types: null }).length, 2);
});

test('a product type can limit the tax rates it uses', () => {
  const settings = { tax_rates: normalizeTaxRates([{ value: 0, label: 'None' }, { value: 5, label: 'GST 5%' }, { value: 18, label: 'GST 18%' }]) };
  const book = { name: 'Study Material', tax_rates: [5] };
  assert.deepEqual(_internals.taxRatesFor(settings, book).map((o) => o.value), [5]);
  assert.equal(_internals.resolveTaxRate(settings, '', undefined, book), 5);
  assert.equal(_internals.resolveTaxRate(settings, 5, undefined, book), 5);
  assert.throws(() => _internals.resolveTaxRate(settings, 18, undefined, book), /Study Material/);
  // A rate already saved on the product stays valid.
  assert.equal(_internals.resolveTaxRate(settings, 18, 18, book), 18);
  // No limit = every rate.
  assert.equal(_internals.taxRatesFor(settings, { tax_rates: null }).length, 3);
});

test('a product gets the shared fields plus its type fields', () => {
  const settings = { field_definitions: normalizeFieldDefinitions([{ key: 'brochure', label: 'Brochure', type: 'text' }]) };
  const course = { field_definitions: normalizeFieldDefinitions([{ key: 'duration', label: 'Duration', type: 'text', required: true }]) };
  assert.deepEqual(_internals.fieldsFor(settings, course).map((f) => f.key), ['brochure', 'duration']);
  assert.deepEqual(_internals.fieldsFor(settings, null).map((f) => f.key), ['brochure']);
});

test('older industry defaults become one product type', () => {
  const [type] = _internals.templateTypes({ item_singular: 'Course', item_plural: 'Courses', code_prefix: 'CRS', field_definitions: [{ key: 'duration', label: 'Duration', type: 'text' }] });
  assert.equal(type.key, 'course');
  assert.equal(type.code_prefix, 'CRS');
  assert.equal(type.field_definitions.length, 1);
});

test('default categories accept names and sub-categories', () => {
  assert.deepEqual(normalizeCategoryTree(['Loans', { name: 'Cards', children: ['Credit'] }, '  ']), [
    { name: 'Loans', children: [] },
    { name: 'Cards', children: [{ name: 'Credit', children: [] }] },
  ]);
});

test('settings: a dropdown field needs options, a linked list needs a source', () => {
  assert.equal(updateCatalogSettingsSchema.safeParse({ field_definitions: [{ key: 'a', label: 'A', type: 'select', options: [] }] }).success, false);
  assert.equal(updateCatalogSettingsSchema.safeParse({ field_definitions: [{ key: 'a', label: 'A', type: 'lookup' }] }).success, false);
  assert.equal(updateCatalogSettingsSchema.safeParse({ field_definitions: [{ key: 'a', label: 'A', type: 'lookup', source: 'team_members' }] }).success, true);
  assert.equal(updateCatalogSettingsSchema.safeParse({ field_definitions: [{ key: 'a', label: 'A', type: 'text' }, { key: 'a', label: 'B', type: 'text' }] }).success, false);
});

test('industry defaults need a key, names and a currency', () => {
  const ok = industryTemplateSchema.safeParse({ industry_key: 'real_estate', industry_name: 'Real Estate', item_singular: 'Property', item_plural: 'Properties', currency: 'INR' });
  assert.equal(ok.success, true);
  assert.equal(industryTemplateSchema.safeParse({ industry_key: 'Real Estate!', industry_name: 'x', item_singular: 'a', item_plural: 'b', currency: 'INR' }).success, false);
});
