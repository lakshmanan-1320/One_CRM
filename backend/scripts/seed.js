const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');
require('../src/config/env');

const permissions = [
  ['leads.view', 'leads', 'view'],
  ['leads.create', 'leads', 'create'],
  ['leads.edit', 'leads', 'edit'],
  ['leads.delete', 'leads', 'delete'],

  ['contacts.view', 'contacts', 'view'],
  ['contacts.create', 'contacts', 'create'],

  ['accounts.view', 'accounts', 'view'],
  ['accounts.create', 'accounts', 'create'],

  ['deals.view', 'deals', 'view'],
  ['deals.create', 'deals', 'create'],
  ['deals.edit', 'deals', 'edit'],

  ['tasks.view', 'tasks', 'view'],
  ['tasks.create', 'tasks', 'create'],

  ['calls.view', 'calls', 'view'],
  ['meetings.view', 'meetings', 'view'],
  ['activities.create', 'activities', 'create'],

  ['reports.view', 'reports', 'view'],

  ['team.view', 'team', 'view'],
  ['team.manage', 'team', 'manage'],

  ['settings.manage', 'settings', 'manage'],

  ['modules.view', 'modules', 'view'],
  ['modules.manage', 'modules', 'manage'],
];

const plans = [
  {
    name: 'Starter',
    code: 'starter',
    price: 999,
    userLimit: 10,
    storageLimit: 1024,
    moduleAccess: {
      core: true,
      sales: true,
    },
  },
  {
    name: 'Professional',
    code: 'professional',
    price: 2499,
    userLimit: 50,
    storageLimit: 5120,
    moduleAccess: {
      core: true,
      sales: true,
      education: true,
      banking: true,
      field_sales: true,
    },
  },
  {
    name: 'Enterprise',
    code: 'enterprise',
    price: 7999,
    userLimit: null,
    storageLimit: 51200,
    moduleAccess: {
      core: true,
      sales: true,
      education: true,
      banking: true,
      field_sales: true,
    },
  },
];

const demoUsers = {
  clientAdmin: {
    name: 'Demo Client Admin',
    email: 'clientadmin@demo.local',
    password: 'ChangeMe123!',
    roleCode: 'client_admin',
  },

  regionalHead: {
    name: 'Demo Regional Head',
    email: 'regionalhead@demo.local',
    password: 'ChangeMe123!',
    roleCode: 'regional_head',
  },

  manager: {
    name: 'Demo Manager',
    email: 'manager@demo.local',
    password: 'ChangeMe123!',
    roleCode: 'manager',
  },

  employee: {
    name: 'Demo Employee',
    email: 'employee@demo.local',
    password: 'ChangeMe123!',
    roleCode: 'employee',
  },
};

async function upsertPermission(client, [code, module, action]) {
  const result = await client.query(
    `
      INSERT INTO crm.permissions
        (code, module, action, description, allowed_scopes, is_system)
      VALUES
        ($1, $2, $3, $4, $5, true)
      ON CONFLICT (code)
      DO UPDATE SET
        module = EXCLUDED.module,
        action = EXCLUDED.action,
        description = EXCLUDED.description,
        allowed_scopes = EXCLUDED.allowed_scopes
      RETURNING id
    `,
    [
      code,
      module,
      action,
      `Permission ${code}`,
      JSON.stringify(['own', 'team', 'all']),
    ]
  );

  return result.rows[0].id;
}

async function upsertPlan(client, plan) {
  const result = await client.query(
    `
      INSERT INTO crm.plans
        (
          name,
          code,
          description,
          price,
          billing_cycle,
          user_limit,
          storage_limit_mb,
          module_access,
          limits,
          is_active
        )
      VALUES
        ($1, $2, $3, $4, 'monthly', $5, $6, $7, $8, true)
      ON CONFLICT (code)
      DO UPDATE SET
        name = EXCLUDED.name,
        price = EXCLUDED.price,
        user_limit = EXCLUDED.user_limit,
        storage_limit_mb = EXCLUDED.storage_limit_mb,
        module_access = EXCLUDED.module_access,
        is_active = true
      RETURNING id
    `,
    [
      plan.name,
      plan.code,
      `${plan.name} CRM plan`,
      plan.price,
      plan.userLimit,
      plan.storageLimit,
      JSON.stringify(plan.moduleAccess),
      JSON.stringify({}),
    ]
  );

  return result.rows[0].id;
}

