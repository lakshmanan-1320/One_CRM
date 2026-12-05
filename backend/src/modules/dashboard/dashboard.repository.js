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

async function getTenantDashboardMetrics(auth, { client, scope = 'own' } = {}) {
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
      (SELECT count(*) FROM leads l WHERE ${dashboardOwnerScope('l.owner_user_id')})::int AS total_leads,
      (SELECT count(*) FROM deals d WHERE d.status = 'open' AND ${dashboardOwnerScope('d.owner_user_id')})::int AS open_deals,
      (SELECT count(*) FROM tasks t WHERE t.status IN ('open','in_progress') AND ${dashboardOwnerScope('t.assigned_to')})::int AS open_tasks,
      (SELECT count(*) FROM calls c WHERE ${dashboardOwnerScope('c.user_id')} AND date(c.created_at) = current_date)::int AS calls_today,
      (SELECT count(*) FROM meetings m WHERE date(m.start_at) = current_date AND EXISTS (
        SELECT 1 FROM meeting_attendees ma WHERE ma.meeting_id = m.meeting_id AND ${dashboardOwnerScope('ma.user_id')}
      ))::int AS meetings_today
  `;
  const params = [auth.userId, scope];
  const r = await pool.query(sql, params);
  return r.rows[0] || {
    total_leads: 0,
    open_deals: 0,
    open_tasks: 0,
    calls_today: 0,
    meetings_today: 0,
  };
}

function dashboardOwnerScope(column) {
  return `${column} IN (SELECT visible.user_id FROM tenant_visible_user_ids($1, $2) AS visible(user_id))`;
}

async function getTeamMemberCount(auth, { client, scope = 'team' } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { members: 0 };

  if (auth.panel === 'client_admin' || scope === 'all') {
    const r = await pool.query(`SELECT count(*)::int AS members FROM users WHERE user_status = 'active'`);
    return r.rows[0] || { members: 0 };
  }
  const r = await pool.query(
    `SELECT count(*)::int AS members FROM tenant_visible_user_ids($1,$2)`,
    [auth.userId, scope]
  );
  return r.rows[0] || { members: 0 };
}

// ── Dashboard insights (chart, trends, Today list, recent activity, calendar) ──
// Every query is read-only and isolated: if one fails (for example, an older
// tenant database without a table), that section is returned empty instead of
// failing the whole dashboard.

async function safeQuery(label, fn, fallback) {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[dashboard] ${label} unavailable: ${err.message}`);
    return fallback;
  }
}

/**
 * Builds SQL returning { cur, prev, spark } for one table:
 * created in the last 90 days vs the 90 days before, plus 8 weekly counts.
 * `condition` must reference the table through the alias `t`.
 */
function trendSql(table, dateColumn, condition = 'true') {
  return `
    SELECT
      (SELECT count(*) FROM ${table} t WHERE ${condition}
         AND t.${dateColumn} >= now() - interval '90 days')::int AS cur,
      (SELECT count(*) FROM ${table} t WHERE ${condition}
         AND t.${dateColumn} >= now() - interval '180 days'
         AND t.${dateColumn} <  now() - interval '90 days')::int AS prev,
      ARRAY(
        SELECT count(t.${dateColumn})::int
        FROM generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') AS g(wk)
        LEFT JOIN ${table} t
          ON t.${dateColumn} >= g.wk AND t.${dateColumn} < g.wk + interval '1 week' AND ${condition}
        GROUP BY g.wk ORDER BY g.wk
      ) AS spark`;
}

function toTrend(row) {
  if (!row) return { trend: null, spark: [] };
  const cur = Number(row.cur) || 0;
  const prev = Number(row.prev) || 0;
  // No baseline means a percentage would be meaningless; the UI hides it.
  const trend = prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
  return { trend, spark: (row.spark || []).map(Number) };
}

/** Monthly buckets for the last 12 months (oldest first). */
function monthlySeriesSql(seriesSql) {
  return `
    SELECT to_char(m.month, 'YYYY-MM') AS month, ${seriesSql}
    FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') AS m(month)
    ORDER BY m.month`;
}

