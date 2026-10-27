/**
 * backend/tests/company-profile.test.js
 *
 * Company Profile + My Profile, through the REAL HTTP routes (so the checks
 * prove the server enforces the rules, not the UI):
 *   - every client user can view; only the Client Admin can edit
 *   - PATCH rejects any field outside the allowed list, even when sent by hand
 *   - logo upload: type / size / content checks, public serving, Super Admin too
 *   - My Profile: own name + mobile only
 *
 * Master DB and the client (tenant) DB each run in ONE transaction that is
 * always ROLLED BACK. Logo files written during the test are removed.
 */

require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');

const TENANT_DOMAIN = 'brightpath.localhost';
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const masterDb = require('../src/infrastructure/masterDb');
const tcm = require('../src/infrastructure/tenant/TenantConnectionManager');
const { resolveByDomain, normaliseHost } = require('../src/infrastructure/tenant/TenantResolver');
const { signAccess } = require('../src/common/utils/jwt');

test('Company Profile & My Profile over HTTP', async (t) => {
  // ── Master DB: one rolled-back transaction ──
  const master = await masterDb.pool.connect();
  await master.query('BEGIN');
  let sp = 0;
  const original = { query: masterDb.query, withTransaction: masterDb.withTransaction, getClient: masterDb.getClient };
  masterDb.query = (text, params) => master.query(text, params);
  masterDb.withTransaction = async (cb) => {
    const n = `wt_${++sp}`; await master.query(`SAVEPOINT ${n}`);
    try { const r = await cb(master); await master.query(`RELEASE SAVEPOINT ${n}`); return r; }
    catch (e) { await master.query(`ROLLBACK TO SAVEPOINT ${n}`); throw e; }
  };

  // ── Tenant DB: one rolled-back transaction, handed to the app as its pool ──
  const meta = await resolveByDomain(normaliseHost(TENANT_DOMAIN));
  const realPool = tcm.getTenantPool(meta.tenant_id, meta);
  const tenant = await realPool.connect();
  await tenant.query('BEGIN');
  const originalGetTenantPool = tcm.getTenantPool;
  tcm.getTenantPool = () => ({ query: (text, params) => tenant.query(text, params), connect: async () => ({ query: (x, y) => tenant.query(x, y), release() {} }) });

  const app = require('../src/app');
  const server = http.createServer(app).listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const tenantId = meta.tenant_id;
  const hadLogo = Boolean((await master.query('SELECT logo_path FROM tenants WHERE tenant_id = $1', [tenantId])).rows[0].logo_path);

  const call = async (method, url, token, body, extraHeaders = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-tenant-domain': TENANT_DOMAIN, ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* binary */ }
    return { status: res.status, json, headers: res.headers };
  };

  try {
    const roles = Object.fromEntries((await tenant.query('SELECT role_code, role_id FROM roles')).rows.map((r) => [r.role_code, r.role_id]));
    const admin = (await tenant.query(
      "SELECT u.user_id, u.token_version FROM users u JOIN roles r USING(role_id) WHERE r.is_client_admin AND u.user_status = 'active' LIMIT 1"
    )).rows[0];
    const manager = (await tenant.query(
      `INSERT INTO users (role_id, user_name, email, password_hash, user_status)
       VALUES ($1, 'QA Manager', $2, 'x', 'active') RETURNING user_id, token_version`,
      [roles.manager, `qa.manager.${process.pid}@qa-company.com`]
    )).rows[0];
    const tenantToken = (u, role) => signAccess({ user_id: u.user_id, tenant_id: tenantId, type: 'tenant', role, token_version: u.token_version });
    const adminToken = tenantToken(admin, 'client_admin');
    const managerToken = tenantToken(manager, 'manager');
    const sa = (await master.query("SELECT platform_user_id, token_version FROM platform_users WHERE role = 'super_admin' LIMIT 1")).rows[0];
    const superToken = signAccess({ platform_user_id: sa.platform_user_id, type: 'platform', token_version: sa.token_version });

    await t.test('Client Admin sees the full profile and what they may edit', async () => {
      const r = await call('GET', '/tenant/company-profile', adminToken);
      assert.equal(r.status, 200);
      assert.equal(r.json.data.can_edit, true);
      assert.ok(r.json.data.timezone && r.json.data.currency && r.json.data.company_code);
      assert.deepEqual(r.json.data.editable_fields.sort(), ['address', 'city', 'company_email', 'company_phone', 'country', 'logo', 'postal_code', 'state', 'website']);
    });

    await t.test('a Manager can view (no internal settings) but not edit', async () => {
      const r = await call('GET', '/tenant/company-profile', managerToken);
      assert.equal(r.status, 200);
      assert.equal(r.json.data.can_edit, false);
      assert.ok(r.json.data.company_name);
      for (const hidden of ['timezone', 'currency', 'company_code', 'tenant_status', 'domain']) {
        assert.equal(r.json.data[hidden], undefined, `${hidden} hidden from non-admins`);
      }
      const patch = await call('PATCH', '/tenant/company-profile', managerToken, { city: 'Chennai' });
      assert.equal(patch.status, 403);
      assert.equal(patch.json.error.code, 'PANEL_FORBIDDEN');
    });

    await t.test('Client Admin updates allowed fields; the master record changes', async () => {
      const r = await call('PATCH', '/tenant/company-profile', adminToken, {
        company_phone: '+91 98765 43210', city: 'Coimbatore', website: 'https://brightpath.example', country: 'India',
      });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.data.city, 'Coimbatore');
      const row = (await master.query('SELECT city, company_phone, website FROM tenants WHERE tenant_id = $1', [tenantId])).rows[0];
      assert.equal(row.city, 'Coimbatore');
      assert.equal(row.website, 'https://brightpath.example');
      const auditRow = (await tenant.query("SELECT new_data FROM audit_logs WHERE action = 'COMPANY_PROFILE_UPDATED' ORDER BY created_at DESC LIMIT 1")).rows[0];
      assert.ok(auditRow.new_data.changed_fields.includes('city'));
    });

    await t.test('PATCH rejects every Super-Admin-only field, even sent by hand', async () => {
      const before = (await master.query('SELECT * FROM tenants WHERE tenant_id = $1', [tenantId])).rows[0];
      const attempts = [
        { company_name: 'Hacked Inc' },
        { company_code: 'HACK' },
        { industry: 'other' },
        { timezone: 'UTC' },
        { currency: 'USD' },
        { tenant_status: 'ACTIVE' },
        { domain: 'evil.localhost' },
        { logo_path: '../../etc/passwd' },
        { city: 'Madurai', company_name: 'Sneaky' }, // allowed + forbidden together: whole request refused
      ];
      for (const body of attempts) {
        const r = await call('PATCH', '/tenant/company-profile', adminToken, body);
        assert.equal(r.status, 403, `${JSON.stringify(body)} -> ${r.status}`);
        assert.equal(r.json.error.code, 'FIELD_NOT_EDITABLE');
      }
      const after = (await master.query('SELECT * FROM tenants WHERE tenant_id = $1', [tenantId])).rows[0];
      for (const col of ['tenant_name', 'company_code', 'industry_type', 'timezone', 'currency', 'tenant_status', 'city', 'logo_path']) {
        assert.deepEqual(after[col], before[col], `${col} unchanged`);
      }
    });

    await t.test('invalid values are refused with field details', async () => {
      const r = await call('PATCH', '/tenant/company-profile', adminToken, { company_email: 'not-an-email' });
      assert.equal(r.status, 400);
      assert.equal(r.json.error.code, 'VALIDATION_ERROR');
      const empty = await call('PATCH', '/tenant/company-profile', adminToken, {});
      assert.equal(empty.status, 400);
    });

    await t.test('logo: Client Admin uploads; type/size/content checks; served publicly', async () => {
      const ok = await call('PUT', '/tenant/company-profile/logo', adminToken, { file_name: 'logo.png', file_content_base64: PNG_1PX });
      assert.equal(ok.status, 200, JSON.stringify(ok.json));
      assert.match(ok.json.data.logo_url, new RegExp(`/api/branding/${tenantId}/logo`));

      const served = await fetch(`${base}/branding/${tenantId}/logo`);
      assert.equal(served.status, 200);
      assert.equal(served.headers.get('content-type'), 'image/png');
      assert.equal(served.headers.get('cross-origin-resource-policy'), 'cross-origin');

      const fake = await call('PUT', '/tenant/company-profile/logo', adminToken, {
        file_name: 'logo.png', file_content_base64: Buffer.from('<html>not an image</html>').toString('base64'),
      });
      assert.equal(fake.status, 400);
      assert.equal(fake.json.error.code, 'LOGO_CONTENT_MISMATCH');

      const evilSvg = await call('PUT', '/tenant/company-profile/logo', adminToken, {
        file_name: 'logo.svg', file_content_base64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64'),
      });
      assert.equal(evilSvg.status, 400);
      assert.equal(evilSvg.json.error.code, 'LOGO_UNSAFE_SVG');

      const bad = await call('PUT', '/tenant/company-profile/logo', adminToken, { file_name: 'logo.gif', file_content_base64: PNG_1PX });
      assert.equal(bad.status, 400);

      const big = Buffer.concat([Buffer.from(PNG_1PX, 'base64'), Buffer.alloc(1024 * 1024 + 10)]);
      const tooBig = await call('PUT', '/tenant/company-profile/logo', adminToken, { file_name: 'logo.png', file_content_base64: big.toString('base64') });
      assert.equal(tooBig.status, 400);
      assert.equal(tooBig.json.error.code, 'LOGO_TOO_LARGE');

      const asManager = await call('PUT', '/tenant/company-profile/logo', managerToken, { file_name: 'logo.png', file_content_base64: PNG_1PX });
      assert.equal(asManager.status, 403);

      const removed = await call('DELETE', '/tenant/company-profile/logo', adminToken);
      assert.equal(removed.status, 200);
      assert.equal(removed.json.data.logo_url, null);
      assert.equal((await fetch(`${base}/branding/${tenantId}/logo`)).status, 404);
    });

    await t.test('Super Admin sets a client logo; it shows on the client record', async () => {
      const r = await call('PUT', `/platform/clients/${tenantId}/logo`, superToken, { file_name: 'logo.png', file_content_base64: PNG_1PX });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      const client = await call('GET', `/platform/clients/${tenantId}`, superToken);
      assert.match(client.json.data.logo_url || '', /\/api\/branding\//);
      const asClient = await call('GET', '/tenant/company-profile', managerToken);
      assert.ok(asClient.json.data.logo_url, 'client users see the logo Super Admin set');
    });

    await t.test('My Profile: own name and mobile only', async () => {
      const me = await call('GET', '/tenant/me', managerToken);
      assert.equal(me.status, 200);
      assert.equal(me.json.data.user_name, 'QA Manager');
      const upd = await call('PATCH', '/tenant/me', managerToken, { user_name: 'QA Manager Renamed', mobile: '+91 90000 00000' });
      assert.equal(upd.status, 200, JSON.stringify(upd.json));
      assert.equal(upd.json.data.user_name, 'QA Manager Renamed');
      for (const body of [{ email: 'x@y.com' }, { role_code: 'client_admin' }, { user_status: 'active' }, { password_hash: 'x' }]) {
        const r = await call('PATCH', '/tenant/me', managerToken, body);
        assert.equal(r.status, 403, JSON.stringify(body));
        assert.equal(r.json.error.code, 'FIELD_NOT_EDITABLE');
      }
      const row = (await tenant.query('SELECT email, role_id FROM users WHERE user_id = $1', [manager.user_id])).rows[0];
      assert.equal(row.role_id, roles.manager);
    });

    await t.test('every client user gets Settings -> Company Profile in the menu', async () => {
      const r = await call('GET', '/panel/me', managerToken);
      assert.equal(r.status, 200);
      const settings = (r.json.data.navigation || []).find((m) => m.key === 'settings');
      assert.ok(settings, 'settings menu present');
      assert.ok(settings.subItems.some((s) => s.path === '/module/settings/company'));
    });
  } finally {
    server.close();
    await tenant.query('ROLLBACK');
    tenant.release();
    tcm.getTenantPool = originalGetTenantPool;
    await master.query('ROLLBACK');
    Object.assign(masterDb, original);
    master.release();
    // DB changes were rolled back; remove any logo file the test wrote.
    if (!hadLogo) {
      const dir = path.join(__dirname, '../uploads/branding');
      for (const ext of ['png', 'jpg', 'webp', 'svg']) {
        const f = path.join(dir, `${tenantId}.${ext}`);
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
    await masterDb.pool.end();
    await tcm.gracefulShutdown().catch(() => {});
  }
});
