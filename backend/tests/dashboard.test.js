/**
 * backend/tests/dashboard.test.js
 *
 * Unit tests for the dashboard insights (chart series, trends, Today list,
 * recent activity, calendar). Uses stub query clients; no database needed.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

// masterDb opens a pool from MASTER_DATABASE_URL at import time; these tests
// inject stub clients, so replace it before the repository loads.
const masterDbPath = require.resolve('../src/infrastructure/masterDb');
require.cache[masterDbPath] = {
  id: masterDbPath,
  filename: masterDbPath,
  loaded: true,
  exports: { query: async () => ({ rows: [] }) },
};

const repo = require('../src/modules/dashboard/dashboard.repository');

const { toTrend } = repo._internal;

/** Stub client: answers by matching a fragment of the SQL text. */
function stubClient(handlers) {
  return {
    query: async (sql) => {
      const hit = handlers.find(([fragment]) => sql.includes(fragment));
      if (!hit) return { rows: [] };
      const [, result] = hit;
      if (result instanceof Error) throw result;
      return { rows: typeof result === 'function' ? result(sql) : result };
    },
  };
}

test('toTrend computes percentage change and keeps the weekly spark', () => {
  assert.deepEqual(toTrend({ cur: 30, prev: 20, spark: [1, 2, 3] }), { trend: 50, spark: [1, 2, 3] });
  assert.deepEqual(toTrend({ cur: 10, prev: 20, spark: [] }), { trend: -50, spark: [] });
});

test('toTrend returns a null trend when there is no baseline', () => {
  assert.equal(toTrend({ cur: 5, prev: 0, spark: [0, 5] }).trend, null);
  assert.deepEqual(toTrend(undefined), { trend: null, spark: [] });
});

test('platform insights return every section with the expected shape', async () => {
  const client = stubClient([
    ["to_char(m.month, 'YYYY-MM')", [{ month: '2026-01', a: 2, b: 5 }, { month: '2026-02', a: 3, b: 4 }]],
    ['AS cur', [{ cur: 12, prev: 10, spark: [1, 2, 3, 4, 5, 6, 7, 8] }]],
    ['FROM platform_tickets pt\n        LEFT JOIN tenants', [{ id: 't1', ticket_number: 'TKT-1', title: 'Login issue', priority: 'HIGH', status: 'OPEN', due_at: null, context: 'Acme' }]],
    ['FROM platform_audit_logs', [{ id: 'a1', action: 'client.create', module: 'clients', entity_type: 'tenant', created_at: '2026-11-01T10:00:00Z', owner: 'Sanjay' }]],
    ["to_char(pt.resolution_due_at", [{ day: '2026-11-05' }]],
  ]);

  const result = await repo.getPlatformDashboardInsights({ platformUserId: 'p-1', client });

  assert.deepEqual(result.series.keys.map((k) => k.label), ['New clients', 'Tickets']);
  assert.equal(result.series.points.length, 2);
  assert.deepEqual(Object.keys(result.trends).sort(), ['clients_active', 'clients_total', 'subscriptions', 'users']);
  assert.equal(result.trends.clients_total.trend, 20);
  assert.equal(result.trends.clients_total.spark.length, 8);
  assert.equal(result.today[0].kind, 'ticket');
  assert.equal(result.today[0].path, '/platform/tickets');
  assert.equal(result.recent[0].kind, 'audit');
  assert.deepEqual(result.calendar, ['2026-11-05']);
});

test('a failing section is returned empty instead of failing the dashboard', async () => {
  const client = stubClient([
    ["to_char(m.month, 'YYYY-MM')", new Error('relation "platform_tickets" does not exist')],
    ['AS cur', new Error('boom')],
    ['FROM platform_audit_logs', new Error('boom')],
  ]);
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const result = await repo.getPlatformDashboardInsights({ client });
    assert.equal(result.series, null);
    assert.equal(result.trends.users, null);
    assert.deepEqual(result.recent, []);
    assert.deepEqual(result.today, []);
  } finally {
    console.warn = originalWarn;
  }
});

test('tenant insights scope queries to visible users and map lead progress', async () => {
  const seenParams = [];
  const client = {
    query: async (sql, params) => {
      seenParams.push(params);
      if (sql.includes('FROM activities a')) {
        return { rows: [{ id: 'act1', action: 'call', subject: 'Intro call', entity_type: 'lead', entity_id: 'lead-9', created_at: '2026-11-01', owner: 'Meera', lead_status: 'QUALIFIED' }] };
      }
      if (sql.includes('FROM tasks t\n        WHERE')) {
        return { rows: [{ id: 'task1', title: 'Follow up', priority: 'high', status: 'open', due_at: null, context: 'lead' }] };
      }
      return { rows: [] };
    },
  };

  const result = await repo.getTenantDashboardInsights({ userId: 'u-1' }, { client, scope: 'team' });

  assert.ok(seenParams.every((params) => params[0] === 'u-1' && params[1] === 'team'));
  assert.equal(result.recent[0].progress, 60);
  assert.equal(result.recent[0].path, '/module/leads/lead-9/timeline');
  assert.equal(result.today[0].path, '/module/tasks');
  assert.deepEqual(Object.keys(result.trends).sort(), ['calls', 'deals', 'leads', 'tasks']);
});

test('tenant insights without a tenant pool return empty sections', async () => {
  const result = await repo.getTenantDashboardInsights({ userId: 'u-1' });
  assert.deepEqual(result, { series: null, trends: {}, today: [], recent: [], calendar: [] });
});