async function getPlatformDashboardInsights({ platformUserId = null, client } = {}) {
  const run = (sql, params) => (client ? client.query(sql, params) : masterDb.query(sql, params));

  const [series, clientsTrend, activeTrend, usersTrend, subsTrend, today, recent, calendar] = await Promise.all([
    safeQuery('platform series', async () => {
      const r = await run(monthlySeriesSql(`
        (SELECT count(*) FROM tenants t WHERE t.created_at >= m.month AND t.created_at < m.month + interval '1 month')::int AS a,
        (SELECT count(*) FROM platform_tickets pt WHERE pt.created_at >= m.month AND pt.created_at < m.month + interval '1 month')::int AS b`));
      return {
        keys: [{ key: 'a', label: 'New clients' }, { key: 'b', label: 'Tickets' }],
        points: r.rows,
      };
    }, null),
    safeQuery('clients trend', async () => toTrend((await run(trendSql('tenants', 'created_at'))).rows[0]), null),
    safeQuery('active clients trend', async () => toTrend((await run(trendSql('tenants', 'created_at', "t.tenant_status = 'ACTIVE'"))).rows[0]), null),
    safeQuery('users trend', async () => toTrend((await run(trendSql('platform_users', 'created_at', "t.platform_user_status = 'active'"))).rows[0]), null),
    safeQuery('subscriptions trend', async () => toTrend((await run(trendSql('subscriptions', 'created_at', "t.status = 'active'"))).rows[0]), null),
    safeQuery('open tickets', async () => {
      const r = await run(`
        SELECT pt.ticket_id AS id, pt.ticket_number, pt.subject AS title, pt.priority, pt.status,
               pt.resolution_due_at AS due_at, te.company_name AS context
        FROM platform_tickets pt
        LEFT JOIN tenants te ON te.tenant_id = pt.tenant_id
        WHERE upper(pt.status) NOT IN ('RESOLVED', 'CLOSED')
        ORDER BY (pt.assigned_to IS NOT DISTINCT FROM $1) DESC,
                 CASE upper(coalesce(pt.priority, '')) WHEN 'CRITICAL' THEN 0 WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
                 pt.resolution_due_at ASC NULLS LAST,
                 pt.created_at DESC
        LIMIT 4`, [platformUserId]);
      return r.rows.map((row) => ({ ...row, kind: 'ticket', path: '/platform/tickets' }));
    }, []),
    safeQuery('platform audit log', async () => {
      const r = await run(`
        SELECT al.platform_audit_log_id AS id, al.action, al.module, al.entity_type, al.created_at,
               pu.platform_user_name AS owner
        FROM platform_audit_logs al
        LEFT JOIN platform_users pu ON pu.platform_user_id = al.platform_user_id
        ORDER BY al.created_at DESC
        LIMIT 5`);
      return r.rows.map((row) => ({ ...row, kind: 'audit', path: '/platform/audit-logs', progress: null }));
    }, []),
    safeQuery('ticket calendar', async () => {
      const r = await run(`
        SELECT DISTINCT to_char(pt.resolution_due_at, 'YYYY-MM-DD') AS day
        FROM platform_tickets pt
        WHERE pt.resolution_due_at >= date_trunc('month', now()) - interval '1 month'
          AND pt.resolution_due_at <  date_trunc('month', now()) + interval '2 months'
          AND upper(pt.status) NOT IN ('RESOLVED', 'CLOSED')`);
      return r.rows.map((row) => row.day);
    }, []),
  ]);

  return {
    series,
    trends: {
      clients_total: clientsTrend,
      clients_active: activeTrend,
      users: usersTrend,
      subscriptions: subsTrend,
    },
    today,
    recent,
    calendar,
  };
}

// Lead stage → pipeline progress shown in the Recent Activity table.
const LEAD_STAGE_PROGRESS = {
  NEW: 20, CONTACTED: 40, QUALIFIED: 60, PROPOSAL: 80, NEGOTIATION: 80, CONVERTED: 100, WON: 100, LOST: 100,
};

