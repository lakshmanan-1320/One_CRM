const { tenantQuery } = require('../../../config/db');

async function checkFeatureEnabled(auth, featureCode, { client } = {}) {
  const sql = `SELECT 1 FROM crm.tenant_features WHERE tenant_id = $1 AND feature_code = $2 AND enabled = true`;
  return client ? client.query(sql, [auth.tenantId, featureCode]) : tenantQuery(auth, sql, [auth.tenantId, featureCode]);
}

async function findCourses(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.courses WHERE tenant_id = $1 ORDER BY name`;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function createCourse(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.courses(tenant_id, name, code, description, custom_fields)
    VALUES($1, $2, $3, $4, $5)
    RETURNING *
  `;
  const params = [
    auth.tenantId,
    data.name,
    data.code || null,
    data.description || null,
    JSON.stringify(data.customFields || {})
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findApplications(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.applications WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 200`;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function findCustomers(auth, { client } = {}) {
  const sql = `
    SELECT cp.*, c.name, c.email, c.phone
    FROM crm.customer_profiles cp
    JOIN crm.contacts c ON c.id = cp.contact_id
    WHERE cp.tenant_id = $1
    ORDER BY cp.created_at DESC
  `;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function findKyc(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.kyc_records WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 200`;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function findLoans(auth, { client } = {}) {
  const sql = `
    SELECT ll.*, la.application_number, la.requested_amount, la.approved_amount, la.status AS application_status
    FROM crm.loan_leads ll
    LEFT JOIN crm.loan_applications la ON la.loan_lead_id = ll.id
    WHERE ll.tenant_id = $1
    ORDER BY ll.created_at DESC
    LIMIT 200
  `;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function findVisits(auth, { client } = {}) {
  const sql = `
    SELECT fv.*, u.name AS user_name, o.name AS outlet_name
    FROM crm.field_visits fv
    JOIN crm.users u ON u.id = fv.user_id
    JOIN crm.outlets o ON o.id = fv.outlet_id
    WHERE fv.tenant_id = $1
    ORDER BY fv.created_at DESC
    LIMIT 200
  `;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function createVisit(auth, data, { client } = {}) {
  const sql = `
    INSERT INTO crm.field_visits(tenant_id, route_id, outlet_id, user_id, check_in_at, check_out_at, outcome, notes)
    VALUES($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING *
  `;
  const params = [
    auth.tenantId,
    data.routeId || null,
    data.outletId,
    auth.userId,
    data.checkInAt || null,
    data.checkOutAt || null,
    data.outcome || null,
    data.notes || null
  ];
  return client ? client.query(sql, params) : tenantQuery(auth, sql, params);
}

async function findOrders(auth, { client } = {}) {
  const sql = `SELECT * FROM crm.orders WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 200`;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

async function findTargets(auth, { client } = {}) {
  const sql = `
    SELECT t.*, u.name AS user_name
    FROM crm.targets t
    JOIN crm.users u ON u.id = t.user_id
    WHERE t.tenant_id = $1
    ORDER BY period_start DESC
    LIMIT 200
  `;
  return client ? client.query(sql, [auth.tenantId]) : tenantQuery(auth, sql, [auth.tenantId]);
}

module.exports = {
  checkFeatureEnabled,
  findCourses,
  createCourse,
  findApplications,
  findCustomers,
  findKyc,
  findLoans,
  findVisits,
  createVisit,
  findOrders,
  findTargets
};
