const masterDb = require('../../infrastructure/masterDb');

async function getPlatformDashboardMetrics({ client } = {}) {
  const runner = (sql, params) => (client ? client.query(sql, params) : masterDb.query(sql, params));
  const [t, s, u] = await Promise.all([
    runner(
      `SELECT count(*)::int AS total,
              count(*) FILTER(WHERE tenant_status='ACTIVE')::int AS active,
              count(*) FILTER(WHERE tenant_status='SUSPENDED')::int AS suspended
       FROM tenants`
    ),
    runner(`SELECT count(*)::int AS total FROM subscriptions WHERE status='active'`),
    runner(`SELECT count(*)::int AS total FROM platform_users WHERE platform_user_status='active'`),
  ]);

  return {
    clients: t.rows[0] || { total: 0, active: 0, suspended: 0 },
    users: u.rows[0]?.total || 0,
    leads: 0,
    deals: 0,
    activeSubscriptions: s.rows[0]?.total || 0,
  };
}

async function getTenantDashboardMetrics(auth, { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) {
    return {
      total_leads: 0,
      open_deals: 0,
      open_tasks: 0,
      calls_today: 0,
      meetings_today: 0,
    };
  }

  const sql = `
    SELECT
      (SELECT count(*) FROM leads)::int AS total_leads,
      (SELECT count(*) FROM deals WHERE status = 'open')::int AS open_deals,
      (SELECT count(*) FROM tasks WHERE status IN ('open','in_progress') AND (assigned_to = $1 OR created_by = $1))::int AS open_tasks,
      (SELECT count(*) FROM calls WHERE user_id = $1 AND date(created_at) = current_date)::int AS calls_today,
      (SELECT count(*) FROM meetings m WHERE date(m.start_at) = current_date AND EXISTS (SELECT 1 FROM meeting_attendees ma WHERE ma.meeting_id = m.meeting_id AND ma.user_id = $1))::int AS meetings_today
  `;
  const params = [auth.userId];
  const r = await pool.query(sql, params);
  return r.rows[0] || {
    total_leads: 0,
    open_deals: 0,
    open_tasks: 0,
    calls_today: 0,
    meetings_today: 0,
  };
}

async function getTeamMemberCount(auth, { client } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { members: 0 };

  if (auth.panel === 'client_admin') {
    const r = await pool.query(`SELECT count(*)::int AS members FROM users WHERE user_status = 'active'`);
    return r.rows[0] || { members: 0 };
  }

  const sql = `
    WITH RECURSIVE team AS (
      SELECT user_id, user_name FROM users WHERE user_id = $1
      UNION ALL
      SELECT u.user_id, u.user_name FROM users u JOIN team t ON u.reports_to_user_id = t.user_id
    )
    SELECT count(*)::int AS members FROM team
  `;
  const r = await pool.query(sql, [auth.userId]);
  return r.rows[0] || { members: 0 };
}

module.exports = {
  getPlatformDashboardMetrics,
  getTenantDashboardMetrics,
  getTeamMemberCount,
};

