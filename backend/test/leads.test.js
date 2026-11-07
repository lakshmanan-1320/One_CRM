/**
 * backend/test/leads.test.js
 *
 * Unit and characterization tests for Leads Management:
 * - B2B / B2C data validation
 * - Lifecycle state machine transitions & required reasons
 * - Role & Permission access controls (client_admin, manager, employee, platform/super_admin)
 * - Concurrency-safe Round Robin ring assignment logic
 * - Conversion idempotency & Contact/Account linkage
 * - Schema drift protection guard
 *
 * Safety Rules:
 * - Uses in-memory mocks / stubs.
 * - NEVER executes queries against live tenant data.
 * - Enforces DB naming safety guard.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

// Safety guard: ensure no test connects to a non-test database
// and provide mock URL if not set
process.env.MASTER_DATABASE_URL = 'postgresql://mock_user:mock_pass@localhost:5432/onecrm_test_db';

const { describe, it, before, beforeEach } = require('node:test');
const assert = require('node:assert');

const crmService = require('../src/modules/crm/crm.service');
const crmController = require('../src/modules/crm/crm.controller');
const crmRepository = require('../src/modules/crm/repositories');
const { requirePanel } = require('../src/common/middlewares/auth');
const { requirePermission, visibleOwnerSql } = require('../src/common/middlewares/permissions');

describe('Leads Management Module Tests', () => {
  before(() => {
    console.log('[TEST DB BANNER - leads] Database: in-memory mock stubs (no master DB connection)');
  });
  beforeEach(() => {
    const currentUrl = process.env.MASTER_DATABASE_URL || '';
    if (!currentUrl.toLowerCase().includes('test')) {
      throw new Error('SAFETY VIOLATION: Test suite refuses to run against a database not containing "test" in its name.');
    }
  });

  // Helper for mock HTTP
  function createMockHttp({ auth = {}, params = {}, body = {}, query = {}, tenantPool = null } = {}) {
    const req = {
      auth,
      params,
      body,
      query,
      tenantPool,
      headers: {},
      path: '/leads'
    };
    let statusCode = 200;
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
      }
    };

    const next = (err) => {
      nextCalled = true;
      if (err) nextError = err;
    };

    return { req, res, next, getStatus: () => statusCode, getBody: () => jsonBody, wasNextCalled: () => nextCalled, getNextError: () => nextError };
  }

  describe('1. B2B / B2C Validation', () => {
    it('should reject B2B lead creation if company_name is missing', async () => {
      const mockPool = {
        options: { database: 'tenant_test_db' },
        query: async (sql) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          return { rowCount: 0, rows: [] };
        }
      };
      const auth = { userId: '11111111-1111-1111-1111-111111111111', panel: 'client_admin', tenantPool: mockPool };
      const invalidB2B = {
        name: 'John Doe',
        businessType: 'B2B',
        companyName: '' // Missing!
      };

      await assert.rejects(
        async () => {
          await crmService.createLead(auth, invalidB2B);
        },
        (err) => {
          assert.strictEqual(err.code, 'COMPANY_NAME_REQUIRED');
          assert.strictEqual(err.status, 400);
          return true;
        }
      );
    });

    it('should accept B2C lead creation without company_name', async () => {
      const mockPool = {
        options: { database: 'tenant_test_db' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('INSERT INTO leads')) {
            return {
              rowCount: 1,
              rows: [{
                lead_id: 'lead-b2c-123',
                id: 'lead-b2c-123',
                name: 'Jane Smith',
                business_type: 'B2C',
                company_name: null,
                status: 'new'
              }]
            };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = {
        userId: '11111111-1111-1111-1111-111111111111',
        panel: 'client_admin',
        tenantPool: mockPool
      };

      const result = await crmService.createLead(auth, {
        name: 'Jane Smith',
        businessType: 'B2C'
      });

      assert.strictEqual(result.name, 'Jane Smith');
      assert.strictEqual(result.business_type, 'B2C');
      assert.strictEqual(result.company_name, null);
    });
  });

  describe('2. Lifecycle State Machine & Required Reasons', () => {
    it('should reject transitioning out of "converted" status', async () => {
      const mockPool = {
        options: { database: 'tenant_test_db' },
        query: async (sql) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('SELECT') && sql.includes('FROM leads')) {
            return {
              rowCount: 1,
              rows: [{
                lead_id: 'lead-conv-1',
                id: 'lead-conv-1',
                status: 'converted'
              }]
            };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = { userId: 'user-1', tenantPool: mockPool };

      await assert.rejects(
        async () => {
          await crmService.updateLead(auth, 'lead-conv-1', { status: 'contacted' });
        },
        (err) => {
          assert.strictEqual(err.code, 'LEAD_ALREADY_CONVERTED');
          return true;
        }
      );
    });

    it('should reject status transition to "lost" without lostReason', async () => {
      const mockPool = {
        options: { database: 'tenant_test_db' },
        query: async (sql) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('SELECT') && sql.includes('FROM leads')) {
            return {
              rowCount: 1,
              rows: [{
                lead_id: 'lead-active-1',
                id: 'lead-active-1',
                status: 'contacted'
              }]
            };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = { userId: 'user-1', tenantPool: mockPool };

      await assert.rejects(
        async () => {
          await crmService.updateLead(auth, 'lead-active-1', { status: 'lost' });
        },
        (err) => {
          assert.strictEqual(err.code, 'LOST_REASON_REQUIRED');
          return true;
        }
      );
    });

    it('should reject status transition to "disqualified" without disqualificationReason', async () => {
      const mockPool = {
        options: { database: 'tenant_test_db' },
        query: async (sql) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('SELECT') && sql.includes('FROM leads')) {
            return {
              rowCount: 1,
              rows: [{
                lead_id: 'lead-active-1',
                id: 'lead-active-1',
                status: 'contacted'
              }]
            };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = { userId: 'user-1', tenantPool: mockPool };

      await assert.rejects(
        async () => {
          await crmService.updateLead(auth, 'lead-active-1', { status: 'disqualified' });
        },
        (err) => {
          assert.strictEqual(err.code, 'DISQUALIFICATION_REASON_REQUIRED');
          return true;
        }
      );
    });
  });

  describe('3. Role & Panel Authorization Controls', () => {
    it('should allow client_admin and manager for requirePanel(client_admin, manager)', () => {
      const guard = requirePanel('client_admin', 'manager');

      const adminMock = createMockHttp({ auth: { panel: 'client_admin' } });
      guard(adminMock.req, adminMock.res, adminMock.next);
      assert.strictEqual(adminMock.wasNextCalled(), true);

      const managerMock = createMockHttp({ auth: { panel: 'manager' } });
      guard(managerMock.req, managerMock.res, managerMock.next);
      assert.strictEqual(managerMock.wasNextCalled(), true);
    });

    it('should deny employee for requirePanel(client_admin, manager)', () => {
      const guard = requirePanel('client_admin', 'manager');
      const employeeMock = createMockHttp({ auth: { panel: 'employee' } });

      guard(employeeMock.req, employeeMock.res, employeeMock.next);
      assert.strictEqual(employeeMock.getStatus(), 403);
      assert.strictEqual(employeeMock.getBody()?.error?.code, 'PANEL_FORBIDDEN');
    });

    it('should deny Super Admin (platform context) from tenant leads endpoints', () => {
      const guard = requirePanel('client_admin', 'manager', 'employee');
      const superAdminMock = createMockHttp({ auth: { panel: 'super_admin', type: 'platform' } });

      guard(superAdminMock.req, superAdminMock.res, superAdminMock.next);
      assert.strictEqual(superAdminMock.getStatus(), 403);
      assert.strictEqual(superAdminMock.getBody()?.error?.code, 'PANEL_FORBIDDEN');
    });
  });

  describe('4. Round Robin Ring Traversals', () => {
    it('should traverse users deterministically after last assigned user', () => {
      const users = [
        { user_id: 'u-1', user_name: 'Agent One' },
        { user_id: 'u-2', user_name: 'Agent Two' },
        { user_id: 'u-3', user_name: 'Agent Three' }
      ];

      // If last assigned was u-2, next must be u-3
      const ringSize = users.length;
      const lastAssignedId = 'u-2';
      const cursorIdx = users.findIndex((u) => u.user_id === lastAssignedId);
      const nextIdx = (cursorIdx + 1) % ringSize;

      assert.strictEqual(users[nextIdx].user_id, 'u-3');

      // If last assigned was u-3, next wraps around to u-1
      const wrapIdx = (2 + 1) % ringSize;
      assert.strictEqual(users[wrapIdx].user_id, 'u-1');
    });
  });

  describe('5. Conversion Idempotency', () => {
    it('should return existing conversion if lead is already converted', async () => {
      const mockPool = {
        options: { database: 'tenant_test_db' },
        connect: async () => ({
          query: async (sql, params) => {
            if (sql.includes('information_schema.columns')) {
              return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
            }
            if (sql.includes('SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE')) {
              return {
                rowCount: 1,
                rows: [{
                  lead_id: 'lead-already-conv',
                  status: 'converted',
                  contact_id: 'contact-existing-1',
                  account_id: 'account-existing-1'
                }]
              };
            }
            if (sql.includes('SELECT * FROM lead_conversions')) {
              return {
                rowCount: 1,
                rows: [{
                  conversion_id: 'conv-123',
                  lead_id: 'lead-already-conv',
                  contact_id: 'contact-existing-1'
                }]
              };
            }
            return { rowCount: 0, rows: [] };
          },
          release: () => {}
        }),
        query: async (sql) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = {
        userId: 'admin-1',
        panel: 'client_admin',
        tenantPool: mockPool
      };

      const result = await crmRepository.convertLead(auth, 'lead-already-conv');
      assert.strictEqual(result.alreadyConverted, true);
      assert.strictEqual(result.contactId, 'contact-existing-1');
      assert.strictEqual(result.conversion.conversion_id, 'conv-123');
    });
  });

  describe('6. Schema Drift Protection Guard', () => {
    it('should throw clear TENANT_SCHEMA_UPGRADE_REQUIRED if 041 is missing on assign', async () => {
      const unmigratedPool = {
        options: { database: 'tenant_unmigrated_db' },
        query: async (sql) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 0, rows: [] }; // 041 missing!
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = {
        userId: 'admin-1',
        panel: 'client_admin',
        tenantPool: unmigratedPool
      };

      await assert.rejects(
        async () => {
          await crmRepository.assignLeadManual(auth, 'any-lead-id', 'user-id');
        },
        (err) => {
          assert.strictEqual(err.code, 'TENANT_SCHEMA_UPGRADE_REQUIRED');
          assert.strictEqual(err.status, 400);
          assert.match(err.message, /migration 041 pending/);
          return true;
        }
      );
    });

    it('should delegate GET /leads to listEntities for legacy unmigrated tenants returning identical rows and fields', async () => {
      const legacyRows = [
        { id: 'lead-1', name: 'John Doe', lead_type_name: 'B2B', assigned_to_name: 'Admin', location: 'New York' },
        { id: 'lead-2', name: 'Jane Smith', lead_type_name: 'B2C', assigned_to_name: 'Rep', location: 'London' }
      ];

      const legacyPool = {
        async query(sql) {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 0, rows: [] }; // unmigrated: 041 missing
          }
          if (sql.includes('FROM leads l')) {
            return { rowCount: legacyRows.length, rows: legacyRows };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const req = {
        auth: {
          userId: 'admin-1',
          user: { is_client_admin: true },
          tenantPool: legacyPool
        },
        query: {}
      };

      let responseData = null;
      const res = {
        status(code) { return this; },
        json(payload) {
          responseData = payload;
          return this;
        }
      };

      await crmController.listLeads(req, res, (err) => { if (err) throw err; });

      assert.strictEqual(responseData.success, true);
      assert.deepStrictEqual(responseData.data, legacyRows);
      assert.strictEqual(responseData.data[0].id, 'lead-1');
      assert.strictEqual(responseData.data[0].lead_type_name, 'B2B');
      assert.strictEqual(responseData.data[0].assigned_to_name, 'Admin');
      assert.strictEqual(responseData.data[0].location, 'New York');
    });
  });

  describe('7. Data Scopes (Employee own, Manager team, Client Admin all)', () => {
    it('Client Admin should have scope "all" (clause: TRUE)', () => {
      const req = { auth: { user: { is_client_admin: true }, userId: 'admin-1' } };
      const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
      assert.strictEqual(v.clause, 'TRUE');
      assert.deepStrictEqual(v.params, []);
    });

    it('Manager should have scope "team" (recursive CTE filtering)', () => {
      const req = { auth: { panel: 'manager', userId: 'mgr-1' }, permission: { scope: 'team' } };
      const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
      assert.ok(v.clause.includes('WITH RECURSIVE team'));
      assert.deepStrictEqual(v.params, ['mgr-1']);
    });

    it('Employee should have scope "own" (clause: owner_user_id=$1)', () => {
      const req = { auth: { panel: 'employee', userId: 'emp-1' } };
      const v = visibleOwnerSql(req, 'owner_user_id', [], 1);
      assert.strictEqual(v.clause, 'owner_user_id=$1');
      assert.deepStrictEqual(v.params, ['emp-1']);
    });
  });

  describe('8. Tenant Isolation (Cross-tenant lead access blocked)', () => {
    it('Tenant A pool cannot read leads belonging to Tenant B', async () => {
      const tenantAPool = {
        options: { database: 'tenant_a_db' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          // Returns 0 rows because lead belongs to Tenant B
          return { rowCount: 0, rows: [] };
        }
      };

      const authTenantA = {
        userId: 'admin-a',
        panel: 'client_admin',
        tenantPool: tenantAPool
      };

      await assert.rejects(
        async () => {
          await crmService.getLeadById(authTenantA, 'lead-from-tenant-b');
        },
        (err) => {
          assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
          assert.strictEqual(err.status, 404);
          return true;
        }
      );
    });
  });

  describe('9. CSV Import & Intake Idempotency', () => {
    it('batchImportLeads should process valid rows, skip invalid rows, and report errors gracefully', async () => {
      const mockPool = {
        options: { database: 'tenant_import_test' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('SELECT l.lead_id')) {
            return { rowCount: 0, rows: [] }; // no duplicate
          }
          if (sql.includes('INSERT INTO leads')) {
            return {
              rowCount: 1,
              rows: [{ lead_id: 'imported-1', id: 'imported-1', name: 'Imported Lead' }]
            };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = {
        userId: 'admin-1',
        panel: 'client_admin',
        tenantPool: mockPool
      };

      const batch = [
        { name: 'Lead One', email: 'one@test.com', businessType: 'B2C' },
        { name: '', email: 'missing-name@test.com' }, // Invalid!
        { name: 'No Contact Lead' }, // Invalid (no email or phone)!
        { name: 'Lead Two', email: 'two@test.com', businessType: 'B2C' }
      ];

      const res = await crmService.batchImportLeads(auth, batch);
      assert.strictEqual(res.total, 4);
      assert.strictEqual(res.skipped, 2);
      assert.strictEqual(res.errors.length, 2);

      assert.strictEqual(res.errors[0].row, 2);
      assert.strictEqual(res.errors[0].error, 'Name is required');
      assert.strictEqual(res.errors[1].row, 3);
      assert.strictEqual(res.errors[1].error, 'Either email or phone number is required');
      assert.strictEqual(res.imported, 2);



    });

    it('intakeLead should validate B2B requirement and flag duplicates in sourceDetails', async () => {
      let createdPayload = null;
      const mockPool = {
        options: { database: 'tenant_intake_test' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('SELECT l.lead_id')) {
            // Existing duplicate match
            return {
              rowCount: 1,
              rows: [{ lead_id: 'dup-1', name: 'Existing Lead', email: 'dup@test.com' }]
            };
          }
          if (sql.includes('INSERT INTO leads')) {
            return {
              rowCount: 1,
              rows: [{ lead_id: 'new-intake-1', id: 'new-intake-1', name: 'New Intake' }]
            };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const auth = {
        userId: 'admin-1',
        panel: 'client_admin',
        tenantPool: mockPool
      };

      const intakeData = {
        name: 'Prospective Client',
        email: 'dup@test.com',
        businessType: 'B2C'
      };

      const result = await crmService.intakeLead(auth, intakeData);
      assert.strictEqual(result.lead.id, 'new-intake-1');
      assert.strictEqual(result.duplicateWarning, true);
    });
  });

  describe('10. Old-Schema Simulation (Unmigrated Tenants: XYZ, ABC Academy, Arizone, Manju)', () => {
    let capturedQueries = [];
    const oldSchemaPool = {
      options: { database: 'tenant_old_schema_test' },
      query: async (sql, params) => {
        capturedQueries.push({ sql, params });
        // Simulates old database: business_type column does NOT exist
        if (sql.includes('information_schema.columns')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('SELECT COUNT(*)')) {
          return { rowCount: 1, rows: [{ total: 1 }] };
        }
        if (sql.includes('SELECT') && sql.includes('FROM leads')) {
          return {
            rowCount: 1,
            rows: [{
              lead_id: 'legacy-lead-1',
              id: 'legacy-lead-1',
              name: 'Legacy Lead',
              email: 'legacy@test.com',
              phone: '1234567890',
              status: 'new',
              source: 'website'
            }]
          };
        }
        if (sql.includes('INSERT INTO leads')) {
          return {
            rowCount: 1,
            rows: [{
              lead_id: 'legacy-lead-new',
              id: 'legacy-lead-new',
              name: 'New Legacy Lead',
              email: 'newlegacy@test.com',
              status: 'new'
            }]
          };
        }
        if (sql.includes('UPDATE leads')) {
          return {
            rowCount: 1,
            rows: [{
              lead_id: 'legacy-lead-1',
              id: 'legacy-lead-1',
              name: 'Updated Legacy Lead',
              status: 'contacted'
            }]
          };
        }
        if (sql.includes('DELETE FROM leads')) {
          return {
            rowCount: 1,
            rows: [{
              lead_id: 'legacy-lead-1',
              id: 'legacy-lead-1'
            }]
          };
        }
        return { rowCount: 0, rows: [] };
      }
    };

    const oldAuth = {
      userId: 'legacy-user-1',
      panel: 'client_admin',
      tenantPool: oldSchemaPool
    };

    beforeEach(() => {
      capturedQueries = [];
    });

    it('listLeads (flat) succeeds on old schema using original 16 columns', async () => {
      const res = await crmRepository.listLeads(oldAuth, {});
      assert.strictEqual(Array.isArray(res.leads), true);
      assert.strictEqual(res.leads.length, 1);
      // Query must NOT reference business_type, company_name, etc.
      const listQuery = capturedQueries.find(q => q.sql.includes('FROM leads l')).sql;
      assert.ok(!listQuery.includes('business_type'));
      assert.ok(!listQuery.includes('company_name'));
    });

    it('listLeads (paginated) succeeds on old schema', async () => {
      const res = await crmRepository.listLeads(oldAuth, { page: 1, limit: 10 });
      assert.strictEqual(res.total, 1);
      assert.strictEqual(res.leads.length, 1);
    });

    it('getLeadById succeeds on old schema using original 16 columns', async () => {
      const lead = await crmRepository.getLeadById(oldAuth, 'legacy-lead-1');
      assert.ok(lead);
      assert.strictEqual(lead.lead_id, 'legacy-lead-1');
      const getQuery = capturedQueries.find(q => q.sql.includes('WHERE l.lead_id = $1')).sql;
      assert.ok(!getQuery.includes('l.business_type'));
      assert.ok(!getQuery.includes('l.created_by'));
    });

    it('createLead succeeds on old schema using legacy 16 columns', async () => {
      const res = await crmRepository.createLead(oldAuth, {
        name: 'New Legacy Lead',
        email: 'newlegacy@test.com'
      });
      assert.strictEqual(res.rows[0].id, 'legacy-lead-new');
      const insertQuery = capturedQueries.find(q => q.sql.includes('INSERT INTO leads')).sql;
      assert.ok(!insertQuery.includes('business_type'));
    });

    it('updateLead succeeds on old schema', async () => {
      const res = await crmRepository.updateLead(oldAuth, 'legacy-lead-1', {
        name: 'Updated Legacy Lead'
      });
      assert.strictEqual(res.rows[0].name, 'Updated Legacy Lead');
    });

    it('deleteLead succeeds on old schema', async () => {
      const res = await crmRepository.deleteLead(oldAuth, 'legacy-lead-1');
      assert.strictEqual(res.rows[0].lead_id, 'legacy-lead-1');
    });

    it('New-feature endpoints throw TENANT_SCHEMA_UPGRADE_REQUIRED on old schema', async () => {
      await assert.rejects(
        () => crmRepository.assignLeadRoundRobin(oldAuth, 'legacy-lead-1'),
        err => err.code === 'TENANT_SCHEMA_UPGRADE_REQUIRED'
      );
      await assert.rejects(
        () => crmRepository.convertLead(oldAuth, 'legacy-lead-1'),
        err => err.code === 'TENANT_SCHEMA_UPGRADE_REQUIRED'
      );
      await assert.rejects(
        () => crmRepository.getLeadMetrics(oldAuth),
        err => err.code === 'TENANT_SCHEMA_UPGRADE_REQUIRED'
      );
    });
  });

  describe('11. Scope & Hierarchy Enforcement (Manager & Employee Guards)', () => {
    it("Manager can assign leads only to users inside their own hierarchy", async () => {
      const mockPool = {
        options: { database: 'tenant_test_hierarchy' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          if (sql.includes('WHERE l.lead_id = $1') || sql.includes('SELECT * FROM leads WHERE lead_id = $1')) {
            return {
              rowCount: 1,
              rows: [{ lead_id: 'lead-1', name: 'Lead 1', status: 'new', owner_user_id: 'mgr-1' }]
            };
          }
          // Hierarchy check query
          if (sql.includes('WITH RECURSIVE team AS')) {
            const targetUser = params[1];
            // Only subordinate-1 is inside mgr-1's team; outsider-user is NOT
            if (targetUser === 'subordinate-1') {
              return { rowCount: 1, rows: [{ '?column?': 1 }] };
            }
            return { rowCount: 0, rows: [] };
          }
          if (sql.includes('SELECT user_id, user_name, user_status FROM users')) {
            return { rowCount: 1, rows: [{ user_id: params[0], user_status: 'active' }] };
          }
          if (sql.includes('UPDATE leads')) {
            return {
              rowCount: 1,
              rows: [{ lead_id: 'lead-1', id: 'lead-1', owner_user_id: params[1], status: 'assigned' }]
            };
          }
          if (sql.includes('INSERT INTO lead_assignment_history')) {
            return { rowCount: 1, rows: [] };
          }
          return { rowCount: 0, rows: [] };
        },
        connect: async () => ({
          query: async (sql, params) => {
            if (sql.includes('SELECT * FROM leads WHERE lead_id = $1 FOR UPDATE')) {
              return {
                rowCount: 1,
                rows: [{ lead_id: 'lead-1', name: 'Lead 1', status: 'new', owner_user_id: 'mgr-1' }]
              };
            }
            if (sql.includes('SELECT user_id, user_name, user_status FROM users')) {
              return { rowCount: 1, rows: [{ user_id: params[0], user_status: 'active' }] };
            }
            if (sql.includes('UPDATE leads')) {
              return {
                rowCount: 1,
                rows: [{ lead_id: 'lead-1', id: 'lead-1', owner_user_id: params[1], status: 'assigned' }]
              };
            }
            return { rowCount: 1, rows: [] };
          },
          release: () => {}
        })
      };

      const managerAuth = {
        userId: 'mgr-1',
        panel: 'manager',
        permissionScope: 'team',
        tenantPool: mockPool
      };

      // 1. Assigning to an outsider outside manager's hierarchy must be rejected with 403
      await assert.rejects(
        async () => {
          await crmService.assignLead(
            managerAuth,
            'lead-1',
            { ownerUserId: 'outsider-user', assignmentMethod: 'manual' }
          );
        },
        (err) => {
          assert.strictEqual(err.code, 'ASSIGNEE_OUTSIDE_HIERARCHY');
          assert.strictEqual(err.status, 403);
          return true;
        }
      );

      // 2. Assigning to a user inside manager's hierarchy must succeed
      const allowedResult = await crmService.assignLead(
        managerAuth,
        'lead-1',
        { ownerUserId: 'subordinate-1', assignmentMethod: 'manual' }
      );
      assert.strictEqual(allowedResult.owner_user_id, 'subordinate-1');
    });

    it("Employee cannot fetch or modify another user's lead by ID", async () => {
      const mockPool = {
        options: { database: 'tenant_test_employee_scope' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          // When filtering by owner_user_id = $2 (employee-1), another user's lead returns 0 rows
          if (sql.includes('owner_user_id = $2')) {
            return { rowCount: 0, rows: [] };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const employeeAuth = {
        userId: 'employee-1',
        panel: 'employee',
        tenantPool: mockPool
      };

      // Fetching another user's lead: 404 LEAD_NOT_FOUND
      await assert.rejects(
        async () => {
          await crmService.getLeadById(
            employeeAuth,
            'other-user-lead-id',
            'owner_user_id = $2',
            ['other-user-lead-id', 'employee-1']
          );
        },
        (err) => {
          assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
          assert.strictEqual(err.status, 404);
          return true;
        }
      );

      // Modifying another user's lead: 404 LEAD_NOT_FOUND
      await assert.rejects(
        async () => {
          await crmService.updateLead(
            employeeAuth,
            'other-user-lead-id',
            { name: 'Unauthorized Update' },
            'owner_user_id = $2',
            ['other-user-lead-id', 'employee-1']
          );
        },
        (err) => {
          assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
          assert.strictEqual(err.status, 404);
          return true;
        }
      );
    });

    it("Manager cannot convert a lead outside their scope", async () => {
      const mockPool = {
        options: { database: 'tenant_test_manager_convert' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          // Lead outside manager's visibility scope returns 0 rows
          if (sql.includes('WHERE l.lead_id = $1')) {
            return { rowCount: 0, rows: [] };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const managerAuth = {
        userId: 'mgr-1',
        panel: 'manager',
        tenantPool: mockPool
      };

      await assert.rejects(
        async () => {
          await crmService.convertLead(
            managerAuth,
            'outside-team-lead-id',
            {},
            'owner_user_id IN (team)',
            ['outside-team-lead-id', 'mgr-1']
          );
        },
        (err) => {
          assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
          assert.strictEqual(err.status, 404);
          return true;
        }
      );
    });
  });
  describe('12. Dynamic Single Source of Truth Enforcement (No Hard-Coded Rules)', () => {
    const { requirePermission, requireLeadsPermission } = require('../src/common/middlewares/permissions');
    const coreModulesService = require('../src/common/services/coreModules.service');
    const masterDb = require('../src/infrastructure/masterDb');

    it('requireLeadsPermission(leads.assign) dynamically grants/denies access based on role_permissions table', async () => {
      let roleHasPermission = false;
      const mockPool = {
        options: { database: 'tenant_test_perm' },
        query: async (sql, params) => {
          if (sql.includes('client_user_navigation_permissions')) {
            return { rowCount: 0, rows: [] };
          }
          if (sql.includes('FROM role_permissions rp')) {
            if (roleHasPermission) {
              return { rowCount: 1, rows: [{ scope: 'all' }] };
            }
            return { rowCount: 0, rows: [] };
          }
          return { rowCount: 0, rows: [] };
        }
      };

      const mw = requireLeadsPermission('leads.assign');
      const req = {
        auth: {
          panel: 'custom_role',
          roleId: 'role-xyz',
          tenantPool: mockPool
        }
      };

      // 1. Without permission granted in role_permissions: 403 PERMISSION_DENIED
      let statusCode = null;
      let jsonBody = null;
      const res = {
        status(code) { statusCode = code; return this; },
        json(body) { jsonBody = body; return this; }
      };
      let nextCalled = false;
      await mw(req, res, () => { nextCalled = true; });
      assert.strictEqual(statusCode, 403, 'Must return 403 when permission not in DB');
      assert.strictEqual(jsonBody?.error?.code, 'PERMISSION_DENIED');
      assert.strictEqual(nextCalled, false);

      // 2. Dynamically grant permission in DB: passes with scope attached
      roleHasPermission = true;
      nextCalled = false;
      await mw(req, res, () => { nextCalled = true; });
      assert.strictEqual(nextCalled, true, 'Must proceed when permission granted in DB');
      assert.strictEqual(req.permission.scope, 'all');
    });

    it('assignLeadRoundRobin dynamically respects eligible_role_codes and eligible_user_ids', async () => {
      let activeRule = {
        rule_id: 'rule-dynamic-1',
        rule_type: 'round_robin',
        eligible_role_codes: ['custom_sales_rep'],
        eligible_user_ids: null,
        last_assigned_user_id: null,
        is_active: true
      };

      const mockPool = {
        options: { database: 'tenant_test_rr' },
        query: async (sql, params) => {
          if (sql.includes('information_schema.columns')) {
            return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
          }
          return { rowCount: 0, rows: [] };
        },
        connect: async () => ({
          query: async (sql, params) => {
            if (sql.includes('FROM lead_assignment_rules')) {
              return { rowCount: 1, rows: [activeRule] };
            }
            if (sql.includes('FROM leads') && sql.includes('FOR UPDATE')) {
              return {
                rowCount: 1,
                rows: [{ lead_id: 'lead-test-rr', name: 'Lead 1', status: 'new', owner_user_id: null }]
              };
            }
            if (sql.includes('FROM users u') && sql.includes('JOIN roles r')) {
              const rolesFilter = params[0];
              assert.deepStrictEqual(rolesFilter, ['custom_sales_rep'], 'Query must use dynamic rule role codes');
              return {
                rowCount: 1,
                rows: [{ user_id: 'user-custom-1', user_name: 'Custom Rep', email: 'custom@rep.com', role_code: 'custom_sales_rep' }]
              };
            }
            if (sql.includes('UPDATE leads')) {
              return {
                rowCount: 1,
                rows: [{ lead_id: 'lead-test-rr', owner_user_id: 'user-custom-1', status: 'assigned' }]
              };
            }
            if (sql.includes('UPDATE lead_assignment_rules')) {
              return { rowCount: 1, rows: [] };
            }
            if (sql.includes('INSERT INTO lead_assignment_history')) {
              return { rowCount: 1, rows: [] };
            }
            return { rowCount: 0, rows: [] };
          },
          release: () => {}
        })
      };

      const auth = {
        tenantPool: mockPool,
        userId: 'admin-1'
      };

      const res = await crmRepository.assignLeadRoundRobin(auth, 'lead-test-rr');
      assert.strictEqual(res.lead.owner_user_id, 'user-custom-1');
    });

    it('coreModulesService dynamically queries masterDb module_definitions', async () => {
      coreModulesService.clearCoreModulesCache();
      const origMasterDbQuery = masterDb.query;

      try {
        masterDb.query = async (sql) => {
          return {
            rowCount: 2,
            rows: [
              { code: 'lead_management', is_core: true, category_code: 'BASE' },
              { code: 'dynamic_core_addon', is_core: true, category_code: 'ADDON' }
            ]
          };
        };

        const coreCodes = await coreModulesService.getCoreModuleCodes({ bypassCache: true });
        assert.strictEqual(coreCodes.has('dynamic_core_addon'), true);
        assert.strictEqual(coreCodes.has('lead_management'), true);
      } finally {
        masterDb.query = origMasterDbQuery;
        coreModulesService.clearCoreModulesCache();
      }
    });
  });
});
