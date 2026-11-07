/**
 * backend/test/leads-features.test.js
 *
 * Unit tests for Phase 3 Lead Management features (L1–L6) & schema drift handling:
 * - L1: Access control scoping on getLeadById and getLeadTimeline (employee, manager, admin)
 * - L2: Scoped lead views & counts (All, My, Unassigned, Team) & team progress
 * - L3: Follow-ups (create, next_followup_at calculation, status update, snooze, filters)
 * - L4: Timeline quick actions (notes, calls, system events) decoupled from standalone modules
 * - L5: Bulk tools (bulk assign with history & audit, CSV export)
 * - L6: Soft delete & Recycle bin (soft delete, restore, permanent delete, 9 queries exclusion)
 * - Schema Drift: Old-schema tenant without 053 returns TENANT_SCHEMA_UPGRADE_REQUIRED for new features
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

process.env.MASTER_DATABASE_URL = 'postgresql://mock_user:mock_pass@localhost:5432/onecrm_test_db';

const { describe, it, before, beforeEach } = require('node:test');
const assert = require('node:assert');

const crmService = require('../src/modules/crm/crm.service');
const crmController = require('../src/modules/crm/crm.controller');
const crmRepository = require('../src/modules/crm/repositories/leads.repository');
const { requirePanel } = require('../src/common/middlewares/auth');

describe('Phase 3: Lead Management Features (L1–L6) Tests', () => {
  before(() => {
    console.log('[TEST DB BANNER - leads-features] Database: in-memory mock stubs (no master DB connection)');
  });

  beforeEach(() => {
    const currentUrl = process.env.MASTER_DATABASE_URL || '';
    if (!currentUrl.toLowerCase().includes('test')) {
      throw new Error('SAFETY VIOLATION: Refusing to run on non-test DB.');
    }
    crmRepository._clearSchemaCache();
  });

  function createMockTenantPool({ dbName = 'tenant_test_db', has053 = true, customQueries = {} } = {}) {
    const defaultQueryHandler = async (sql, params = []) => {
      const sqlLower = sql.toLowerCase();
      const normalizedSql = sqlLower.replace(/\s+/g, ' ');

      // Check custom handler overrides first
      for (const [key, handler] of Object.entries(customQueries)) {
        const normalizedKey = key.toLowerCase().replace(/\s+/g, ' ');
        if (normalizedSql.includes(normalizedKey)) {
          return handler(sql, params);
        }
      }

      // Schema checks
      if (sqlLower.includes('information_schema.columns')) {
        if (sqlLower.includes('deleted_at')) {
          return {
            rowCount: has053 ? 1 : 0,
            rows: has053 ? [{ column_name: 'deleted_at' }] : []
          };
        }
        return { rowCount: 1, rows: [{ column_name: 'business_type' }] };
      }

      // Default mock responses for leads
      if (sqlLower.includes('select') && sqlLower.includes('from leads')) {
        if (sqlLower.includes('count(')) {
          return { rowCount: 1, rows: [{ all_count: 42, my_count: 12, unassigned_count: 5, team_count: 25, total: 1 }] };
        }
        return {
          rowCount: 1,
          rows: [{
            lead_id: 'lead-test-123',
            id: 'lead-test-123',
            name: 'Acme Prospect',
            email: 'prospect@acme.com',
            phone: '555-0100',
            status: 'NEW',
            source: 'website',
            owner_user_id: 'user-emp-1',
            owner_name: 'Alice Employee',
            deleted_at: null,
            next_followup_at: '2026-11-10T10:00:00Z',
            created_at: '2026-11-01T10:00:00Z'
          }]
        };
      }

      return { rowCount: 0, rows: [] };
    };

    return {
      options: { database: dbName },
      query: defaultQueryHandler,
      connect: async () => ({
        query: defaultQueryHandler,
        release: () => {}
      })
    };
  }

  function createMockHttp({ auth = {}, params = {}, body = {}, query = {}, tenantPool = null, permission = null } = {}) {
    const req = {
      auth: { ...auth, tenantPool },
      params,
      body,
      query,
      tenantPool,
      permission,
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
      json(b) {
        jsonBody = b;
        return this;
      },
      setHeader() {
        return this;
      },
      send(b) {
        jsonBody = b;
        return this;
      }
    };

    const next = (err) => {
      nextCalled = true;
      if (err) nextError = err;
    };

    return { req, res, next, getStatus: () => statusCode, getBody: () => jsonBody, wasNextCalled: () => nextCalled, getNextError: () => nextError };
  }

  describe('1. L1 Access Control Scoping', () => {
    it('denies employee access when requesting lead owned by another employee', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'from leads': () => ({ rowCount: 0, rows: [] })
        }
      });

      const http = createMockHttp({
        auth: { userId: 'user-emp-2', role: 'employee', managedUserIds: [] },
        permission: { scope: 'own' },
        params: { id: 'lead-test-123' },
        tenantPool: mockPool
      });

      await crmController.getLeadById(http.req, http.res, http.next);
      assert.strictEqual(http.wasNextCalled(), true);
      const err = http.getNextError();
      assert.strictEqual(err.status, 404);
      assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
    });

    it('denies employee access to timeline when lead is outside their scope', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'from leads': () => ({ rowCount: 0, rows: [] })
        }
      });

      const http = createMockHttp({
        auth: { userId: 'user-emp-2', role: 'employee', managedUserIds: [] },
        permission: { scope: 'own' },
        params: { id: 'lead-test-123' },
        tenantPool: mockPool
      });

      await crmController.getLeadTimeline(http.req, http.res, http.next);
      assert.strictEqual(http.wasNextCalled(), true);
      const err = http.getNextError();
      assert.strictEqual(err.status, 404);
      assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
    });

    it('allows manager access when lead is owned by a subordinate in managedUserIds', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'from leads': () => ({
            rowCount: 1,
            rows: [{
              lead_id: 'lead-test-123',
              id: 'lead-test-123',
              name: 'Subordinate Lead',
              owner_user_id: 'user-sub-1'
            }]
          })
        }
      });

      const http = createMockHttp({
        auth: { userId: 'user-mgr-1', role: 'manager', managedUserIds: ['user-sub-1'] },
        permission: { scope: 'team' },
        params: { id: 'lead-test-123' },
        tenantPool: mockPool
      });

      await crmController.getLeadById(http.req, http.res, http.next);
      assert.strictEqual(http.getStatus(), 200);
      assert.strictEqual(http.getBody().data.id, 'lead-test-123');
    });
  });

  describe('2. L2 Lead Views & Metrics', () => {
    it('returns server-side counts for all, my, unassigned, and team scopes', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'count(*) filter (where l.owner_user_id = $1)': () => ({
            rowCount: 1,
            rows: [{ all_count: 42, my_count: 12, unassigned_count: 5, team_count: 25 }]
          })
        }
      });

      const http = createMockHttp({
        auth: { userId: 'user-emp-1', role: 'employee', managedUserIds: [] },
        tenantPool: mockPool
      });

      await crmController.getLeadCounts(http.req, http.res, http.next);
      assert.strictEqual(http.getStatus(), 200);
      const counts = http.getBody().data;
      assert.strictEqual(counts.all, 42);
      assert.strictEqual(counts.my, 12);
      assert.strictEqual(counts.unassigned, 5);
      assert.strictEqual(counts.team, 25);
    });

    it('returns team progress grouped by team member', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'group by u.user_id, u.user_name': () => ({
            rowCount: 2,
            rows: [
              { user_id: 'u1', user_name: 'Alice', total_leads: 10, new_count: 3, in_progress_count: 5, converted_count: 2, lost_count: 0 },
              { user_id: 'u2', user_name: 'Bob', total_leads: 8, new_count: 1, in_progress_count: 4, converted_count: 3, lost_count: 0 }
            ]
          })
        }
      });

      const http = createMockHttp({
        auth: { userId: 'user-mgr-1', role: 'manager', managedUserIds: ['u1', 'u2'] },
        tenantPool: mockPool
      });

      await crmController.getTeamLeadsProgress(http.req, http.res, http.next);
      assert.strictEqual(http.getStatus(), 200);
      const team = http.getBody().data;
      assert.strictEqual(team.length, 2);
      assert.strictEqual(team[0].userName, 'Alice');
      assert.strictEqual(team[0].totalLeads, 10);
    });

    it('client admin team progress query is unscoped and includes all active users', async () => {
      let sqlSeen = '';
      const mockPool = createMockTenantPool({
        customQueries: {
          'group by u.user_id, u.user_name': (sql) => {
            sqlSeen = sql;
            return { rowCount: 1, rows: [{ user_id: 'u1', user_name: 'Alice', total_leads: 1 }] };
          }
        }
      });
      const http = createMockHttp({
        auth: { userId: 'admin-1', panel: 'client_admin', user: { is_client_admin: true } },
        tenantPool: mockPool
      });
      await crmController.getTeamLeadsProgress(http.req, http.res, http.next);
      assert.strictEqual(http.getStatus(), 200);
      assert.match(sqlSeen, /WHERE u\.user_status = 'active'/);
      assert.doesNotMatch(sqlSeen, /WITH RECURSIVE team/);
    });

    it('manager team progress query is limited to the manager recursive subtree', async () => {
      let sqlSeen = '';
      let paramsSeen = [];
      const mockPool = createMockTenantPool({
        customQueries: {
          'group by u.user_id, u.user_name': (sql, params) => {
            sqlSeen = sql;
            paramsSeen = params;
            return { rowCount: 1, rows: [{ user_id: 'mgr-1', user_name: 'Manager', total_leads: 1 }] };
          }
        }
      });
      const http = createMockHttp({
        auth: { userId: 'mgr-1', panel: 'manager' },
        tenantPool: mockPool,
        permission: { scope: 'team' }
      });
      await crmController.getTeamLeadsProgress(http.req, http.res, http.next);
      assert.strictEqual(http.getStatus(), 200);
      assert.match(sqlSeen, /u\.user_id IN \(WITH RECURSIVE team/);
      assert.deepStrictEqual(paramsSeen, ['mgr-1']);
    });

    it('employee is forbidden from the team progress route', () => {
      let status = null;
      let nextCalled = false;
      const req = { auth: { panel: 'employee' } };
      const res = { status(code) { status = code; return this; }, json(body) { this.body = body; return this; } };
      requirePanel('client_admin', 'manager')(req, res, () => { nextCalled = true; });
      assert.strictEqual(status, 403);
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(res.body.error.code, 'PANEL_FORBIDDEN');
    });
  });

  describe('3. L3 Follow-ups & Reminders', () => {
    it('creates lead follow-up and recalculates next_followup_at', async () => {
      let leadUpdated = false;
      const mockPool = createMockTenantPool({
        customQueries: {
          'insert into follow_ups': () => ({
            rowCount: 1,
            rows: [{
              follow_up_id: 'fu-001',
              entity_id: 'lead-test-123',
              scheduled_at: '2026-11-15T09:00:00Z',
              notes: 'Follow up on quote'
            }]
          }),
          'update leads set next_followup_at': () => {
            leadUpdated = true;
            return { rowCount: 1, rows: [] };
          }
        }
      });

      const result = await crmService.createLeadFollowUp(
        { userId: 'user-1', tenantPool: mockPool },
        'lead-test-123',
        { scheduledAt: '2026-11-15T09:00:00Z', notes: 'Follow up on quote' },
        'TRUE',
        []
      );

      assert.strictEqual(result.follow_up_id, 'fu-001');
      assert.strictEqual(leadUpdated, true);
    });

    it('updates follow-up status to completed and recomputes next_followup_at', async () => {
      let leadUpdated = false;
      const mockPool = createMockTenantPool({
        customQueries: {
          'update follow_ups': () => ({
            rowCount: 1,
            rows: [{
              follow_up_id: 'fu-001',
              entity_id: 'lead-test-123',
              status: 'completed'
            }]
          }),
          'update leads set next_followup_at': () => {
            leadUpdated = true;
            return { rowCount: 1, rows: [] };
          }
        }
      });

      const result = await crmService.updateFollowUpStatus(
        { userId: 'user-1', tenantPool: mockPool },
        'fu-001',
        'completed'
      );

      assert.strictEqual(result.status, 'completed');
      assert.strictEqual(leadUpdated, true);
    });

    it('snoozes a follow-up with reason code and shifts scheduled_at', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'update follow_ups': () => ({
            rowCount: 1,
            rows: [{
              follow_up_id: 'fu-001',
              entity_id: 'lead-test-123',
              scheduled_at: '2026-11-20T10:00:00Z',
              notes: 'Client requested reschedule\n[Snoozed: client_requested]'
            }]
          }),
          'update leads set next_followup_at': () => ({ rowCount: 1, rows: [] })
        }
      });

      const result = await crmService.snoozeFollowUp(
        { userId: 'user-1', tenantPool: mockPool },
        'fu-001',
        '2026-11-20T10:00:00Z',
        'client_requested'
      );

      assert.strictEqual(result.follow_up_id, 'fu-001');
      assert.match(result.notes, /client_requested/);
    });

    it('getMyFollowUps supports due_today, overdue, and upcoming filters', async () => {
      let executedSql = '';
      const mockPool = createMockTenantPool({
        customQueries: {
          'from follow_ups f': (sql) => {
            executedSql = sql;
            return {
              rowCount: 1,
              rows: [{ follow_up_id: 'fu-today', scheduled_at: new Date().toISOString() }]
            };
          }
        }
      });

      await crmService.getMyFollowUps({ userId: 'user-1', tenantPool: mockPool }, 'due_today');
      assert.match(executedSql, /scheduled_at >= CURRENT_DATE/);

      await crmService.getMyFollowUps({ userId: 'user-1', tenantPool: mockPool }, 'overdue');
      assert.match(executedSql, /scheduled_at < NOW\(\)/);

      await crmService.getMyFollowUps({ userId: 'user-1', tenantPool: mockPool }, 'upcoming');
      assert.match(executedSql, /scheduled_at >= NOW\(\)/);
    });
  });

  describe('4. L4 Timeline Quick Actions (Decoupled)', () => {
    it('creates lead note without requiring standalone notes module', async () => {
      let noteCreated = false;
      const mockPool = createMockTenantPool({
        customQueries: {
          'insert into notes': () => {
            noteCreated = true;
            return {
              rowCount: 1,
              rows: [{ id: 'note-001', entity_type: 'lead', entity_id: 'lead-test-123', body: 'Called client' }]
            };
          }
        }
      });

      const note = await crmService.createLeadNote(
        { userId: 'user-1', tenantPool: mockPool },
        'lead-test-123',
        'Called client',
        'TRUE',
        []
      );

      assert.strictEqual(noteCreated, true);
      assert.strictEqual(note.body, 'Called client');
    });

    it('creates lead call log without requiring standalone calls module', async () => {
      let callCreated = false;
      const mockPool = createMockTenantPool({
        customQueries: {
          'insert into calls': () => {
            callCreated = true;
            return {
              rowCount: 1,
              rows: [{ id: 'call-001', entity_type: 'lead', entity_id: 'lead-test-123', outcome: 'connected', direction: 'outbound' }]
            };
          }
        }
      });

      const call = await crmService.createLeadCall(
        { userId: 'user-1', tenantPool: mockPool },
        'lead-test-123',
        { outcome: 'connected', direction: 'outbound', duration_seconds: 120 },
        'TRUE',
        []
      );

      assert.strictEqual(callCreated, true);
      assert.strictEqual(call.outcome, 'connected');
    });
  });

  describe('5. L5 Bulk Tools', () => {
    it('bulkAssignLeads reassigns leads and creates assignment history records', async () => {
      let historyInsertedCount = 0;
      let leadsUpdatedCount = 0;
      const scopedQueries = [];

      const mockPool = createMockTenantPool({
        customQueries: {
          'select user_id from users where user_id': (sql) => {
            scopedQueries.push(sql);
            return { rowCount: 1, rows: [{ user_id: 'user-new' }] };
          },
          'for update': (sql) => {
            scopedQueries.push(sql);
            return { rowCount: 1, rows: [{ lead_id: 'lead-1', owner_user_id: 'user-old' }] };
          },
          'update leads set owner_user_id': () => {
            leadsUpdatedCount++;
            return { rowCount: 1, rows: [] };
          },
          'insert into lead_assignment_history': () => {
            historyInsertedCount++;
            return { rowCount: 1, rows: [] };
          }
        }
      });

      const result = await crmService.bulkAssignLeads(
        { userId: 'manager-1', permissionScope: 'team', tenantPool: mockPool },
        ['lead-1', 'lead-2'],
        'user-new',
        'Territory rebalance',
        'owner_user_id IN (WITH RECURSIVE team AS (SELECT user_id FROM users WHERE user_id=$2 UNION ALL SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id=t.user_id) SELECT user_id FROM team)',
        ['manager-1']
      );

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.count, 2);
      assert.strictEqual(leadsUpdatedCount, 2);
      assert.strictEqual(historyInsertedCount, 2);
      assert.ok(scopedQueries.some((sql) => /users\.user_id IN \(WITH RECURSIVE team/.test(sql)));
      assert.ok(scopedQueries.some((sql) => /leads\.owner_user_id IN \(WITH RECURSIVE team/.test(sql)));
    });

    it('rejects a bulk reassign target outside the manager subtree', async () => {
      let leadRead = false;
      const mockPool = createMockTenantPool({
        customQueries: {
          'select user_id from users where user_id': () => ({ rowCount: 0, rows: [] }),
          'for update': () => { leadRead = true; return { rowCount: 1, rows: [{ lead_id: 'lead-1', owner_user_id: 'rep-1' }] }; }
        }
      });
      await assert.rejects(
        crmService.bulkAssignLeads(
          { userId: 'manager-1', permissionScope: 'team', tenantPool: mockPool },
          ['lead-1'],
          'outside-rep',
          'Team reassignment',
          'owner_user_id IN (WITH RECURSIVE team AS (SELECT user_id FROM users WHERE user_id=$2 UNION ALL SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id=t.user_id) SELECT user_id FROM team)',
          ['manager-1']
        ),
        { code: 'INVALID_ASSIGNEE' }
      );
      assert.strictEqual(leadRead, false);
    });

    it('exportLeadsCsv exports formatted CSV respecting max limits and visibility', async () => {
      const mockPool = createMockTenantPool({
        customQueries: {
          'from leads l': () => ({
            rowCount: 2,
            rows: [
              { lead_id: 'l1', name: 'Alpha Corp', email: 'a@alpha.com', phone: '111', company_name: 'Alpha', status: 'NEW', source: 'web', owner_name: 'Alice', next_followup_at: null, created_at: '2026-11-01' },
              { lead_id: 'l2', name: 'Beta LLC', email: 'b@beta.com', phone: '222', company_name: 'Beta', status: 'QUALIFIED', source: 'sheets', owner_name: 'Bob', next_followup_at: null, created_at: '2026-11-02' }
            ]
          })
        }
      });

      const csv = await crmService.exportLeadsCsv(
        { userId: 'admin-1', tenantPool: mockPool },
        { status: 'NEW', limit: 100 },
        'TRUE',
        []
      );

      assert.match(csv, /ID,Name,Email,Phone,Company/);
      assert.match(csv, /"Alpha Corp"/);
      assert.match(csv, /"Beta LLC"/);
    });
  });

  describe('6. L6 Soft Delete & Recycle Bin', () => {
    it('soft deletes a lead when 053 schema is applied', async () => {
      let softDeleteExecuted = false;
      const mockPool = createMockTenantPool({
        has053: true,
        customQueries: {
          'update leads set deleted_at': () => {
            softDeleteExecuted = true;
            return { rowCount: 1, rows: [{ id: 'lead-test-123' }] };
          }
        }
      });

      const res = await crmRepository.deleteLead({ tenantPool: mockPool, userId: 'user-1' }, 'lead-test-123');
      assert.strictEqual(softDeleteExecuted, true);
      assert.strictEqual(res.rowCount, 1);
    });

    it('getRecycleBinLeads returns soft-deleted leads with pagination', async () => {
      const mockPool = createMockTenantPool({
        has053: true,
        customQueries: {
          'from leads where deleted_at is not null': () => ({
            rowCount: 1,
            rows: [{ total: 1 }]
          }),
          'where l.deleted_at is not null': () => ({
            rowCount: 1,
            rows: [{
              lead_id: 'lead-deleted-1',
              id: 'lead-deleted-1',
              name: 'Deleted Prospect',
              deleted_by_name: 'Admin User'
            }]
          })
        }
      });

      const result = await crmService.getRecycleBinLeads({ tenantPool: mockPool }, { page: 1, limit: 10 });
      assert.strictEqual(result.total, 1);
      assert.strictEqual(result.leads.length, 1);
      assert.strictEqual(result.leads[0].id, 'lead-deleted-1');
    });

    it('restoreLead clears deleted_at and deleted_by', async () => {
      let restoreExecuted = false;
      const mockPool = createMockTenantPool({
        has053: true,
        customQueries: {
          'update leads': () => {
            restoreExecuted = true;
            return { rowCount: 1, rows: [{ id: 'lead-deleted-1', name: 'Restored Lead' }] };
          }
        }
      });

      const restored = await crmService.restoreLead({ tenantPool: mockPool }, 'lead-deleted-1');
      assert.strictEqual(restoreExecuted, true);
      assert.strictEqual(restored.name, 'Restored Lead');
    });

    it('permanentlyDeleteLead deletes record and all related cascade entries', async () => {
      const deletedTables = [];
      const mockPool = createMockTenantPool({
        has053: true,
        customQueries: {
          'for update': () => ({ rowCount: 1, rows: [{ lead_id: 'lead-perm-1' }] }),
          'delete from notes': () => { deletedTables.push('notes'); return { rowCount: 1 }; },
          'delete from follow_ups': () => { deletedTables.push('follow_ups'); return { rowCount: 1 }; },
          'delete from tasks': () => { deletedTables.push('tasks'); return { rowCount: 1 }; },
          'delete from calls': () => { deletedTables.push('calls'); return { rowCount: 1 }; },
          'delete from lead_assignment_history': () => { deletedTables.push('lead_assignment_history'); return { rowCount: 1 }; },
          'delete from integration_events': () => { deletedTables.push('integration_events'); return { rowCount: 1 }; },
          'delete from activities': () => { deletedTables.push('activities'); return { rowCount: 1 }; },
          'delete from leads': () => { deletedTables.push('leads'); return { rowCount: 1, rows: [{ id: 'lead-perm-1' }] }; }
        }
      });

      const res = await crmService.permanentlyDeleteLead({ tenantPool: mockPool }, 'lead-perm-1');
      assert.strictEqual(res.id, 'lead-perm-1');
      assert.strictEqual(deletedTables.includes('leads'), true);
      assert.strictEqual(deletedTables.includes('notes'), true);
      assert.strictEqual(deletedTables.includes('lead_assignment_history'), true);
    });
  });

  describe('7. Schema Drift Handling (Old Tenant without 053)', () => {
    it('returns TENANT_SCHEMA_UPGRADE_REQUIRED when calling recycle bin on old-schema tenant', async () => {
      const oldPool = createMockTenantPool({ dbName: 'tenant_old_no053_db', has053: false });

      await assert.rejects(
        async () => {
          await crmService.getRecycleBinLeads({ tenantPool: oldPool });
        },
        (err) => {
          assert.strictEqual(err.code, 'TENANT_SCHEMA_UPGRADE_REQUIRED');
          return true;
        }
      );
    });

    it('returns TENANT_SCHEMA_UPGRADE_REQUIRED when attempting restore on old-schema tenant', async () => {
      const oldPool = createMockTenantPool({ dbName: 'tenant_old_no053_db', has053: false });

      await assert.rejects(
        async () => {
          await crmService.restoreLead({ tenantPool: oldPool }, 'lead-123');
        },
        (err) => {
          assert.strictEqual(err.code, 'TENANT_SCHEMA_UPGRADE_REQUIRED');
          return true;
        }
      );
    });

    it('continues standard hard-delete on old-schema tenant without crashing', async () => {
      let hardDeleteExecuted = false;
      const oldPool = createMockTenantPool({
        dbName: 'tenant_old_no053_db',
        has053: false,
        customQueries: {
          'delete from leads where lead_id': () => {
            hardDeleteExecuted = true;
            return { rowCount: 1, rows: [{ id: 'lead-old-1' }] };
          }
        }
      });

      const res = await crmRepository.deleteLead({ tenantPool: oldPool, userId: 'user-1' }, 'lead-old-1');
      assert.strictEqual(hardDeleteExecuted, true);
      assert.strictEqual(res.rowCount, 1);
    });
  });
});
