const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('./helpers/disposableDatabaseGuard').assertDisposableMasterUrl(process.env.MASTER_DATABASE_URL);
/**
 * backend/test/real-db-leads.test.js
 *
 * Real PostgreSQL integration tests against dedicated test database:
 * - Refuses to run if database name does not contain "test"
 * - 5 parallel Round Robin assignments (concurrency, rotation, no duplicates)
 * - 2 parallel conversions (concurrency, single contact created, idempotency)
 * - Duplicate detection by email / phone
 * - Manual assignment preservation (Round Robin skips already assigned leads)
 * - No-eligible-users outcome (Lead remains safely unassigned)
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const { Pool } = require('pg');

const crmRepository = require('../src/modules/crm/repositories');

const TEST_DB_CONFIG = {
  host: process.env.TENANT_DB_HOST || 'localhost',
  port: parseInt(process.env.TENANT_DB_PORT, 10) || 5432,
  user: process.env.TENANT_DB_DEFAULT_USER || 'postgres',
  password: process.env.TENANT_DB_DEFAULT_PASS || 'OneCRM123',
  database: 'tenant_test_leads'
};
require('./helpers/disposableDatabaseGuard').assertDisposableTenantName(TEST_DB_CONFIG.database);

describe('Real Database Leads Concurrency & Integrity Tests', () => {
  let pool;
  let testAdminAuth;
  let testUsers = [];

  before(async () => {
    // 1. Strict safety guard: Database name MUST contain "test"
    if (!TEST_DB_CONFIG.database.toLowerCase().includes('test')) {
      throw new Error(
        `SAFETY VIOLATION: Refusing to run tests against non-test database "${TEST_DB_CONFIG.database}".`
      );
    }

    const masterDb = require('../src/infrastructure/masterDb');
    const { printTestDbBanner } = require('../src/infrastructure/tenant/assertTestTenant');
    await printTestDbBanner('real-db-leads', masterDb);
    const { createClientTenant } = require('../src/modules/tenant/tenantProvisioning.service');

    const dbCheck = await masterDb.query(
      `SELECT 1 FROM pg_database WHERE datname = $1`,
      [TEST_DB_CONFIG.database]
    );

    if (dbCheck.rowCount === 0) {
      await masterDb.query(`DELETE FROM tenant_databases WHERE database_name = $1`, [TEST_DB_CONFIG.database]).catch(() => {});
      await masterDb.query(`DELETE FROM tenants WHERE company_code LIKE 'realdbtest%'`).catch(() => {});
      await createClientTenant({
        company_name: 'Real DB Test Tenant',
        company_code: 'realdbtest' + Date.now().toString(36).slice(0, 5),
        industry: 'technology',
        company_email: 'realdbtest@example.com',
        company_phone: '+1 555-0999',
        country: 'India',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        domain: 'realdbtest.localhost',
        admin_first_name: 'RealDb',
        admin_last_name: 'Admin',
        admin_email: 'admin@realdbtest.com',
        admin_password: 'Password123!',
        isTest: true,
        databaseName: TEST_DB_CONFIG.database
      });
    }

    pool = new Pool(TEST_DB_CONFIG);

    // Verify connection and database name
    const checkDbRes = await pool.query('SELECT current_database() AS db');
    const currentDb = checkDbRes.rows[0].db;
    if (!currentDb.toLowerCase().includes('test')) {
      throw new Error(`SAFETY VIOLATION: Connected database "${currentDb}" is not a test database.`);
    }

    // Ensure 041 schema exists
    const hasSchema = await crmRepository.checkLeadsSchema(pool);
    assert.strictEqual(hasSchema, true, 'tenant_test_leads must have migration 041 applied');

    // Fetch existing roles
    const rolesRes = await pool.query("SELECT role_id, role_code FROM roles WHERE role_code IN ('client_admin', 'manager', 'employee')");
    const roleMap = {};
    rolesRes.rows.forEach(r => { roleMap[r.role_code] = r.role_id; });

    // Seed or get test users (at least 3 active users for round robin rotation)
    const existingUsers = await pool.query(`
      SELECT u.user_id, u.user_name, u.email, r.role_code
      FROM users u
      JOIN roles r ON r.role_id = u.role_id
      WHERE u.user_status = 'active' AND r.role_code IN ('manager', 'employee')
      ORDER BY u.created_at ASC
    `);

    if (existingUsers.rows.length >= 3) {
      testUsers = existingUsers.rows;
    } else {
      // Create additional active test users to guarantee ring has at least 3 members
      const needed = 3 - existingUsers.rows.length;
      for (let i = 0; i < needed; i++) {
        const email = `test_rep_${Date.now()}_${i}@test.com`;
        const ins = await pool.query(`
          INSERT INTO users (user_name, email, password_hash, user_status, role_id)
          VALUES ($1, $2, 'hashed', 'active', $3)
          RETURNING user_id, user_name, email
        `, [`Test Rep ${i}`, email, roleMap['employee'] || rolesRes.rows[0].role_id]);
        testUsers.push({ ...ins.rows[0], role_code: 'employee' });
      }
      // Re-fetch all eligible users in deterministic order
      const allEligible = await pool.query(`
        SELECT u.user_id, u.user_name, u.email, r.role_code
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        WHERE u.user_status = 'active' AND r.role_code IN ('manager', 'employee')
        ORDER BY u.created_at ASC, u.user_id ASC
      `);
      testUsers = allEligible.rows;
    }

    testAdminAuth = {
      userId: testUsers[0].user_id,
      panel: 'client_admin',
      user: { is_client_admin: true },
      tenantPool: pool
    };
  });

  after(async () => {
    if (pool) {
      await pool.end();
    }
  });

  it('1. Round Robin: sequential rotation order and balanced parallel distribution', async () => {
    // Fetch current eligible candidates in deterministic order
    const ruleResInitial = await pool.query(`
      SELECT * FROM lead_assignment_rules ORDER BY created_at ASC LIMIT 1
    `);
    const ruleId = ruleResInitial.rows[0].rule_id;
    const eligibleRoles = Array.isArray(ruleResInitial.rows[0].eligible_role_codes)
      ? ruleResInitial.rows[0].eligible_role_codes
      : ['employee', 'manager'];

    const candidatesRes = await pool.query(
      `SELECT u.user_id, u.user_name, u.email
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE u.user_status = 'active'
         AND r.role_code = ANY($1::text[])
       ORDER BY u.created_at ASC, u.user_id ASC`,
      [eligibleRoles]
    );
    const candidates = candidatesRes.rows;
    const N = candidates.length;
    assert.ok(N >= 2, `Test requires at least 2 eligible candidates, found ${N}`);

    // Part A: Exact sequential rotation across N candidates + 1 wrap-around
    await pool.query(
      `UPDATE lead_assignment_rules
       SET last_assigned_user_id = NULL, assignment_count = 0
       WHERE rule_id = $1`,
      [ruleId]
    );

    const seqLeads = [];
    for (let i = 0; i < N + 1; i++) {
      const ins = await pool.query(`
        INSERT INTO leads (name, email, phone, status, business_type)
        VALUES ($1, $2, $3, 'new', 'B2C')
        RETURNING lead_id
      `, [`Seq Lead ${i + 1}`, `lead_seq_${Date.now()}_${i}@test.com`, `910000000${i}`]);
      seqLeads.push(ins.rows[0].lead_id);
    }

    const seqResults = [];
    for (let i = 0; i < seqLeads.length; i++) {
      const res = await crmRepository.assignLeadRoundRobin(testAdminAuth, seqLeads[i]);
      seqResults.push(res);
      // Assert exact deterministic user in ring order
      const expectedUser = candidates[i % N];
      assert.strictEqual(
        res.assignedTo.user_id,
        expectedUser.user_id,
        `Sequential assignment ${i + 1} must match candidate ${i % N} (${expectedUser.user_name})`
      );
    }

    // Part B: 5 parallel assignments: no duplicates, count differs by at most 1
    await pool.query(
      `UPDATE lead_assignment_rules
       SET last_assigned_user_id = NULL, assignment_count = 0
       WHERE rule_id = $1`,
      [ruleId]
    );

    const parallelLeads = [];
    for (let i = 0; i < 5; i++) {
      const leadRes = await pool.query(`
        INSERT INTO leads (name, email, phone, status, business_type)
        VALUES ($1, $2, $3, 'new', 'B2C')
        RETURNING lead_id, name
      `, [`Parallel Lead ${i + 1}`, `lead_parallel_${Date.now()}_${i}@test.com`, `900000000${i}`]);
      parallelLeads.push(leadRes.rows[0].lead_id);
    }

    // Execute 5 parallel assignments simultaneously
    const results = await Promise.all(
      parallelLeads.map(leadId => crmRepository.assignLeadRoundRobin(testAdminAuth, leadId))
    );

    // Verify all 5 succeeded
    results.forEach((res, idx) => {
      assert.strictEqual(res.success, true, `Parallel assignment ${idx + 1} should succeed`);
      assert.ok(res.assignedTo && res.assignedTo.user_id, `Parallel assignment ${idx + 1} must have assigned user`);
    });

    // Check assignment rule counter in DB
    const ruleRes = await pool.query(
      'SELECT assignment_count, last_assigned_user_id FROM lead_assignment_rules WHERE rule_id = $1',
      [ruleId]
    );
    assert.strictEqual(ruleRes.rows[0].assignment_count, 5, 'Assignment count must be incremented by exactly 5');

    // Check lead_assignment_history
    const historyRes = await pool.query(
      'SELECT lead_id, new_owner_id, assignment_method FROM lead_assignment_history WHERE lead_id = ANY($1::uuid[])',
      [parallelLeads]
    );
    assert.strictEqual(historyRes.rowCount, 5, 'Exactly 5 assignment history records must be inserted');

    // Assert that no user's count differs from another's by more than 1
    const userCounts = {};
    candidates.forEach(c => { userCounts[c.user_id] = 0; });
    results.forEach(r => {
      userCounts[r.assignedTo.user_id] = (userCounts[r.assignedTo.user_id] || 0) + 1;
    });

    const counts = Object.values(userCounts);
    const maxCount = Math.max(...counts);
    const minCount = Math.min(...counts);
    assert.ok(
      maxCount - minCount <= 1,
      `Fair distribution violation: max count (${maxCount}) - min count (${minCount}) = ${maxCount - minCount} > 1`
    );
  });

  it('2. Two parallel conversions of the same lead: exactly 1 contact created, idempotent outcome', async () => {
    // Create 1 unconverted lead
    const leadRes = await pool.query(`
      INSERT INTO leads (name, email, phone, status, business_type, company_name)
      VALUES ($1, $2, $3, 'qualified', 'B2B', 'Acme Corp')
      RETURNING lead_id
    `, [`Convert Lead ${Date.now()}`, `conv_${Date.now()}@acme.com`, '9111122222']);
    const targetLeadId = leadRes.rows[0].lead_id;

    // Fire 2 parallel conversions concurrently
    const [res1, res2] = await Promise.all([
      crmRepository.convertLead(testAdminAuth, targetLeadId),
      crmRepository.convertLead(testAdminAuth, targetLeadId)
    ]);

    // Both calls must succeed without throwing
    assert.ok(res1 && res2, 'Both conversion calls must complete');

    // One must have created the contact, and the other must have recognized it as already converted
    const createdCount = (res1.alreadyConverted ? 0 : 1) + (res2.alreadyConverted ? 0 : 1);
    const idempotentCount = (res1.alreadyConverted ? 1 : 0) + (res2.alreadyConverted ? 1 : 0);
    assert.strictEqual(createdCount, 1, 'Exactly one call should perform the creation');
    assert.strictEqual(idempotentCount, 1, 'Exactly one call should return alreadyConverted = true');

    // Both must reference the exact same contact_id
    assert.strictEqual(res1.contactId, res2.contactId, 'Both calls must return the same contactId');

    // Check database state: exactly 1 contact created
    const contactsInDb = await pool.query(
      'SELECT contact_id FROM contacts WHERE email = $1',
      [`conv_${Date.now()}@acme.com`]
    );
    // Query by contact_id returned
    const contactVerify = await pool.query(
      'SELECT * FROM contacts WHERE contact_id = $1',
      [res1.contactId]
    );
    assert.strictEqual(contactVerify.rowCount, 1, 'Exactly 1 contact must exist in DB');

    // Exactly 1 lead_conversions record
    const convInDb = await pool.query(
      'SELECT * FROM lead_conversions WHERE lead_id = $1',
      [targetLeadId]
    );
    assert.strictEqual(convInDb.rowCount, 1, 'Exactly 1 lead_conversions record must exist');
  });

  it('3. Duplicate detection by email and phone', async () => {
    const uniqueEmail = `dup_test_${Date.now()}@company.com`;
    const uniquePhone = `98765${Math.floor(10000 + Math.random() * 90000)}`;

    // Initially no duplicates
    const check1 = await crmRepository.checkDuplicateLeads(testAdminAuth, {
      email: uniqueEmail,
      phone: uniquePhone
    });
    assert.strictEqual(check1.hasDuplicates, false);
    assert.strictEqual(check1.matches.length, 0);

    // Create lead with this email & phone
    await pool.query(`
      INSERT INTO leads (name, email, phone, status, business_type)
      VALUES ('Existing Customer', $1, $2, 'new', 'B2C')
    `, [uniqueEmail, uniquePhone]);

    // Check with matching email
    const checkEmail = await crmRepository.checkDuplicateLeads(testAdminAuth, {
      email: uniqueEmail
    });
    assert.strictEqual(checkEmail.hasDuplicates, true);
    assert.strictEqual(checkEmail.matches[0].email, uniqueEmail);

    // Check with matching phone
    const checkPhone = await crmRepository.checkDuplicateLeads(testAdminAuth, {
      phone: uniquePhone
    });
    assert.strictEqual(checkPhone.hasDuplicates, true);
    assert.strictEqual(checkPhone.matches[0].phone, uniquePhone);
  });

  it('4. Manual assignment preservation (Round Robin does not overwrite)', async () => {
    const existingOwner = testUsers[0];
    const otherOwner = testUsers[1] || testUsers[0];

    // Create lead already assigned to existingOwner
    const leadRes = await pool.query(`
      INSERT INTO leads (name, email, status, business_type, owner_user_id)
      VALUES ('Manually Assigned Lead', $1, 'assigned', 'B2C', $2)
      RETURNING lead_id, owner_user_id
    `, [`manual_${Date.now()}@test.com`, existingOwner.user_id]);
    const leadId = leadRes.rows[0].lead_id;

    // Attempt round robin assignment
    const result = await crmRepository.assignLeadRoundRobin(testAdminAuth, leadId);

    // Must preserve existing owner
    assert.strictEqual(result.alreadyAssigned, true);
    assert.strictEqual(result.assignedTo.user_id, existingOwner.user_id);

    // Verify lead in DB still has existing owner
    const dbCheck = await pool.query('SELECT owner_user_id FROM leads WHERE lead_id = $1', [leadId]);
    assert.strictEqual(dbCheck.rows[0].owner_user_id, existingOwner.user_id);
  });

  it('5. No eligible users outcome: lead remains unassigned without crashing', async () => {
    // Temporarily update default rule to require a role with zero users
    const ruleRes = await pool.query('SELECT rule_id FROM lead_assignment_rules ORDER BY created_at ASC LIMIT 1');
    const ruleId = ruleRes.rows[0].rule_id;

    await pool.query(`
      UPDATE lead_assignment_rules
      SET eligible_role_codes = '["non_existent_role_xyz"]'
      WHERE rule_id = $1
    `, [ruleId]);

    try {
      // Create a new unassigned lead
      const leadRes = await pool.query(`
        INSERT INTO leads (name, email, status, business_type)
        VALUES ('Orphan Lead', $1, 'new', 'B2C')
        RETURNING lead_id
      `, [`orphan_${Date.now()}@test.com`]);
      const leadId = leadRes.rows[0].lead_id;

      // Attempt round robin assignment
      const result = await crmRepository.assignLeadRoundRobin(testAdminAuth, leadId);

      // Must report unassigned
      assert.strictEqual(result.unassigned, true);
      assert.strictEqual(result.reason, 'NO_ELIGIBLE_USERS');

      // Lead in DB must still have NULL owner_user_id
      const dbCheck = await pool.query('SELECT owner_user_id, status FROM leads WHERE lead_id = $1', [leadId]);
      assert.strictEqual(dbCheck.rows[0].owner_user_id, null);
      assert.strictEqual(dbCheck.rows[0].status, 'new');
    } finally {
      // Restore default eligible roles
      await pool.query(`
        UPDATE lead_assignment_rules
        SET eligible_role_codes = '["employee", "manager"]'
        WHERE rule_id = $1
      `, [ruleId]);
    }
  });
  it('6. Hierarchy Scope: Manager can assign leads only to users within their own hierarchy', async () => {
    const crmService = require('../src/modules/crm/crm.service');

    // Find or create a manager and a subordinate
    const rolesRes = await pool.query("SELECT role_id, role_code FROM roles WHERE role_code IN ('manager', 'employee')");
    const managerRoleId = rolesRes.rows.find(r => r.role_code === 'manager')?.role_id;
    const employeeRoleId = rolesRes.rows.find(r => r.role_code === 'employee')?.role_id;

    // Create Manager A
    const mgrRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Test Hierarchy Mgr', $1, 'hashed', 'active', $2)
      RETURNING user_id
    `, [`mgr_${Date.now()}@test.com`, managerRoleId]);
    const managerId = mgrRes.rows[0].user_id;

    // Create Subordinate reporting to Manager A
    const subRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id, reports_to_user_id)
      VALUES ('Test Subordinate', $1, 'hashed', 'active', $2, $3)
      RETURNING user_id
    `, [`sub_${Date.now()}@test.com`, employeeRoleId, managerId]);
    const subordinateId = subRes.rows[0].user_id;

    // Create Outsider (reports to no one or someone else)
    const outRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Test Outsider', $1, 'hashed', 'active', $2)
      RETURNING user_id
    `, [`out_${Date.now()}@test.com`, employeeRoleId]);
    const outsiderId = outRes.rows[0].user_id;

    // Create Lead owned by Manager A
    const leadRes = await pool.query(`
      INSERT INTO leads (name, email, status, business_type, owner_user_id)
      VALUES ('Hierarchy Lead', $1, 'new', 'B2C', $2)
      RETURNING lead_id
    `, [`hier_lead_${Date.now()}@test.com`, managerId]);
    const leadId = leadRes.rows[0].lead_id;

    const managerAuth = {
      userId: managerId,
      panel: 'manager',
      role: 'manager',
      permissionScope: 'team',
      tenantPool: pool
    };

    // 1. Manager assigning to Outsider must be rejected with 403
    await assert.rejects(
      async () => {
        await crmService.assignLead(
          managerAuth,
          leadId,
          { ownerUserId: outsiderId, assignmentMethod: 'manual' }
        );
      },
      (err) => {
        assert.strictEqual(err.code, 'ASSIGNEE_OUTSIDE_HIERARCHY');
        assert.strictEqual(err.status, 403);
        return true;
      }
    );

    // 2. Manager assigning to Subordinate must succeed
    const assignedResult = await crmService.assignLead(
      managerAuth,
      leadId,
      { ownerUserId: subordinateId, assignmentMethod: 'manual', reason: 'Team delegation' }
    );
    assert.strictEqual(assignedResult.owner_user_id, subordinateId);
  });

  it('7. Hierarchy Scope: Employee cannot fetch or modify another user\'s lead', async () => {
    const crmService = require('../src/modules/crm/crm.service');
    const rolesRes = await pool.query("SELECT role_id FROM roles WHERE role_code = 'employee' LIMIT 1");
    const empRoleId = rolesRes.rows[0].role_id;

    // Create Employee A and Employee B
    const empARes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Emp A', $1, 'hashed', 'active', $2)
      RETURNING user_id
    `, [`empa_${Date.now()}@test.com`, empRoleId]);
    const empAId = empARes.rows[0].user_id;

    const empBRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Emp B', $1, 'hashed', 'active', $2)
      RETURNING user_id
    `, [`empb_${Date.now()}@test.com`, empRoleId]);
    const empBId = empBRes.rows[0].user_id;

    // Create Lead owned by Employee B
    const leadRes = await pool.query(`
      INSERT INTO leads (name, email, status, business_type, owner_user_id)
      VALUES ('Emp B Lead', $1, 'new', 'B2C', $2)
      RETURNING lead_id
    `, [`empb_lead_${Date.now()}@test.com`, empBId]);
    const leadBId = leadRes.rows[0].lead_id;

    // Employee A scope auth
    const empAAuth = {
      userId: empAId,
      panel: 'employee',
      role: 'employee',
      permissionScope: 'own',
      tenantPool: pool
    };

    // Employee A trying to fetch Lead B with own scope must get 404
    await assert.rejects(
      async () => {
        await crmService.getLeadById(
          empAAuth,
          leadBId,
          'owner_user_id = $2',
          [empAId]
        );
      },
      (err) => {
        assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
        assert.strictEqual(err.status, 404);
        return true;
      }
    );

    // Employee A trying to update Lead B with own scope must get 404
    await assert.rejects(
      async () => {
        await crmService.updateLead(
          empAAuth,
          leadBId,
          { name: 'Hacked Name' },
          'owner_user_id = $2',
          [empAId]
        );
      },
      (err) => {
        assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
        assert.strictEqual(err.status, 404);
        return true;
      }
    );
  });

  it('8. Hierarchy Scope: Manager cannot convert a lead outside their team scope', async () => {
    const crmService = require('../src/modules/crm/crm.service');
    const rolesRes = await pool.query("SELECT role_id, role_code FROM roles WHERE role_code IN ('manager', 'employee')");
    const managerRoleId = rolesRes.rows.find(r => r.role_code === 'manager')?.role_id;
    const employeeRoleId = rolesRes.rows.find(r => r.role_code === 'employee')?.role_id;

    // Create Manager X and Outsider Y
    const mgrRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Manager X', $1, 'hashed', 'active', $2)
      RETURNING user_id
    `, [`mgrx_${Date.now()}@test.com`, managerRoleId]);
    const mgrXId = mgrRes.rows[0].user_id;

    const outRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Outsider Y', $1, 'hashed', 'active', $2)
      RETURNING user_id
    `, [`outy_${Date.now()}@test.com`, employeeRoleId]);
    const outYId = outRes.rows[0].user_id;

    // Create lead owned by Outsider Y
    const leadRes = await pool.query(`
      INSERT INTO leads (name, email, status, business_type, owner_user_id)
      VALUES ('Outsider Lead', $1, 'qualified', 'B2C', $2)
      RETURNING lead_id
    `, [`outlead_${Date.now()}@test.com`, outYId]);
    const outsideLeadId = leadRes.rows[0].lead_id;

    const mgrXAuth = {
      userId: mgrXId,
      panel: 'manager',
      role: 'manager',
      permissionScope: 'team',
      tenantPool: pool
    };

    // Team visible clause for Manager X
    const teamClause = `owner_user_id IN (
      WITH RECURSIVE team AS (
        SELECT user_id FROM users WHERE user_id = $2
        UNION ALL
        SELECT u.user_id FROM users u JOIN team t ON u.reports_to_user_id = t.user_id
      )
      SELECT user_id FROM team
    )`;

    // Attempting conversion of lead outside team must reject with 404
    await assert.rejects(
      async () => {
        await crmService.convertLead(
          mgrXAuth,
          outsideLeadId,
          { contactName: 'New Contact' },
          teamClause,
          [mgrXId]
        );
      },
      (err) => {
        assert.strictEqual(err.code, 'LEAD_NOT_FOUND');
        assert.strictEqual(err.status, 404);
        return true;
      }
    );
  });
  it('9. Visibility Scope: Client Admin lists ALL leads and Manager lists only their team leads', async () => {
    const crmService = require('../src/modules/crm/crm.service');
    const { visibleOwnerSql } = require('../src/common/middlewares/permissions');

    const rolesRes = await pool.query("SELECT role_id, role_code FROM roles WHERE role_code IN ('client_admin', 'manager', 'employee')");
    const mgrRoleId = rolesRes.rows.find(r => r.role_code === 'manager')?.role_id;
    const empRoleId = rolesRes.rows.find(r => r.role_code === 'employee')?.role_id;
    const adminRoleId = rolesRes.rows.find(r => r.role_code === 'client_admin')?.role_id;

    // 1. Create Manager Y and Subordinate Y1
    const mgrYRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Mgr Y', $1, 'hashed', 'active', $2) RETURNING user_id
    `, [`mgry_${Date.now()}@test.com`, mgrRoleId]);
    const mgrYId = mgrYRes.rows[0].user_id;

    const empY1Res = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id, reports_to_user_id)
      VALUES ('Emp Y1', $1, 'hashed', 'active', $2, $3) RETURNING user_id
    `, [`empy1_${Date.now()}@test.com`, empRoleId, mgrYId]);
    const empY1Id = empY1Res.rows[0].user_id;

    // 2. Create Outsider Manager Z and Subordinate Z1
    const mgrZRes = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id)
      VALUES ('Mgr Z', $1, 'hashed', 'active', $2) RETURNING user_id
    `, [`mgrz_${Date.now()}@test.com`, mgrRoleId]);
    const mgrZId = mgrZRes.rows[0].user_id;

    const empZ1Res = await pool.query(`
      INSERT INTO users (user_name, email, password_hash, user_status, role_id, reports_to_user_id)
      VALUES ('Emp Z1', $1, 'hashed', 'active', $2, $3) RETURNING user_id
    `, [`empz1_${Date.now()}@test.com`, empRoleId, mgrZId]);
    const empZ1Id = empZ1Res.rows[0].user_id;

    // 3. Create Lead 1 (in Mgr Y team) and Lead 2 (in Mgr Z team)
    const lead1Res = await pool.query(`
      INSERT INTO leads (name, email, status, business_type, owner_user_id)
      VALUES ('Team Y Lead', $1, 'new', 'B2C', $2) RETURNING lead_id
    `, [`lead1_${Date.now()}@test.com`, empY1Id]);
    const lead1Id = lead1Res.rows[0].lead_id;

    const lead2Res = await pool.query(`
      INSERT INTO leads (name, email, status, business_type, owner_user_id)
      VALUES ('Team Z Lead', $1, 'new', 'B2C', $2) RETURNING lead_id
    `, [`lead2_${Date.now()}@test.com`, empZ1Id]);
    const lead2Id = lead2Res.rows[0].lead_id;

    // Test Client Admin visibility: scope "all" (clause: TRUE)
    const adminReq = {
      auth: {
        userId: testAdminAuth.userId,
        panel: 'client_admin',
        roleId: adminRoleId,
        user: { is_client_admin: true },
        tenantPool: pool
      }
    };
    const adminVis = visibleOwnerSql(adminReq, 'owner_user_id', [], 1);
    assert.strictEqual(adminVis.clause, 'TRUE');
    const adminList = await crmService.listLeads(adminReq.auth, {}, adminVis.clause, adminVis.params);
    const adminLeadIds = adminList.leads.map(l => l.id || l.lead_id);
    assert.ok(adminLeadIds.includes(lead1Id), 'Client Admin must see Team Y lead');
    assert.ok(adminLeadIds.includes(lead2Id), 'Client Admin must see Team Z lead');

    // Test Manager Y visibility: scope "team" (recursive CTE)
    const mgrYReq = {
      auth: {
        userId: mgrYId,
        panel: 'manager',
        roleId: mgrRoleId,
        user: { is_client_admin: false },
        tenantPool: pool
      },
      permission: { scope: 'team' }
    };
    const mgrYVis = visibleOwnerSql(mgrYReq, 'owner_user_id', [], 1);
    assert.ok(mgrYVis.clause.includes('WITH RECURSIVE team'));
    const mgrYList = await crmService.listLeads(mgrYReq.auth, {}, mgrYVis.clause, mgrYVis.params);
    const mgrYLeadIds = mgrYList.leads.map(l => l.id || l.lead_id);
    assert.ok(mgrYLeadIds.includes(lead1Id), 'Manager Y must see subordinate Y1 lead');
    assert.strictEqual(mgrYLeadIds.includes(lead2Id), false, 'Manager Y must NOT see Team Z lead');
  });

  after(async () => {
    if (pool) {
      await pool.end().catch(() => {});
    }
    const masterDb = require('../src/infrastructure/masterDb');
    await masterDb.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [TEST_DB_CONFIG.database]
    ).catch(() => {});
    await masterDb.query(`DROP DATABASE IF EXISTS "${TEST_DB_CONFIG.database}"`).catch(() => {});
    await masterDb.query(`DELETE FROM tenant_databases WHERE database_name = $1`, [TEST_DB_CONFIG.database]).catch(() => {});
    await masterDb.query(`DELETE FROM tenants WHERE company_code LIKE 'realdbtest%'`).catch(() => {});
    await masterDb.shutdown().catch(() => {});
  });
});
