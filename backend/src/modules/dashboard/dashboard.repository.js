const { query, tenantQuery } = require('../../../config/db');

async function getPlatformDashboardMetrics({ client } = {}) {
  const runner = (sql) => client ? client.query(sql) : query(sql);
  const [t, u, l, d, s] = await Promise.all([
    runner(`SELECT count(*)::int total, count(*) FILTER(WHERE status='active')::int active, count(*) FILTER(WHERE status='suspended')::int suspended FROM crm.tenants`),
    runner(`SELECT count(*)::int total FROM crm.users`),
    runner(`SELECT count(*)::int total FROM crm.leads`),
    runner(`SELECT count(*)::int total FROM crm.deals`),
    runner(`SELECT count(*)::int total FROM crm.subscriptions WHERE status='active'`)
  ]);

  return {
    clients: t.rows[0],
    users: u.rows[0].total,
    leads: l.rows[0].total,
    deals: d.rows[0].total,
    activeSubscriptions: s.rows[0].total
  };
}

async function getTenantDashboardMetrics(auth, { client } = {}) {
  const sql = `
    SELECT
      (SELECT count(*) FROM crm.leads WHERE tenant_id = $1)::int AS total_leads,
      (SELECT count(*) FROM crm.deals WHERE tenant_id = $1 AND status = 'open')::int AS open_deals,
      (SELECT count(*) FROM crm.tasks WHERE tenant_id = $1 AND status IN ('open','in_progress') AND (assigned_to = $2 OR created_by = $2))::int AS open_tasks,
      (SELECT count(*) FROM crm.calls WHERE tenant_id = $1 AND user_id = $2 AND date(created_at) = current_date)::int AS calls_today,
      (SELECT count(*) FROM crm.meetings m WHERE tenant_id = $1 AND date(m.start_at) = current_date AND EXISTS (SELECT 1 FROM crm.meeting_attendees ma WHERE ma.meeting_id = m.id AND ma.user_id = $2))::int AS meetings_today
  `;
  const params = [auth.tenantId, auth.userId];
  const r = await (client ? client.query(sql, params) : tenantQuery(auth, sql, params));
  return r.rows[0];
}

async function getTeamMemberCount(auth, { client } = {}) {
  const sql = `
    WITH RECURSIVE team AS (
      SELECT id, name FROM crm.users WHERE id = $2 AND tenant_id = $1
      UNION ALL
      SELECT u.id, u.name FROM crm.users u JOIN team t ON u.reports_to_user_id = t.id WHERE u.tenant_id = $1
    )
    SELECT count(*)::int members FROM team
  `;
  const params = [auth.tenantId, auth.userId];
  const r = await (client ? client.query(sql, params) : tenantQuery(auth, sql, params));
  return r.rows[0];
}

module.exports = {
  getPlatformDashboardMetrics,
  getTenantDashboardMetrics,
  getTeamMemberCount
};
