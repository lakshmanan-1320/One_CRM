const bcrypt = require('bcryptjs');
const { tenantQuery } = require('../../../config/db');
const masterDb = require('../../infrastructure/masterDb');
const { createTenantPool } = require('../tenant/tenantProvisioning.service');

async function findClients(auth, filters = {}) {
  const params = [];
  const conditions = [];

  if (filters.search && filters.search.trim()) {
    params.push(`%${filters.search.trim()}%`);
    const idx = params.length;
    conditions.push(`(
      t.tenant_name ILIKE $${idx} OR
      t.company_code ILIKE $${idx} OR
      d.domain ILIKE $${idx} OR
      t.industry_type ILIKE $${idx} OR
      t.company_email ILIKE $${idx} OR
      t.settings->>'industry' ILIKE $${idx}
    )`);
  }

  if (filters.status && filters.status !== 'all' && filters.status !== 'ALL') {
    params.push(filters.status.toUpperCase());
    conditions.push(`t.tenant_status = $${params.length}`);
  }

  if (filters.industry && filters.industry !== 'all') {
    params.push(filters.industry.toLowerCase());
    conditions.push(`LOWER(COALESCE(NULLIF(t.industry_type, ''), t.settings->>'industry', 'general')) = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Get total count matching conditions and overall KPI stats
  const countSql = `
    SELECT
      COUNT(*)::int AS total_count,
      COUNT(*) FILTER (WHERE t.tenant_status = 'ACTIVE')::int AS active_count,
      COUNT(*) FILTER (WHERE t.tenant_status = 'SUSPENDED')::int AS suspended_count,
      COUNT(*) FILTER (WHERE t.tenant_status = 'DISABLED')::int AS disabled_count
    FROM tenants t
    LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id AND d.is_primary = true
    ${whereClause}
  `;
  const countRes = await masterDb.query(countSql, params);
  const stats = countRes.rows[0] || { total_count: 0, active_count: 0, suspended_count: 0, disabled_count: 0 };
  const total = stats.total_count;

  // Pagination parameters
  const isPaginated = filters.page !== undefined || filters.limit !== undefined;
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const limit = Math.max(1, parseInt(filters.limit, 10) || 10);
  const offset = (page - 1) * limit;

  let paginationClause = '';
  const dataParams = [...params];
  if (isPaginated) {
    dataParams.push(limit);
    paginationClause += ` LIMIT $${dataParams.length}`;
    dataParams.push(offset);
    paginationClause += ` OFFSET $${dataParams.length}`;
  }

  const sql = `
    SELECT
      t.tenant_id,
      t.tenant_name AS company_name,
      t.company_code,
      t.tenant_slug,
      COALESCE(NULLIF(t.industry_type, ''), t.settings->>'industry', 'general') AS industry,
      COALESCE(NULLIF(t.company_email, ''), t.settings->>'company_email', '') AS company_email,
      COALESCE(NULLIF(t.company_phone, ''), t.settings->>'company_phone', '') AS company_phone,
      COALESCE(NULLIF(t.website, ''), t.settings->>'website', '') AS website,
      COALESCE(NULLIF(t.address, ''), t.settings->'address'->>'address', t.settings->>'address', '') AS address,
      COALESCE(NULLIF(t.city, ''), t.settings->'address'->>'city', t.settings->>'city', '') AS city,
      COALESCE(NULLIF(t.state, ''), t.settings->'address'->>'state', t.settings->>'state', '') AS state,
      COALESCE(NULLIF(t.country, ''), t.settings->'address'->>'country', t.settings->>'country', 'India') AS country,
      COALESCE(NULLIF(t.postal_code, ''), t.settings->'address'->>'postal_code', t.settings->>'postal_code', '') AS postal_code,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'first_name', ''), '') AS admin_first_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'last_name', ''), '') AS admin_last_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'email', ''), '') AS admin_email,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'phone', ''), '') AS admin_phone,
      t.tenant_status,
      t.timezone,
      t.currency,
      t.settings,
      t.created_at,
      CASE WHEN t.logo_path IS NOT NULL
           THEN '/api/branding/' || t.tenant_id || '/logo?v=' || (EXTRACT(EPOCH FROM t.updated_at) * 1000)::bigint
      END AS logo_url,
      d.domain,
      db.database_name,
      db.database_status
    FROM tenants t
    LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id AND d.is_primary = true
    LEFT JOIN tenant_databases db ON db.tenant_id = t.tenant_id
    ${whereClause}
    ORDER BY t.created_at DESC
    ${paginationClause}
  `;

  const dataRes = await masterDb.query(sql, dataParams);
  return {
    rows: dataRes.rows,
    total,
    page: isPaginated ? page : 1,
    limit: isPaginated ? limit : total,
    totalPages: isPaginated ? (Math.ceil(total / limit) || 1) : 1,
    stats: {
      total: stats.total_count,
      active: stats.active_count,
      suspended: stats.suspended_count,
      disabled: stats.disabled_count,
    },
    rowCount: dataRes.rowCount,
  };
}

async function findClientById(auth, id) {
  const sql = `
    SELECT
      t.tenant_id,
      t.tenant_name AS company_name,
      t.company_code,
      t.tenant_slug,
      COALESCE(NULLIF(t.industry_type, ''), t.settings->>'industry', 'general') AS industry,
      COALESCE(NULLIF(t.company_email, ''), t.settings->>'company_email', '') AS company_email,
      COALESCE(NULLIF(t.company_phone, ''), t.settings->>'company_phone', '') AS company_phone,
      COALESCE(NULLIF(t.website, ''), t.settings->>'website', '') AS website,
      COALESCE(NULLIF(t.address, ''), t.settings->'address'->>'address', t.settings->>'address', '') AS address,
      COALESCE(NULLIF(t.city, ''), t.settings->'address'->>'city', t.settings->>'city', '') AS city,
      COALESCE(NULLIF(t.state, ''), t.settings->'address'->>'state', t.settings->>'state', '') AS state,
      COALESCE(NULLIF(t.country, ''), t.settings->'address'->>'country', t.settings->>'country', 'India') AS country,
      COALESCE(NULLIF(t.postal_code, ''), t.settings->'address'->>'postal_code', t.settings->>'postal_code', '') AS postal_code,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'first_name', ''), '') AS admin_first_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'last_name', ''), '') AS admin_last_name,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'email', ''), '') AS admin_email,
      COALESCE(NULLIF(t.settings->'admin_contact'->>'phone', ''), '') AS admin_phone,
      t.tenant_status,
      t.timezone,
      t.currency,
      t.settings,
      t.created_at,
      CASE WHEN t.logo_path IS NOT NULL
           THEN '/api/branding/' || t.tenant_id || '/logo?v=' || (EXTRACT(EPOCH FROM t.updated_at) * 1000)::bigint
      END AS logo_url,
      d.domain,
      db.database_name,
      db.database_status
    FROM tenants t
    LEFT JOIN tenant_domains d ON d.tenant_id = t.tenant_id AND d.is_primary = true
    LEFT JOIN tenant_databases db ON db.tenant_id = t.tenant_id
    WHERE t.tenant_id = $1
  `;

  return masterDb.query(sql, [id]);
}

async function updateClientStatus(auth, id, status) {
  const sql = `
    UPDATE tenants
    SET tenant_status = $2, updated_at = NOW()
    WHERE tenant_id = $1
    RETURNING tenant_id, tenant_name AS company_name, tenant_status
  `;

  return masterDb.query(sql, [id, status]);
}

async function findPlans(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.plans ORDER BY price`;

  return client
    ? client.query(sql)
    : tenantQuery(auth, sql, []);
}

