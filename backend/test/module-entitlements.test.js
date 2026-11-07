/**
 * backend/test/module-entitlements.test.js
 *
 * Characterization & Enforcement Tests for Tenant Module Entitlements.
 *
 * Safety Rules:
 * - Uses in-memory mocks / stubs.
 * - NEVER executes queries against Unified_CRM or live tenant data.
 * - Test setup asserts that any active database connection string contains "test".
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

// Safety guard: ensure no test connects to a non-test database
// and provide mock URL that satisfies masterDb initialization
process.env.MASTER_DATABASE_URL = 'postgresql://mock_user:mock_pass@localhost:5432/onecrm_test_db';

const { describe, it, before, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');

const masterDb = require('../src/infrastructure/masterDb');
const coreModulesService = require('../src/common/services/coreModules.service');
const { requireFeature } = require('../src/common/middlewares/feature.middleware');

describe('Module Entitlements - Characterization & Enforcement Tests', () => {
  before(() => {
    console.log('[TEST DB BANNER - module-entitlements] Database: in-memory mock stubs (no master DB connection)');
  });
  let originalMasterDbQuery;

  beforeEach(() => {
    // Safety verification: verify test database naming guard
    const currentUrl = process.env.MASTER_DATABASE_URL || '';
    if (!currentUrl.toLowerCase().includes('test')) {
      throw new Error('SAFETY VIOLATION: Test suite refuses to run against a database not containing "test" in its name.');
    }
    originalMasterDbQuery = masterDb.query;
    coreModulesService.clearCoreModulesCache();
  });

  afterEach(() => {
    masterDb.query = originalMasterDbQuery;
    coreModulesService.clearCoreModulesCache();
  });

  // Helper to create mock Express req, res, next
  function createMockHttp({ auth = {}, tenantMeta = {} } = {}) {
    const req = {
      auth,
      tenantMeta,
    };
    let statusCode = null;
    let jsonBody = null;
    let nextCalled = false;
    let nextError = null;

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        jsonBody = body;
        return this;
      },
    };

    const next = (err) => {
      nextCalled = true;
      nextError = err;
    };

    return {
      req,
      res,
      next,
      getStatusCode: () => statusCode,
      getJsonBody: () => jsonBody,
      isNextCalled: () => nextCalled,
      getNextError: () => nextError,
    };
  }

  describe('1. Zero-row tenant behavior (no tenant_features rows)', () => {
    it('denies optional non-core module (e.g. contacts_accounts) with 403', async () => {
      masterDb.query = async (sql, params) => {
        return {
          rowCount: 1,
          rows: [
            {
              code: 'contacts_accounts',
              category_code: 'COMMON',
              is_core: false,
              active: true,
              parent_id: null,
              parent_code: null,
              enabled: false, // COALESCE(tf.enabled, false)
            },
          ],
        };
      };

      const middleware = requireFeature('contacts_accounts');
      const { req, res, next, getStatusCode, getJsonBody, isNextCalled } = createMockHttp({
        auth: { type: 'tenant', panel: 'client_admin', tenantId: '00000000-0000-0000-0000-000000000001' },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), false, 'next() should not be called');
      assert.strictEqual(getStatusCode(), 403);
      assert.strictEqual(getJsonBody()?.error?.code, 'MODULE_DISABLED');
    });

    it('allows BASE core module (lead_management) even with zero rows', async () => {
      masterDb.query = async (sql, params) => {
        return {
          rowCount: 1,
          rows: [
            {
              code: 'lead_management',
              category_code: 'BASE',
              is_core: true,
              active: true,
              parent_id: null,
              parent_code: null,
              enabled: false,
            },
          ],
        };
      };

      const middleware = requireFeature('lead_management');
      const { req, res, next, isNextCalled } = createMockHttp({
        auth: { type: 'tenant', panel: 'client_admin', tenantId: '00000000-0000-0000-0000-000000000001' },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), true, 'Core module must be allowed');
    });
  });

  describe('2. Partial-row tenant behavior', () => {
    it('allows explicitly enabled module (e.g. activities)', async () => {
      masterDb.query = async (sql, params) => {
        return {
          rowCount: 1,
          rows: [
            {
              code: 'activities',
              category_code: 'COMMON',
              is_core: false,
              active: true,
              parent_id: null,
              parent_code: null,
              enabled: true,
            },
          ],
        };
      };

      const middleware = requireFeature('activities');
      const { req, res, next, isNextCalled } = createMockHttp({
        auth: { type: 'tenant', panel: 'manager', tenantId: '00000000-0000-0000-0000-000000000002' },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), true);
    });

    it('denies unlisted optional module (e.g. field_sales) for partial-row tenant', async () => {
      masterDb.query = async (sql, params) => {
        return {
          rowCount: 1,
          rows: [
            {
              code: 'field_sales',
              category_code: 'INDUSTRY',
              is_core: false,
              active: true,
              parent_id: null,
              parent_code: null,
              enabled: false,
            },
          ],
        };
      };

      const middleware = requireFeature('field_sales');
      const { req, res, next, getStatusCode, isNextCalled } = createMockHttp({
        auth: { type: 'tenant', panel: 'client_admin', tenantId: '00000000-0000-0000-0000-000000000002' },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), false);
      assert.strictEqual(getStatusCode(), 403);
    });
  });

  describe('3. Full-row tenant behavior & Explicit Disabling', () => {
    it('denies explicitly disabled module (e.g. contacts_accounts for Manju Mission Hospital)', async () => {
      masterDb.query = async (sql, params) => {
        return {
          rowCount: 1,
          rows: [
            {
              code: 'contacts_accounts',
              category_code: 'COMMON',
              is_core: false,
              active: true,
              parent_id: null,
              parent_code: null,
              enabled: false,
            },
          ],
        };
      };

      const middleware = requireFeature('contacts_accounts');
      const { req, res, next, getStatusCode, getJsonBody, isNextCalled } = createMockHttp({
        auth: { type: 'tenant', panel: 'client_admin', tenantId: '5d2e3c63-e2d9-4347-982d-0f5e8ebcd3a2' },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), false);
      assert.strictEqual(getStatusCode(), 403);
      assert.strictEqual(getJsonBody()?.error?.code, 'MODULE_DISABLED');
    });

    it('denies child module when parent container is disabled', async () => {
      masterDb.query = async (sql, params) => {
        if (params[1] === 'field_sales_visits') {
          return {
            rowCount: 1,
            rows: [
              {
                code: 'field_sales_visits',
                category_code: 'INDUSTRY',
                is_core: false,
                active: true,
                parent_id: 'some-parent-uuid',
                parent_code: 'field_sales',
                enabled: false,
              },
            ],
          };
        }
        // Query for parent_code = 'field_sales'
        return {
          rowCount: 0, // parent not enabled
          rows: [],
        };
      };

      const middleware = requireFeature('field_sales_visits');
      const { req, res, next, getStatusCode, isNextCalled } = createMockHttp({
        auth: { type: 'tenant', panel: 'employee', tenantId: '5d2e3c63-e2d9-4347-982d-0f5e8ebcd3a2' },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), false);
      assert.strictEqual(getStatusCode(), 403);
    });
  });

  describe('4. Role & Tenant Isolation Guarantees', () => {
    it('Client Admin CANNOT bypass a disabled module', async () => {
      masterDb.query = async () => ({
        rowCount: 1,
        rows: [
          {
            code: 'sales_reports',
            category_code: 'COMMON',
            is_core: false,
            active: true,
            parent_id: null,
            parent_code: null,
            enabled: false,
          },
        ],
      });

      const middleware = requireFeature('sales_reports');
      const { req, res, next, getStatusCode } = createMockHttp({
        auth: {
          type: 'tenant',
          panel: 'client_admin',
          userId: 'admin-uuid',
          user: { is_client_admin: true },
          tenantId: 'tenant-1',
        },
      });

      await middleware(req, res, next);

      assert.strictEqual(getStatusCode(), 403, 'Client Admin must not bypass disabled module');
    });

    it('Super Admin (platform user) bypasses tenant feature restrictions', async () => {
      const middleware = requireFeature('sales_reports');
      const { req, res, next, isNextCalled } = createMockHttp({
        auth: {
          type: 'platform',
          panel: 'super_admin',
          user: { role: 'super_admin' },
        },
      });

      await middleware(req, res, next);

      assert.strictEqual(isNextCalled(), true, 'Super Admin platform user bypasses feature check');
    });

    it('Tenant A enabled module does not enable for Tenant B', async () => {
      masterDb.query = async (sql, params) => {
        const tenantId = params[0];
        const isTenantA = tenantId === 'tenant-a';
        return {
          rowCount: 1,
          rows: [
            {
              code: 'field_sales',
              category_code: 'INDUSTRY',
              is_core: false,
              active: true,
              parent_id: null,
              parent_code: null,
              enabled: isTenantA,
            },
          ],
        };
      };

      const middleware = requireFeature('field_sales');

      // Tenant A request
      const httpA = createMockHttp({ auth: { type: 'tenant', tenantId: 'tenant-a' } });
      await middleware(httpA.req, httpA.res, httpA.next);
      assert.strictEqual(httpA.isNextCalled(), true, 'Tenant A should be allowed');

      // Tenant B request
      const httpB = createMockHttp({ auth: { type: 'tenant', tenantId: 'tenant-b' } });
      await middleware(httpB.req, httpB.res, httpB.next);
      assert.strictEqual(httpB.isNextCalled(), false, 'Tenant B should be denied');
      assert.strictEqual(httpB.getStatusCode(), 403);
    });
  describe('5. Option B - Client Admin Navigation Entitlements for Zero-Row Tenants', () => {
    const panelService = require('../src/modules/panel/panel.service');
    const panelRepository = require('../src/modules/panel/panel.repository');

    let originalGetAllSystemPermissions;
    let originalGetTenantEnabledFeatures;

    beforeEach(() => {
      originalGetAllSystemPermissions = panelRepository.getAllSystemPermissions;
      originalGetTenantEnabledFeatures = panelRepository.getTenantEnabledFeatures;
    });

    afterEach(() => {
      panelRepository.getAllSystemPermissions = originalGetAllSystemPermissions;
      panelRepository.getTenantEnabledFeatures = originalGetTenantEnabledFeatures;
    });

    it('Client Admin on zero-row tenant receives leads navigation item', async () => {
      // Mock Master DB: return lead_management as core module, others as non-core
      masterDb.query = async (sql) => {
        return {
          rowCount: 2,
          rows: [
            { code: 'lead_management', category_code: 'BASE', is_core: true, enabled: false },
            { code: 'contacts_accounts', category_code: 'COMMON', is_core: false, enabled: false }
          ]
        };
      };

      // Mock permissions: Client Admin has access to leads and contacts
      panelRepository.getAllSystemPermissions = async () => ({
        rows: [
          { permission_code: 'leads.view', module_name: 'leads', action_name: 'view', module: 'leads', action: 'view' },
          { permission_code: 'contacts.view', module_name: 'contacts', action_name: 'view', module: 'contacts', action: 'view' }
        ]
      });

      // Zero-row tenant: 0 rows returned from tenant_features
      panelRepository.getTenantEnabledFeatures = async () => ({
        rowCount: 0,
        rows: []
      });

      const mockAuth = {
        type: 'tenant',
        panel: 'client_admin',
        userId: 'admin-1',
        roleId: 'role-admin',
        tenantId: '00000000-0000-0000-0000-000000000001',
        user: { id: 'admin-1', is_client_admin: true, name: 'Admin' },
        tenantPool: { query: async () => ({ rowCount: 0, rows: [] }) }
      };

      const me = await panelService.getMe(mockAuth);
      const navKeys = (me.navigation || []).map(i => i.key);

      assert.strictEqual(navKeys.includes('leads'), true, 'Client Admin on zero-row tenant MUST receive leads');
    });

    it('Client Admin on zero-row tenant does NOT receive other optional modules', async () => {
      masterDb.query = async () => ({
        rowCount: 2,
        rows: [
          { code: 'lead_management', category_code: 'BASE', is_core: true, enabled: false },
          { code: 'contacts_accounts', category_code: 'COMMON', is_core: false, enabled: false }
        ]
      });

      panelRepository.getAllSystemPermissions = async () => ({
        rows: [
          { permission_code: 'leads.view', module_name: 'leads', action_name: 'view', module: 'leads', action: 'view' },
          { permission_code: 'contacts.view', module_name: 'contacts', action_name: 'view', module: 'contacts', action: 'view' }
        ]
      });

      panelRepository.getTenantEnabledFeatures = async () => ({
        rowCount: 0,
        rows: []
      });

      const mockAuth = {
        type: 'tenant',
        panel: 'client_admin',
        userId: 'admin-1',
        roleId: 'role-admin',
        tenantId: '00000000-0000-0000-0000-000000000001',
        user: { id: 'admin-1', is_client_admin: true, name: 'Admin' },
        tenantPool: { query: async () => ({ rowCount: 0, rows: [] }) }
      };

      const me = await panelService.getMe(mockAuth);
      const navKeys = (me.navigation || []).map(i => i.key);

      assert.strictEqual(navKeys.includes('contacts'), false, 'Zero-row tenant MUST NOT receive contacts');
      assert.strictEqual(navKeys.includes('accounts'), false, 'Zero-row tenant MUST NOT receive accounts');
    });

    it('explicitly disabled optional module remains hidden in navigation', async () => {
      masterDb.query = async () => ({
        rowCount: 2,
        rows: [
          { code: 'lead_management', category_code: 'BASE', is_core: true, enabled: true },
          { code: 'contacts_accounts', category_code: 'COMMON', is_core: false, enabled: false }
        ]
      });

      panelRepository.getAllSystemPermissions = async () => ({
        rows: [
          { permission_code: 'leads.view', module_name: 'leads', action_name: 'view', module: 'leads', action: 'view' },
          { permission_code: 'contacts.view', module_name: 'contacts', action_name: 'view', module: 'contacts', action: 'view' }
        ]
      });

      // Tenant with contacts_accounts explicitly not returned in enabled rows
      panelRepository.getTenantEnabledFeatures = async () => ({
        rowCount: 1,
        rows: [{ feature_code: 'lead_management', enabled: true }]
      });

      const mockAuth = {
        type: 'tenant',
        panel: 'client_admin',
        userId: 'admin-1',
        roleId: 'role-admin',
        tenantId: '5d2e3c63-e2d9-4347-982d-0f5e8ebcd3a2',
        user: { id: 'admin-1', is_client_admin: true, name: 'Admin' },
        tenantPool: { query: async () => ({ rowCount: 0, rows: [] }) }
      };

      const me = await panelService.getMe(mockAuth);
      const navKeys = (me.navigation || []).map(i => i.key);

      assert.strictEqual(navKeys.includes('leads'), true);
      assert.strictEqual(navKeys.includes('contacts'), false, 'Disabled module MUST remain hidden in navigation');
    });
  });
});
});