async function upsertTenant(client) {
  const result = await client.query(
    `
      INSERT INTO crm.tenants
        (
          name,
          slug,
          industry_type,
          status,
          timezone,
          currency,
          date_format,
          address,
          settings
        )
      VALUES
        (
          'One CRM Demo Company',
          'one-crm-demo',
          'sales',
          'active',
          'Asia/Kolkata',
          'INR',
          'DD-MM-YYYY',
          $1,
          $2
        )
      ON CONFLICT (slug)
      DO UPDATE SET
        name = EXCLUDED.name,
        industry_type = EXCLUDED.industry_type,
        status = EXCLUDED.status,
        timezone = EXCLUDED.timezone,
        currency = EXCLUDED.currency,
        date_format = EXCLUDED.date_format,
        address = EXCLUDED.address,
        settings = EXCLUDED.settings
      RETURNING id
    `,
    [
      JSON.stringify({
        city: 'Chennai',
        state: 'Tamil Nadu',
        country: 'India',
      }),
      JSON.stringify({
        demo: true,
        seeded_by: 'one-crm',
      }),
    ]
  );

  return result.rows[0].id;
}

async function upsertRole(
  client,
  {
    tenantId,
    name,
    code,
    parentRoleId = null,
    hierarchyLevel,
    isSystem = false,
    isClientAdmin = false,
    description,
  }
) {
  const result = await client.query(
    `
      INSERT INTO crm.roles
        (
          tenant_id,
          name,
          code,
          parent_role_id,
          hierarchy_level,
          is_system,
          is_client_admin,
          description
        )
      VALUES
        ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (tenant_id, code)
      DO UPDATE SET
        name = EXCLUDED.name,
        parent_role_id = EXCLUDED.parent_role_id,
        hierarchy_level = EXCLUDED.hierarchy_level,
        is_system = EXCLUDED.is_system,
        is_client_admin = EXCLUDED.is_client_admin,
        description = EXCLUDED.description
      RETURNING id
    `,
    [
      tenantId,
      name,
      code,
      parentRoleId,
      hierarchyLevel,
      isSystem,
      isClientAdmin,
      description,
    ]
  );

  return result.rows[0].id;
}

async function upsertUser(
  client,
  {
    tenantId,
    roleId,
    reportsToUserId = null,
    name,
    email,
    password,
  }
) {
  const passwordHash = await bcrypt.hash(password, 12);

  const result = await client.query(
    `
      INSERT INTO crm.users
        (
          tenant_id,
          role_id,
          reports_to_user_id,
          name,
          email,
          password_hash,
          status,
          two_factor_enabled,
          profile
        )
      VALUES
        ($1, $2, $3, $4, $5, $6, 'active', false, $7)
      ON CONFLICT (tenant_id, email)
      DO UPDATE SET
        role_id = EXCLUDED.role_id,
        reports_to_user_id = EXCLUDED.reports_to_user_id,
        name = EXCLUDED.name,
        password_hash = EXCLUDED.password_hash,
        status = 'active',
        two_factor_enabled = false,
        profile = EXCLUDED.profile
      RETURNING id
    `,
    [
      tenantId,
      roleId,
      reportsToUserId,
      name,
      email,
      passwordHash,
      JSON.stringify({
        demo: true,
      }),
    ]
  );

  return result.rows[0].id;
}

async function assignPermissions(client, roleId, permissionIds, scope) {
  for (const permissionId of permissionIds) {
    await client.query(
      `
        INSERT INTO crm.role_permissions
          (role_id, permission_id, scope)
        VALUES
          ($1, $2, $3)
        ON CONFLICT (role_id, permission_id)
        DO UPDATE SET
          scope = EXCLUDED.scope
      `,
      [roleId, permissionId, scope]
    );
  }
}

