/**
 * backend/tests/catalog.test.js
 *
 * Comprehensive unit and integration test suite for Dynamic Products & Services / Catalogue.
 * Tests dynamic schema validation, CRUD operations, Excel import/export, and Lead attachments.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');

const catalogService = require('../src/modules/catalog/catalog.service');
const { validateCustomFields } = require('../src/modules/catalog/catalog.validation');

// ── 1. Dynamic Custom Fields Validation Unit Tests ───────────────────────────

test('validateCustomFields detects missing required fields', () => {
  const fieldDefinitions = [
    { key: 'duration', label: 'Duration', type: 'text', required: true },
    { key: 'delivery_mode', label: 'Delivery Mode', type: 'select', required: true, options: ['Online', 'On-Campus'] },
    { key: 'seats', label: 'Seats', type: 'number', required: false },
  ];

  // Missing duration
  const res1 = validateCustomFields({ delivery_mode: 'Online' }, fieldDefinitions);
  assert.equal(res1.isValid, false);
  assert.match(res1.errors[0], /Duration.*is required/);

  // Invalid select option
  const res2 = validateCustomFields(
    { duration: '2 Years', delivery_mode: 'In-Flight' },
    fieldDefinitions
  );
  assert.equal(res2.isValid, false);
  assert.match(res2.errors[0], /not in allowed options/);

  // Invalid number
  const res3 = validateCustomFields(
    { duration: '2 Years', delivery_mode: 'Online', seats: 'twenty' },
    fieldDefinitions
  );
  assert.equal(res3.isValid, false);
  assert.match(res3.errors[0], /must be a valid number/);

  // All valid
  const res4 = validateCustomFields(
    { duration: '2 Years', delivery_mode: 'Online', seats: 50 },
    fieldDefinitions
  );
  assert.equal(res4.isValid, true);
  assert.equal(res4.errors.length, 0);
});

// ── 2. Service Layer with Mock Tenant Pool ───────────────────────────────────

test('catalogService.createItem enforces dynamic field rules', async () => {
  const mockSettings = {
    item_singular: 'Course',
    item_plural: 'Courses',
    currency: 'INR',
    field_definitions: [
      { key: 'duration', label: 'Course Duration', type: 'text', required: true },
    ],
  };

  const mockPool = {
    query: async (sql, params) => {
      if (sql.includes('FROM catalog_settings')) {
        return { rows: [mockSettings] };
      }
      if (sql.includes('FROM catalog_items WHERE LOWER(code)')) {
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO catalog_items')) {
        return { rows: [{ item_id: '11111111-1111-1111-1111-111111111111', ...params }] };
      }
      return { rows: [] };
    },
  };

  // Attempting to create an item missing the required dynamic field 'duration'
  await assert.rejects(
    async () => {
      await catalogService.createItem(mockPool, {
        name: 'MBA Executive',
        base_price: 250000,
        custom_fields: {},
      });
    },
    (err) => {
      assert.equal(err.code, 'DYNAMIC_FIELD_VALIDATION_ERROR');
      assert.match(err.message, /Course Duration.*is required/);
      return true;
    }
  );

  // Creating an item WITH the required dynamic field
  const created = await catalogService.createItem(mockPool, {
    name: 'MBA Executive',
    base_price: 250000,
    custom_fields: { duration: '1 Year' },
  });
  assert.ok(created);
});

test('catalogService.generateTemplateWorkbook builds dynamic Excel template', async () => {
  const mockSettings = {
    item_singular: 'Course',
    item_plural: 'Courses',
    currency: 'INR',
    field_definitions: [
      { key: 'duration', label: 'Duration', type: 'text', required: true },
      { key: 'delivery_mode', label: 'Delivery Mode', type: 'select', required: true, options: ['Online', 'On-Campus'] },
    ],
  };

  const mockPool = {
    query: async (sql) => {
      if (sql.includes('FROM catalog_settings')) {
        return { rows: [mockSettings] };
      }
      if (sql.includes('FROM catalog_categories')) {
        return { rows: [{ category_id: 'cat-1', name: 'Postgraduate' }] };
      }
      return { rows: [] };
    },
  };

  const workbook = await catalogService.generateTemplateWorkbook(mockPool);
  assert.ok(workbook);
  const worksheet = workbook.worksheets[0];
  // Sheet and name column use the company's own word for an item.
  assert.equal(worksheet.name, 'Course Template');

  // Verify headers include standard and dynamic headers
  const headers = worksheet.getRow(1).values;
  assert.ok(headers.includes('Course Name *'));
  assert.ok(headers.includes('Base Price'));
  assert.ok(headers.includes('Duration *'));
  assert.ok(headers.includes('Delivery Mode *'));
});

test('catalogService.generateExportWorkbook exports all columns and custom attributes', async () => {
  const mockSettings = {
    item_singular: 'Treatment',
    item_plural: 'Treatments',
    currency: 'INR',
    field_definitions: [
      { key: 'department', label: 'Department', type: 'select', required: true },
    ],
  };

  const mockItems = [
    {
      item_id: 'item-1',
      name: 'Root Canal Treatment',
      code: 'TRT-1001',
      category_name: 'Dental',
      base_price: 5000,
      currency: 'INR',
      tax_rate: 18,
      billing_type: 'one_time',
      status: 'active',
      description: 'Standard endodontic therapy',
      custom_fields: { department: 'Dental' },
    },
  ];

  const mockPool = {
    query: async (sql) => {
      if (sql.includes('FROM catalog_settings')) {
        return { rows: [mockSettings] };
      }
      if (sql.includes('FROM catalog_categories')) {
        return { rows: [] };
      }
      if (sql.includes('SELECT \n      i.item_id')) {
        return { rows: mockItems };
      }
      if (sql.includes('COUNT(*)')) {
        return { rows: [{ total: 1 }] };
      }
      return { rows: [] };
    },
  };

  const workbook = await catalogService.generateExportWorkbook(mockPool);
  assert.ok(workbook);
  const worksheet = workbook.worksheets[0];
  assert.equal(worksheet.name, 'Treatments');

  const headers = worksheet.getRow(1).values;
  assert.ok(headers.includes('Treatment Name'));
  assert.ok(headers.includes('Department'));

  const row2 = worksheet.getRow(2).values;
  assert.ok(row2.includes('Root Canal Treatment'));
  assert.ok(row2.includes('TRT-1001'));
});

test('catalogService.importItemsFromBuffer reads, maps and upserts items', async () => {
  const mockSettings = {
    item_singular: 'Course',
    item_plural: 'Courses',
    currency: 'INR',
    field_definitions: [
      { key: 'duration', label: 'Duration', type: 'text', required: true },
    ],
  };

  const upsertedList = [];
  const mockPool = {
    query: async (sql, params) => {
      if (sql.includes('FROM catalog_settings')) {
        return { rows: [mockSettings] };
      }
      if (sql.includes('FROM catalog_categories')) {
        return { rows: [{ category_id: 'cat-ug', name: 'Undergraduate Programs', code: 'ug' }] };
      }
      if (sql.includes('INSERT INTO catalog_items') && sql.includes('ON CONFLICT (code)')) {
        upsertedList.push(params);
        return { rows: [{ item_id: 'item-new', name: params[1], code: params[2] }] };
      }
      return { rows: [] };
    },
  };

  // Build a test Excel workbook buffer
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Import');
  ws.columns = [
    { header: 'Item Name', key: 'name' },
    { header: 'Item Code', key: 'code' },
    { header: 'Category Name', key: 'category' },
    { header: 'Base Price', key: 'price' },
    { header: 'Duration', key: 'duration' },
  ];
  ws.addRow({
    name: 'B.Sc Data Science',
    code: 'CRS-DS101',
    category: 'Undergraduate Programs',
    price: 120000,
    duration: '3 Years',
  });

  const buffer = await wb.xlsx.writeBuffer();

  const importResult = await catalogService.importItemsFromBuffer(mockPool, buffer, 'application/vnd.openxmlformats');
  assert.equal(importResult.totalRows, 1);
  assert.equal(importResult.importedCount, 1);
  assert.equal(importResult.errors.length, 0);
  assert.equal(upsertedList.length, 1);
  assert.equal(upsertedList[0][1], 'B.Sc Data Science');
  assert.equal(upsertedList[0][2], 'CRS-DS101');
});

test('Lead catalog integration links and unlinks items on lead', async () => {
  const LEAD_ID = '99999999-9999-9999-9999-999999999999';
  const ITEM_ID = '88888888-8888-8888-8888-888888888888';

  const mockPool = {
    query: async (sql, params) => {
      // The lead exists (linking checks this first).
      if (sql.includes('FROM leads WHERE lead_id')) {
        return { rows: [{ exists: 1 }] };
      }
      if (sql.includes('SELECT \n       i.*')) {
        return { rows: [{ item_id: ITEM_ID, name: 'B.Tech CS', base_price: 150000 }] };
      }
      if (sql.includes('INSERT INTO lead_catalog_items')) {
        return { rows: [{ link_id: 'link-1', lead_id: LEAD_ID, item_id: ITEM_ID, quantity: 1, quoted_price: 150000 }] };
      }
      if (sql.includes('DELETE FROM lead_catalog_items')) {
        return { rowCount: 1 };
      }
      if (sql.includes('FROM lead_catalog_items lci')) {
        return { rows: [{ link_id: 'link-1', lead_id: LEAD_ID, item_id: ITEM_ID, item_name: 'B.Tech CS' }] };
      }
      return { rows: [] };
    },
  };

  // Link item
  const linked = await catalogService.linkLeadItem(mockPool, {
    leadId: LEAD_ID,
    itemId: ITEM_ID,
    quantity: 1,
  });
  assert.ok(linked);
  assert.equal(linked.lead_id, LEAD_ID);

  // Fetch lead items
  const leadItems = await catalogService.getLeadItems(mockPool, LEAD_ID);
  assert.equal(leadItems.length, 1);
  assert.equal(leadItems[0].item_name, 'B.Tech CS');

  // Unlink item
  const unlinked = await catalogService.unlinkLeadItem(mockPool, LEAD_ID, ITEM_ID);
  assert.equal(unlinked, true);
});