async function createPlan(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.plans(
      name,
      code,
      price,
      billing_cycle,
      user_limit,
      storage_limit_mb,
      module_access,
      limits
    )
    VALUES($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *
  `;

  const params = [
    data.name,
    data.code,
    data.price,
    data.billingCycle,
    data.userLimit || null,
    data.storageLimitMb || null,
    JSON.stringify(data.moduleAccess || {}),
    JSON.stringify(data.limits || {}),
  ];

  return client
    ? client.query(sql, params)
    : tenantQuery(auth, sql, params);
}

async function createModule(auth, module) {
  const sql = `
    INSERT INTO module_definitions
      (code, name, description, module_type, configuration)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `;

  const params = [
    module.code,
    module.name,
    module.description || null,
    module.moduleType,
    JSON.stringify(module.configuration || {}),
  ];

  return masterDb.query(sql, params);
}

async function findModules(auth) {
  const sql = `
    SELECT *
    FROM module_definitions
    ORDER BY module_type, name
  `;

  return masterDb.query(sql);
}

async function findModulesWithUsage(auth) {
  const sql = `
    SELECT
      md.id,
      md.code,
      md.name,
      md.description,
      md.module_type,
      COALESCE(md.category_code, 'COMMON') AS category_code,
      md.is_core,
      md.parent_id,
      parent.name AS parent_name,
      parent.code AS parent_code,
      md.active,
      md.sort_order,
      md.configuration,
      md.created_at,
      md.updated_at,
      COUNT(DISTINCT tf.tenant_id) FILTER (WHERE tf.enabled = true) AS tenant_count
    FROM public.module_definitions md
    LEFT JOIN public.module_definitions parent ON parent.id = md.parent_id
    LEFT JOIN public.tenant_features tf ON (tf.module_id = md.id OR tf.feature_code = md.code) AND tf.enabled = true
    WHERE md.code <> 'hc_referral_management'
    GROUP BY md.id, parent.name, parent.code
    ORDER BY
      CASE COALESCE(md.category_code, 'COMMON')
        WHEN 'BASE' THEN 1
        WHEN 'COMMON' THEN 2
        WHEN 'INDUSTRY' THEN 3
        ELSE 4
      END,
      md.sort_order ASC,
      md.name ASC;
  `;

  return masterDb.query(sql);
}

async function findModuleByIdWithDetails(auth, id) {
  const moduleSql = `
    SELECT
      md.id,
      md.code,
      md.name,
      md.description,
      md.module_type,
      COALESCE(md.category_code, 'COMMON') AS category_code,
      md.is_core,
      md.parent_id,
      parent.name AS parent_name,
      parent.code AS parent_code,
      md.active,
      md.sort_order,
      md.configuration,
      md.created_at,
      md.updated_at,
      COUNT(DISTINCT tf.tenant_id) FILTER (WHERE tf.enabled = true) AS tenant_count
    FROM public.module_definitions md
    LEFT JOIN public.module_definitions parent ON parent.id = md.parent_id
    LEFT JOIN public.tenant_features tf ON (tf.module_id = md.id OR tf.feature_code = md.code) AND tf.enabled = true
    WHERE md.id = $1::uuid
    GROUP BY md.id, parent.name, parent.code;
  `;

  const childrenSql = `
    SELECT
      id,
      code,
      name,
      description,
      module_type,
      COALESCE(category_code, 'COMMON') AS category_code,
      is_core,
      parent_id,
      active,
      sort_order,
      configuration,
      created_at,
      updated_at
    FROM public.module_definitions
    WHERE parent_id = $1::uuid
    ORDER BY sort_order ASC, name ASC;
  `;

  const tenantUsageSql = `
    SELECT
      t.tenant_id,
      t.tenant_name,
      t.company_code,
      t.tenant_slug,
      t.industry_type,
      t.tenant_status,
      tf.enabled,
      COALESCE(tf.source, 'CUSTOM') AS source,
      tf.updated_at
    FROM public.tenant_features tf
    JOIN public.tenants t ON t.tenant_id = tf.tenant_id
    WHERE (tf.module_id = $1::uuid OR tf.feature_code = (SELECT code FROM module_definitions WHERE id = $1::uuid))
      AND tf.enabled = true
    ORDER BY t.tenant_name ASC;
  `;

  const [moduleRes, childrenRes, tenantUsageRes] = await Promise.all([
    masterDb.query(moduleSql, [id]),
    masterDb.query(childrenSql, [id]),
    masterDb.query(tenantUsageSql, [id]),
  ]);

  if (!moduleRes.rowCount) {
    return null;
  }

  const moduleData = moduleRes.rows[0];
  moduleData.children = childrenRes.rows;
  moduleData.tenant_usage = tenantUsageRes.rows;
  return moduleData;
}

async function updateModuleStatus(auth, id, active) {
  const sql = `
    UPDATE public.module_definitions
    SET active = $2, updated_at = NOW()
    WHERE id = $1::uuid
    RETURNING *;
  `;
  return masterDb.query(sql, [id, active]);
}

async function updateModuleMetadata(auth, id, { name, description, sort_order, configuration }) {
  const sql = `
    UPDATE public.module_definitions
    SET
      name = COALESCE($2, name),
      description = COALESCE($3, description),
      sort_order = COALESCE($4, sort_order),
      configuration = COALESCE($5, configuration),
      updated_at = NOW()
    WHERE id = $1::uuid
    RETURNING *;
  `;
  return masterDb.query(sql, [
    id,
    name || null,
    description !== undefined ? description : null,
    sort_order !== undefined ? sort_order : null,
    configuration ? JSON.stringify(configuration) : null,
  ]);
}

async function findTenantModuleEntitlements(auth, tenantId) {
  const tenantSql = `
    SELECT
      t.tenant_id,
      t.tenant_name,
      t.company_code,
      t.tenant_slug,
      t.industry_type,
      t.tenant_status,
      p.id AS plan_id,
      p.name AS plan_name,
      p.code AS plan_code,
      p.module_access AS plan_module_access,
      s.status AS subscription_status
    FROM public.tenants t
    LEFT JOIN public.subscriptions s ON s.tenant_id = t.tenant_id AND s.status = 'active'
    LEFT JOIN public.plans p ON p.id = s.plan_id
    WHERE t.tenant_id = $1::uuid;
  `;

  const modulesSql = `
    SELECT
      md.id,
      md.code,
      md.name,
      md.description,
      md.module_type,
      COALESCE(md.category_code, 'COMMON') AS category_code,
      md.is_core,
      md.parent_id,
      md.active,
      md.sort_order,
      md.configuration,
      COALESCE(tf.enabled, false) AS enabled,
      COALESCE(tf.source, 'CUSTOM') AS source,
      tf.updated_at AS assigned_at
    FROM public.module_definitions md
    LEFT JOIN public.tenant_features tf
      ON tf.tenant_id = $1::uuid
     AND (tf.module_id = md.id OR tf.feature_code = md.code)
    WHERE md.active = true
      AND md.code <> 'hc_referral_management'
    ORDER BY
      CASE COALESCE(md.category_code, 'COMMON')
        WHEN 'BASE' THEN 1
        WHEN 'COMMON' THEN 2
        WHEN 'INDUSTRY' THEN 3
        ELSE 4
      END,
      md.sort_order ASC,
      md.name ASC;
  `;

  const [tenantRes, modulesRes] = await Promise.all([
    masterDb.query(tenantSql, [tenantId]),
    masterDb.query(modulesSql, [tenantId]),
  ]);

  if (!tenantRes.rowCount) {
    return null;
  }

  return {
    tenant: tenantRes.rows[0],
    modules: modulesRes.rows,
  };
}

async function upsertTenantFeatureWithSource(auth, tenantId, feature, { client } = {}) {
  const sql = `
    INSERT INTO tenant_features (
      tenant_id,
      module_id,
      feature_code,
      enabled,
      source,
      configuration
    )
    SELECT
      $1::uuid,
      md.id,
      $2::varchar(120),
      $3::boolean,
      $4::varchar(30),
      $5::jsonb
    FROM module_definitions md
    WHERE md.code = $2::varchar(120)
    ON CONFLICT (tenant_id, feature_code)
    DO UPDATE SET
      module_id = EXCLUDED.module_id,
      enabled = EXCLUDED.enabled,
      source = EXCLUDED.source,
      configuration = EXCLUDED.configuration,
      updated_at = NOW()
    RETURNING *;
  `;

  const params = [
    tenantId,
    feature.featureCode || feature.code,
    Boolean(feature.enabled),
    feature.source || 'CUSTOM',
    JSON.stringify(feature.configuration || {}),
  ];

  return client
    ? client.query(sql, params)
    : masterDb.query(sql, params);
}

async function upsertTenantFeature(auth, tenantId, feature, { client } = {}) {
  const sql = `
    INSERT INTO tenant_features (
      tenant_id,
      module_id,
      feature_code,
      enabled,
      configuration
    )
    SELECT
      $1::uuid,
      md.id,
      $2::varchar(120),
      $3::boolean,
      $4::jsonb
    FROM module_definitions md
    WHERE md.code = $2::varchar(120)
    ON CONFLICT (tenant_id, feature_code)
    DO UPDATE SET
      module_id = EXCLUDED.module_id,
      enabled = EXCLUDED.enabled,
      configuration = EXCLUDED.configuration
    RETURNING *
  `;

  const params = [
    tenantId,
    feature.featureCode,
    feature.enabled,
    JSON.stringify(feature.configuration || {}),
  ];

  return client
    ? client.query(sql, params)
    : masterDb.query(sql, params);
}

async function findTenantFeatures(auth, tenantId) {
  const sql = `
    SELECT feature_code, enabled, configuration, COALESCE(source, 'CUSTOM') as source
    FROM tenant_features
    WHERE tenant_id = $1
    ORDER BY feature_code
  `;

  return masterDb.query(sql, [tenantId]);
}

async function findClientModuleListing(auth, tenantId) {
  const sql = `
    SELECT
      md.id,
      md.code,
      md.name,
      md.description,
      md.module_type,
      md.configuration,
      COALESCE(tf.enabled, false) AS enabled
    FROM public.module_definitions md
    JOIN public.tenants t
      ON t.tenant_id = $1::uuid
    LEFT JOIN public.tenant_features tf
      ON tf.tenant_id = t.tenant_id
     AND tf.feature_code = md.code
    WHERE md.active = true
      AND (
        md.module_type = 'common'
        OR (
          md.module_type = 'industry'
          AND COALESCE(md.configuration->'industries', '[]'::jsonb)
              ? lower(trim(t.industry_type))
        )
      )
    ORDER BY md.module_type, md.name;
  `;

  return masterDb.query(sql, [tenantId]);
}

async function findPlatformUsers() {
  return masterDb.query(`
    SELECT
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_email,
      u.role,
      r.role_name,
      COALESCE(r.hierarchy_level, 0) AS hierarchy_level,
      COALESCE(r.is_supervisory, false) AS is_supervisory,
      u.reports_to_id,
      u.reports_to_id AS reports_to_platform_user_id,
      mgr.platform_user_name AS reports_to_name,
      mgr.platform_user_email AS reports_to_email,
      mgr.role AS reports_to_role,
      mr.hierarchy_level AS reports_to_level,
      CASE
        WHEN u.reports_to_id IS NULL THEN false
        ELSE (COALESCE(r.hierarchy_level, 0) = 0 OR COALESCE(mr.hierarchy_level, 0) = 0 OR mr.hierarchy_level >= r.hierarchy_level)
      END AS reporting_violation,
      u.platform_user_status,
      u.last_login_at,
      u.created_at,
      COALESCE(
        json_agg(
          json_build_object(
            'department_id', d.department_id,
            'department_name', d.department_name,
            'department_code', d.department_code,
            'department_is_active', d.is_active,
            'max_workload', dm.max_workload,
            'is_eligible', dm.is_eligible_for_assignment,
            'is_active', dm.is_active
          )
        ) FILTER (WHERE d.department_id IS NOT NULL AND dm.is_active = true),
        '[]'::json
      ) AS departments,
      COALESCE((
        SELECT json_agg(json_build_object(
          'menu_key', p.menu_key,
          'menu_label', m.menu_label,
          'submenu_key', p.submenu_key,
          'submenu_label', s.submenu_label,
          'action_code', p.action_code
        ) ORDER BY m.sort_order, s.sort_order, p.action_code)
        FROM platform_user_navigation_permissions p
        LEFT JOIN platform_navigation_menus m ON m.menu_key = p.menu_key
        LEFT JOIN platform_navigation_submenus s
          ON s.menu_key = p.menu_key AND s.submenu_key = p.submenu_key
        WHERE p.platform_user_id = u.platform_user_id
      ), '[]'::json) AS menu_access
    FROM platform_users u
    LEFT JOIN platform_roles r ON r.role_code = u.role
    LEFT JOIN platform_users mgr ON mgr.platform_user_id = u.reports_to_id
    LEFT JOIN platform_roles mr ON mr.role_code = mgr.role
    LEFT JOIN platform_department_members dm ON dm.platform_user_id = u.platform_user_id AND dm.is_active = true
    LEFT JOIN platform_departments d ON d.department_id = dm.department_id
    GROUP BY u.platform_user_id, r.role_id, mgr.platform_user_name, mgr.platform_user_email, mgr.role, mr.role_id
    ORDER BY u.created_at DESC
  `);
}

async function findPlatformUserById(id) {
  return masterDb.query(
    `
    SELECT
      u.platform_user_id,
      u.platform_user_name,
      u.platform_user_email,
      u.role,
      r.role_name,
      COALESCE(r.hierarchy_level, 0) AS hierarchy_level,
      COALESCE(r.is_supervisory, false) AS is_supervisory,
      u.platform_user_status,
      u.reports_to_id,
      mgr.platform_user_name AS reports_to_name,
      mgr.platform_user_email AS reports_to_email,
      mgr.role AS reports_to_role,
      mr.hierarchy_level AS reports_to_level,
      CASE
        WHEN u.reports_to_id IS NULL THEN false
        ELSE (COALESCE(r.hierarchy_level, 0) = 0 OR COALESCE(mr.hierarchy_level, 0) = 0 OR mr.hierarchy_level >= r.hierarchy_level)
      END AS reporting_violation,
      u.last_login_at,
      u.created_at
    FROM platform_users u
    LEFT JOIN platform_roles r ON r.role_code = u.role
    LEFT JOIN platform_users mgr ON mgr.platform_user_id = u.reports_to_id
    LEFT JOIN platform_roles mr ON mr.role_code = mgr.role
    WHERE u.platform_user_id = $1
    `,
    [id]
  );
}


async function findAuditLogs(auth, options = {}) {
  const { client, page = 1, limit = 20, search, module, action, entity_type } = options;

  const params = [];
  const conditions = [];

  if (search && search.trim()) {
    params.push(`%${search.trim()}%`);
    const idx = params.length;
    conditions.push(`(
      pal.action ILIKE $${idx} OR
      pal.module ILIKE $${idx} OR
      pal.entity_type ILIKE $${idx} OR
      pal.platform_user_id ILIKE $${idx} OR
      COALESCE(pal.entity_id, '') ILIKE $${idx} OR
      pal.new_data::text ILIKE $${idx}
    )`);
  }

  if (module && module !== 'all') {
    params.push(module);
    conditions.push(`pal.module = $${params.length}`);
  }

  if (action && action !== 'all') {
    params.push(action);
    conditions.push(`pal.action = $${params.length}`);
  }

  if (entity_type && entity_type !== 'all') {
    params.push(entity_type);
    conditions.push(`pal.entity_type = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Count total matching logs
  const countSql = `
    SELECT COUNT(*)::int AS total_count
    FROM platform_audit_logs pal
    ${whereClause}
  `;
  const dbClient = client || masterDb;
  const countRes = await dbClient.query(countSql, params);
  const total = countRes.rows[0]?.total_count || 0;

  // Pagination parameters
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.max(1, parseInt(limit, 10) || 20);
  const offset = (safePage - 1) * safeLimit;

  const dataParams = [...params, safeLimit, offset];
  const limitIdx = dataParams.length - 1;
  const offsetIdx = dataParams.length;

  const sql = `
    SELECT
      pal.platform_audit_log_id,
      pal.platform_user_id,
      pal.action,
      pal.module,
      pal.entity_type,
      pal.entity_id,
      pal.old_data,
      pal.new_data,
      pal.ip_address,
      pal.user_agent,
      pal.created_at
    FROM platform_audit_logs pal
    ${whereClause}
    ORDER BY pal.created_at DESC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;

  const dataRes = await dbClient.query(sql, dataParams);
  return {
    rows: dataRes.rows,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
    rowCount: dataRes.rowCount,
  };
}

async function updateClient(auth, id, data) {
  const fields = [];
  const params = [id];

  const fieldMap = {
    company_name: 'tenant_name',
    company_code: 'company_code',
    industry: 'industry_type',
    company_email: 'company_email',
    company_phone: 'company_phone',
    website: 'website',
    address: 'address',
    city: 'city',
    state: 'state',
    country: 'country',
    postal_code: 'postal_code',
    timezone: 'timezone',
    currency: 'currency',
    tenant_status: 'tenant_status',
  };

  Object.entries(fieldMap).forEach(([prop, col]) => {
    if (data[prop] !== undefined) {
      params.push(data[prop]);
      fields.push(`${col} = $${params.length}`);
    }
  });

  if (fields.length > 0) {
    fields.push('updated_at = NOW()');

    const sql = `
      UPDATE tenants
      SET ${fields.join(', ')}
      WHERE tenant_id = $1
      RETURNING *
    `;

    await masterDb.query(sql, params);
  }

  if (data.domain) {
    await masterDb.query(
      `
        UPDATE tenant_domains
        SET domain = $2, updated_at = NOW()
        WHERE tenant_id = $1 AND is_primary = true
      `,
      [id, data.domain]
    );
  }

  // Update admin_contact in settings if provided.
  if (
    data.admin_first_name !== undefined ||
    data.admin_last_name !== undefined ||
    data.admin_email !== undefined ||
    data.admin_phone !== undefined
  ) {
    const curRes = await masterDb.query(
      `SELECT settings FROM tenants WHERE tenant_id = $1`,
      [id]
    );

    const currentSettings = curRes.rows[0]?.settings || {};
    const existingAdmin = currentSettings.admin_contact || {};

    const updatedAdmin = {
      first_name:
        data.admin_first_name !== undefined
          ? data.admin_first_name
          : (existingAdmin.first_name || ''),
      last_name:
        data.admin_last_name !== undefined
          ? data.admin_last_name
          : (existingAdmin.last_name || ''),
      email:
        data.admin_email !== undefined
          ? data.admin_email
          : (existingAdmin.email || ''),
      phone:
        data.admin_phone !== undefined
          ? data.admin_phone
          : (existingAdmin.phone || ''),
    };

    const newSettings = {
      ...currentSettings,
      admin_contact: updatedAdmin,
    };

    await masterDb.query(
      `
        UPDATE tenants
        SET settings = $2, updated_at = NOW()
        WHERE tenant_id = $1
      `,
      [id, JSON.stringify(newSettings)]
    );
  }

  // Update client admin user record in the tenant database.
  if (
    data.admin_first_name ||
    data.admin_last_name ||
    data.admin_email ||
    data.admin_phone ||
    (data.admin_password && data.admin_password.trim().length >= 8)
  ) {
    try {
      const dbRes = await masterDb.query(
        `
          SELECT database_name
          FROM tenant_databases
          WHERE tenant_id = $1
        `,
        [id]
      );

      const dbName = dbRes.rows[0]?.database_name;

      if (dbName) {
        const pool = createTenantPool(dbName);

        try {
          const userUpdates = [];
          const userParams = [];

          if (data.admin_first_name || data.admin_last_name) {
            const fullName = `${data.admin_first_name || ''} ${data.admin_last_name || ''}`.trim();

            if (fullName) {
              userParams.push(fullName);
              userUpdates.push(`user_name = $${userParams.length}`);
            }
          }

          if (data.admin_email) {
            userParams.push(data.admin_email.trim().toLowerCase());
            userUpdates.push(`email = $${userParams.length}`);
          }

          if (data.admin_phone !== undefined) {
            userParams.push(data.admin_phone ? data.admin_phone.trim() : null);
            userUpdates.push(`mobile = $${userParams.length}`);
          }

          if (
            data.admin_password &&
            data.admin_password.trim().length >= 8
          ) {
            const hash = await bcrypt.hash(data.admin_password.trim(), 12);
            userParams.push(hash);
            userUpdates.push(`password_hash = $${userParams.length}`);
          }

          if (userUpdates.length > 0) {
            userUpdates.push('updated_at = NOW()');

            const updateSql = `
              UPDATE users
              SET ${userUpdates.join(', ')}
              WHERE user_id = (
                SELECT u.user_id
                FROM users u
                LEFT JOIN roles r ON r.role_id = u.role_id
                WHERE r.is_client_admin = true
                   OR r.role_code = 'client_admin'
                ORDER BY u.created_at ASC
                LIMIT 1
              )
            `;

            await pool.query(updateSql, userParams);
          }
        } finally {
          await pool.end().catch(() => {});
        }
      }
    } catch (err) {
      console.error(
        '[platform.repository] Failed to update tenant admin user:',
        err.message
      );
    }
  }

  return findClientById(auth, id);
}

async function deleteClient(auth, id) {
  const dbRes = await masterDb.query(
    `
      SELECT database_name
      FROM tenant_databases
      WHERE tenant_id = $1
    `,
    [id]
  );

  const databaseName = dbRes.rows[0]?.database_name || null;

  const delRes = await masterDb.query(
    `DELETE FROM tenants WHERE tenant_id = $1 RETURNING tenant_id`,
    [id]
  );

  return {
    deleted: delRes.rowCount > 0,
    tenant_id: id,
    database_name: databaseName,
  };
}

// Runs inside the caller transaction when `db` is a client, so placement
// validation and the write commit atomically.
function inTransaction(db, callback) {
  return db ? callback(db) : masterDb.withTransaction(callback);
}

async function createPlatformUser(data, db = null) {
  return inTransaction(db, async (client) => {
    const userRes = await client.query(
      `
        INSERT INTO platform_users (
          platform_user_name,
          platform_user_email,
          password_hash,
          role,
          reports_to_id,
          platform_user_status
        )
        VALUES ($1, $2, $3, $4, $5, 'active')
        RETURNING
          platform_user_id,
          platform_user_name,
          platform_user_email,
          role,
          reports_to_id,
          reports_to_id AS reports_to_platform_user_id,
          platform_user_status,
          created_at
      `,
      [
        data.name,
        data.email,
        data.passwordHash,
        data.role,
        data.reports_to_id || data.reports_to_platform_user_id || null,
      ]
    );

    const newUser = userRes.rows[0];

    if (data.department_id) {
      const isManager = data.role === 'manager';
      const defaultMaxWorkload = isManager ? 0 : 5;
      const defaultIsEligible = isManager ? false : true;

      const finalMaxWorkload = data.max_workload !== undefined ? Number(data.max_workload) : defaultMaxWorkload;
      const finalIsEligible = data.is_eligible_for_assignment !== undefined ? Boolean(data.is_eligible_for_assignment) : defaultIsEligible;

      await client.query(
        `
          INSERT INTO platform_department_members (
            department_id,
            platform_user_id,
            max_workload,
            is_eligible_for_assignment,
            is_active
          )
          VALUES ($1, $2, $3, $4, true)
          ON CONFLICT (department_id, platform_user_id)
          DO UPDATE SET
            max_workload = EXCLUDED.max_workload,
            is_eligible_for_assignment = EXCLUDED.is_eligible_for_assignment,
            is_active = true,
            updated_at = NOW()
        `,
        [
          data.department_id,
          newUser.platform_user_id,
          finalMaxWorkload,
          finalIsEligible,
        ]
      );
    }

    return userRes;
  });
}

async function updatePlatformUser(id, data, db = null) {
  return inTransaction(db, async (client) => {
    const userRes = await client.query(
      `
        UPDATE platform_users
        SET
          platform_user_name = $2,
          platform_user_email = $3,
          role = $4,
          password_hash = COALESCE($5, password_hash),
          reports_to_id = CASE WHEN $6::boolean THEN $7::uuid ELSE reports_to_id END,
          updated_at = NOW()
        WHERE platform_user_id = $1
        RETURNING
          platform_user_id,
          platform_user_name,
          platform_user_email,
          role,
          reports_to_id,
          reports_to_id AS reports_to_platform_user_id,
          platform_user_status,
          updated_at
      `,
      [
        id,
        data.name,
        data.email,
        data.role,
        data.passwordHash,
        data.reports_to_id !== undefined || data.reports_to_platform_user_id !== undefined,
        data.reports_to_id || data.reports_to_platform_user_id || null,
      ]
    );

    // Department membership is managed in Departments → Manage Members. Only
    // touch it when the caller explicitly sends department_id (undefined = keep).
    if (data.department_id !== undefined) {
      await client.query(
        `
          DELETE FROM platform_department_members
          WHERE platform_user_id = $1
            AND ($2::uuid IS NULL OR department_id <> $2::uuid)
        `,
        [id, data.department_id || null]
      );
    }

    if (data.department_id) {
      const isManager = data.role === 'manager';
      const defaultMaxWorkload = isManager ? 0 : 5;
      const defaultIsEligible = isManager ? false : true;

      const finalMaxWorkload = data.max_workload !== undefined ? Number(data.max_workload) : defaultMaxWorkload;
      const finalIsEligible = data.is_eligible_for_assignment !== undefined ? Boolean(data.is_eligible_for_assignment) : defaultIsEligible;

      await client.query(
        `
          INSERT INTO platform_department_members (
            department_id,
            platform_user_id,
            max_workload,
            is_eligible_for_assignment,
            is_active
          )
          VALUES ($1, $2, $3, $4, true)
          ON CONFLICT (department_id, platform_user_id)
          DO UPDATE SET
            max_workload = COALESCE($3, platform_department_members.max_workload),
            is_eligible_for_assignment = COALESCE($4, platform_department_members.is_eligible_for_assignment),
            is_active = true,
            updated_at = NOW()
        `,
        [
          data.department_id,
          id,
          finalMaxWorkload,
          finalIsEligible,
        ]
      );
    }

    return userRes;
  });
}

async function updatePlatformUserStatus(id, status) {
  return masterDb.query(
    `
      UPDATE platform_users
      SET
        platform_user_status = $2::varchar(30),
        token_version = CASE
          WHEN $3::varchar(30) = 'inactive' THEN token_version + 1
          ELSE token_version
        END,
        updated_at = NOW()
      WHERE platform_user_id = $1
      RETURNING
        platform_user_id,
        platform_user_name,
        platform_user_email,
        role,
        platform_user_status,
        updated_at
    `,
    [id, status, status]
  );
}

async function findPlatformNavigation() {
  return masterDb.query(
    `
      SELECT
        m.menu_key,
        m.menu_label,
        m.menu_path,
        m.icon,
        m.sort_order AS menu_sort_order,
        s.submenu_key,
        s.submenu_label,
        s.submenu_path,
        s.sort_order AS submenu_sort_order
      FROM platform_navigation_menus m
      LEFT JOIN platform_navigation_submenus s
        ON s.menu_key = m.menu_key
       AND s.is_active
      WHERE m.is_active
      ORDER BY
        m.sort_order,
        m.menu_label,
        s.sort_order,
        s.submenu_label
    `
  );
}

async function findAccessUsers() {
  return masterDb.query(`
    SELECT
      platform_user_id,
      platform_user_name,
      platform_user_email,
      role
    FROM platform_users
    WHERE role <> 'super_admin'
      AND platform_user_status = 'active'
    ORDER BY platform_user_name
  `);
}

async function findAccessCatalog() {
  const { rows } = await findPlatformNavigation();

  return require('./platformAccess').buildPlatformAccessHierarchy(rows);
}

async function findUserAccess() {
  return masterDb.query(
    `
      SELECT
        u.platform_user_id,
        u.platform_user_name,
        p.menu_key,
        p.submenu_key,
        p.action_code
      FROM platform_user_navigation_permissions p
      JOIN platform_users u
        ON u.platform_user_id = p.platform_user_id
      ORDER BY
        u.platform_user_name,
        p.menu_key,
        p.submenu_key,
        p.action_code
    `
  );
}

async function replaceUserNavigationAccess(userId, grants) {
  return masterDb.withTransaction(async (client) => {
    await client.query(
      `
        DELETE FROM platform_user_navigation_permissions
        WHERE platform_user_id = $1
      `,
      [userId]
    );

    if (grants.length) {
      await client.query(
        `
          INSERT INTO platform_user_navigation_permissions (
            platform_user_id,
            menu_key,
            submenu_key,
            action_code
          )
          SELECT
            $1,
            grant_row.menu_key,
            grant_row.submenu_key,
            grant_row.action_code
          FROM jsonb_to_recordset($2::jsonb) AS grant_row(
            menu_key text,
            submenu_key text,
            action_code text
          )
          ON CONFLICT DO NOTHING
        `,
        [userId, JSON.stringify(grants)]
      );
    }
  });
}

async function deleteUserNavigationAccess(userId) {
  return masterDb.query(
    `
      DELETE FROM platform_user_navigation_permissions
      WHERE platform_user_id = $1
    `,
    [userId]
  );
}

module.exports = {
  findClients,
  findClientById,
  updateClient,
  updateClientStatus,
  deleteClient,
  findPlans,
  createPlan,

  // Tenant feature management
  upsertTenantFeature,
  upsertTenantFeatureWithSource,
  findTenantFeatures,
  findTenantModuleEntitlements,
  findClientModuleListing,

  // Module management
  findModules,
  findModulesWithUsage,
  findModuleByIdWithDetails,
  createModule,
  updateModuleStatus,
  updateModuleMetadata,

  // Platform users
  findPlatformUsers,
  findPlatformUserById,
  createPlatformUser,
  updatePlatformUser,
  updatePlatformUserStatus,

  // Platform navigation / access
  findPlatformNavigation,
  findAccessUsers,
  findAccessCatalog,
  findUserAccess,
  replaceUserNavigationAccess,
  deleteUserNavigationAccess,

  // Audit
  findAuditLogs,
};