async function seedDemoCRM(client, tenantId, employeeId, managerId) {
  const sourceResult = await client.query(
    `
      INSERT INTO crm.lead_sources
        (
          tenant_id,
          source_code,
          name,
          source_type,
          active,
          configuration
        )
      VALUES
        ($1, 'website', 'Website', 'web', true, '{}'::jsonb)
      ON CONFLICT DO NOTHING
      RETURNING id
    `,
    [tenantId]
  );

  let sourceId = sourceResult.rows[0]?.id;

  if (!sourceId) {
    const existing = await client.query(
      `
        SELECT id
        FROM crm.lead_sources
        WHERE tenant_id = $1
          AND source_code = 'website'
        LIMIT 1
      `,
      [tenantId]
    );

    sourceId = existing.rows[0]?.id;
  }

  const accountResult = await client.query(
    `
      INSERT INTO crm.accounts
        (
          tenant_id,
          owner_user_id,
          company_name,
          industry,
          email,
          phone,
          website,
          address,
          status,
          custom_fields
        )
      VALUES
        (
          $1,
          $2,
          'Demo Technologies Pvt Ltd',
          'Technology',
          'contact@demotech.local',
          '+91 9000000001',
          'https://example.com',
          $3,
          'active',
          '{}'::jsonb
        )
      ON CONFLICT DO NOTHING
      RETURNING id
    `,
    [
      tenantId,
      managerId,
      JSON.stringify({
        city: 'Chennai',
        state: 'Tamil Nadu',
        country: 'India',
      }),
    ]
  );

  let accountId = accountResult.rows[0]?.id;

  if (!accountId) {
    const existing = await client.query(
      `
        SELECT id
        FROM crm.accounts
        WHERE tenant_id = $1
          AND company_name = 'Demo Technologies Pvt Ltd'
        LIMIT 1
      `,
      [tenantId]
    );

    accountId = existing.rows[0]?.id;
  }

  const contactResult = await client.query(
    `
      INSERT INTO crm.contacts
        (
          tenant_id,
          owner_user_id,
          account_id,
          name,
          email,
          phone,
          mobile,
          status,
          custom_fields
        )
      VALUES
        (
          $1,
          $2,
          $3,
          'Demo Contact',
          'contact@demotech.local',
          '+91 9000000001',
          '+91 9000000001',
          'active',
          '{}'::jsonb
        )
      ON CONFLICT DO NOTHING
      RETURNING id
    `,
    [tenantId, employeeId, accountId]
  );

  let contactId = contactResult.rows[0]?.id;

  if (!contactId) {
    const existing = await client.query(
      `
        SELECT id
        FROM crm.contacts
        WHERE tenant_id = $1
          AND email = 'contact@demotech.local'
        LIMIT 1
      `,
      [tenantId]
    );

    contactId = existing.rows[0]?.id;
  }

  const leadResult = await client.query(
    `
      INSERT INTO crm.leads
        (
          tenant_id,
          contact_id,
          account_id,
          owner_user_id,
          source_id,
          name,
          email,
          phone,
          source,
          status,
          score,
          captured_at,
          custom_fields
        )
      VALUES
        (
          $1,
          $2,
          $3,
          $4,
          $5,
          'Demo Lead',
          'lead@demo.local',
          '+91 9000000002',
          'website',
          'new',
          80,
          NOW(),
          $6
        )
      ON CONFLICT DO NOTHING
      RETURNING id
    `,
    [
      tenantId,
      contactId,
      accountId,
      employeeId,
      sourceId,
      JSON.stringify({
        demo: true,
        interested_in: 'CRM Platform',
      }),
    ]
  );

  let leadId = leadResult.rows[0]?.id;

  if (!leadId) {
    const existing = await client.query(
      `
        SELECT id
        FROM crm.leads
        WHERE tenant_id = $1
          AND email = 'lead@demo.local'
        LIMIT 1
      `,
      [tenantId]
    );

    leadId = existing.rows[0]?.id;
  }

  await client.query(
    `
      INSERT INTO crm.tasks
        (
          tenant_id,
          assigned_to,
          created_by,
          entity_type,
          entity_id,
          title,
          description,
          status,
          priority,
          due_at,
          metadata
        )
      VALUES
        (
          $1,
          $2,
          $3,
          'lead',
          $4,
          'Follow up with demo lead',
          'Demo task created by seed',
          'pending',
          'high',
          NOW() + INTERVAL '1 day',
          $5
        )
      ON CONFLICT DO NOTHING
    `,
    [
      tenantId,
      employeeId,
      managerId,
      leadId,
      JSON.stringify({
        demo: true,
      }),
    ]
  );

  await client.query(
    `
      INSERT INTO crm.activities
        (
          tenant_id,
          owner_user_id,
          entity_type,
          entity_id,
          activity_type,
          subject,
          description,
          activity_at,
          metadata
        )
      VALUES
        (
          $1,
          $2,
          'lead',
          $3,
          'note',
          'Demo lead created',
          'Demo activity created by seed',
          NOW(),
          $4
        )
      ON CONFLICT DO NOTHING
    `,
    [
      tenantId,
      employeeId,
      leadId,
      JSON.stringify({
        demo: true,
      }),
    ]
  );

  console.log('Demo CRM data created.');
}

