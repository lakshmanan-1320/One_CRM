/**
 * backend/test/lead-form.test.js
 *
 * Checkpoint 2 Node:Test Suite: Customizable Manual Lead Form
 * Verifies:
 *   1. Fresh tenant provisioning with migrations 046, 047, 048.
 *   2. Default form schema inspection (name, email, phone locked; is_platform_locked).
 *   3. Platform template copied into newly provisioned tenant.
 *   4. Server-side validation: name required, plus at least one of email or phone.
 *   5. Form-level activate/deactivate toggle and intake rejection when inactive.
 *   6. Platform-locked field protection (cannot update or delete locked fields).
 *   7. Client Admin custom field CRUD across all 9 types (including currency).
 *   8. Reserved key and duplicate key protections.
 *   9. Dynamic custom field validation (required, currency, select options) & persistence.
 *   10. Permission naming: leads.manage_forms everywhere.
 *   11. Safe cleanup: drops disposable test database, verifies 0 test DBs remain.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('./helpers/disposableDatabaseGuard').assertDisposableMasterUrl(process.env.MASTER_DATABASE_URL);
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const { Pool } = require('pg');

const masterDb = require('../src/infrastructure/masterDb');
const { createClientTenant } = require('../src/modules/tenant/tenantProvisioning.service');
const crmService = require('../src/modules/crm/crm.service');

const DB_HOST = process.env.TENANT_DB_HOST || 'localhost';
const DB_PORT = parseInt(process.env.TENANT_DB_PORT, 10) || 5432;
const DB_USER = process.env.TENANT_DB_DEFAULT_USER || 'postgres';
const DB_PASS = process.env.TENANT_DB_DEFAULT_PASS || 'OneCRM123';

const TEST_DB = 'tenant_test_leadform';
require('./helpers/disposableDatabaseGuard').assertDisposableTenantName(TEST_DB);
const TEST_SLUG = `test-lf-${Date.now().toString(36)}`;

function createPoolForDb(databaseName) {
  return new Pool({
    connectionString: `postgresql://${DB_USER}:${encodeURIComponent(DB_PASS)}@${DB_HOST}:${DB_PORT}/${databaseName}`,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
}

describe('Checkpoint 2: Customizable Manual Lead Form Integration Tests', () => {
  let tenantPool;
  let tenantId;
  let adminAuth;
  let createdFields = [];
  let hadTemplateKey = false;
  let savedTemplateSetting = null;

  before(async () => {
    const { printTestDbBanner } = require('../src/infrastructure/tenant/assertTestTenant');
    await printTestDbBanner('lead-form', masterDb);
    // Safety guard
    if (!TEST_DB.toLowerCase().includes('test')) {
      throw new Error(`SAFETY VIOLATION: Database name "${TEST_DB}" must contain "test"`);
    }

    // Pre-cleanup any leftover test database
    await masterDb.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [TEST_DB]
    ).catch(() => {});
    await masterDb.query(`DROP DATABASE IF EXISTS "${TEST_DB}"`).catch(() => {});
    await masterDb.query(`DELETE FROM tenant_databases WHERE database_name = $1`, [TEST_DB]).catch(() => {});
    await masterDb.query(`DELETE FROM tenants WHERE company_code LIKE 'cp2form%' OR slug LIKE 'test-lf%'`).catch(() => {});

    // Snapshot existing platform template
    const prevTplRes = await masterDb.query(
      'SELECT setting_value, is_encrypted FROM platform_settings WHERE setting_key = \'lead_form_default_template\''
    );
    hadTemplateKey = prevTplRes.rowCount > 0;
    savedTemplateSetting = hadTemplateKey ? prevTplRes.rows[0] : null;

    // Seed a platform lead form template in platform_settings to test template copy on provisioning
    const platformTemplate = {
      fields: [
        {
          field_key: 'template_tier',
          label: 'Template Tier',
          field_type: 'select',
          required: false,
          display_order: 20,
          options: [{ label: 'Standard', value: 'standard' }, { label: 'Premium', value: 'premium' }]
        }
      ]
    };
    await masterDb.query(
      `INSERT INTO platform_settings (setting_key, setting_value, is_encrypted, updated_at)
       VALUES ('lead_form_default_template', $1::jsonb, false, NOW())
       ON CONFLICT (setting_key) DO UPDATE
       SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`,
      [JSON.stringify(platformTemplate)]
    );

    // Provision fresh tenant
    const companyCode = ('cp2form' + Date.now().toString(36)).slice(0, 16);
    const provisionResult = await createClientTenant({
      company_name: 'Lead Form Test Client',
      company_code: companyCode,
      industry: 'technology',
      company_email: `contact@${TEST_SLUG}.com`,
      company_phone: '+1 555-0300',
      country: 'India',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      domain: `${TEST_SLUG}.localhost`,
      admin_first_name: 'Form',
      admin_last_name: 'Admin',
      admin_email: `admin@${TEST_SLUG}.com`,
      admin_password: 'Password123!',
      isTest: true,
      databaseName: TEST_DB
    });

    tenantId = provisionResult.tenant_id;
    tenantPool = createPoolForDb(TEST_DB);

    const usersRes = await tenantPool.query(
      `SELECT u.user_id, u.user_name, r.role_code FROM users u JOIN roles r ON r.role_id = u.role_id`
    );
    const adminUser = usersRes.rows.find(u => u.role_code === 'client_admin');
    assert(adminUser, 'Client Admin user must exist in provisioned tenant');

    adminAuth = {
      userId: adminUser.user_id,
      tenantId,
      panel: 'client_admin',
      is_client_admin: true,
      tenantPool
    };
  });

  after(async () => {
    if (tenantPool) {
      await tenantPool.end().catch(() => {});
    }

    await masterDb.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [TEST_DB]
    ).catch(() => {});
    await masterDb.query(`DROP DATABASE IF EXISTS "${TEST_DB}"`).catch(() => {});

    if (tenantId) {
      await masterDb.query(`DELETE FROM tenant_databases WHERE database_name = $1`, [TEST_DB]).catch(() => {});
      await masterDb.query(`DELETE FROM tenant_domains WHERE tenant_id = $1`, [tenantId]).catch(() => {});
      await masterDb.query(`DELETE FROM tenant_features WHERE tenant_id = $1`, [tenantId]).catch(() => {});
      await masterDb.query(`DELETE FROM tenants WHERE tenant_id = $1`, [tenantId]).catch(() => {});
    }

    // Restore or delete lead_form_default_template
    if (hadTemplateKey && savedTemplateSetting) {
      await masterDb.query(
        'UPDATE platform_settings SET setting_value = $1::jsonb, is_encrypted = $2, updated_at = NOW() WHERE setting_key = \'lead_form_default_template\'',
        [JSON.stringify(savedTemplateSetting.setting_value), savedTemplateSetting.is_encrypted]
      ).catch(() => {});
    } else {
      await masterDb.query(
        'DELETE FROM platform_settings WHERE setting_key = \'lead_form_default_template\''
      ).catch(() => {});
    }

    // Verify 0 test databases remain
    const remDbs = await masterDb.query(`SELECT datname FROM pg_database WHERE datname LIKE '%test%'`);
    assert.strictEqual(remDbs.rowCount, 0, 'Zero test databases must remain in PostgreSQL after cleanup');
    await masterDb.shutdown().catch(() => {});
  });

  it('1. Fresh provisioning applied migrations 046, 047, 048, 049 and seeded leads.manage_forms', async () => {
    const migRes = await tenantPool.query(
      `SELECT migration_name FROM schema_migrations WHERE migration_name IN ('046_top_up_lead_sources', '047_create_lead_form_customization', '048_align_form_permissions_and_locks', '049_cleanup_legacy_form_permission') ORDER BY migration_name`
    );
    assert.strictEqual(migRes.rowCount, 4, 'Migrations 046, 047, 048, and 049 must be applied');

    // Check permission leads.manage_forms
    const permRes = await tenantPool.query(
      `SELECT p.permission_code, rp.scope
       FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.permission_id
       JOIN roles r ON r.role_id = rp.role_id
       WHERE p.permission_code = 'leads.manage_forms' AND r.role_code = 'client_admin'`
    );
    assert.strictEqual(permRes.rowCount, 1, 'leads.manage_forms permission must be granted to client_admin');
  });

  it('2. Platform default template is copied into newly provisioned tenant field_definitions', async () => {
    const tplFieldRes = await tenantPool.query(
      `SELECT field_key, label, field_type FROM field_definitions WHERE field_key = 'template_tier' AND entity_type = 'leads'`
    );
    assert.strictEqual(tplFieldRes.rowCount, 1, 'Template field template_tier must exist in field_definitions');
    assert.strictEqual(tplFieldRes.rows[0].field_type, 'select');
  });

  it('3. Default form schema contains platform-locked fixed fields (name, email, phone)', async () => {
    const schema = await crmService.getFormSchema(adminAuth);
    assert.strictEqual(schema.active, true, 'Form must be active by default');
    assert.strictEqual(schema.can_customize_lead_form, true, 'can_customize_lead_form must be true');

    const fixed = schema.fields.filter(f => f.is_fixed);
    assert.strictEqual(fixed.length, 3, 'Must have exactly 3 fixed fields: name, email, phone');

    const nameF = fixed.find(f => f.field_key === 'name');
    assert(nameF.required === true && nameF.is_platform_locked === true, 'name must be required and is_platform_locked');

    const emailF = fixed.find(f => f.field_key === 'email');
    assert(emailF.is_platform_locked === true && emailF.is_fixed === true, 'email must be is_platform_locked');

    const phoneF = fixed.find(f => f.field_key === 'phone');
    assert(phoneF.is_platform_locked === true && phoneF.is_fixed === true, 'phone must be is_platform_locked');
  });

  it('4. Server-side validation requires name, plus at least one of email or phone', async () => {
    // 4.1 Missing both email and phone
    await assert.rejects(
      async () => {
        await crmService.createLead(adminAuth, {
          name: 'Contact With No Direct Info',
          businessType: 'B2C'
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'EMAIL_OR_PHONE_REQUIRED');
        assert.strictEqual(err.status, 400);
        return true;
      }
    );

    // 4.2 Missing name
    await assert.rejects(
      async () => {
        await crmService.createLead(adminAuth, {
          name: '',
          email: 'noname@example.com',
          businessType: 'B2C'
        });
      },
      (err) => {
        assert.strictEqual(err.status, 400);
        return true;
      }
    );

    // 4.3 Name + Email only (no phone) succeeds
    const emailOnlyLead = await crmService.createLead(adminAuth, {
      name: 'Email Only Prospect',
      email: 'emailonly@example.com',
      businessType: 'B2C'
    });
    assert.strictEqual(emailOnlyLead.email, 'emailonly@example.com');

    // 4.4 Name + Phone only (no email) succeeds
    const phoneOnlyLead = await crmService.createLead(adminAuth, {
      name: 'Phone Only Prospect',
      phone: '+1 555-9000',
      businessType: 'B2C'
    });
    assert.strictEqual(phoneOnlyLead.phone, '+1 555-9000');
  });

  it('5. Form-level activate/deactivate toggle blocks lead_form submissions when inactive', async () => {
    // Deactivate form
    const updatedSettings = await crmService.updateFormSettings(adminAuth, { active: false });
    assert.strictEqual(updatedSettings.active, false);

    const schemaRes = await crmService.getFormSchema(adminAuth);
    assert.strictEqual(schemaRes.active, false, 'Schema must reflect inactive status');

    // Submitting lead with captureMethod: 'lead_form' should be rejected
    await assert.rejects(
      async () => {
        await crmService.createLead(adminAuth, {
          name: 'Blocked Form Lead',
          email: 'blocked@example.com',
          captureMethod: 'lead_form',
          businessType: 'B2C'
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'LEAD_FORM_INACTIVE');
        assert.strictEqual(err.status, 400);
        return true;
      }
    );

    // Re-activate form
    await crmService.updateFormSettings(adminAuth, { active: true });
    const reactivatedSchema = await crmService.getFormSchema(adminAuth);
    assert.strictEqual(reactivatedSchema.active, true);
  });

  it('6. Platform-locked and fixed fields cannot be edited or deleted by client admin', async () => {
    const allFields = await crmService.getFormFields(adminAuth);
    const nameField = allFields.fields.find(f => f.field_key === 'name');
    const emailField = allFields.fields.find(f => f.field_key === 'email');
    const sysField = allFields.fields.find(f => f.field_key === 'business_type');

    // 6.1 Cannot edit platform locked field
    await assert.rejects(
      async () => {
        await crmService.updateFormField(adminAuth, nameField.field_id, { label: 'Hacked Name' });
      },
      (err) => {
        assert.strictEqual(err.code, 'FIELD_PLATFORM_LOCKED');
        return true;
      }
    );

    // 6.2 Cannot delete platform locked field
    await assert.rejects(
      async () => {
        await crmService.deleteFormField(adminAuth, emailField.field_id);
      },
      (err) => {
        assert.strictEqual(err.code, 'FIELD_PLATFORM_LOCKED');
        return true;
      }
    );

    // 6.3 Cannot delete system field
    await assert.rejects(
      async () => {
        await crmService.deleteFormField(adminAuth, sysField.field_id);
      },
      (err) => {
        assert.strictEqual(err.code, 'SYSTEM_FIELD_LOCKED');
        return true;
      }
    );
  });

  it('7. Client Admin custom field CRUD across all 9 field types (including currency)', async () => {
    const specs = [
      { field_key: 'custom_notes', label: 'Custom Notes', field_type: 'text', required: false },
      { field_key: 'expected_deal_size', label: 'Expected Deal Size', field_type: 'currency', required: true },
      { field_key: 'company_headcount', label: 'Company Headcount', field_type: 'number', required: false },
      { field_key: 'demo_scheduled_date', label: 'Demo Date', field_type: 'date', required: false },
      { field_key: 'buying_intent', label: 'Buying Intent', field_type: 'select', options: ['Low', 'Medium', 'High'], required: false },
      { field_key: 'software_interest', label: 'Software Interest', field_type: 'multi-select', options: ['CRM', 'ERP', 'Support'], required: false },
      { field_key: 'is_decision_maker', label: 'Decision Maker', field_type: 'boolean', required: false },
      { field_key: 'linkedin_profile', label: 'LinkedIn URL', field_type: 'url', required: false },
      { field_key: 'special_requirements', label: 'Special Requirements', field_type: 'textarea', required: false }
    ];

    for (const spec of specs) {
      const created = await crmService.createFormField(adminAuth, spec);
      assert.strictEqual(created.field_key, spec.field_key);
      assert.strictEqual(created.field_type, spec.field_type);
      assert.strictEqual(created.is_platform_locked, false);
      createdFields.push(created);
    }
    assert.strictEqual(createdFields.length, 9, 'All 9 custom field types must be created');

    // Reserved field key guard
    await assert.rejects(
      async () => {
        await crmService.createFormField(adminAuth, { field_key: 'lead_id', label: 'Lead ID', field_type: 'text' });
      },
      (err) => {
        assert.strictEqual(err.code, 'RESERVED_FIELD_KEY');
        return true;
      }
    );

    // Duplicate field key guard
    await assert.rejects(
      async () => {
        await crmService.createFormField(adminAuth, { field_key: 'expected_deal_size', label: 'Dup Deal Size', field_type: 'currency' });
      },
      (err) => {
        assert.strictEqual(err.code, 'DUPLICATE_FIELD_KEY');
        return true;
      }
    );
  });

  it('8. Dynamic custom field validation: required, currency, select options and JSONB persistence', async () => {
    // 8.1 Required custom field missing (expected_deal_size is required)
    await assert.rejects(
      async () => {
        await crmService.createLead(adminAuth, {
          name: 'Bob Prospect',
          email: 'bob@example.com',
          businessType: 'B2C'
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'REQUIRED_FIELD_MISSING');
        return true;
      }
    );

    // 8.2 Currency field must be numeric
    await assert.rejects(
      async () => {
        await crmService.createLead(adminAuth, {
          name: 'Bob Prospect',
          email: 'bob@example.com',
          businessType: 'B2C',
          customFields: {
            expected_deal_size: 'not_a_number'
          }
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'INVALID_FIELD_TYPE');
        return true;
      }
    );

    // 8.3 Invalid select option
    await assert.rejects(
      async () => {
        await crmService.createLead(adminAuth, {
          name: 'Bob Prospect',
          email: 'bob@example.com',
          businessType: 'B2C',
          customFields: {
            expected_deal_size: 50000,
            buying_intent: 'NonExistentIntent'
          }
        });
      },
      (err) => {
        assert.strictEqual(err.code, 'INVALID_OPTION');
        return true;
      }
    );

    // 8.4 Valid lead creation with all custom fields
    const lead = await crmService.createLead(adminAuth, {
      name: 'Bob The Builder',
      email: 'bob@builder.com',
      phone: '+1 555-7777',
      businessType: 'B2C',
      customFields: {
        custom_notes: 'High potential enterprise',
        expected_deal_size: 125000.50,
        company_headcount: 250,
        demo_scheduled_date: '2026-11-15',
        buying_intent: 'High',
        software_interest: ['CRM', 'ERP'],
        is_decision_maker: true,
        linkedin_profile: 'https://linkedin.com/in/bobbuilder',
        special_requirements: 'Needs HIPAA and SOC2 compliance'
      }
    });

    assert.strictEqual(lead.name, 'Bob The Builder');
    assert.strictEqual(lead.email, 'bob@builder.com');
    assert.strictEqual(lead.phone, '+1 555-7777');

    const leadId = lead.lead_id || lead.id;
    const dbLead = (await tenantPool.query('SELECT * FROM leads WHERE lead_id = $1', [leadId])).rows[0];

    assert.strictEqual(dbLead.name, 'Bob The Builder', 'Name persists in dedicated column');
    assert.strictEqual(dbLead.email, 'bob@builder.com', 'Email persists in dedicated column');
    assert.strictEqual(dbLead.phone, '+1 555-7777', 'Phone persists in dedicated column');
    assert.strictEqual(dbLead.custom_fields.expected_deal_size, 125000.50, 'Currency persists in custom_fields JSONB');
    assert.strictEqual(dbLead.custom_fields.buying_intent, 'High');
    assert.deepStrictEqual(dbLead.custom_fields.software_interest, ['CRM', 'ERP']);

    // 8.5 Update custom field on lead
    const updated = await crmService.updateLead(adminAuth, leadId, {
      customFields: {
        expected_deal_size: 150000
      }
    });
    assert.strictEqual(updated.custom_fields.expected_deal_size, 150000);
  });

  it('9. Currency configuration: field config, tenant settings fallback, and Intl.NumberFormat', async () => {
    // 9.1 Helper function using Intl.NumberFormat exactly as in frontend
    function formatCurrencySymbol(currencyCode) {
      if (!currencyCode) return '';
      try {
        const parts = new Intl.NumberFormat(undefined, {
          style: 'currency',
          currency: currencyCode,
          currencyDisplay: 'narrowSymbol'
        }).formatToParts(0);
        const symbolPart = parts.find(p => p.type === 'currency');
        return symbolPart ? symbolPart.value : currencyCode;
      } catch {
        return currencyCode;
      }
    }

    // 9.2 Create a currency field with field-level config (e.g. EUR)
    const eurField = await crmService.createFormField(adminAuth, {
      field_key: 'euro_deal_size',
      label: 'Euro Deal Size',
      field_type: 'currency',
      config: { currency_code: 'EUR' }
    });
    assert.strictEqual(eurField.config?.currency_code, 'EUR', 'Field config stores and returns field-level currency_code');
    assert.strictEqual(formatCurrencySymbol(eurField.config.currency_code), '€', 'Intl.NumberFormat returns € for EUR');

    // 9.3 Field without field-level currency_code falls back to tenant_settings
    const schema = await crmService.getFormSchema(adminAuth);
    const settings = await crmService.getFormSettings(adminAuth);
    const defaultField = schema.fields.find(f => f.field_key === 'expected_deal_size');
    assert.ok(defaultField, 'expected_deal_size field exists in schema');

    const effectiveCurrency = defaultField.config?.currency_code || settings.currency_code;
    assert.strictEqual(effectiveCurrency, 'USD', 'Fallback currency is resolved from tenant_settings');
    assert.strictEqual(formatCurrencySymbol(effectiveCurrency), '$', 'Intl.NumberFormat returns $ for USD fallback');

    // 9.4 Ensure no symbol returned when currency code is empty/undefined
    assert.strictEqual(formatCurrencySymbol(null), '', 'No symbol or default baked in when code is null');
    assert.strictEqual(formatCurrencySymbol(''), '', 'No symbol or default baked in when code is empty');
  });

  it('10. Permission rename: old code migrated with grants preserved and role_permissions count 0', async () => {
    // 10.1 Query permission codes
    const permRes = await tenantPool.query(
      `SELECT permission_code FROM permissions WHERE permission_code LIKE 'leads.manage_form%' ORDER BY permission_code`
    );
    const codes = permRes.rows.map(r => r.permission_code);
    assert.deepStrictEqual(codes, ['leads.manage_forms'], 'Only leads.manage_forms exists in permissions table');

    // 10.2 Verify role_permissions count for old singular code is 0
    const countOldRes = await tenantPool.query(
      `SELECT count(*) AS count FROM role_permissions rp JOIN permissions p ON p.permission_id = rp.permission_id WHERE p.permission_code = 'leads.manage_form'`
    );
    assert.strictEqual(parseInt(countOldRes.rows[0].count, 10), 0, 'Old permission code leads.manage_form has 0 role_permissions grants');

    // 10.3 Verify role_permissions count for new plural code is 1 (client_admin)
    const countNewRes = await tenantPool.query(
      `SELECT count(*) AS count FROM role_permissions rp JOIN permissions p ON p.permission_id = rp.permission_id WHERE p.permission_code = 'leads.manage_forms'`
    );
    assert.strictEqual(parseInt(countNewRes.rows[0].count, 10), 1, 'New permission code leads.manage_forms is granted to client_admin');

    // 10.4 Verify leads.* permissions count (11 from migration 049 + 2 from migration 050)
    const allLeadsRes = await tenantPool.query(
      `SELECT permission_code FROM permissions WHERE permission_code LIKE 'leads.%' ORDER BY 1`
    );
    assert.strictEqual(allLeadsRes.rowCount, 16, 'Exactly 16 leads.* permissions exist after migration 053 (11 base + 2 integration + 3 Phase 3 features)');
  });
});