async function getTenantDashboardInsights(auth, { client, scope = 'own' } = {}) {
  const pool = client || auth.tenantPool;
  if (!pool) return { series: null, trends: {}, today: [], recent: [], calendar: [] };
  const params = [auth.userId, scope];
  const run = (sql) => pool.query(sql, params);

  const [series, leadsTrend, dealsTrend, tasksTrend, callsTrend, today, recent, calendar] = await Promise.all([
    safeQuery('tenant series', async () => {
      const r = await run(monthlySeriesSql(`
        (SELECT count(*) FROM leads l WHERE ${dashboardOwnerScope('l.owner_user_id')}
           AND l.created_at >= m.month AND l.created_at < m.month + interval '1 month')::int AS a,
        (SELECT count(*) FROM deals d WHERE ${dashboardOwnerScope('d.owner_user_id')}
           AND d.closed_at >= m.month AND d.closed_at < m.month + interval '1 month')::int AS b`));
      return {
        keys: [{ key: 'a', label: 'Leads' }, { key: 'b', label: 'Deals' }],
        points: r.rows,
      };
    }, null),
    safeQuery('leads trend', async () => toTrend((await run(trendSql('leads', 'created_at', dashboardOwnerScope('t.owner_user_id')))).rows[0]), null),
    safeQuery('deals trend', async () => toTrend((await run(trendSql('deals', 'created_at', dashboardOwnerScope('t.owner_user_id')))).rows[0]), null),
    safeQuery('tasks trend', async () => toTrend((await run(trendSql('tasks', 'created_at', dashboardOwnerScope('t.assigned_to')))).rows[0]), null),
    safeQuery('calls trend', async () => toTrend((await run(trendSql('calls', 'created_at', dashboardOwnerScope('t.user_id')))).rows[0]), null),
    safeQuery('open tasks', async () => {
      const r = await run(`
        SELECT t.task_id AS id, t.title, t.priority, t.status, t.due_at, t.entity_type AS context
        FROM tasks t
        WHERE ${dashboardOwnerScope('t.assigned_to')}
          AND lower(coalesce(t.status, '')) NOT IN ('completed', 'done', 'cancelled', 'canceled', 'closed')
        ORDER BY t.due_at ASC NULLS LAST,
                 CASE lower(coalesce(t.priority, '')) WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                 t.created_at DESC
        LIMIT 4`);
      return r.rows.map((row) => ({ ...row, kind: 'task', path: '/module/tasks' }));
    }, []),
    safeQuery('recent activity', async () => {
      const r = await run(`
        SELECT a.activity_id AS id, a.activity_type AS action, a.subject, a.entity_type, a.entity_id,
               coalesce(a.activity_at, a.created_at) AS created_at,
               u.user_name AS owner, l.status AS lead_status
        FROM activities a
        LEFT JOIN users u ON u.user_id = a.owner_user_id
        LEFT JOIN leads l ON a.entity_type = 'lead' AND l.lead_id = a.entity_id
        WHERE ${dashboardOwnerScope('a.owner_user_id')}
        ORDER BY coalesce(a.activity_at, a.created_at) DESC
        LIMIT 5`);
      return r.rows.map(({ lead_status: leadStatus, entity_id: entityId, ...row }) => ({
        ...row,
        kind: 'activity',
        status: leadStatus || null,
        progress: leadStatus ? LEAD_STAGE_PROGRESS[String(leadStatus).toUpperCase()] ?? null : null,
        path: row.entity_type === 'lead' && entityId ? `/module/leads/${entityId}/timeline` : null,
      }));
    }, []),
    safeQuery('activity calendar', async () => {
      const r = await run(`
        SELECT DISTINCT to_char(t.due_at, 'YYYY-MM-DD') AS day
        FROM tasks t
        WHERE ${dashboardOwnerScope('t.assigned_to')}
          AND t.due_at >= date_trunc('month', now()) - interval '1 month'
          AND t.due_at <  date_trunc('month', now()) + interval '2 months'
        UNION
        SELECT DISTINCT to_char(m.start_at, 'YYYY-MM-DD') AS day
        FROM meetings m
        WHERE m.start_at >= date_trunc('month', now()) - interval '1 month'
          AND m.start_at <  date_trunc('month', now()) + interval '2 months'
          AND EXISTS (SELECT 1 FROM meeting_attendees ma WHERE ma.meeting_id = m.meeting_id AND ${dashboardOwnerScope('ma.user_id')})`);
      return r.rows.map((row) => row.day);
    }, []),
  ]);

  return {
    series,
    trends: { leads: leadsTrend, deals: dealsTrend, tasks: tasksTrend, calls: callsTrend },
    today,
    recent,
    calendar,
  };
}

module.exports = {
  getPlatformDashboardMetrics,
  getTenantDashboardMetrics,
  getTeamMemberCount,
  getPlatformDashboardInsights,
  getTenantDashboardInsights,
  // exported for tests
  _internal: { toTrend, trendSql, safeQuery },
};