async function main() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    console.log('Starting ONE CRM seed...');

    // ------------------------------------------------------------
    // 1. Permissions
    // ------------------------------------------------------------

    const permissionIds = {};

    for (const permission of permissions) {
      permissionIds[permission[0]] = await upsertPermission(
        client,
        permission
      );
    }

    console.log(`Permissions ready: ${Object.keys(permissionIds).length}`);

    // ------------------------------------------------------------
    // 2. Plans
    // ------------------------------------------------------------

    for (const plan of plans) {
      await upsertPlan(client, plan);
    }

    console.log(`Plans ready: ${plans.length}`);

    // ------------------------------------------------------------
    // 3. Super Admin / Platform User
    // ------------------------------------------------------------

    const superAdminEmail =
      process.env.SEED_SUPER_ADMIN_EMAIL || 'admin@onecrm.local';

    const superAdminPassword =
      process.env.SEED_SUPER_ADMIN_PASSWORD || 'ChangeMe123!';

    const superAdminHash = await bcrypt.hash(superAdminPassword, 12);

    await client.query(
      `
        INSERT INTO crm.platform_users
          (
            name,
            email,
            password_hash,
            status,
            two_factor_enabled
          )
        VALUES
          (
            'Super Admin',
            $1,
            $2,
            'active',
            false
          )
        ON CONFLICT (email)
        DO UPDATE SET
          name = EXCLUDED.name,
          password_hash = EXCLUDED.password_hash,
          status = 'active'
      `,
      [superAdminEmail, superAdminHash]
    );

    console.log(`Super Admin ready: ${superAdminEmail}`);

    // ------------------------------------------------------------
    // 4. Demo Tenant
    // ------------------------------------------------------------

    const tenantId = await upsertTenant(client);

    console.log(`Demo tenant ready: ${tenantId}`);

    // ------------------------------------------------------------
    // 5. Roles / Dynamic Hierarchy
    // ------------------------------------------------------------

    const clientAdminRoleId = await upsertRole(client, {
      tenantId,
      name: 'Client Admin',
      code: 'client_admin',
      hierarchyLevel: 0,
      isSystem: true,
      isClientAdmin: true,
      description: 'Demo tenant administrator',
    });

    const regionalHeadRoleId = await upsertRole(client, {
      tenantId,
      name: 'Regional Head',
      code: 'regional_head',
      parentRoleId: clientAdminRoleId,
      hierarchyLevel: 1,
      description: 'Demo regional manager',
    });

    const managerRoleId = await upsertRole(client, {
      tenantId,
      name: 'Manager',
      code: 'manager',
      parentRoleId: regionalHeadRoleId,
      hierarchyLevel: 2,
      description: 'Demo team manager',
    });

    const employeeRoleId = await upsertRole(client, {
      tenantId,
      name: 'Employee',
      code: 'employee',
      parentRoleId: managerRoleId,
      hierarchyLevel: 3,
      description: 'Demo CRM employee',
    });

    console.log('Dynamic role hierarchy ready.');

    // ------------------------------------------------------------
    // 6. Role permissions
    // ------------------------------------------------------------

    const allPermissionIds = Object.values(permissionIds);

    const managerPermissionCodes = [
      'leads.view',
      'leads.create',
      'leads.edit',
      'contacts.view',
      'contacts.create',
      'accounts.view',
      'accounts.create',
      'deals.view',
      'deals.create',
      'deals.edit',
      'tasks.view',
      'tasks.create',
      'calls.view',
      'meetings.view',
      'activities.create',
      'reports.view',
      'team.view',
    ];

    const employeePermissionCodes = [
      'leads.view',
      'leads.create',
      'leads.edit',
      'contacts.view',
      'contacts.create',
      'accounts.view',
      'accounts.create',
      'deals.view',
      'deals.create',
      'deals.edit',
      'tasks.view',
      'tasks.create',
      'calls.view',
      'meetings.view',
      'activities.create',
      'reports.view',
    ];

    const regionalPermissionCodes = [
      ...managerPermissionCodes,
      'team.manage',
    ];

    await assignPermissions(
      client,
      clientAdminRoleId,
      allPermissionIds,
      'all'
    );

    await assignPermissions(
      client,
      regionalHeadRoleId,
      regionalPermissionCodes.map((code) => permissionIds[code]),
      'team'
    );

    await assignPermissions(
      client,
      managerRoleId,
      managerPermissionCodes.map((code) => permissionIds[code]),
      'team'
    );

    await assignPermissions(
      client,
      employeeRoleId,
      employeePermissionCodes.map((code) => permissionIds[code]),
      'own'
    );

    console.log('Role permissions ready.');

    // ------------------------------------------------------------
    // 7. Demo Users
    // ------------------------------------------------------------

    const clientAdminId = await upsertUser(client, {
      tenantId,
      roleId: clientAdminRoleId,
      name: demoUsers.clientAdmin.name,
      email: demoUsers.clientAdmin.email,
      password: demoUsers.clientAdmin.password,
    });

    const regionalHeadId = await upsertUser(client, {
      tenantId,
      roleId: regionalHeadRoleId,
      reportsToUserId: clientAdminId,
      name: demoUsers.regionalHead.name,
      email: demoUsers.regionalHead.email,
      password: demoUsers.regionalHead.password,
    });

    const managerId = await upsertUser(client, {
      tenantId,
      roleId: managerRoleId,
      reportsToUserId: regionalHeadId,
      name: demoUsers.manager.name,
      email: demoUsers.manager.email,
      password: demoUsers.manager.password,
    });

    const employeeId = await upsertUser(client, {
      tenantId,
      roleId: employeeRoleId,
      reportsToUserId: managerId,
      name: demoUsers.employee.name,
      email: demoUsers.employee.email,
      password: demoUsers.employee.password,
    });

    console.log('Demo users ready.');

    // ------------------------------------------------------------
    // 8. Demo CRM records
    // ------------------------------------------------------------

    await seedDemoCRM(
      client,
      tenantId,
      employeeId,
      managerId
    );

    // ------------------------------------------------------------
    // Commit
    // ------------------------------------------------------------

    await client.query('COMMIT');

    console.log('');
    console.log('========================================');
    console.log('ONE CRM SEED COMPLETED SUCCESSFULLY');
    console.log('========================================');
    console.log('');
    console.log('SUPER ADMIN');
    console.log(`Email: ${superAdminEmail}`);
    console.log(`Password: ${superAdminPassword}`);
    console.log('');
    console.log('DEMO TENANT USERS');
    console.log('');
    console.log('Client Admin');
    console.log('Email: clientadmin@demo.local');
    console.log('Password: ChangeMe123!');
    console.log('');
    console.log('Regional Head');
    console.log('Email: regionalhead@demo.local');
    console.log('Password: ChangeMe123!');
    console.log('');
    console.log('Manager');
    console.log('Email: manager@demo.local');
    console.log('Password: ChangeMe123!');
    console.log('');
    console.log('Employee');
    console.log('Email: employee@demo.local');
    console.log('Password: ChangeMe123!');
    console.log('');
    console.log('Demo tenant: One CRM Demo Company');
    console.log('');
  } catch (error) {
    await client.query('ROLLBACK');

    console.error('');
    console.error('========================================');
    console.error('SEED FAILED');
    console.error('========================================');
    console.error(error);
    console.error('');

    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();