/**
 * frontend/src/mock/mockAdapter.js
 *
 * Axios adapter that answers every API call in the browser with dummy data.
 * Enabled only when VITE_MOCK_API=true (run `npm run dev:mock`).
 *
 * - Known endpoints (auth, panel, dashboard, leads, clients, users...) get curated data.
 * - Any other endpoint gets generated rows, so pages render instead of erroring.
 * - Create/update/delete calls are kept in memory until the page is reloaded.
 */

import {
  MOCK_USERS, MOCK_PASSWORD, PLATFORM_NAVIGATION, PLATFORM_USER_NAVIGATION,
  CLIENT_ADMIN_NAVIGATION, MANAGER_NAVIGATION, EMPLOYEE_NAVIGATION, ENABLED_FEATURES,
  buildSeed, generateRows, genericRow, daysAgo,
} from './mockData';

const LATENCY_MS = 150;
const seed = buildSeed();
const collections = new Map(); // path -> rows[]

// ── Helpers ──────────────────────────────────────────────────────────────────
const b64url = (obj) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function makeToken(email) {
  // Unsigned fake JWT; exp ~1 year out so the refresh logic never fires.
  const exp = Math.floor(Date.now() / 1000) + 365 * 86400;
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ email, exp })}.mock`;
}
function personaFromConfig(config) {
  const auth = config.headers?.Authorization || config.headers?.authorization || '';
  try {
    const payload = JSON.parse(atob(String(auth).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return MOCK_USERS[payload.email] || null;
  } catch {
    return null;
  }
}
const isIdSegment = (s) => /^(?:[0-9a-f]{8}-[0-9a-f-]{20,}|\d+|[a-z_]+-\d+|t-\d{4}|[pu]-\d{4}|r-\d+|src-\d+|lt-\d+|plan-\d+)$/i.test(s);
const singular = (s) => s.replace(/-/g, '_').replace(/ies$/, 'y').replace(/(ses|xes)$/, (m) => m.slice(0, -2)).replace(/s$/, '');
function parseBody(data) {
  if (!data) return {};
  if (typeof data === 'string') { try { return JSON.parse(data); } catch { return {}; } }
  if (typeof FormData !== 'undefined' && data instanceof FormData) return Object.fromEntries(data.entries());
  return data;
}

/**
 * Array that also answers .items/.rows/.data/.total, and guesses unknown keys:
 * plural keys (`tenants`, `doctors`) give the rows; object-ish keys (`stats`, `tenant`,
 * `setup`) give a filled object. This lets most page shapes render without a backend.
 */
const OBJECT_KEY = /^(stats|statistics|summary|counts|totals|metrics|overview|setup|config|configuration|settings|tenant|profile|account|user|connection|status|filters|dashboard|current|details|info|meta)$/i;
const PLURAL_KEY = /^[a-z][a-zA-Z_]*(s|List|Rows|Items|Options|options|list)$/;
const NEVER_GUESS = new Set(['then', 'toJSON', 'constructor', '$$typeof', 'prototype', 'error', 'errors', 'message', 'warning', 'success', 'status', 'nodeType', 'tagName', 'asymmetricMatch']);
function stubObject(key, rows) {
  const n = rows.length;
  return { ...genericRow(singular(key), 0), total: n, count: n, active: Math.ceil(n * 0.7), inactive: Math.floor(n * 0.3), open: 4, closed: 6, pending: 2, completed: 5, failed: 1, sent: 120, delivered: 112 };
}
function richList(rows, extra = {}) {
  const arr = [...rows];
  const pagination = { page: 1, limit: rows.length || 10, total: rows.length, totalPages: 1, pages: 1 };
  Object.assign(arr, { items: rows, rows, data: rows, results: rows, records: rows, list: rows, total: rows.length, count: rows.length, pagination, meta: pagination, ...extra });
  return new Proxy(arr, {
    get(target, prop, receiver) {
      if (typeof prop !== 'string' || prop in target || NEVER_GUESS.has(prop)) return Reflect.get(target, prop, receiver);
      if (OBJECT_KEY.test(prop)) return stubObject(prop, rows);
      if (PLURAL_KEY.test(prop)) return richList(rows);
      return undefined;
    },
  });
}
function listBody(rows, extra = {}) {
  const pagination = { page: 1, limit: rows.length || 10, total: rows.length, totalPages: 1, pages: 1 };
  return { success: true, data: richList(rows, extra), items: rows, rows, total: rows.length, count: rows.length, pagination, meta: pagination, ...extra };
}
const ok = (data, extra = {}) => ({ success: true, data, message: 'OK (mock)', ...extra });
const err = (status, code, message) => ({ __status: status, success: false, error: { code, message }, message });

function getCollection(path) {
  if (!collections.has(path)) {
    const entity = singular(path.split('/').filter(Boolean).pop() || 'item');
    collections.set(path, generateRows(entity, 10));
  }
  return collections.get(path);
}
const rowId = (r) => r.id ?? Object.entries(r).find(([k]) => k.endsWith('_id'))?.[1];

// Collections seeded with curated data.
collections.set('/crm/leads', seed.leads);
collections.set('/platform/clients', seed.clients);
collections.set('/platform/plans', seed.plans);
collections.set('/platform/users', seed.platformUsers);
collections.set('/users', seed.tenantUsers);
collections.set('/users/roles', seed.roles);
collections.set('/platform/tickets', seed.tickets);
collections.set('/tenant/tickets', seed.tickets);
collections.set('/notifications', seed.notifications);
collections.set('/platform/departments', seed.departments);
collections.set('/platform/ticket-categories', seed.ticketCategories);
collections.set('/platform/business-hours', seed.businessHours);
collections.set('/platform/sla/policies', seed.slaPolicies);
collections.set('/crm/leads/sources', seed.sources);
collections.set('/crm/leads/types', seed.leadTypes);
collections.set('/crm/leads/eligible-assignees', seed.tenantUsers);

// ── Curated routes ───────────────────────────────────────────────────────────
function login(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const entry = MOCK_USERS[email];
  if (!entry || body.password !== MOCK_PASSWORD) {
    return err(401, 'INVALID_CREDENTIALS', `Invalid credentials. Mock mode: use one of ${Object.keys(MOCK_USERS).join(', ')} with password ${MOCK_PASSWORD}`);
  }
  const token = makeToken(email);
  return ok({ accessToken: token, refreshToken: token, panel: entry.panel, tenant_id: entry.user.tenant_id || null, user: entry.user });
}

function panelMe(p) {
  const nav = {
    super_admin: PLATFORM_NAVIGATION,
    platform_user: PLATFORM_USER_NAVIGATION,
    client_admin: CLIENT_ADMIN_NAVIGATION,
    manager: MANAGER_NAVIGATION,
    employee: EMPLOYEE_NAVIGATION,
  }[p.persona];
  if (p.type === 'platform') return ok({ panel: p.panel, navigation: nav, user: p.user, permissions: ['*'] });
  // Like the real backend, /panel/me returns the tenant user without the role object.
  const { role: _role, ...meUser } = p.user;
  return ok({
    user: meUser, tenant: { tenant_id: p.user.tenant_id }, panel: p.panel,
    role: { id: p.user.role.role_id, code: p.user.role.role_code, hierarchyLevel: { client_admin: 1, manager: 2, employee: 3 }[p.persona] },
    navigation: nav, enabledFeatures: ENABLED_FEATURES,
    permissions: p.persona === 'client_admin' ? ['*'] : ['leads.view', 'leads.create', 'leads.edit', 'contacts.view', 'deals.view', 'tasks.view'],
  });
}

// Same shape as backend GET /dashboard (widgets + insights).
function monthlyPoints(aBase, bBase) {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const wave = Math.sin(i / 1.7) * 18;
    return {
      month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      a: Math.max(0, Math.round(aBase + i * 7 + wave)),
      b: Math.max(0, Math.round(bBase + i * 5 + wave * 0.6)),
    };
  });
}
const spark = (seedN) => Array.from({ length: 8 }, (_, i) => Math.round(seedN + i * 2 + Math.sin(i + seedN) * 4));
const isoDay = (offset) => {
  const d = new Date(Date.now() + offset * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

function dashboard(p) {
  const calendar = [-12, -6, -1, 0, 2, 5, 9].map(isoDay);
  if (p?.type === 'platform') {
    return ok({
      panel: 'super_admin',
      widgets: { clients: { total: seed.clients.length, active: seed.clients.filter((c) => c.tenant_status === 'ACTIVE').length }, users: 420, activeSubscriptions: 2400 },
      series: { keys: [{ key: 'a', label: 'New clients' }, { key: 'b', label: 'Tickets' }], points: monthlyPoints(38, 24) },
      trends: {
        clients_total: { trend: 24, spark: spark(6) },
        clients_active: { trend: 12, spark: spark(4) },
        users: { trend: 8, spark: spark(9) },
        subscriptions: { trend: 18, spark: spark(3) },
      },
      today: seed.tickets.slice(0, 4).map((t, i) => ({
        id: t.ticket_id, kind: 'ticket', path: '/platform/tickets', ticket_number: t.ticket_number, title: t.subject,
        priority: ['HIGH', 'MEDIUM', 'LOW', 'MEDIUM'][i], status: 'OPEN', due_at: new Date(Date.now() + (i + 1) * 5 * 3600000).toISOString(), context: t.company_name,
      })),
      recent: [
        ['client.create', 'clients', 'Sanjay Rao', 10],
        ['subscription.update', 'subscriptions', 'Divya Menon', 32],
        ['user.create', 'users', 'Arun Kumar', 64],
        ['ticket.escalate', 'tickets', 'Support', 125],
        ['module.assign', 'modules', 'Team Lead', 190],
      ].map(([action, module, owner, ago], i) => ({ id: `audit-${i}`, kind: 'audit', path: '/platform/audit-logs', action, module, entity_type: module, owner, created_at: minutesAgo(ago), progress: null })),
      calendar,
    });
  }
  return ok({
    panel: p?.panel,
    widgets: { total_leads: seed.leads.length, open_deals: 14, open_tasks: 9, calls_today: 23, meetings_today: 2 },
    team: { members: 12 },
    series: { keys: [{ key: 'a', label: 'Leads' }, { key: 'b', label: 'Deals' }], points: monthlyPoints(40, 22) },
    trends: {
      leads: { trend: 24, spark: spark(5) },
      deals: { trend: 12, spark: spark(3) },
      tasks: { trend: -6, spark: spark(7) },
      calls: { trend: 18, spark: spark(4) },
    },
    today: [
      ['Follow up with new leads', 'high', 0], ['Client calls', 'medium', 0.2], ['Team meetings', 'low', 0.4], ['Review SLA policies', 'medium', 1],
    ].map(([title, priority, days], i) => ({ id: `task-${i}`, kind: 'task', path: '/module/tasks', title, priority, status: 'open', due_at: new Date(Date.now() + days * 86400000).toISOString(), context: 'lead' })),
    recent: [
      ['lead_created', 'New lead added', 'NEW', 20, 'Sales Team', 10],
      ['stage_changed', 'Deal moved to negotiation', 'PROPOSAL', 80, 'Arun Kumar', 32],
      ['task_completed', 'Customer callback', 'CONVERTED', 100, 'Meera Nair', 60],
      ['call', 'Discovery call', 'QUALIFIED', 60, 'Support', 120],
      ['meeting', 'Quarterly review', 'CONTACTED', 40, 'Team Lead', 180],
    ].map(([action, subject, status, progress, owner, ago], i) => ({
      id: `act-${i}`, kind: 'activity', action, subject, entity_type: 'lead', status, progress, owner, created_at: minutesAgo(ago), path: `/module/leads/lead-${i + 1}/timeline`,
    })),
    calendar,
  });
}

function leadsList(params) {
  let rows = collections.get('/crm/leads');
  if (params?.search) {
    const q = String(params.search).toLowerCase();
    rows = rows.filter((l) => `${l.name} ${l.email} ${l.company_name}`.toLowerCase().includes(q));
  }
  if (params?.status) rows = rows.filter((l) => String(l.status).toLowerCase() === String(params.status).toLowerCase());
  if (params?.businessType) rows = rows.filter((l) => l.business_type === params.businessType);
  if (params?.unassignedOnly) rows = rows.filter((l) => !l.owner_name);
  const page = Number(params?.page || 1);
  const limit = Number(params?.limit || 10);
  const slice = rows.slice((page - 1) * limit, page * limit).map((l) => ({ ...l, status: String(l.status || 'new').toLowerCase() }));
  return ok({ leads: slice, total: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)), schemaUpgraded: true });
}

function leadMetrics() {
  const L = collections.get('/crm/leads');
  const by = (s) => L.filter((l) => String(l.status).toUpperCase() === s).length;
  return ok({
    total: L.length, new: by('NEW'), qualified: by('QUALIFIED'), converted: by('CONVERTED'),
    assigned: L.filter((l) => l.owner_name).length, unassigned: L.filter((l) => !l.owner_name).length,
    b2b: L.filter((l) => l.business_type === 'B2B').length, b2c: L.filter((l) => l.business_type === 'B2C').length,
    conversionRate: Math.round((by('CONVERTED') / L.length) * 1000) / 10,
  });
}

const LEAD_FORM_FIELDS = [
  ['name', 'Full Name', 'text', true], ['email', 'Email Address', 'text', false], ['phone', 'Phone', 'text', false],
  ['company_name', 'Company', 'text', false], ['job_title', 'Job Title', 'text', false], ['notes', 'Notes', 'textarea', false],
].map(([field_key, label, field_type, required], i) => ({
  field_id: `f-${i + 1}`, id: `f-${i + 1}`, field_key, key: field_key, label, field_label: label, field_type, type: field_type,
  is_required: required, required, is_visible: true, is_system: true, sort_order: i + 1, options: [],
}));

const ACCESS_PERMISSIONS = ['leads', 'contacts', 'deals', 'tasks', 'reports'].flatMap((module) =>
  ['view', 'create', 'edit', 'delete', 'assign'].map((action) => ({
    permission_id: `${module}.${action}`, id: `${module}.${action}`, permission_code: `${module}.${action}`,
    module_name: module, action_name: action,
  })));

// Tasks: curated so the board has every state (open / in progress / completed, overdue, awaiting response).
const TASK_CATEGORIES = ['Follow-up call', 'Send proposal', 'Product demo', 'Collect documents', 'Contract review', 'Site visit', 'Payment reminder', 'Onboarding call']
  .map((name, i) => ({ id: `tc-${i + 1}`, task_category_id: `tc-${i + 1}`, name, is_active: i !== 7 }));
const CATEGORY_NOTES = ['Call back a lead after the first conversation', 'Share pricing or a proposal document', 'Walk the customer through the product', 'KYC and onboarding paperwork', 'Legal review before signature', 'In-person visit to the customer site', 'Remind about an upcoming or overdue invoice', 'Kick-off call after the deal closes'];
TASK_CATEGORIES.forEach((c, i) => { c.description = CATEGORY_NOTES[i]; });
const MAIL_TEMPLATES = [
  { templateId: 'mt-1', name: 'New lead introduction', subject: 'Hello {{name}}, great to meet you', body: 'Thanks for your interest. I have attached a short overview of how we help teams like yours. Would a 20 minute call this week work?', updatedAt: new Date(Date.now() - 2 * 864e5).toISOString() },
  { templateId: 'mt-2', name: 'Proposal follow-up', subject: 'Following up on our proposal', body: 'Hi {{name}}, checking in on the proposal we shared last week. Happy to walk through any questions with your team.', updatedAt: new Date(Date.now() - 6 * 864e5).toISOString() },
  { templateId: 'mt-3', name: 'Renewal reminder', subject: 'Your plan renews soon', body: 'Hi {{name}}, your subscription renews at the end of this month. Reply to this email if you would like to review your plan.', updatedAt: new Date(Date.now() - 15 * 864e5).toISOString() },
];
const COMPANY_PROFILE = { company_name: 'BrightPath Learning', company_code: 'CL101', industry: 'education', domain: 'brightpath.unifiedcrm.app', timezone: 'Asia/Kolkata', currency: 'INR', tenant_status: 'active', logo_url: null, company_email: 'hello@brightpath.com', company_phone: '+91 44 4000 1234', website: 'https://brightpath.example', address: '12, Anna Salai, Teynampet', city: 'Chennai', state: 'Tamil Nadu', postal_code: '600018', country: 'India' };
// Catalogue (curated, education tenant)
const CAT_PERMS = { products: { view: true, create: true, edit: true, delete: true }, categories: { view: true, create: true, edit: true, delete: true }, settings: { view: true, edit: true } };
const CAT_SETTINGS = {
  tenant_industry_name: 'Education', industry: 'education', currency: 'INR', currency_code: 'INR',
  billing_types: [{ value: 'one_time', label: 'One-time fee', active: true }, { value: 'monthly', label: 'Monthly', active: true }, { value: 'per_term', label: 'Per term', active: true }, { value: 'yearly', label: 'Yearly', active: false }],
  tax_rates: [{ value: 18, label: 'GST 18%', active: true }, { value: 5, label: 'GST 5%', active: true }, { value: 0, label: 'Exempt', active: true }],
  field_definitions: [{ key: 'delivery_mode', label: 'Delivery mode', type: 'select', options: [{ value: 'online', label: 'Online' }, { value: 'campus', label: 'On campus' }, { value: 'hybrid', label: 'Hybrid' }], show_in_table: true, use_as_filter: true }],
  options: { currencies: [{ code: 'INR', label: 'Indian Rupee', symbol: '₹' }, { code: 'USD', label: 'US Dollar', symbol: '$' }], lookup_sources: [] },
  permissions: CAT_PERMS,
  types: [
    { type_id: 'type-course', type_key: 'course', name: 'Course', code_prefix: 'CRS', next_code_number: 1009, is_active: true, sort_order: 1, billing_types: null, tax_rates: null,
      field_definitions: [{ key: 'duration_weeks', label: 'Duration (weeks)', type: 'number', show_in_table: true, use_as_filter: false }, { key: 'level', label: 'Level', type: 'select', options: [{ value: 'beginner', label: 'Beginner' }, { value: 'intermediate', label: 'Intermediate' }, { value: 'advanced', label: 'Advanced' }], show_in_table: false, use_as_filter: true }] },
    { type_id: 'type-workshop', type_key: 'workshop', name: 'Workshop', code_prefix: 'WKS', next_code_number: 1005, is_active: true, sort_order: 2, billing_types: null, tax_rates: null,
      field_definitions: [{ key: 'hours', label: 'Hours', type: 'number', show_in_table: true, use_as_filter: false }] },
    { type_id: 'type-cert', type_key: 'certification', name: 'Certification', code_prefix: 'CRT', next_code_number: 1004, is_active: true, sort_order: 3, billing_types: null, tax_rates: null,
      field_definitions: [{ key: 'exam_board', label: 'Exam board', type: 'text', show_in_table: false, use_as_filter: false }] },
    { type_id: 'type-material', type_key: 'study_material', name: 'Study material', code_prefix: 'MAT', next_code_number: 1001, is_active: false, sort_order: 4, billing_types: null, tax_rates: null, field_definitions: [] },
  ],
};
const CAT_CATEGORIES = [
  ['cat-tech', 'Technology', null, ['type-course', 'type-workshop', 'type-cert']],
  ['cat-data', 'Data & AI', 'cat-tech', []],
  ['cat-web', 'Web development', 'cat-tech', []],
  ['cat-cloud', 'Cloud', 'cat-tech', []],
  ['cat-biz', 'Business', null, []],
  ['cat-mkt', 'Marketing', 'cat-biz', []],
  ['cat-fin', 'Finance', 'cat-biz', []],
  ['cat-design', 'Design', null, []],
  ['cat-lang', 'Languages', null, ['type-course']],
].map(([category_id, name, parent_id, type_ids], i) => ({ category_id, name, parent_id, type_ids, description: '', is_active: i !== 8, sort_order: i + 1, item_count: 0 }));
const CAT_ITEMS = [
  ['Full-stack JavaScript Bootcamp', 'type-course', 'cat-web', 84000, 'per_term', 18, 'active', { duration_weeks: 24, level: 'intermediate', delivery_mode: 'hybrid' }],
  ['Data Science with Python', 'type-course', 'cat-data', 96000, 'per_term', 18, 'active', { duration_weeks: 28, level: 'intermediate', delivery_mode: 'online' }],
  ['Machine Learning Foundations', 'type-course', 'cat-data', 72000, 'one_time', 18, 'active', { duration_weeks: 16, level: 'advanced', delivery_mode: 'online' }],
  ['AWS Solutions Architect Prep', 'type-cert', 'cat-cloud', 38500, 'one_time', 18, 'active', { exam_board: 'Amazon Web Services', delivery_mode: 'online' }],
  ['React Masterclass', 'type-workshop', 'cat-web', 12500, 'one_time', 18, 'active', { hours: 16, delivery_mode: 'campus' }],
  ['Digital Marketing Pro', 'type-course', 'cat-mkt', 54000, 'monthly', 18, 'active', { duration_weeks: 12, level: 'beginner', delivery_mode: 'hybrid' }],
  ['Financial Modelling in Excel', 'type-workshop', 'cat-fin', 9800, 'one_time', 18, 'inactive', { hours: 10, delivery_mode: 'online' }],
  ['UI/UX Design Studio', 'type-course', 'cat-design', 68000, 'per_term', 18, 'active', { duration_weeks: 20, level: 'beginner', delivery_mode: 'campus' }],
  ['Spoken English Fluency', 'type-course', 'cat-lang', 18000, 'monthly', 5, 'active', { duration_weeks: 10, level: 'beginner', delivery_mode: 'online' }],
  ['Google Analytics Certification', 'type-cert', 'cat-mkt', 14500, 'one_time', 18, 'active', { exam_board: 'Google', delivery_mode: 'online' }],
  ['Kubernetes Weekend Lab', 'type-workshop', 'cat-cloud', 15500, 'one_time', 18, 'active', { hours: 12, delivery_mode: 'campus' }],
  ['Business Analytics Diploma', 'type-course', 'cat-biz', 110000, 'yearly', 18, 'active', { duration_weeks: 40, level: 'intermediate', delivery_mode: 'hybrid' }],
  ['Prompt Engineering Sprint', 'type-workshop', 'cat-data', 6900, 'one_time', 18, 'active', { hours: 6, delivery_mode: 'online' }],
  ['PMP Exam Readiness', 'type-cert', 'cat-biz', 42000, 'one_time', 18, 'inactive', { exam_board: 'PMI', delivery_mode: 'hybrid' }],
  ['German A1 Starter', 'type-course', 'cat-lang', 22000, 'monthly', 5, 'archived', { duration_weeks: 12, level: 'beginner', delivery_mode: 'online' }],
].map(([name, type_id, category_id, base_price, billing_type, tax_rate, status, custom_fields], i) => {
  const type = CAT_SETTINGS.types.find((t) => t.type_id === type_id);
  return {
    item_id: `item-${i + 1}`, name, code: `${type.code_prefix}-${1001 + i}`, type_id, type_name: type.name, type_key: type.type_key,
    category_id, category_name: CAT_CATEGORIES.find((c) => c.category_id === category_id)?.name, base_price, currency: 'INR', billing_type, tax_rate, status, custom_fields,
    description: `${name} — curated programme with mentor support, live projects and a completion certificate.`,
    created_at: daysAgo(90 - i * 4), updated_at: daysAgo(10 - (i % 9)),
  };
});
const catCounts = () => {
  CAT_SETTINGS.types.forEach((t) => { t.item_count = CAT_ITEMS.filter((x) => x.type_id === t.type_id && x.status !== 'archived').length; });
  CAT_CATEGORIES.forEach((c) => { c.item_count = CAT_ITEMS.filter((x) => x.category_id === c.category_id && x.status !== 'archived').length; });
};
const catSettings = () => { catCounts(); return { ...CAT_SETTINGS, categories: CAT_CATEGORIES }; };
const catDescendants = (id) => { const out = new Set([id]); let grew = true; while (grew) { grew = false; CAT_CATEGORIES.forEach((c) => { if (c.parent_id && out.has(c.parent_id) && !out.has(c.category_id)) { out.add(c.category_id); grew = true; } }); } return out; };
const catItems = (params = {}) => {
  catCounts();
  const status = params.status || 'active';
  const search = String(params.search || '').toLowerCase();
  const cats = params.category_id ? catDescendants(params.category_id) : null;
  let rows = CAT_ITEMS.filter((x) => (status === 'ALL' ? x.status !== 'archived' : x.status === status)
    && (!params.type_id || x.type_id === params.type_id)
    && (!cats || cats.has(x.category_id))
    && (!search || `${x.name} ${x.code} ${x.description}`.toLowerCase().includes(search)));
  Object.entries(params).filter(([k, v]) => k.startsWith('cf_') && v !== '' && v != null && !k.endsWith('_min') && !k.endsWith('_max')).forEach(([k, v]) => { const key = k.slice(3); rows = rows.filter((x) => String(x.custom_fields?.[key] ?? '').toLowerCase().includes(String(v).toLowerCase())); });
  const offset = Number(params.offset) || 0; const limit = Number(params.limit) || 20;
  return ok({ items: rows.slice(offset, offset + limit), total: rows.length, categories: CAT_CATEGORIES,
    metrics: { totalItems: CAT_ITEMS.filter((x) => x.status !== 'archived').length, activeItems: CAT_ITEMS.filter((x) => x.status === 'active').length, inactiveItems: CAT_ITEMS.filter((x) => x.status === 'inactive').length, totalCategories: CAT_CATEGORIES.length } });
};
const catItemFrom = (body, base = {}) => {
  const type = CAT_SETTINGS.types.find((t) => t.type_id === (body.type_id ?? base.type_id)) || CAT_SETTINGS.types[0];
  const category_id = body.category_id ?? base.category_id ?? null;
  return { ...base, ...body, type_id: type.type_id, type_name: type.name, type_key: type.type_key, category_id, category_name: CAT_CATEGORIES.find((c) => c.category_id === category_id)?.name || null, base_price: Number(body.base_price ?? base.base_price) || 0, updated_at: new Date().toISOString() };
};
const DOC_LIBRARY = [
  ['Master Services Agreement — Acme Academy', 'proposal', 'Contracts', 'signed', 210, 30, 0, 2],
  ['Q4 Enrolment Proposal — Nova Retail', 'proposal', 'Proposals', 'sent', 21, 14, 1, 1],
  ['Invoice INV-2041 — Zenith Labs', 'professional', 'Invoices', 'not_required', null, 30, 2, 3],
  ['Partnership Letter — City College', 'letter', 'Other', 'draft', null, 30, 3, 6],
  ['Annual Maintenance Contract — Orbit Tech', 'professional', 'Contracts', 'sent', 9, 30, 0, 9],
  ['Corporate Training Proposal — Helix Bank', 'proposal', 'Proposals', 'declined', null, 30, 4, 12],
  ['Vendor NDA — PrintWorks', 'uploaded', 'Contracts', 'signed', 400, 60, 1, 15],
  ['Fee Structure 2026.pdf', 'uploaded', 'Other', 'not_required', null, 30, 2, 18],
  ['Scholarship Offer Letter — Ananya Gupta', 'letter', 'Other', 'signed', null, 30, 3, 26],
  ['Renewal Quotation — Sunrise School', 'proposal', 'Proposals', 'draft', 4, 7, 0, 41],
].map(([title, template, category, signature_status, expiryIn, reminder_days, creator, updatedAgo], i) => {
  const u = seed.tenantUsers[creator % seed.tenantUsers.length];
  const uploaded = template === 'uploaded';
  return {
    id: `doc-${i + 1}`, title, source_type: uploaded ? 'uploaded' : 'builder', template_key: uploaded ? null : template,
    original_filename: uploaded ? (title.endsWith('.pdf') ? title : `${title}.pdf`) : null, mime_type: uploaded ? 'application/pdf' : null, has_editable_content: !uploaded,
    category, signature_status, has_signature: signature_status === 'signed', expiry_date: expiryIn == null ? null : new Date(Date.now() + expiryIn * 864e5).toISOString().slice(0, 10), reminder_days,
    created_by_name: u?.user_name || 'Priya Kumar', created_by_role: ['Client Admin', 'Sales Manager', 'Team Lead', 'Sales Executive'][creator % 4],
    created_at: daysAgo(updatedAgo + 20), updated_at: daysAgo(updatedAgo),
    header_html: '<h2>BrightPath Learning</h2><p>12, Anna Salai, Chennai · hello@brightpath.com</p>', footer_html: '<p>Confidential · BrightPath Learning</p>',
    pages_html: [`<h1>${title}</h1><p>This document was prepared by BrightPath Learning. Edit the content to suit your customer.</p><h2>Summary</h2><p>Scope, terms and next steps are listed below.</p>`],
    style: { primaryColor: '#244a73', textColor: '#243247', mutedColor: '#718096' },
  };
});
// ── Field force (curated) ────────────────────────────────────────────────────
const ffDay = (d) => { const x = new Date(Date.now() - d * 86400000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const ffAt = (d, h, m = 0) => { const x = new Date(Date.now() - d * 86400000); x.setHours(h, m, 0, 0); return x.toISOString(); };
const FF_REPS = [
  { user_id: 'u-0001', user_name: 'Priya Kumar', role_name: 'Client Admin', email: 'admin@demo.com' },
  { user_id: 'u-0002', user_name: 'Arun Kumar', role_name: 'Sales Manager', email: 'manager@demo.com' },
  { user_id: 'u-0003', user_name: 'Meera Nair', role_name: 'Sales Executive', email: 'employee@demo.com' },
  { user_id: 'u-0104', user_name: 'Karthik Subramanian', role_name: 'Field Executive', email: 'karthik@brightpath.in' },
  { user_id: 'u-0105', user_name: 'Divya Raman', role_name: 'Field Executive', email: 'divya@brightpath.in' },
  { user_id: 'u-0106', user_name: 'Rahul Menon', role_name: 'Field Executive', email: 'rahul@brightpath.in' },
];
const ffRep = (id) => FF_REPS.find((r) => r.user_id === id) || FF_REPS[0];
const FF_CUSTOMERS = [
  ['Sundar Raj', 'Raj Stationers', 'T. Nagar, Chennai', '600017', 13.0418, 80.2341],
  ['Lakshmi Devi', 'Lakshmi Book House', 'Mylapore, Chennai', '600004', 13.0339, 80.2676],
  ['Farhan Ali', 'Ali Learning Hub', 'Anna Nagar, Chennai', '600040', 13.0850, 80.2101],
  ['Kavya S', 'Kavya Tutorials', 'Velachery, Chennai', '600042', 12.9791, 80.2209],
  ['Ramesh Babu', 'Babu Educationals', 'Adyar, Chennai', '600020', 13.0012, 80.2565],
  ['Anitha P', 'Smart Kids Academy', 'Porur, Chennai', '600116', 13.0382, 80.1565],
  ['Joseph M', 'St. Mary Book Depot', 'Tambaram, Chennai', '600045', 12.9249, 80.1000],
  ['Nisha Verma', 'Verma Coaching Centre', 'Guindy, Chennai', '600032', 13.0067, 80.2206],
  ['Gopal K', 'Gopal Book Stall', 'Egmore, Chennai', '600008', 13.0732, 80.2609],
  ['Shalini R', 'Bright Minds School Supplies', 'OMR, Chennai', '600097', 12.9010, 80.2279],
  ['Vikram J', 'Jain Book Mart', 'Sowcarpet, Chennai', '600079', null, null],
].map(([customer_name, shop_name, address, pincode, latitude, longitude], i) => ({
  customer_id: `ffc-${i + 1}`, customer_name, shop_name, address, pincode, latitude, longitude,
  email: `${shop_name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@mail.in`,
  mobile_number: `+91 98${String(41000000 + i * 137251).slice(0, 8)}`,
  is_active: i !== 8, created_at: daysAgo(60 - i * 4),
}));
const FF_VISITS = [
  [0, 'u-0001', 0, 'in_progress', 'Demo the new workbook range and collect the term order.', 9, 40, null],
  [0, 'u-0003', 1, 'completed', 'Restock check for grade 6–8 guides.', 10, 15, 'Order placed — 120 units'],
  [0, 'u-0104', 2, 'completed', 'Introduce online test series bundle.', 11, 0, 'Interested, wants a trial'],
  [0, 'u-0105', 3, 'planned', 'Collect pending payment and confirm renewal.', null, null, null],
  [0, 'u-0001', 4, 'planned', 'Quarterly review with the owner.', null, null, null],
  [1, 'u-0106', 5, 'completed', 'Share the coaching partner programme.', 15, 20, 'Signed partner form'],
  [1, 'u-0003', 6, 'completed', 'Deliver sample kits.', 12, 5, 'Samples delivered'],
  [1, 'u-0104', 7, 'cancelled', 'Owner travelling — reschedule.', null, null, null],
  [2, 'u-0105', 9, 'completed', 'Back-to-school display setup.', 10, 30, 'Display installed, order next week'],
  [2, 'u-0002', 0, 'completed', 'Escalation on delayed delivery.', 16, 0, 'Issue resolved, credit note raised'],
  [3, 'u-0106', 1, 'completed', 'New title launch.', 11, 45, 'Order placed — 60 units'],
  [3, 'u-0003', 2, 'completed', 'Follow up on trial feedback.', 14, 10, 'Converted to annual plan'],
  [4, 'u-0104', 3, 'completed', 'Payment collection.', 9, 50, 'Collected ₹18,500'],
  [5, 'u-0105', 4, 'completed', 'Teacher training session booking.', 13, 0, 'Session booked for next month'],
  [-1, 'u-0001', 5, 'planned', 'Introduce assessment app to the principal.', null, null, null],
  [-2, 'u-0003', 9, 'planned', 'Bulk order negotiation.', null, null, null],
].map(([d, uid, ci, status, notes, h, m, outcome], i) => {
  const c = FF_CUSTOMERS[ci]; const rep = ffRep(uid);
  const checkIn = h != null ? ffAt(d, h, m) : null;
  const checkOut = status === 'completed' && checkIn ? new Date(new Date(checkIn).getTime() + (35 + (i % 4) * 15) * 60000).toISOString() : null;
  return {
    visit_id: `ffv-${i + 1}`, user_id: rep.user_id, user_name: rep.user_name, customer_id: c.customer_id,
    customer_name: c.shop_name, customer_address: c.address, customer_latitude: c.latitude, customer_longitude: c.longitude,
    planned_date: ffDay(d), visit_order: i, notes, status, is_active: status !== 'cancelled',
    check_in_at: checkIn, check_out_at: checkOut,
    check_in_latitude: checkIn ? c.latitude : null, check_in_longitude: checkIn ? c.longitude : null,
    outcome: outcome || '', contact_name: status === 'completed' ? c.customer_name : '',
    follow_up_date: status === 'completed' && i % 3 === 0 ? ffDay(d - 7) : null, created_at: daysAgo(d + 2),
  };
});
const FF_ATTENDANCE = [
  [0, 'u-0001', 9, 5, null], [0, 'u-0003', 8, 50, null], [0, 'u-0104', 9, 0, null], [0, 'u-0105', 9, 20, null],
  [1, 'u-0001', 9, 10, 18], [1, 'u-0003', 8, 45, 17], [1, 'u-0104', 9, 30, 18], [1, 'u-0106', 10, 0, 19],
  [2, 'u-0105', 9, 0, 17], [2, 'u-0002', 9, 40, 18], [3, 'u-0106', 8, 55, 17], [3, 'u-0003', 9, 15, 18],
  [4, 'u-0104', 9, 5, 17], [5, 'u-0105', 8, 40, 16],
].map(([d, uid, h, m, outH], i) => {
  const rep = ffRep(uid); const c = FF_CUSTOMERS[i % 10];
  return {
    attendance_id: `ffa-${i + 1}`, user_id: rep.user_id, user_name: rep.user_name, attendance_date: ffDay(d),
    check_in_at: ffAt(d, h, m), check_out_at: outH ? ffAt(d, outH, (i * 7) % 60) : null,
    check_in_latitude: c.latitude || 13.06, check_in_longitude: c.longitude || 80.25, check_in_location_name: c.address,
    check_out_latitude: outH ? (c.latitude || 13.06) + 0.01 : null, check_out_longitude: outH ? (c.longitude || 80.25) - 0.01 : null,
    check_out_location_name: outH ? FF_CUSTOMERS[(i + 3) % 10].address : null,
  };
});
const FF_EXPENSES = [
  [0, 'u-0001', 'Travel', 420, 'Auto fare — T. Nagar to Mylapore', 'pending'],
  [0, 'u-0104', 'Fuel', 850, 'Two-wheeler fuel for the Anna Nagar beat', 'pending'],
  [1, 'u-0003', 'Meals', 260, 'Lunch with store owner', 'approved'],
  [1, 'u-0106', 'Travel', 1180, 'Cab to Porur and back', 'approved'],
  [2, 'u-0105', 'Lodging', 2400, 'Overnight stay for Tambaram cluster', 'pending'],
  [2, 'u-0002', 'Meals', 540, 'Team review lunch', 'approved'],
  [3, 'u-0106', 'Fuel', 700, 'Fuel refill', 'rejected'],
  [3, 'u-0003', 'Other', 320, 'Printouts of brochures', 'approved'],
  [4, 'u-0104', 'Travel', 610, 'Metro and auto', 'approved'],
  [5, 'u-0105', 'Fuel', 920, 'Fuel for OMR beat', 'approved'],
  [6, 'u-0001', 'Meals', 380, 'Client coffee meeting', 'approved'],
  [8, 'u-0003', 'Travel', 450, 'Bus pass top-up', 'pending'],
].map(([d, uid, category, amount, notes, status], i) => {
  const rep = ffRep(uid);
  return {
    expense_id: `ffe-${i + 1}`, user_id: rep.user_id, user_name: rep.user_name, expense_date: ffDay(d), category, amount, notes, status,
    receipt_url: i % 3 === 0 ? 'https://example.com/receipt.pdf' : null,
    review_note: status === 'rejected' ? 'Duplicate claim' : status === 'approved' ? 'OK' : null, created_at: ffAt(d, 18, i),
  };
});
const FF_TEAMS = [
  ['North Chennai Crew', 'Anna Nagar, Egmore and Sowcarpet stores.', ['u-0104', 'u-0003', 'u-0001'], 'u-0104'],
  ['South Corridor', 'OMR, Velachery, Tambaram and Guindy.', ['u-0105', 'u-0106'], 'u-0105'],
  ['Key Accounts', 'Large school-supply chains and distributors.', ['u-0002'], 'u-0002'],
].map(([name, description, ids, lead], i) => ({
  team_id: `fft-${i + 1}`, name, description, lead_user_id: lead,
  members: ids.map((id) => ({ ...ffRep(id) })), created_at: daysAgo(40 - i),
}));
const FF_LOCATIONS = [
  ['u-0001', 0.03, 0], ['u-0003', 0.12, 1], ['u-0104', 0.2, 2], ['u-0105', 0.5, 3], ['u-0106', 0.9, 5], ['u-0002', 0.35, 4],
].map(([uid, hoursAgo, ci]) => {
  const rep = ffRep(uid); const c = FF_CUSTOMERS[ci];
  return {
    location_id: `ffl-${uid}`, user_id: rep.user_id, user_name: rep.user_name,
    team_names: FF_TEAMS.filter((t) => t.members.some((m) => m.user_id === uid)).map((t) => t.name).join(', ') || null,
    latitude: c.latitude + 0.002, longitude: c.longitude - 0.002, location_name: `Near ${c.shop_name}, ${c.address}`,
    recorded_at: new Date(Date.now() - hoursAgo * 3600000).toISOString(),
  };
});
const FF_SETTINGS = { general: { locationCaptureIntervalSeconds: 30, geofenceRadiusMeters: 150, requireVisitCheckInLocation: true }, expense_categories: ['Travel', 'Meals', 'Lodging', 'Fuel', 'Other'] };
const ffActivity = () => [
  ...FF_VISITS.map((v) => ({ activity_id: `act-${v.visit_id}`, activity_type: 'visit', activity_date: v.planned_date, user_name: v.user_name, title: v.customer_name, details: v.outcome || v.notes, status: v.status, amount: null })),
  ...FF_ATTENDANCE.map((a) => ({ activity_id: `act-${a.attendance_id}`, activity_type: 'attendance', activity_date: a.attendance_date, user_name: a.user_name, title: 'Field shift', details: a.check_in_location_name, status: a.check_out_at ? 'completed' : 'in_progress', amount: null })),
  ...FF_EXPENSES.map((e) => ({ activity_id: `act-${e.expense_id}`, activity_type: 'expense', activity_date: e.expense_date, user_name: e.user_name, title: e.category, details: e.notes, status: e.status, amount: e.amount })),
];
const ffInRange = (key, params) => (!params?.startDate || key >= params.startDate) && (!params?.endDate || key < params.endDate);
const ffSummary = (params) => {
  const visits = FF_VISITS.filter((v) => ffInRange(v.planned_date, params));
  const att = FF_ATTENDANCE.filter((a) => ffInRange(a.attendance_date, params));
  const exp = FF_EXPENSES.filter((e) => ffInRange(e.expense_date, params));
  const pending = exp.filter((e) => e.status === 'pending');
  return {
    visits: { total: visits.length, completed: visits.filter((v) => v.status === 'completed').length, planned: visits.filter((v) => v.status === 'planned').length },
    attendance: { days: new Set(att.map((a) => a.attendance_date)).size, people: new Set(att.map((a) => a.user_id)).size, today: FF_ATTENDANCE.filter((a) => a.attendance_date === ffDay(0)).length, currently_out: FF_ATTENDANCE.filter((a) => !a.check_out_at).length },
    expenses: { claims: exp.length, amount: exp.reduce((s, e) => s + e.amount, 0), pending: pending.length, pending_amount: pending.reduce((s, e) => s + e.amount, 0) },
    teams: FF_TEAMS.length, representatives: new Set(FF_TEAMS.flatMap((t) => t.members.map((m) => m.user_id))).size,
  };
};
const ffFind = (rows, key, path, idx) => rows.find((r) => r[key] === path.split('/')[idx]);
const ffVisitFrom = (body, persona, customerId, order) => {
  const c = FF_CUSTOMERS.find((x) => x.customer_id === customerId) || FF_CUSTOMERS[0];
  const rep = ffRep(body.assignedTo || persona?.user?.user_id);
  return { visit_id: `ffv-${Date.now()}-${order}`, user_id: rep.user_id, user_name: rep.user_name, customer_id: c.customer_id, customer_name: c.shop_name, customer_address: c.address, customer_latitude: c.latitude, customer_longitude: c.longitude, planned_date: body.plannedDate || ffDay(0), visit_order: order, notes: body.notes || '', status: 'planned', is_active: true, check_in_at: null, check_out_at: null, outcome: '', contact_name: '', follow_up_date: null, created_at: new Date().toISOString() };
};
const ffCustomerFrom = (body, base = {}) => ({ ...base, customer_name: body.customerName, shop_name: body.shopName, email: body.email, address: body.address, pincode: body.pincode, mobile_number: body.mobileNumber, latitude: body.latitude, longitude: body.longitude });
const ffExpenseFrom = (body, base = {}) => { const rep = ffRep(body.assignedTo); return { ...base, user_id: rep.user_id, user_name: rep.user_name, expense_date: body.expenseDate, category: body.category, amount: Number(body.amount), notes: body.notes, receipt_url: body.receiptUrl, status: 'pending', review_note: null }; };
const FF_ROUTES = [
  ['get', /^\/field-force\/(dashboard|reports)\/activity$/, ({ params }) => ok(ffActivity().filter((r) => ffInRange(r.activity_date, params)))],
  ['get', /^\/field-force\/(dashboard|reports|summary)$/, ({ params }) => ok(ffSummary(params))],
  ['get', /^\/field-force\/teams$/, () => ok(FF_TEAMS)],
  ['post', /^\/field-force\/teams$/, ({ body }) => { const t = { team_id: `fft-${Date.now()}`, name: body.name, description: body.description, lead_user_id: body.leadUserId || null, members: (body.userIds || []).map(ffRep), created_at: new Date().toISOString() }; FF_TEAMS.push(t); return ok(t); }],
  ['put', /^\/field-force\/teams\/[^/]+$/, ({ body, path }) => { const t = ffFind(FF_TEAMS, 'team_id', path, 3); if (t) Object.assign(t, { name: body.name, description: body.description, lead_user_id: body.leadUserId || null, members: (body.userIds || []).map(ffRep) }); return ok(t); }],
  ['delete', /^\/field-force\/teams\/[^/]+$/, ({ path }) => { const i = FF_TEAMS.findIndex((t) => t.team_id === path.split('/')[3]); if (i >= 0) FF_TEAMS.splice(i, 1); return ok({}); }],
  ['get', /^\/field-force\/users$/, () => ok(FF_REPS)],
  ['get', /^\/field-force\/locations$/, () => ok(FF_LOCATIONS)],
  ['post', /^\/field-force\/locations$/, ({ body }) => ok({ ...body, recorded_at: new Date().toISOString() })],
  ['get', /^\/field-force\/settings\/effective$/, () => ok(FF_SETTINGS.general)],
  ['get', /^\/field-force\/settings$/, () => ok(FF_SETTINGS)],
  ['put', /^\/field-force\/settings$/, ({ body }) => { FF_SETTINGS.general = { locationCaptureIntervalSeconds: body.locationCaptureIntervalSeconds, geofenceRadiusMeters: body.geofenceRadiusMeters, requireVisitCheckInLocation: body.requireVisitCheckInLocation }; FF_SETTINGS.expense_categories = (body.expenseCategories || []).filter(Boolean); return ok(FF_SETTINGS); }],
  ['get', /^\/field-force\/visits$/, () => ok(FF_VISITS)],
  ['get', /^\/field-force\/visits\/assignees$/, ({ persona }) => ok({ users: persona?.persona === 'employee' ? [ffRep('u-0003')] : FF_REPS, canAssign: persona?.persona !== 'employee' })],
  ['get', /^\/field-force\/visits\/customers$/, () => ok(FF_CUSTOMERS.filter((c) => c.is_active))],
  ['post', /^\/field-force\/visits$/, ({ body, persona }) => { const ids = body.customerIds?.length ? body.customerIds : [body.customerId]; const rows = ids.map((id, i) => ffVisitFrom(body, persona, id, i)); FF_VISITS.unshift(...rows); return ok(rows); }],
  ['post', /^\/field-force\/visits\/[^/]+\/check-in$/, ({ body, path }) => { const v = ffFind(FF_VISITS, 'visit_id', path, 3); if (v) Object.assign(v, { status: 'in_progress', check_in_at: new Date().toISOString(), check_in_latitude: body.latitude, check_in_longitude: body.longitude }); return ok(v); }],
  ['post', /^\/field-force\/visits\/[^/]+\/location$/, ({ body }) => ok({ ...body, recorded_at: new Date().toISOString() })],
  ['patch', /^\/field-force\/visits\/[^/]+\/status$/, ({ body, path }) => { const v = ffFind(FF_VISITS, 'visit_id', path, 3); if (v) Object.assign(v, body.isActive ? { is_active: true, status: 'planned' } : { is_active: false, status: 'cancelled' }); return ok(v); }],
  ['patch', /^\/field-force\/visits\/[^/]+$/, ({ body, path }) => { const v = ffFind(FF_VISITS, 'visit_id', path, 3); if (v) Object.assign(v, { status: 'completed', check_out_at: new Date().toISOString(), outcome: body.outcome, contact_name: body.contactName, follow_up_date: body.followUpDate }); return ok(v); }],
  ['put', /^\/field-force\/visits\/[^/]+$/, ({ body, path, persona }) => { const v = ffFind(FF_VISITS, 'visit_id', path, 3); if (v) { const next = ffVisitFrom(body, persona, body.customerId || v.customer_id, v.visit_order); Object.assign(v, { ...next, visit_id: v.visit_id, status: v.status, is_active: v.is_active, check_in_at: v.check_in_at, check_out_at: v.check_out_at }); } return ok(v); }],
  ['get', /^\/field-force\/attendance$/, () => ok(FF_ATTENDANCE)],
  ['post', /^\/field-force\/attendance\/check-in$/, ({ body, persona }) => { const rep = ffRep(persona?.user?.user_id); const a = { attendance_id: `ffa-${Date.now()}`, user_id: rep.user_id, user_name: rep.user_name, attendance_date: ffDay(0), check_in_at: new Date().toISOString(), check_out_at: null, check_in_latitude: body.latitude, check_in_longitude: body.longitude, check_in_location_name: 'Current location' }; FF_ATTENDANCE.unshift(a); return ok(a); }],
  ['post', /^\/field-force\/attendance\/check-out$/, ({ body, persona }) => { const a = FF_ATTENDANCE.find((x) => x.user_id === persona?.user?.user_id && !x.check_out_at); if (a) Object.assign(a, { check_out_at: new Date().toISOString(), check_out_latitude: body.latitude, check_out_longitude: body.longitude, check_out_location_name: 'Current location' }); return ok(a || {}); }],
  ['get', /^\/field-force\/expenses$/, () => ok(FF_EXPENSES)],
  ['get', /^\/field-force\/expenses\/assignees$/, ({ persona }) => ok({ users: persona?.persona === 'employee' ? [ffRep('u-0003')] : FF_REPS, canAssign: persona?.persona !== 'employee' })],
  ['post', /^\/field-force\/expenses$/, ({ body }) => { const e = ffExpenseFrom(body, { expense_id: `ffe-${Date.now()}`, created_at: new Date().toISOString() }); FF_EXPENSES.unshift(e); return ok(e); }],
  ['patch', /^\/field-force\/expenses\/[^/]+\/review$/, ({ body, path }) => { const e = ffFind(FF_EXPENSES, 'expense_id', path, 3); if (e) Object.assign(e, { status: body.status, review_note: body.reviewNote }); return ok(e); }],
  ['put', /^\/field-force\/expenses\/[^/]+$/, ({ body, path }) => { const e = ffFind(FF_EXPENSES, 'expense_id', path, 3); if (e) Object.assign(e, ffExpenseFrom(body, e)); return ok(e); }],
  ['delete', /^\/field-force\/expenses\/[^/]+$/, ({ path }) => { const i = FF_EXPENSES.findIndex((e) => e.expense_id === path.split('/')[3]); if (i >= 0) FF_EXPENSES.splice(i, 1); return ok({}); }],
  ['get', /^\/field-force\/customers$/, () => ok(FF_CUSTOMERS)],
  ['post', /^\/field-force\/customers$/, ({ body }) => { const c = ffCustomerFrom(body, { customer_id: `ffc-${Date.now()}`, is_active: true, created_at: new Date().toISOString() }); FF_CUSTOMERS.unshift(c); return ok(c); }],
  ['patch', /^\/field-force\/customers\/[^/]+\/status$/, ({ body, path }) => { const c = ffFind(FF_CUSTOMERS, 'customer_id', path, 3); if (c) c.is_active = Boolean(body.isActive); return ok(c); }],
  ['put', /^\/field-force\/customers\/[^/]+$/, ({ body, path }) => { const c = ffFind(FF_CUSTOMERS, 'customer_id', path, 3); if (c) Object.assign(c, ffCustomerFrom(body, c)); return ok(c); }],
  ['delete', /^\/field-force\/customers\/[^/]+$/, ({ path }) => { const i = FF_CUSTOMERS.findIndex((c) => c.customer_id === path.split('/')[3]); if (i >= 0) FF_CUSTOMERS.splice(i, 1); return ok({}); }],
];

// ── Healthcare (curated) ─────────────────────────────────────────────────────
const hcDay = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
const hcAt = (d, h, m = 0) => `${hcDay(d)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
const HC_CATEGORIES = [['Cardiology', 'Heart and vascular care'], ['Orthopaedics', 'Bones, joints and spine'], ['Ophthalmology', 'Eye care and vision'], ['Paediatrics', 'Care for infants and children'], ['General Medicine', 'Primary adult care'], ['Dermatology', 'Skin, hair and nails'], ['ENT', 'Ear, nose and throat'], ['Neurology', 'Brain and nerve care']]
  .map(([category_name, description], i) => ({ category_id: `hcc-${i + 1}`, category_code: `DEP${String(i + 1).padStart(2, '0')}`, category_name, description, assigned_department_id: i < 6 ? `hcd-${i + 1}` : null }));
const HC_DOCTORS = [
  ['Dr. Ananya Iyer', 'Cardiology', 'MBBS, MD, DM (Cardiology)', 14, 900, 'full_time', 'Female', [0]],
  ['Dr. Rajesh Menon', 'Orthopaedic Surgery', 'MBBS, MS (Ortho)', 18, 800, 'full_time', 'Male', [1]],
  ['Dr. Kavitha Rao', 'Ophthalmology', 'MBBS, MS (Ophth)', 11, 700, 'full_time', 'Female', [2]],
  ['Dr. Arjun Pillai', 'Paediatrics', 'MBBS, MD (Paed)', 9, 600, 'part_time', 'Male', [3]],
  ['Dr. Sneha Kulkarni', 'Internal Medicine', 'MBBS, MD', 7, 500, 'full_time', 'Female', [4]],
  ['Dr. Farhan Qureshi', 'Dermatology', 'MBBS, DVD', 6, 650, 'visiting', 'Male', [5]],
  ['Dr. Meena Sundaram', 'Retina Specialist', 'MBBS, MS, FICO', 12, 1000, 'visiting', 'Female', [2]],
].map(([doctor_name, specialty, qualification, experience_years, consultation_fee, employment_type, gender, deps], i) => ({
  doctor_id: `hcdr-${i + 1}`, doctor_code: `DR${String(101 + i)}`, doctor_name, specialty, qualification, experience_years, consultation_fee, employment_type, gender,
  phone: `+91 98${String(40112233 + i * 101010)}`.slice(0, 14), email: `${doctor_name.split(' ')[1].toLowerCase()}@citycare.in`, registration_number: `TNMC-${40210 + i * 37}`,
  date_of_birth: `19${78 + i}-0${(i % 9) + 1}-1${i}`, joining_date: `20${15 + (i % 8)}-0${(i % 9) + 1}-01`, certifications: ['BLS certified', i % 2 ? 'ACLS certified' : 'Fellowship – Clinical Research'],
  status: i === 5 ? 'inactive' : 'active', profile_photo: '', departmentIds: deps.map((d) => `hcd-${d + 1}`),
}));
const HC_DEPARTMENTS = HC_CATEGORIES.slice(0, 6).map((c, i) => ({
  department_id: `hcd-${i + 1}`, department_category_id: c.category_id, department_code: c.category_code, department_name: c.category_name, description: c.description,
  department_head_doctor_id: HC_DOCTORS[i]?.doctor_id || null, department_head: HC_DOCTORS[i]?.doctor_name || null,
  contact_number: `+91 44 4567 ${String(1100 + i * 11)}`, email: `${c.category_name.toLowerCase().replace(/\s+/g, '')}@citycare.in`, status: i === 5 ? 'inactive' : 'active',
}));
const hcDoctorView = (d) => ({ ...d, departments: HC_DEPARTMENTS.filter((dep) => d.departmentIds.includes(dep.department_id)).map((dep) => ({ department_id: dep.department_id, department_name: dep.department_name })) });
const HC_PATIENTS = [
  ['Lakshmi Narayanan', 62, 'Female', 'O+', 'Chennai'], ['Mohammed Irfan', 45, 'Male', 'B+', 'Chennai'], ['Priya Venkatesh', 29, 'Female', 'A+', 'Chengalpattu'], ['Rahul Krishnan', 8, 'Male', 'O-', 'Chennai'],
  ['Saroja Devi', 71, 'Female', 'AB+', 'Kanchipuram'], ['Vignesh Kumar', 36, 'Male', 'B-', 'Chennai'], ['Anjali Sharma', 24, 'Female', 'A-', 'Chennai'], ['Thomas Mathew', 54, 'Male', 'O+', 'Tiruvallur'],
  ['Fathima Begum', 41, 'Female', 'B+', 'Chennai'], ['Karthik Raja', 33, 'Male', 'A+', 'Chennai'], ['Deepa Ramesh', 47, 'Female', 'O+', 'Vellore'], ['Ganesh Murthy', 66, 'Male', 'AB-', 'Chennai'],
].map(([patient_name, age, gender, blood_group, city], i) => ({
  patient_id: `hcp-${i + 1}`, patient_code: `PT-${String(24001 + i)}`, patient_name, age, gender, blood_group, city, state: 'Tamil Nadu',
  mobile_number: `+91 9${String(8412 + i * 73).padStart(4, '0')} ${String(55120 + i * 311).slice(0, 5)}`, alternate_number: i % 3 === 0 ? `+91 9${String(7000 + i)} 11223` : '',
  email: i % 4 === 3 ? '' : `${patient_name.split(' ')[0].toLowerCase()}@mail.in`, address: `${12 + i}, ${['Anna Salai', 'Gandhi Road', 'Lake View St', 'Temple St'][i % 4]}`,
  emergency_contact: `+91 98400 ${String(60000 + i * 17)}`, registration_date: hcDay(i * 6), registration_source: i % 3 === 1 ? 'lead' : 'walk_in', patient_type: i % 2 ? 'Existing' : 'New',
  is_active: i !== 10, patient_photo: '', aadhaar_number: '',
}));
const HC_APPOINTMENTS = [
  [0, 9, 30, 0, 0, 'scheduled', 'new_patient', 'normal', true], [0, 10, 0, 2, 2, 'completed', 'returning_patient', 'normal', true], [0, 11, 15, 3, 3, 'scheduled', 'new_patient', 'normal', false],
  [0, 12, 0, 4, 1, 'scheduled', 'emergency_patient', 'emergency', true], [0, 15, 30, 5, 4, 'scheduled', 'regular_patient', 'normal', false], [-1, 9, 0, 6, 2, 'scheduled', 'new_patient', 'normal', true],
  [-1, 10, 30, 7, 0, 'scheduled', 'vip_patient', 'normal', true], [-2, 14, 0, 8, 6, 'scheduled', 'returning_patient', 'normal', false], [1, 9, 30, 9, 4, 'completed', 'new_patient', 'normal', false],
  [1, 11, 0, 1, 1, 'no_show', 'returning_patient', 'normal', true], [2, 16, 0, 11, 0, 'cancelled', 'regular_patient', 'normal', false], [3, 10, 0, 0, 2, 'completed', 'returning_patient', 'normal', true],
  [4, 12, 30, 2, 3, 'reschedule_required', 'new_patient', 'normal', false], [5, 9, 15, 10, 4, 'completed', 'regular_patient', 'normal', false],
].map(([d, h, m, pi, di, status, appointment_type, priority, wa], i) => {
  const p = HC_PATIENTS[pi]; const doc = HC_DOCTORS[di]; const dep = HC_DEPARTMENTS.find((x) => x.department_id === doc.departmentIds[0]);
  return { appointment_id: `hca-${i + 1}`, appointment_code: `APT-${String(5101 + i)}`, patient_id: p.patient_id, patient_name: p.patient_name, patient_code: p.patient_code, mobile_number: p.mobile_number,
    doctor_id: doc.doctor_id, doctor_name: doc.doctor_name, department_id: dep?.department_id, department_name: dep?.department_name, starts_at: hcAt(d, h, m), status, appointment_type, priority,
    remarks: ['Chest pain follow-up', 'Knee review', 'Blurred vision', 'Fever, 3 days', 'Routine check', 'Cataract counselling', 'Annual review'][i % 7], appointment_whatsapp_opt_in: wa,
    whatsapp_notifications: wa ? [{ type: 'confirmation', status: 'sent' }, { type: 'reminder_24h', status: d < 0 ? 'scheduled' : 'sent' }] : [], visit_type: appointment_type === 'returning_patient' ? 'follow_up' : 'new', consultation_fee: doc.consultation_fee };
});
const HC_FEEDBACK = [
  ['feedback', 0, 0, 2, 5, 'Doctor consultation', null, 'reviewed', 'Dr. Ananya explained everything clearly.'], ['complaint', 1, 1, 4, null, null, 'Long waiting time', 'in_progress', 'Waited 90 minutes past the slot.'],
  ['feedback', 2, 2, 1, 4, 'Reception service', null, 'new', 'Front desk was quick and polite.'], ['complaint', 4, 4, 0, null, null, 'Billing disputes', 'new', 'Charged twice for the lab test.'],
  ['feedback', 5, 2, 3, 3, 'Waiting time', null, 'new', 'Okay overall, waiting area was crowded.'], ['complaint', 7, 0, 6, null, null, 'Cleanliness issues', 'resolved', 'Washroom on floor 2 was not clean.'],
  ['feedback', 8, 3, 2, 5, 'Overall hospital experience', null, 'reviewed', 'Excellent care for my son.'], ['complaint', 11, 1, 8, null, null, 'Pharmacy complaints', 'closed', 'Medicine out of stock twice.'],
  ['feedback', 9, 4, 9, 2, 'Pharmacy services', null, 'new', 'Pharmacy queue was slow.'],
].map(([record_type, pi, di, d, rating, feedback_category, complaint_category, status, text], i) => {
  const p = HC_PATIENTS[pi]; const dep = HC_DEPARTMENTS[di]; const doc = HC_DOCTORS[di];
  return { record_id: `hcf-${i + 1}`, record_code: `${record_type === 'feedback' ? 'FB' : 'CP'}-${String(3101 + i)}`, record_type, patient_id: p.patient_id, patient_name: p.patient_name, patient_code: p.patient_code, mobile_number: p.mobile_number,
    department_id: dep.department_id, department_name: dep.department_name, doctor_id: doc.doctor_id, doctor_name: doc.doctor_name, record_date: hcDay(d), rating, feedback_type: 'Doctor', feedback_category, complaint_category,
    comments: record_type === 'feedback' ? text : '', complaint_description: record_type === 'complaint' ? text : '', priority: record_type === 'complaint' ? ['high', 'medium', 'critical', 'low'][i % 4] : null,
    assigned_to: record_type === 'complaint' ? 'u-0002' : '', due_date: record_type === 'complaint' ? hcDay(d - 5) : null, status, resolution_notes: status === 'resolved' ? 'Housekeeping schedule revised.' : '', is_active: i !== 7 };
});
const HC_OPHTH_FEATURES = { 'vision-refraction-tests': 'hc_ophthalmology_vision_tests', 'eye-examination': 'hc_ophthalmology_eye_examination', 'diagnostics-imaging': 'hc_ophthalmology_diagnostics_imaging', 'treatment-plan': 'hc_ophthalmology_treatment_plan', 'surgery-planning': 'hc_ophthalmology_surgery_planning', 'optical-prescription': 'hc_ophthalmology_optical_prescription' };
const HC_OPHTH_SAMPLES = {
  'vision-refraction-tests': [['Refraction – both eyes', 'completed', { eye: 'Both eyes', visualAcuity: '6/9', sphere: '-1.25', cylinder: '-0.50', axis: '90' }], ['Acuity check', 'active', { eye: 'Right (OD)', visualAcuity: '6/12', sphere: '-2.00' }], ['Near vision test', 'completed', { eye: 'Both eyes', visualAcuity: '6/6', addition: '1.50' }]],
  'eye-examination': [['Slit-lamp examination', 'completed', { eye: 'Both eyes', intraocularPressure: '16', anteriorSegment: 'Lens opacity noted', findings: 'Further evaluation required' }], ['IOP screening', 'active', { eye: 'Left (OS)', intraocularPressure: '24', findings: 'Abnormal finding noted' }]],
  'diagnostics-imaging': [['OCT – macula', 'scheduled', { testType: 'Optical coherence tomography (OCT)', eye: 'Right (OD)' }], ['Visual field', 'completed', { testType: 'Visual field test', eye: 'Both eyes', resultSummary: 'Mild arcuate defect OS' }], ['A-scan biometry', 'ordered', { testType: 'A-scan biometry', eye: 'Left (OS)' }]],
  'treatment-plan': [['Cataract', 'active', { diagnosis: 'Cataract', eye: 'Left (OS)', treatment: 'Surgery evaluation' }], ['Glaucoma', 'follow_up', { diagnosis: 'Glaucoma', eye: 'Both eyes', treatment: 'Medication management' }]],
  'surgery-planning': [['Cataract surgery (phacoemulsification)', 'estimate_prepared', { procedure: 'Cataract surgery (phacoemulsification)', eye: 'Left (OS)', estimatedAmount: '42000', patientDecision: 'Pending' }], ['YAG laser capsulotomy', 'booked', { procedure: 'YAG laser capsulotomy', eye: 'Right (OD)', estimatedAmount: '8500', patientDecision: 'Proceed' }], ['Intravitreal injection', 'counselling', { procedure: 'Intravitreal injection', eye: 'Right (OD)', estimatedAmount: '18000' }]],
  'optical-prescription': [['Progressive', 'in_production', { prescriptionType: 'Progressive', orderNumber: 'OPT-7781', opticalStore: 'CityCare Optics', lensType: 'Progressive' }], ['Distance', 'ready', { prescriptionType: 'Distance', orderNumber: 'OPT-7790', lensType: 'Anti-reflective coating' }], ['Computer use', 'collected', { prescriptionType: 'Computer use', orderNumber: 'OPT-7702', lensType: 'Computer lens' }]],
};
const HC_OPHTH = Object.fromEntries(Object.entries(HC_OPHTH_SAMPLES).map(([feature, rows]) => [feature, rows.map(([title, status, details], i) => {
  const p = HC_PATIENTS[(i * 3 + feature.length) % HC_PATIENTS.length]; const doc = HC_DOCTORS[i % 2 ? 6 : 2];
  return { record_id: `hco-${feature}-${i + 1}`, feature_code: HC_OPHTH_FEATURES[feature], title, status, details, is_active: true, record_date: hcDay(i * 4 + 1), patient_id: p.patient_id, patient_name: p.patient_name, patient_code: p.patient_code, doctor_id: doc.doctor_id, doctor_name: doc.doctor_name, whatsapp_consent_confirmed: false };
})]));
const hcDoctorProfile = (id) => {
  const doc = HC_DOCTORS.find((d) => d.doctor_id === id) || HC_DOCTORS[0];
  const appts = HC_APPOINTMENTS.filter((a) => a.doctor_id === doc.doctor_id);
  const done = appts.filter((a) => a.status === 'completed');
  return { doctor: { ...hcDoctorView(doc), linked_user_name: doc.doctor_id === 'hcdr-1' ? 'Ananya Iyer' : null, linked_user_email: 'ananya@citycare.in', linked_user_role: 'Doctor', linked_user_status: 'active' },
    performance: { total_consultations: appts.length, completed_appointments: done.length, new_patients: appts.filter((a) => a.visit_type === 'new').length, follow_up_patients: appts.filter((a) => a.visit_type === 'follow_up').length, revenue: done.length * doc.consultation_fee },
    roster: [1, 2, 3, 4, 5, 6].map((day) => ({ roster_id: `${doc.doctor_id}-r${day}`, day_of_week: day, is_working_day: day !== 6 || doc.employment_type === 'full_time', start_time: day === 3 ? '14:00' : '09:00', end_time: day === 3 ? '18:00' : '13:00', slot_duration: 30, daily_capacity: 16, emergency_available: day === 2 })),
    appointments: appts };
};
const hcAnalytics = (id) => {
  const appts = HC_APPOINTMENTS.filter((a) => a.doctor_id === id);
  const days = [...new Set(appts.map((a) => a.starts_at.slice(0, 10)))].sort().reverse();
  const sum = (rows) => ({ total_appointments: rows.length, completed_appointments: rows.filter((a) => a.status === 'completed').length, follow_up_appointments: rows.filter((a) => a.visit_type === 'follow_up').length, no_show_appointments: rows.filter((a) => a.status === 'no_show').length, revenue: rows.filter((a) => a.status === 'completed').reduce((s, a) => s + a.consultation_fee, 0) });
  return { summary: sum(appts), daily: days.map((day) => { const r = appts.filter((a) => a.starts_at.startsWith(day)); const s = sum(r); return { appointment_date: day, visits: s.total_appointments, completed: s.completed_appointments, follow_ups: s.follow_up_appointments, no_shows: s.no_show_appointments, revenue: s.revenue }; }), appointments: appts, hasMore: false };
};
const HC_AVAILABILITY = [
  { availability_id: 'hcav-1', doctor_id: 'hcdr-2', doctor_name: 'Dr. Rajesh Menon', doctor_code: 'DR102', availability_type: 'unavailable', starts_at: hcAt(-3, 9), ends_at: hcAt(-5, 13), capacity: null, reason: 'Conference – Bengaluru' },
  { availability_id: 'hcav-2', doctor_id: 'hcdr-1', doctor_name: 'Dr. Ananya Iyer', doctor_code: 'DR101', availability_type: 'emergency', starts_at: hcAt(-1, 18), ends_at: hcAt(-1, 22), capacity: 6, reason: 'Cardiac emergency cover' },
  { availability_id: 'hcav-3', doctor_id: 'hcdr-3', doctor_name: 'Dr. Kavitha Rao', doctor_code: 'DR103', availability_type: 'temporary', starts_at: hcAt(-7, 14), ends_at: hcAt(-7, 17), capacity: 10, reason: 'Saturday cataract camp' },
];
const hcPerf = () => {
  const done = HC_APPOINTMENTS.filter((a) => a.status === 'completed');
  return { summary: { total_consultations: HC_APPOINTMENTS.length, completed_appointments: done.length, new_patients: HC_APPOINTMENTS.filter((a) => a.visit_type === 'new').length, follow_up_patients: HC_APPOINTMENTS.filter((a) => a.visit_type === 'follow_up').length, cancelled_appointments: HC_APPOINTMENTS.filter((a) => a.status === 'cancelled').length, no_show_appointments: HC_APPOINTMENTS.filter((a) => a.status === 'no_show').length, revenue: done.reduce((s, a) => s + a.consultation_fee, 0) },
    departments: HC_DEPARTMENTS.map((dep) => { const r = HC_APPOINTMENTS.filter((a) => a.department_id === dep.department_id); const c = r.filter((a) => a.status === 'completed'); return { department_name: dep.department_name, consultations: r.length, completed: c.length, revenue: c.reduce((s, a) => s + a.consultation_fee, 0) }; }).filter((x) => x.consultations) };
};
const hcReport = (type) => {
  if (type === 'appointments') return HC_APPOINTMENTS.map((a) => ({ Appointment: a.appointment_code, Doctor: a.doctor_name, Patient: a.patient_name, 'Date & time': a.starts_at.replace('T', ' ').slice(0, 16), Status: a.status }));
  if (type === 'availability' || type === 'leave') return HC_AVAILABILITY.map((a) => ({ Doctor: a.doctor_name, Type: a.availability_type, From: a.starts_at.slice(0, 16).replace('T', ' '), To: a.ends_at.slice(0, 16).replace('T', ' '), Reason: a.reason }));
  if (type === 'performance') return hcPerf().departments.map((d) => ({ Department: d.department_name, Appointments: d.consultations, Completed: d.completed, Revenue: d.revenue }));
  return HC_DOCTORS.map((d) => ({ 'Doctor ID': d.doctor_code, Doctor: d.doctor_name, Specialization: d.specialty, Experience: `${d.experience_years} yrs`, Fee: d.consultation_fee, Status: d.status }));
};
const hcPatientTimeline = (id) => {
  const p = HC_PATIENTS.find((x) => x.patient_id === id) || HC_PATIENTS[0];
  const appts = HC_APPOINTMENTS.filter((a) => a.patient_id === p.patient_id).map((a) => ({ eventId: a.appointment_id, specialtyKey: 'appointments', title: `${a.department_name} consultation`, summary: `${a.doctor_name} · ${a.remarks}`, occurredAt: a.starts_at, eventType: 'appointment', status: a.status === 'completed' ? 'completed' : a.status, metadata: { details: { appointmentCode: a.appointment_code, priority: a.priority } } }));
  const eye = Object.values(HC_OPHTH).flat().filter((r) => r.patient_id === p.patient_id).map((r) => ({ eventId: r.record_id, specialtyKey: 'ophthalmology', title: r.title, summary: Object.entries(r.details).slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(' · '), occurredAt: r.record_date, eventType: 'clinical_record', status: r.status, metadata: { details: r.details } }));
  return { patient: p, timeline: [...appts, ...eye].sort((a, b) => String(b.occurredAt).localeCompare(String(a.occurredAt))) };
};
const hcPatientFrom = (b, base = {}) => ({ ...base, patient_name: b.patientName, registration_source: b.registrationSource, linked_record_type: b.linkedRecordType, linked_record_id: b.linkedRecordId, age: b.age, gender: b.gender, mobile_number: b.mobileNumber, alternate_number: b.alternateNumber, email: b.email, blood_group: b.bloodGroup, address: b.address, city: b.city, state: b.state, emergency_contact: b.emergencyContact, registration_date: b.registrationDate, aadhaar_number: b.aadhaarNumber, patient_photo: b.patientPhoto });
const hcApptFrom = (b, base = {}) => { const p = HC_PATIENTS.find((x) => x.patient_id === b.patientId) || HC_PATIENTS[0]; const doc = HC_DOCTORS.find((x) => x.doctor_id === b.doctorId) || HC_DOCTORS[0]; const dep = HC_DEPARTMENTS.find((x) => x.department_id === b.departmentId); return { ...base, patient_id: p.patient_id, patient_name: p.patient_name, patient_code: p.patient_code, mobile_number: p.mobile_number, doctor_id: doc.doctor_id, doctor_name: doc.doctor_name, department_id: dep?.department_id, department_name: dep?.department_name, starts_at: b.startsAt, appointment_type: b.appointmentType, priority: b.priority, status: b.status, remarks: b.remarks, appointment_whatsapp_opt_in: Boolean(b.whatsappConsentConfirmed), visit_type: b.appointmentType === 'returning_patient' ? 'follow_up' : 'new', consultation_fee: doc.consultation_fee }; };
const hcFeedbackFrom = (b, base = {}) => { const p = HC_PATIENTS.find((x) => x.patient_id === b.patientId) || HC_PATIENTS[0]; const dep = HC_DEPARTMENTS.find((x) => x.department_id === b.departmentId); const doc = HC_DOCTORS.find((x) => x.doctor_id === b.doctorId); return { ...base, record_type: b.recordType, patient_id: p.patient_id, patient_name: p.patient_name, patient_code: p.patient_code, mobile_number: p.mobile_number, department_id: dep?.department_id || '', department_name: dep?.department_name || '', doctor_id: doc?.doctor_id || '', doctor_name: doc?.doctor_name || '', record_date: b.recordDate, rating: b.rating, feedback_type: b.feedbackType, feedback_category: b.recordType === 'feedback' ? b.feedbackCategory : null, complaint_category: b.recordType === 'complaint' ? b.complaintCategory : null, comments: b.comments, complaint_description: b.complaintDescription, priority: b.recordType === 'complaint' ? b.priority : null, assigned_to: b.assignedTo, due_date: b.dueDate, status: b.status, resolution_notes: b.resolutionNotes }; };
const hcDoctorFrom = (b, base = {}) => ({ ...base, doctor_name: b.doctorName, specialty: b.specialty, phone: b.phone, email: b.email, gender: b.gender, date_of_birth: b.dateOfBirth, qualification: b.qualification, certifications: b.certifications || [], departmentIds: b.departmentIds || [], experience_years: b.experienceYears, registration_number: b.registrationNumber, consultation_fee: b.consultationFee, employment_type: b.employmentType, joining_date: b.joiningDate, profile_photo: b.profilePhoto, status: b.status });
const hcSeg = (path, i) => path.split('/')[i];
const HC = '\\/industry\\/healthcare';
const hcRe = (s) => new RegExp(`^${HC}${s}$`);
const HC_ROUTES = [
  ['get', hcRe('\\/patients'), () => ok(HC_PATIENTS)],
  ['get', hcRe('\\/patient-people'), () => ok([...seedLeadsForHc()])],
  ['get', hcRe('\\/patients\\/[^/]+\\/timeline'), ({ path }) => ok(hcPatientTimeline(hcSeg(path, 4)))],
  ['patch', hcRe('\\/patients\\/[^/]+\\/status'), ({ path, body }) => { const p = HC_PATIENTS.find((x) => x.patient_id === hcSeg(path, 4)); if (p) p.is_active = Boolean(body.isActive); return ok(p); }],
  ['post', hcRe('\\/patients'), ({ body }) => { const p = hcPatientFrom(body, { patient_id: `hcp-${Date.now()}`, patient_code: `PT-${24001 + HC_PATIENTS.length}`, is_active: true, patient_type: 'New' }); HC_PATIENTS.unshift(p); return ok(p); }],
  ['put', hcRe('\\/patients\\/[^/]+'), ({ path, body }) => { const p = HC_PATIENTS.find((x) => x.patient_id === hcSeg(path, 4)); if (p) Object.assign(p, hcPatientFrom(body, p)); return ok(p); }],
  ['get', hcRe('\\/appointments\\/options'), () => ok({ patients: HC_PATIENTS.filter((p) => p.is_active), departments: HC_DEPARTMENTS.filter((d) => d.status === 'active'), doctors: HC_DOCTORS.filter((d) => d.status === 'active').map(hcDoctorView) })],
  ['get', hcRe('\\/appointments\\/slots'), () => ok(['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'].map((time, i) => ({ time, emergencyOnly: i === 7 })))],
  ['get', hcRe('\\/appointments\\/whatsapp-reminder-config'), () => ok({ confirmation: null, reminder: null })],
  ['put', hcRe('\\/appointments\\/whatsapp-reminder-config'), () => ok({ appointmentsRescheduled: 0 })],
  ['get', hcRe('\\/appointments'), () => ok(HC_APPOINTMENTS)],
  ['patch', hcRe('\\/appointments\\/[^/]+\\/status'), ({ path, body }) => { const a = HC_APPOINTMENTS.find((x) => x.appointment_id === hcSeg(path, 4)); if (a) a.status = body.status; return ok(a); }],
  ['post', hcRe('\\/appointments'), ({ body }) => { const a = hcApptFrom(body, { appointment_id: `hca-${Date.now()}`, appointment_code: `APT-${5101 + HC_APPOINTMENTS.length}`, whatsapp_notifications: [] }); HC_APPOINTMENTS.unshift(a); return ok({ ...a, whatsappNotificationsQueued: a.appointment_whatsapp_opt_in ? 2 : 0 }); }],
  ['put', hcRe('\\/appointments\\/[^/]+'), ({ path, body }) => { const a = HC_APPOINTMENTS.find((x) => x.appointment_id === hcSeg(path, 4)); if (a) Object.assign(a, hcApptFrom(body, a)); return ok(a); }],
  ['delete', hcRe('\\/appointments\\/[^/]+'), ({ path }) => { const i = HC_APPOINTMENTS.findIndex((x) => x.appointment_id === hcSeg(path, 4)); if (i >= 0) HC_APPOINTMENTS.splice(i, 1); return ok({}); }],
  ['get', hcRe('\\/departments\\/doctors'), () => ok(HC_DOCTORS)],
  ['get', hcRe('\\/departments\\/categories'), () => ok(HC_CATEGORIES)],
  ['get', hcRe('\\/departments'), () => ok(HC_DEPARTMENTS)],
  ['patch', hcRe('\\/departments\\/[^/]+\\/status'), ({ path, body }) => { const d = HC_DEPARTMENTS.find((x) => x.department_id === hcSeg(path, 4)); if (d) d.status = body.status; return ok(d); }],
  ['post', hcRe('\\/departments'), ({ body }) => { const c = HC_CATEGORIES.find((x) => x.category_id === body.departmentCategoryId); const head = HC_DOCTORS.find((x) => x.doctor_id === body.departmentHeadDoctorId); const d = { department_id: `hcd-${Date.now()}`, department_category_id: body.departmentCategoryId, department_code: c?.category_code || 'DEP', department_name: body.departmentName, description: body.description, department_head_doctor_id: body.departmentHeadDoctorId, department_head: head?.doctor_name || null, contact_number: body.contactNumber, email: body.email, status: body.status }; HC_DEPARTMENTS.push(d); if (c) c.assigned_department_id = d.department_id; return ok(d); }],
  ['put', hcRe('\\/departments\\/[^/]+'), ({ path, body }) => { const d = HC_DEPARTMENTS.find((x) => x.department_id === hcSeg(path, 4)); const head = HC_DOCTORS.find((x) => x.doctor_id === body.departmentHeadDoctorId); if (d) Object.assign(d, { department_name: body.departmentName, description: body.description, department_head_doctor_id: body.departmentHeadDoctorId, department_head: head?.doctor_name || null, contact_number: body.contactNumber, email: body.email, status: body.status }); return ok(d); }],
  ['get', hcRe('\\/doctors\\/departments'), () => ok(HC_DEPARTMENTS)],
  ['get', hcRe('\\/doctors\\/appointment-options'), () => ok({ patients: HC_PATIENTS, departments: HC_DEPARTMENTS })],
  ['get', hcRe('\\/doctors\\/availability'), () => ok(HC_AVAILABILITY)],
  ['post', hcRe('\\/doctors\\/availability'), ({ body }) => { const doc = HC_DOCTORS.find((x) => x.doctor_id === body.doctorId) || HC_DOCTORS[0]; const a = { availability_id: `hcav-${Date.now()}`, doctor_id: doc.doctor_id, doctor_name: doc.doctor_name, doctor_code: doc.doctor_code, availability_type: body.availabilityType, starts_at: `${body.startDate}T${body.startTime}:00`, ends_at: `${body.endDate}T${body.endTime}:00`, capacity: body.capacity, reason: body.reason }; HC_AVAILABILITY.unshift(a); return ok(a); }],
  ['delete', hcRe('\\/doctors\\/availability\\/[^/]+'), ({ path }) => { const i = HC_AVAILABILITY.findIndex((x) => x.availability_id === hcSeg(path, 5)); if (i >= 0) HC_AVAILABILITY.splice(i, 1); return ok({}); }],
  ['get', hcRe('\\/doctors\\/performance'), () => ok(hcPerf())],
  ['get', hcRe('\\/doctors\\/reports'), ({ params }) => ok({ rows: hcReport(params?.type) })],
  ['post', hcRe('\\/doctors\\/appointments'), () => ok({})],
  ['get', hcRe('\\/doctors\\/[^/]+\\/profile'), ({ path }) => ok(hcDoctorProfile(hcSeg(path, 4)))],
  ['get', hcRe('\\/doctors\\/[^/]+\\/roster'), ({ path }) => ok(hcDoctorProfile(hcSeg(path, 4)).roster)],
  ['put', hcRe('\\/doctors\\/[^/]+\\/roster'), () => ok({})],
  ['get', hcRe('\\/doctors\\/[^/]+\\/appointment-analytics'), ({ path }) => ok(hcAnalytics(hcSeg(path, 4)))],
  ['get', hcRe('\\/doctors\\/[^/]+\\/account-options'), () => ok([{ id: 'u-0105', name: 'Divya Raman', email: 'divya@brightpath.in', mobile: '+91 98400 55555', status: 'active' }])],
  ['put', hcRe('\\/doctors\\/[^/]+\\/account'), () => ok({})],
  ['patch', hcRe('\\/doctors\\/[^/]+\\/status'), ({ path, body }) => { const d = HC_DOCTORS.find((x) => x.doctor_id === hcSeg(path, 4)); if (d) d.status = body.status; return ok(d); }],
  ['get', hcRe('\\/doctors'), () => ok(HC_DOCTORS.map(hcDoctorView))],
  ['post', hcRe('\\/doctors'), ({ body }) => { const d = hcDoctorFrom(body, { doctor_id: `hcdr-${Date.now()}`, doctor_code: `DR${101 + HC_DOCTORS.length}` }); HC_DOCTORS.push(d); return ok(hcDoctorView(d)); }],
  ['put', hcRe('\\/doctors\\/[^/]+'), ({ path, body }) => { const d = HC_DOCTORS.find((x) => x.doctor_id === hcSeg(path, 4)); if (d) Object.assign(d, hcDoctorFrom(body, d)); return ok(d && hcDoctorView(d)); }],
  ['get', hcRe('\\/feedback-complaints\\/options'), () => ok({ patients: HC_PATIENTS, departments: HC_DEPARTMENTS, doctors: HC_DOCTORS, users: FF_REPS })],
  ['get', hcRe('\\/feedback-complaints'), () => ok(HC_FEEDBACK)],
  ['patch', hcRe('\\/feedback-complaints\\/[^/]+\\/status'), ({ path, body }) => { const r = HC_FEEDBACK.find((x) => x.record_id === hcSeg(path, 4)); if (r) r.is_active = Boolean(body.isActive); return ok(r); }],
  ['post', hcRe('\\/feedback-complaints'), ({ body }) => { const r = hcFeedbackFrom(body, { record_id: `hcf-${Date.now()}`, record_code: `${body.recordType === 'feedback' ? 'FB' : 'CP'}-${3101 + HC_FEEDBACK.length}`, is_active: true }); HC_FEEDBACK.unshift(r); return ok(r); }],
  ['put', hcRe('\\/feedback-complaints\\/[^/]+'), ({ path, body }) => { const r = HC_FEEDBACK.find((x) => x.record_id === hcSeg(path, 4)); if (r) Object.assign(r, hcFeedbackFrom(body, r)); return ok(r); }],
  ['get', hcRe('\\/ophthalmology\\/reports'), () => ok({ rows: Object.values(HC_OPHTH).flat(), doctors: HC_DOCTORS.filter((d) => d.departmentIds.includes('hcd-3')), truncated: false })],
  ['get', hcRe('\\/ophthalmology\\/[^/]+\\/options'), () => ok({ patients: HC_PATIENTS, doctors: HC_DOCTORS })],
  ['get', hcRe('\\/ophthalmology\\/[^/]+\\/(review-reminder-config|ready-alert-config)'), () => ok(null)],
  ['put', hcRe('\\/ophthalmology\\/[^/]+\\/(review-reminder-config|ready-alert-config)'), ({ body }) => ok({ template_name: body.templateName, template_language: body.language, variable_mapping: body.variableMapping, reminder_hours: body.reminderHours || [] })],
  ['get', hcRe('\\/ophthalmology\\/[^/]+'), ({ path }) => ok(HC_OPHTH[hcSeg(path, 4)] || [])],
  ['patch', hcRe('\\/ophthalmology\\/[^/]+\\/[^/]+\\/active'), ({ path, body }) => { const r = (HC_OPHTH[hcSeg(path, 4)] || []).find((x) => x.record_id === hcSeg(path, 5)); if (r) r.is_active = Boolean(body.isActive); return ok(r); }],
  ['post', hcRe('\\/ophthalmology\\/[^/]+'), ({ path, body }) => { const feature = hcSeg(path, 4); const p = HC_PATIENTS.find((x) => x.patient_id === body.patientId) || HC_PATIENTS[0]; const doc = HC_DOCTORS.find((x) => x.doctor_id === body.doctorId); const r = { record_id: `hco-${Date.now()}`, feature_code: HC_OPHTH_FEATURES[feature], title: body.title, status: body.status, details: body.details || {}, is_active: true, record_date: body.recordDate, patient_id: p.patient_id, patient_name: p.patient_name, patient_code: p.patient_code, doctor_id: doc?.doctor_id || null, doctor_name: doc?.doctor_name || null, whatsapp_consent_confirmed: Boolean(body.whatsappConsentConfirmed) }; (HC_OPHTH[feature] ||= []).unshift(r); return ok(r); }],
  ['put', hcRe('\\/ophthalmology\\/[^/]+\\/[^/]+'), ({ path, body }) => { const r = (HC_OPHTH[hcSeg(path, 4)] || []).find((x) => x.record_id === hcSeg(path, 5)); const doc = HC_DOCTORS.find((x) => x.doctor_id === body.doctorId); if (r) Object.assign(r, { title: body.title, status: body.status, details: body.details || {}, record_date: body.recordDate, doctor_id: doc?.doctor_id || null, doctor_name: doc?.doctor_name || null }); return ok(r); }],
];
function seedLeadsForHc() { return HC_PATIENTS.slice(0, 6).map((p, i) => ({ id: `hcl-${i + 1}`, type: i % 2 ? 'lead' : 'contact', name: ['Suresh Babu', 'Nandini R', 'Imran Khan', 'Revathi S', 'Joel Thomas', 'Kalpana M'][i], email: `person${i + 1}@mail.in`, phone: `+91 98765 4${String(1000 + i)}` })); }

const crmTasks = (() => {
  const users = seed.tenantUsers;
  const plan = [
    // [category, lead index, assignee idx, creator idx, startOffset, dueOffset, priority, status, response, extra]
    [0, 0, 2, 0, -3, -1, 'high', 'open', 'accepted', { overdue_update: 'Customer asked to call after the board meeting.' }],
    [1, 1, 3, 1, -2, 0, 'high', 'in_progress', 'accepted'],
    [2, 2, 0, 1, 0, 1, 'medium', 'open', 'pending'],
    [3, 3, 4, 0, -5, -2, 'medium', 'open', 'accepted'],
    [4, 4, 2, 1, -1, 2, 'low', 'in_progress', 'accepted'],
    [5, 5, 5, 0, 1, 4, 'medium', 'open', 'pending'],
    [6, 6, 3, 1, -6, -4, 'low', 'completed', 'accepted'],
    [0, 7, 0, 2, -1, 0, 'medium', 'open', 'accepted'],
    [1, 8, 6, 0, 2, 6, 'low', 'open', 'pending'],
    [2, 9, 4, 1, -4, -3, 'high', 'completed', 'accepted'],
    [3, 10, 5, 0, 0, 3, 'medium', 'in_progress', 'accepted'],
    [4, 11, 2, 1, -8, -6, 'medium', 'open', 'declined', { response_reason: 'Lead is handled by the enterprise team.' }],
    [5, 12, 0, 1, 3, 9, 'low', 'open', 'pending'],
    [6, 13, 3, 0, -2, 1, 'high', 'open', 'accepted'],
    [0, 14, 6, 2, -10, -7, 'low', 'completed', 'accepted'],
  ];
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return plan.map(([c, li, a, by, s, due, priority, status, response, extra = {}], i) => {
    const lead = seed.leads[li % seed.leads.length]; const assignee = users[a]; const creator = users[by];
    const created = day(Math.min(s, 0)); created.setHours(9 + (i % 7), (i * 13) % 60);
    if (i % 4 === 1) created.setTime(Date.now() - 3600000 * (i + 1));
    const dueAt = day(due); dueAt.setHours(23, 59, 59);
    return {
      id: `task-${i + 1}`, task_id: `task-${i + 1}`, task_category_id: TASK_CATEGORIES[c].id,
      title: `${TASK_CATEGORIES[c].name} · ${lead.name}`,
      description: [`Confirm budget and decision timeline with ${lead.name}.`, `Share the revised quote and payment terms.`, `Walk through the reporting dashboard and integrations.`, `Collect KYC and signed order form.`, `Review the redlined contract with legal.`][i % 5],
      assigned_to: assignee.id, assigned_to_name: assignee.name, created_by: creator.id, created_by_name: creator.name,
      start_date: ymd(day(s)), due_at: dueAt.toISOString(), priority, status, response_status: response,
      is_active: i % 9 !== 8, created_at: created.toISOString(), lead_id: lead.id, lead_name: lead.name, ...extra,
    };
  });
})();
collections.set('/crm/tasks', crmTasks);
// Tenant roles + users for User Management (hierarchy levels, reporting lines, status).
const TENANT_ROLES = [
  ['role-admin', 'Client Admin', 1, { is_system: true, is_client_admin: true }],
  ['role-sm', 'Sales Manager', 2, { is_system: true }],
  ['role-tl', 'Team Lead', 3],
  ['role-se', 'Sales Executive', 4, { is_system: true }],
  ['role-fe', 'Field Executive', 4],
  ['role-sa', 'Support Agent', 4],
  ['role-rm', 'Regional Manager', null],
  ['role-acc', 'Accounts Executive', null],
].map(([id, name, hierarchy_level, extra = {}]) => ({ id, role_id: id, name, role_name: name, hierarchy_level, is_system: false, is_client_admin: false, ...extra }));
const ROLE_BY_USER = ['role-admin', 'role-sm', 'role-sm', 'role-tl', 'role-tl', 'role-se', 'role-se', 'role-se', 'role-se', 'role-fe', 'role-sa', 'role-se'];
const tenantDirectory = seed.tenantUsers.map((u, i) => {
  const role = TENANT_ROLES.find((r) => r.id === ROLE_BY_USER[i]) || TENANT_ROLES[3];
  return { ...u, id: u.id, name: u.name, email: u.email, mobile: `+91 98${String(41000000 + i * 739153).slice(0, 8)}`, role_id: role.id, role_name: role.name, hierarchy_level: role.hierarchy_level, status: i % 5 === 4 ? 'suspended' : 'active', is_client_admin: i === 0, reports_to_user_id: null, reports_to_name: null };
});
tenantDirectory.forEach((u, i) => {
  if (i === 0) return;
  const boss = u.hierarchy_level === 2 ? tenantDirectory[0] : u.hierarchy_level === 3 ? tenantDirectory[1 + (i % 2)] : tenantDirectory[3 + (i % 2)];
  u.reports_to_user_id = boss.id; u.reports_to_name = boss.name;
});
const applyRole = (u, roleId) => { const role = TENANT_ROLES.find((r) => r.id === roleId); if (role) Object.assign(u, { role_id: role.id, role_name: role.name, hierarchy_level: role.hierarchy_level }); };
// Lead journey: one lead record plus a mixed activity stream over the last ~3 weeks.
function leadTimeline(id) {
  const lead = seed.leads.find((l) => l.id === id || l.lead_id === id || l.id === `lead-${id}`) || seed.leads[0];
  const idx = seed.leads.indexOf(lead);
  const users = seed.tenantUsers; const agent = users[2 + (idx % 4)];
  const at = (hoursAgo) => new Date(Date.now() - hoursAgo * 3600000).toISOString();
  const plan = [
    ['call', 'outbound', 'completed', `Discussed rollout for ${lead.company_name}. Wants pricing for 40 seats.`, 2],
    ['note', 'Pricing preference', null, 'Prefers annual billing; finance signs off under 12 lakh.', 3],
    ['follow_up', 'Send revised quote', 'scheduled', 'Share the 3-year option with implementation support.', 5],
    ['email', 'Proposal v3 · BrightPath CRM', 'sent', 'Attached the revised proposal and the data-processing addendum.', 22],
    ['meeting', 'Product demo', 'completed', 'Demo recording and slides: https://zoom.us/j/84512093321', 27],
    ['task', 'Collect documents', 'open', 'KYC and signed order form pending.', 30],
    ['call', 'inbound', 'missed', null, 49],
    ['message', 'WhatsApp', 'delivered', 'Hi! Sharing the demo link for tomorrow at 11am.', 52],
    ['document', 'Quotation QT-2041.pdf', null, 'Generated from the quotation template.', 75],
    ['activity', 'Status changed to QUALIFIED', null, 'Moved from CONTACTED after discovery call.', 98],
    ['call', 'outbound', 'completed', 'Discovery call: 3 branches, 25 sales reps, uses spreadsheets today.', 100],
    ['note', 'Decision maker', null, 'COO owns the decision; IT only reviews security.', 120],
    ['email', 'Welcome to BrightPath', 'opened', 'Intro email with case studies.', 170],
    ['activity', `Assigned to ${agent.name}`, null, 'Round-robin assignment.', 220],
    ['activity', 'Lead created', null, `Captured from ${lead.source_name || lead.source}.`, 222],
  ];
  const events = plan.map(([type, title, status, description, h], i) => ({
    id: `${lead.id}-ev-${i + 1}`, event_type: type, title, status, description, occurred_at: at(h),
    actor_name: type === 'activity' && i > 12 ? 'System' : (i % 3 ? agent.name : users[1].name),
  }));
  return {
    lead: {
      ...lead, lead_id: lead.id, assigned_to_name: lead.owner_name || agent.name, interest: ['CRM + Calling', 'WhatsApp campaigns', 'Field force', 'Helpdesk'][idx % 4],
      location: lead.city, custom_fields: { ...(lead.custom_fields || {}), city: lead.city, company_size: `${20 + idx * 5} employees`, preferred_channel: ['Phone', 'Email', 'WhatsApp'][idx % 3] },
    },
    events,
  };
}

const LEAD_TYPE_NAMES = { 'lt-1': 'Hot', 'lt-2': 'Warm', 'lt-3': 'Cold' };
// Notes: linked to leads and contacts, with authors and a spread of dates.
const NOTE_CONTACTS = seed.leads.slice(14, 22).map((l, i) => ({ id: `contact-${i + 1}`, contact_id: `contact-${i + 1}`, name: l.name, email: l.email, phone: l.phone, lead_type_id: l.lead_type_id }));
const crmNotes = (() => {
  const bodies = [
    'Asked for a 3-year pricing option with annual billing. Finance approves anything under 12 lakh without board sign-off.',
    'Demo went well. They want the WhatsApp inbox and auto-dialer in phase one; reporting can wait.',
    'Decision maker is the COO, not IT. Schedule the next call with her directly.',
    'Competitor quoted 18% lower but without implementation support. Highlight onboarding and SLA.',
    'Sent revised proposal v3. Waiting on legal to review the data-processing addendum.',
    'Prefers calls after 4pm. Do not email on weekends.',
    'Wants 40 seats now and 120 by Q3 once the new branch opens.',
    'Raised a concern about call recording consent; shared our compliance note.',
    'Referral from Ananya Gupta. Mention the education module case study.',
    'Requested GST invoice format and vendor registration documents.',
    'Trial extended by 7 days. Usage is strong on leads and tasks, weak on mail.',
    'Budget frozen until the new financial year. Follow up first week of April.',
    'Interested in field-force GPS tracking for 25 sales reps.',
    'Signed the order form. Hand over to onboarding team.',
  ];
  const users = seed.tenantUsers;
  return bodies.map((body, i) => {
    const isLead = i % 3 !== 2;
    const rec = isLead ? seed.leads[(i * 2) % seed.leads.length] : NOTE_CONTACTS[i % NOTE_CONTACTS.length];
    const lt = LEAD_TYPE_NAMES[(rec.lead_type_id || 'lt-1')] || 'Hot';
    const author = users[i % 5];
    const created = new Date(Date.now() - (i < 3 ? i * 2 : i * 19) * 3600000);
    return {
      id: `note-${i + 1}`, note_id: `note-${i + 1}`, body, entity_type: isLead ? 'lead' : 'contact', entity_id: rec.id,
      linked_record_name: rec.name, linked_record_type: isLead ? 'Lead' : 'Contact', linked_to_name: lt,
      author_id: author.id, author_name: author.name, is_active: i % 6 !== 5, created_at: created.toISOString(),
    };
  });
})();

const ROUTES = [
  ['post', /^\/auth\/(platform\/)?login$/, ({ body }) => login(body)],
  ['post', /^\/auth\/refresh$/, ({ body }) => ok({ accessToken: body.refreshToken, refreshToken: body.refreshToken })],
  ['post', /^\/auth\/(logout|change-password)$/, () => ok({})],
  ['get', /^\/panel\/me$/, ({ persona }) => (persona ? panelMe(persona) : err(401, 'AUTH_REQUIRED', 'Not signed in'))],
  ['get', /^\/panel\/permissions$/, () => ok({ permissions: ['*'] })],
  ['get', /^\/dashboard$/, ({ persona }) => dashboard(persona)],
  // Tasks
  ['get', /^\/crm\/tasks\/assignees$/, () => ok(seed.tenantUsers.map((u, i) => ({ ...u, is_client_admin: i === 0 })))],
  ['get', /^\/crm\/master-data\/task-categories$/, () => ok(TASK_CATEGORIES)],
  ['post', /^\/crm\/master-data\/task-categories$/, ({ body }) => { const id = `tc-${Date.now()}`; const c = { id, task_category_id: id, name: body.name, description: body.description, is_active: body.isActive !== false }; TASK_CATEGORIES.push(c); return ok(c); }],
  ['patch', /^\/crm\/master-data\/task-categories\/([^/]+)$/, ({ path, body }) => { const id = path.split('/').pop(); const c = TASK_CATEGORIES.find((x) => x.id === id); if (c) Object.assign(c, { name: body.name ?? c.name, description: body.description ?? c.description, is_active: body.isActive ?? c.is_active }); return ok(c); }],
  ['delete', /^\/crm\/master-data\/task-categories\/([^/]+)$/, ({ path }) => { const id = path.split('/').pop(); const i = TASK_CATEGORIES.findIndex((x) => x.id === id); if (i >= 0) TASK_CATEGORIES.splice(i, 1); return ok({}); }],
  ['get', /^\/tenant\/integrations\/whatsapp\/templates\/manage$/, () => ok(WA_TEMPLATES)],
  ['post', /^\/tenant\/integrations\/whatsapp\/templates\/manage$/, ({ body }) => { const t = { id: `wa-${Date.now()}`, name: body.name, language: body.language, category: body.category, status: 'PENDING', components: [{ type: 'BODY', text: body.body }] }; WA_TEMPLATES.unshift(t); return ok(t); }],
  ['patch', /^\/tenant\/integrations\/whatsapp\/templates\/manage\/([^/]+)$/, ({ path, body }) => { const id = decodeURIComponent(path.split('/').pop()); const t = WA_TEMPLATES.find((x) => x.id === id); if (t) { t.components = [{ type: 'BODY', text: body.body }]; t.status = 'PENDING'; } return ok(t); }],
  ['delete', /^\/tenant\/integrations\/whatsapp\/templates\/manage\/([^/]+)$/, ({ path }) => { const n = decodeURIComponent(path.split('/').pop()); const i = WA_TEMPLATES.findIndex((x) => x.name === n); if (i >= 0) WA_TEMPLATES.splice(i, 1); return ok({}); }],
  ['get', /^\/tenant\/integrations\/mail\/templates$/, () => ok(MAIL_TEMPLATES)],
  ['post', /^\/tenant\/integrations\/mail\/templates$/, ({ body }) => { const t = { templateId: `mt-${Date.now()}`, ...body, updatedAt: new Date().toISOString() }; MAIL_TEMPLATES.unshift(t); return ok(t); }],
  ['put', /^\/tenant\/integrations\/mail\/templates\/([^/]+)$/, ({ path, body }) => { const id = decodeURIComponent(path.split('/').pop()); const t = MAIL_TEMPLATES.find((x) => x.templateId === id); if (t) Object.assign(t, body, { updatedAt: new Date().toISOString() }); return ok(t); }],
  ['delete', /^\/tenant\/integrations\/mail\/templates\/([^/]+)$/, ({ path }) => { const id = decodeURIComponent(path.split('/').pop()); const i = MAIL_TEMPLATES.findIndex((x) => x.templateId === id); if (i >= 0) MAIL_TEMPLATES.splice(i, 1); return ok({}); }],
  ['patch', /^\/crm\/tasks\/([^/]+)\/status$/, ({ path, body }) => { const id = path.split('/')[3]; const t = crmTasks.find((x) => x.id === id); if (t) t.is_active = Boolean(body.isActive); return ok(t); }],
  ['post', /^\/crm\/tasks\/([^/]+)\/respond$/, ({ path, body }) => {
    const id = path.split('/')[3]; const t = crmTasks.find((x) => x.id === id);
    if (t) {
      if (body.action === 'accept') t.response_status = 'accepted';
      if (body.action === 'decline') { t.response_status = 'declined'; t.response_reason = body.reason; }
      if (body.action === 'complete') t.status = 'completed';
      if (body.action === 'overdue_update') t.overdue_update = body.reason;
    }
    return ok(t);
  }],
  ['post', /^\/crm\/tasks$/, ({ body, persona }) => {
    const users = seed.tenantUsers; const who = users.find((u) => u.id === body.assignedTo) || users[1]; const cat = TASK_CATEGORIES.find((c) => c.id === body.taskCategoryId);
    const t = { id: `task-${Date.now()}`, task_id: `task-${Date.now()}`, task_category_id: body.taskCategoryId, title: cat?.name || body.title || 'New task', description: body.description, assigned_to: who.id, assigned_to_name: who.name, created_by: persona?.user?.id || users[0].id, created_by_name: persona?.user?.name || users[0].name, start_date: body.startDate, due_at: body.dueAt, priority: body.priority, status: 'open', response_status: 'pending', is_active: true, created_at: new Date().toISOString() };
    crmTasks.unshift(t); return ok(t);
  }],
  ['patch', /^\/crm\/tasks\/([^/]+)$/, ({ path, body }) => {
    const id = path.split('/')[3]; const t = crmTasks.find((x) => x.id === id); const users = seed.tenantUsers;
    if (t) { const who = users.find((u) => u.id === body.assignedTo); const cat = TASK_CATEGORIES.find((c) => c.id === body.taskCategoryId); Object.assign(t, { title: cat?.name || body.title || t.title, task_category_id: body.taskCategoryId, description: body.description, assigned_to: body.assignedTo || t.assigned_to, assigned_to_name: who?.name || t.assigned_to_name, start_date: body.startDate, due_at: body.dueAt, priority: body.priority, status: body.status || t.status }); }
    return ok(t);
  }],
  ['get', /^\/crm\/leads\/([^/]+)\/timeline$/, ({ path }) => ok(leadTimeline(path.split('/')[3]))],
  // User management
  ['get', /^\/users$/, () => ok(tenantDirectory)],
  ['post', /^\/users$/, ({ body }) => { const u = { id: `u-${Date.now()}`, user_id: `u-${Date.now()}`, name: body.name, email: body.email, mobile: body.mobile, status: 'active', is_client_admin: false }; applyRole(u, body.roleId); const boss = tenantDirectory.find((x) => x.id === body.reportsToUserId); u.reports_to_user_id = boss?.id || null; u.reports_to_name = boss?.name || null; tenantDirectory.push(u); return ok(u); }],
  ['put', /^\/users\/([^/]+)$/, ({ path, body }) => { const u = tenantDirectory.find((x) => x.id === path.split('/')[2]); if (u) { Object.assign(u, { name: body.name, email: body.email, mobile: body.mobile }); applyRole(u, body.roleId); const boss = tenantDirectory.find((x) => x.id === body.reportsToUserId); u.reports_to_user_id = boss?.id || null; u.reports_to_name = boss?.name || null; } return ok(u); }],
  ['patch', /^\/users\/([^/]+)\/status$/, ({ path, body }) => { const u = tenantDirectory.find((x) => x.id === path.split('/')[2]); if (u) u.status = body.status; return ok(u); }],
  ['delete', /^\/users\/([^/]+)$/, ({ path }) => { const i = tenantDirectory.findIndex((x) => x.id === path.split('/')[2]); if (i > 0) tenantDirectory.splice(i, 1); return ok({ deleted: true }); }],
  ['get', /^\/users\/roles$/, () => ok(TENANT_ROLES)],
  ['get', /^\/users\/roles\/hierarchy$/, () => ok({ roles: TENANT_ROLES.filter((r) => r.hierarchy_level), availableRoles: TENANT_ROLES })],
  ['put', /^\/users\/roles\/hierarchy$/, ({ body }) => { TENANT_ROLES.forEach((r) => { if (!r.is_client_admin) r.hierarchy_level = null; }); (body.roleIdsByLevel || []).forEach(({ level, roleIds }) => roleIds.forEach((id) => { const r = TENANT_ROLES.find((x) => x.id === id); if (r) r.hierarchy_level = level; })); return ok(TENANT_ROLES.filter((r) => r.hierarchy_level)); }],
  ['post', /^\/users\/roles$/, ({ body }) => { const levels = TENANT_ROLES.map((r) => r.hierarchy_level || 0); const r = { id: `role-${Date.now()}`, role_id: `role-${Date.now()}`, name: body.name, role_name: body.name, hierarchy_level: Math.max(...levels), is_system: false, is_client_admin: false }; TENANT_ROLES.push(r); return ok(r); }],
  ['delete', /^\/users\/roles\/([^/]+)$/, ({ path }) => { const i = TENANT_ROLES.findIndex((x) => x.id === path.split('/')[3]); if (i >= 0) TENANT_ROLES.splice(i, 1); return ok({ deleted: true }); }],
  // Notes  ['get', /^\/crm\/notes\/options$/, () => ok({ contacts: NOTE_CONTACTS, leads: seed.leads.map((l) => ({ id: l.id, name: l.name, email: l.email, phone: l.phone, lead_type_id: l.lead_type_id })), leadTypes: seed.leadTypes.map((t) => ({ id: t.lead_type_id, name: t.name })), users: seed.tenantUsers })],
  ['patch', /^\/crm\/notes\/([^/]+)\/status$/, ({ path, body }) => { const n = crmNotes.find((x) => x.id === path.split('/')[3]); if (n) n.is_active = Boolean(body.isActive); return ok(n); }],
  ['post', /^\/crm\/notes$/, ({ body, persona }) => {
    const rec = body.entityType === 'lead' ? seed.leads.find((l) => l.id === body.entityId) : NOTE_CONTACTS.find((c) => c.id === body.entityId);
    const n = { id: `note-${Date.now()}`, note_id: `note-${Date.now()}`, body: body.body, entity_type: body.entityType, entity_id: body.entityId, linked_record_name: rec?.name, linked_record_type: body.entityType === 'lead' ? 'Lead' : 'Contact', linked_to_name: LEAD_TYPE_NAMES[rec?.lead_type_id] || '', author_id: persona?.user?.id, author_name: persona?.user?.name || 'Priya Kumar', is_active: true, created_at: new Date().toISOString() };
    crmNotes.unshift(n); return ok(n);
  }],
  ['patch', /^\/crm\/notes\/([^/]+)$/, ({ path, body }) => {
    const n = crmNotes.find((x) => x.id === path.split('/')[3]);
    const rec = body.entityType === 'lead' ? seed.leads.find((l) => l.id === body.entityId) : NOTE_CONTACTS.find((c) => c.id === body.entityId);
    if (n) Object.assign(n, { body: body.body, entity_type: body.entityType, entity_id: body.entityId, linked_record_name: rec?.name || n.linked_record_name, linked_record_type: body.entityType === 'lead' ? 'Lead' : 'Contact', linked_to_name: LEAD_TYPE_NAMES[rec?.lead_type_id] || n.linked_to_name });
    return ok(n);
  }],
  ['get', /^\/crm\/notes$/, () => ok(crmNotes)],
  ['get', /^\/crm\/tasks$/, () => ok(crmTasks)],
  // Platform communication providers (meetings / mail)
  ['get', /^\/platform\/meetings\/zoom\/status$/, () => ok(ZOOM_STATUS)],
  ['put', /^\/platform\/meetings\/zoom\/config$/, ({ body }) => { Object.assign(ZOOM_STATUS, { localPublicClientId: body.localPublicClientId, productionClientId: body.productionClientId, configured: true, productionClientSecretConfigured: ZOOM_STATUS.productionClientSecretConfigured || Boolean(body.productionClientSecret) }); return ok(ZOOM_STATUS); }],
  ['get', /^\/platform\/meetings\/zoom\/callback-url$/, () => ok({ redirectUri: 'https://api.onecrm.example/api/platform/meetings/zoom/callback', registeredRedirectUri: 'https://api.onecrm.example/api/platform/meetings/zoom/callback' })],
  ['get', /^\/platform\/meetings\/zoom\/tenant-scope-issues$/, () => ok([{ tenantId: 't-0003', accountEmail: 'ops@zenith.example', missingScopes: ['meeting:update:meeting'] }])],
  ['get', /^\/platform\/meetings\/zoom\/meetings$/, () => ok(ZOOM_MEETINGS)],
  ['post', /^\/platform\/meetings\/zoom\/meetings$/, ({ body }) => { const m = { id: String(8800000000 + ZOOM_MEETINGS.length), topic: body.topic, start_time: new Date(body.startTime).toISOString(), duration: Number(body.duration), join_url: 'https://zoom.us/j/8800000000' }; ZOOM_MEETINGS.unshift(m); return ok(m); }],
  ['delete', /^\/platform\/meetings\/zoom\/connection$/, () => { ZOOM_STATUS.connected = false; return ok({}); }],
  ['post', /^\/platform\/meetings\/zoom\/connect$/, () => ok({ authorizationUrl: '/platform/meetings?zoom=connected' })],
  ['get', /^\/platform\/meetings\/providers\/([^/]+)\/status$/, ({ path }) => ok(PROVIDER_CONFIGS[path.split('/')[4]] || { configured: false })],
  ['put', /^\/platform\/meetings\/providers\/([^/]+)\/config$/, ({ path, body }) => { const key = path.split('/')[4]; PROVIDER_CONFIGS[key] = { ...(PROVIDER_CONFIGS[key] || {}), clientId: body.clientId, accountsServer: body.accountsServer, configured: true, clientSecretConfigured: true }; return ok(PROVIDER_CONFIGS[key]); }],
  ['get', /^\/platform\/meetings\/providers\/([^/]+)\/callback-url$/, ({ path }) => ok({ redirectUri: `https://api.onecrm.example/api/platform/meetings/providers/${path.split('/')[4]}/callback` })],
  ['get', /^\/platform\/meetings\/providers\/([^/]+)\/permission-issues$/, ({ path }) => ok(path.includes('/google/') ? [{ tenantId: 't-0002', accountEmail: 'admin@apexfinance.example', message: 'calendar.events scope was not granted.' }] : [])],
  // Platform SMS setup (one account per company)
  ['get', /^\/platform\/sms\/options$/, () => ok(SMS_OPTIONS)],
  ['get', /^\/platform\/sms\/tenants$/, () => ok(smsTenants().map(smsTenantRow))],
  ['get', /^\/platform\/sms\/tenants\/[^/]+$/, ({ path }) => ok(smsSetupFor(path.split('/')[4]))],
  ['put', /^\/platform\/sms\/tenants\/[^/]+\/config$/, ({ path, body }) => {
    const s = smsSetupFor(path.split('/')[4]);
    const provider = SMS_OPTIONS.providers.find((p) => p.key === body.providerKey) || SMS_OPTIONS.providers[0];
    s.config = { ...(s.config || {}), status: s.config?.status === 'active' ? 'active' : 'validated', providerKey: provider.key, providerName: provider.name, senderId: body.senderId, dltEntityId: body.dltEntityId, defaultCountryCode: body.defaultCountryCode, hasCredentials: true, publicCredentials: {}, lastError: null, updatedAt: new Date().toISOString() };
    return ok({ config: s.config, check: { ok: true, message: null } });
  }],
  ['post', /^\/platform\/sms\/tenants\/[^/]+\/config\/recheck$/, ({ path }) => { const s = smsSetupFor(path.split('/')[4]); return ok({ config: s.config, check: { ok: true, message: null } }); }],
  ['patch', /^\/platform\/sms\/tenants\/[^/]+\/config\/pause$/, ({ path, body }) => { const s = smsSetupFor(path.split('/')[4]); s.config = { ...s.config, status: body.paused ? 'suspended' : 'active', updatedAt: new Date().toISOString() }; return ok(s.config); }],
  ['delete', /^\/platform\/sms\/tenants\/[^/]+\/config$/, ({ path }) => { smsSetupFor(path.split('/')[4]).config = null; return ok({}); }],
  ['post', /^\/platform\/sms\/tenants\/[^/]+\/templates$/, ({ path, body }) => { const s = smsSetupFor(path.split('/')[4]); const t = { templateId: `tpl-${Date.now()}`, name: body.name || 'New template', providerTemplateId: body.providerTemplateId, dltTemplateId: body.dltTemplateId || '', body: 'Hi ##name##, thanks for reaching out to ##company##.', variables: [{ key: 'name', label: 'Lead name', mapTo: 'lead.name' }, { key: 'company', label: 'Company', mapTo: 'company.name' }], isActive: true }; s.templates.unshift(t); return ok(t); }],
  ['patch', /^\/platform\/sms\/tenants\/[^/]+\/templates\/[^/]+$/, ({ path, body }) => { const segs = path.split('/'); const s = smsSetupFor(segs[4]); const t = s.templates.find((x) => x.templateId === segs[6]); if (t) Object.assign(t, body); return ok(t); }],
  ['delete', /^\/platform\/sms\/tenants\/[^/]+\/templates\/[^/]+$/, ({ path }) => { const segs = path.split('/'); const s = smsSetupFor(segs[4]); s.templates = s.templates.filter((x) => x.templateId !== segs[6]); return ok({}); }],
  // Platform calling (TCN softphone) setup
  ['get', /^\/platform\/whatsapp\/status$/, () => ok(WA_PLATFORM)],
  ['get', /^\/platform\/whatsapp\/tenants$/, () => ok(waTenants())],
  ['put', /^\/platform\/whatsapp\/config$/, ({ body }) => { Object.assign(WA_PLATFORM, { appId: body.appId, signupConfigId: body.signupConfigId, graphVersion: body.graphVersion, configured: true, appSecretConfigured: true }); return ok(WA_PLATFORM); }],
  ['patch', /^\/platform\/whatsapp\/tenants\/[^/]+$/, ({ path, body }) => { const t = waTenants().find((x) => String(x.tenantId) === path.split('/')[4]); if (t) t.enabled = body.enabled; return ok(t); }],
  ['get', /^\/tenant\/integrations\/whatsapp\/connection$/, () => ok(WA_CONNECTION)],
  ['delete', /^\/tenant\/integrations\/whatsapp\/connection$/, () => { WA_CONNECTION.connected = false; return ok(true); }],
  ['get', /^\/tenant\/integrations\/whatsapp\/inbox$/, () => ok(WA_MESSAGES)],
  ['get', /^\/tenant\/integrations\/whatsapp\/recipients$/, () => ok(WA_RECIPIENTS)],
  ['get', /^\/tenant\/integrations\/whatsapp\/templates$/, () => ok(WA_TEMPLATES)],
  ['get', /^\/tenant\/integrations\/whatsapp\/templates\/manage$/, () => ok(WA_TEMPLATES.map((t) => ({ name: t.name, status: 'APPROVED' })))],
  ['post', /^\/tenant\/integrations\/whatsapp\/send$/, ({ body }) => { const m = { message_id: `wamid.${waMsgSeq++}`, lead_id: body.leadId, direction: 'outbound', body: body.text, message_type: 'text', status: 'sent', timestamp: new Date().toISOString() }; WA_MESSAGES.unshift(m); return ok(m); }],
  ['post', /^\/tenant\/integrations\/whatsapp\/send-template$/, ({ body }) => { const t = WA_TEMPLATES.find((x) => x.name === body.templateName); const text = (t?.components[0].text || body.templateName).replace(/\{\{(\d+)\}\}/g, (_, n) => body.parameters?.[n - 1] || ''); const m = { message_id: `wamid.${waMsgSeq++}`, lead_id: body.leadId, direction: 'outbound', body: text, message_type: 'template', status: 'sent', timestamp: new Date().toISOString() }; WA_MESSAGES.unshift(m); return ok(m); }],
  ['get', /^\/tenant\/integrations\/whatsapp\/campaigns$/, () => ok(WA_CAMPAIGNS)],
  ['get', /^\/tenant\/integrations\/whatsapp\/campaigns\/[^/]+$/, ({ path }) => ok({ campaignId: path.split('/').pop(), recipients: WA_RECIPIENTS.slice(0, 5).map((r, i) => ({ leadId: r.leadId, name: r.personName, phone: r.phone, status: ['read', 'delivered', 'read', 'failed', 'delivered'][i], error: i === 3 ? 'Number not on WhatsApp' : null })) })],
  ['post', /^\/tenant\/integrations\/whatsapp\/campaigns$/, ({ body }) => { const c = { campaignId: `wac-${Date.now()}`, name: body.name, templateName: body.templateName, status: 'queued', createdAt: new Date().toISOString(), totalRecipients: body.leadIds.length, accepted: 0, delivered: 0, read: 0, failed: 0 }; WA_CAMPAIGNS.unshift(c); return ok(c); }],
  ['get', /^\/tenant\/integrations\/sms\/status$/, () => ok({ enabled: true, status: 'active', canSend: true, canActivate: false, providerName: 'MSG91', senderId: 'ACMEAC' })],
  ['get', /^\/tenant\/integrations\/sms\/messages$/, ({ params }) => { const rows = tenantSmsMessages().filter((m) => (!params?.status || m.status === params.status) && (!params?.search || `${m.lead_name} ${m.recipient} ${m.body}`.toLowerCase().includes(String(params.search).toLowerCase()))); const page = Number(params?.page || 1); const limit = Number(params?.limit || 20); return { success: true, data: rows.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / limit)) } }; }],
  ['get', /^\/tenant\/integrations\/sms\/templates\/manage$/, () => ok({ templates: smsSetupFor(smsTenants()[0].tenant_id).templates, variableSources: SMS_OPTIONS.variableSources })],
  ['get', /^\/tenant\/integrations$/, () => ok(TENANT_INTEGRATIONS)],
  ['get', /^\/tenant\/integrations\/meetings\/providers$/, () => ok(TENANT_INTEGRATIONS)],
  ['get', /^\/tenant\/integrations\/meetings\/assignees$/, () => ok(seed.tenantUsers.slice(0, 6).map((u) => ({ id: u.user_id, user_id: u.user_id, name: u.user_name, user_name: u.user_name })))],
  ['get', /^\/tenant\/integrations\/meetings\/records$/, ({ params }) => ok(meetingRecords().filter((m) => !params?.provider || m.provider === params.provider))],
  ['get', /^\/tenant\/integrations\/meetings\/calendar-notes$/, () => ok(calendarNotes())],
  ['post', /^\/tenant\/integrations\/meetings\/calendar-notes$/, ({ body }) => { const n = { note_id: `note-${Date.now()}`, note_date: body.date, note_text: body.note }; calendarNotes().push(n); return ok(n); }],
  ['delete', /^\/tenant\/integrations\/meetings\/calendar-notes\/[^/]+$/, ({ path }) => { CAL_NOTES = calendarNotes().filter((n) => n.note_id !== path.split('/').pop()); return ok(true); }],
  ['get', /^\/tenant\/integrations\/(zoom|google_meet|zoho_meeting|microsoft_teams)\/meetings$/, ({ path }) => ok(meetingRecords().filter((m) => m.provider === path.split('/')[3]))],
  ['post', /^\/tenant\/integrations\/(zoom|google_meet|zoho_meeting|microsoft_teams)\/meetings$/, ({ path, body }) => { const lead = seed.leads.find((l) => l.id === body.leadId) || {}; const owner = seed.tenantUsers.find((u) => u.user_id === body.assignedTo) || {}; const m = { id: `mtg-${Date.now()}`, meeting_record_id: `mr-${Date.now()}`, provider: path.split('/')[3], topic: body.topic, lead_id: body.leadId, lead_name: lead.name, lead_email: body.attendeeEmail, assigned_to: body.assignedTo, assigned_to_name: owner.user_name, start_time: new Date(body.startTime).toISOString(), duration: body.duration, join_url: 'https://zoom.example/j/new', is_active: true, agenda: body.agenda }; meetingRecords().unshift(m); return ok({ ...m, reminderEmail: body.reminderMailProvider ? { sent: true, to: body.attendeeEmail || lead.email } : null }); }],
  ['patch', /^\/tenant\/integrations\/zoom\/meetings\/[^/]+\/status$/, ({ path, body }) => { const m = meetingRecords().find((x) => x.id === path.split('/')[5]); if (m) m.is_active = body.isActive; return ok(m); }],
  ['patch', /^\/tenant\/integrations\/(zoom|google_meet|zoho_meeting|microsoft_teams)\/meetings\/[^/]+$/, ({ path, body }) => { const m = meetingRecords().find((x) => x.id === path.split('/')[5]); if (m) Object.assign(m, { topic: body.topic, start_time: new Date(body.startTime).toISOString(), duration: body.duration, agenda: body.agenda }); return ok(m); }],
  ['get', /^\/tenant\/integrations\/mail\/inbox$/, ({ params, path }) => { const p = params?.provider || new URLSearchParams(path.split('?')[1] || '').get('provider'); return ok({ conversations: mailConversations().filter((c) => !p || c.provider === p) }); }],
  ['get', /^\/tenant\/integrations\/mail\/lead\/[^/]+$/, ({ path }) => ok({ conversations: mailConversations().filter((c) => c.leadId === path.split('/').pop()), providers: TENANT_INTEGRATIONS.filter((p) => ['gmail', 'outlook_mail'].includes(p.key)) })],
  ['patch', /^\/tenant\/integrations\/mail\/[^/]+\/conversations\/[^/]+\/read$/, () => ok(true)],
  ['post', /^\/tenant\/integrations\/mail\/[^/]+\/send$/, ({ path, body }) => { const lead = seed.leads.find((l) => l.id === body.leadId) || {}; const from = TENANT_INTEGRATIONS.find((p) => p.key === path.split('/')[4])?.accountEmail; return ok({ externalId: `sent-${Date.now()}`, from, to: lead.email, leadEmail: lead.email, subject: body.subject, body: body.body, sentAt: new Date().toISOString(), attachments: body.attachments?.map((a) => ({ name: a.name })) || [] }); }],
  ['get', /^\/tenant\/integrations\/mail\/campaigns$/, () => ok(MAIL_CAMPAIGNS)],
  ['get', /^\/tenant\/integrations\/mail\/campaign-performance$/, () => ok({ summary: {}, emailCampaigns: MAIL_CAMPAIGNS, whatsappCampaigns: WA_CAMPAIGNS })],
  ['get', /^\/tenant\/integrations\/mail\/templates$/, () => ok([{ id: 'mt-1', template_id: 'mt-1', name: 'Open house invite', subject: 'You are invited: Open house', body: 'Hi {{name}}, join us this Saturday.' }, { id: 'mt-2', template_id: 'mt-2', name: 'Scholarship update', subject: 'New scholarships announced', body: 'Hi {{name}}, scholarships of up to 30% are now open.' }])],
  ['get', /^\/tenant\/integrations\/mail\/suppressions$/, () => ok(MAIL_SUPPRESSIONS)],
  ['post', /^\/tenant\/integrations\/mail\/suppressions$/, ({ body }) => { MAIL_SUPPRESSIONS = [{ email: body.email, reason: body.reason, createdAt: new Date().toISOString() }, ...MAIL_SUPPRESSIONS]; return ok(true); }],
  ['delete', /^\/tenant\/integrations\/mail\/suppressions\/.+$/, ({ path }) => { const email = decodeURIComponent(path.split('/').pop()); MAIL_SUPPRESSIONS = MAIL_SUPPRESSIONS.filter((s) => s.email !== email); return ok(true); }],
  ['get', /^\/platform\/calling\/tenants$/, () => ok(smsTenants().map((c) => callTenantRow(c.tenant_id)))],
  ['get', /^\/platform\/calling\/tenants\/[^/]+$/, ({ path }) => ok(callSetupFor(path.split('/')[4]))],
  ['get', /^\/platform\/calling\/tenants\/[^/]+\/users$/, ({ path }) => ok(callUsersFor(path.split('/')[4]))],
  ['patch', /^\/platform\/calling\/tenants\/[^/]+\/config\/pause$/, ({ path, body }) => { const s = callSetupFor(path.split('/')[4]); s.config = { ...s.config, status: body.paused ? 'suspended' : 'active' }; return ok(s); }],
  ['put', /^\/platform\/calling\/tenants\/[^/]+\/dialer$/, ({ path, body }) => { const s = callSetupFor(path.split('/')[4]); s.dialer = { ...s.dialer, ...body, hasToken: s.dialer.hasToken || Boolean(body.token) }; return ok(s); }],
  ['get', /^\/platform\/mail\/([^/]+)\/status$/, ({ path }) => ok(MAIL_CONFIGS[path.split('/')[3]] || { configured: false })],
  ['put', /^\/platform\/mail\/([^/]+)\/config$/, ({ path, body }) => { const key = path.split('/')[3]; MAIL_CONFIGS[key] = { ...(MAIL_CONFIGS[key] || {}), clientId: body.clientId, accountsServer: body.accountsServer, configured: true, secretConfigured: true }; return ok(MAIL_CONFIGS[key]); }],
  ['get', /^\/platform\/mail\/([^/]+)\/sync-issues$/, ({ path }) => ok(path.includes('/gmail/') ? [{ tenantId: 't-0004', provider: 'gmail', tenantName: 'Nova Retail', accountEmail: 'sales@novaretail.example', issueCode: 'TOKEN_EXPIRED', issueMessage: 'Refresh token was revoked by the user.', occurredAt: new Date(Date.now() - 5400000).toISOString() }] : [])],
  ['get', /^\/crm\/leads$/, ({ params }) => (params?.format === 'paginated' ? leadsList(params) : listBody(collections.get('/crm/leads')))],
  ['get', /^\/crm\/leads\/metrics$/, () => leadMetrics()],
  ['get', /^\/crm\/leads\/counts$/, () => leadMetrics()],
  ['get', /^\/crm\/leads\/meta$/, () => ok({ statuses: [['new', 'New'], ['contacted', 'Contacted'], ['qualified', 'Qualified'], ['proposal', 'Proposal'], ['converted', 'Converted'], ['lost', 'Lost']].map(([value, label]) => ({ value, label })), sources: seed.sources, types: seed.leadTypes })],
  ['get', /^\/crm\/leads\/form\/schema$/, () => ok({ fields: LEAD_FORM_FIELDS, can_customize_lead_form: true, currency_code: 'INR' })],
  ['get', /^\/crm\/leads\/form\/fields$/, () => ok(LEAD_FORM_FIELDS)],
  ['get', /^\/crm\/leads\/duplicates$/, () => ok({ duplicates: [], hasDuplicates: false })],
  ['get', /^\/crm\/leads\/team-progress$/, () => ok(seed.tenantUsers.slice(1, 7).map((u, i) => ({ userId: u.user_id, user_id: u.user_id, name: u.user_name, user_name: u.user_name, total: 12 + i, converted: 2 + i, open: 6 + i, overdue: i % 3 })))],
  ['get', /^\/platform\/clients$/, () => listBody(collections.get('/platform/clients'), { stats: { total: seed.clients.length, active: seed.clients.filter((c) => c.tenant_status === 'ACTIVE').length, suspended: seed.clients.filter((c) => c.tenant_status !== 'ACTIVE').length } })],
  ['get', /^\/notifications\/unread-count$/, () => ok({ count: collections.get('/notifications').filter((n) => !n.is_read).length, unread: collections.get('/notifications').filter((n) => !n.is_read).length })],
  ['patch', /^\/notifications\/read-all$/, () => { collections.get('/notifications').forEach((n) => { n.is_read = true; }); return ok({}); }],
  ['get', /^\/tenant\/company-profile$/, ({ persona }) => ok({ ...COMPANY_PROFILE, can_edit: persona?.persona === 'client_admin' })],
  ['patch', /^\/tenant\/company-profile$/, ({ body, persona }) => { Object.assign(COMPANY_PROFILE, body); return ok({ ...COMPANY_PROFILE, can_edit: persona?.persona === 'client_admin' }); }],
  ['put', /^\/tenant\/company-profile\/logo$/, ({ body, persona }) => { COMPANY_PROFILE.logo_url = body?.file_content_base64 || null; return ok({ ...COMPANY_PROFILE, can_edit: persona?.persona === 'client_admin' }); }],
  ['delete', /^\/tenant\/company-profile\/logo$/, ({ persona }) => { COMPANY_PROFILE.logo_url = null; return ok({ ...COMPANY_PROFILE, can_edit: persona?.persona === 'client_admin' }); }],
  ['patch', /^\/tenant\/me$/, ({ body, persona }) => { Object.assign(persona.user, body.user_name ? { user_name: body.user_name, name: body.user_name } : {}, body.mobile !== undefined ? { mobile: body.mobile } : {}); return ok({ ...persona.user, role_name: persona.user.role?.role_name || persona.user.role_name }); }],
  ['put', /^\/auth\/change-password$/, () => ok({})],  ['get', /^\/users\/access-policies\/catalog$/, () => ok({ navigation: CLIENT_ADMIN_NAVIGATION, permissions: ACCESS_PERMISSIONS, hierarchyPreference: 'reporting' })],
  ['get', /^\/users\/access-policies\/(roles|users)\/[^/]+$/, () => ok({
    navigation: MANAGER_NAVIGATION.flatMap((m) => (m.subItems.length ? m.subItems : [{ key: '' }]).flatMap((s) => ['view', 'create', 'edit'].map((a) => ({ menu_key: m.key, submenu_key: s.key, action_code: a, scope: 'team' })))),
    permissions: ACCESS_PERMISSIONS.slice(0, 6).map((p) => ({ permission_code: p.permission_code, scope: 'team' })),
    permissionOverrides: [], overrideEnabled: false, effectivePermissions: [],
  })],
  ...FF_ROUTES,
  ...HC_ROUTES,
  ['get', /^\/tenant\/integrations\/calling\/logs\/filters$/, () => ok({ managers: seed.tenantUsers.slice(0, 2).map((u) => ({ user_id: u.user_id, name: u.user_name })), telecallers: seed.tenantUsers.slice(1, 5).map((u) => ({ user_id: u.user_id, name: u.user_name })), statuses: ['completed', 'no_answer', 'busy', 'missed', 'failed', 'rejected'], campaigns: dialerCampaigns().map((c) => ({ campaign_id: c.campaignId, name: c.name })) })],
  ['get', /^\/tenant\/integrations\/calling\/logs$/, ({ params }) => {
    const all = callLogs();
    const q = String(params?.search || '').toLowerCase();
    const base = all.filter((c) => (!q || `${c.lead_name} ${c.lead_phone} ${c.lead_code}`.toLowerCase().includes(q)) && (!params?.status || c.status === params.status) && (!params?.telecallerId || c.telecaller_id === params.telecallerId) && (!params?.managerId || c.manager_id === params.managerId) && (!params?.campaignId || c.campaign_id === params.campaignId));
    const scoped = base.filter((c) => params?.scope === 'inbound' ? c.type === 'inbound' : params?.scope === 'outbound' ? c.type === 'outbound' : params?.scope === 'missed' ? c.status === 'missed' : true);
    const page = Number(params?.page || 1); const limit = Number(params?.limit || 15);
    const rows = scoped.slice((page - 1) * limit, page * limit);
    return ok({ calls: rows, kpi: { total: base.length, inbound: base.filter((c) => c.type === 'inbound').length, outbound: base.filter((c) => c.type === 'outbound').length, missed: base.filter((c) => c.status === 'missed').length }, pagination: { total: scoped.length, page, limit, totalPages: Math.max(1, Math.ceil(scoped.length / limit)), from: scoped.length ? (page - 1) * limit + 1 : 0, to: (page - 1) * limit + rows.length } });
  }],
  ['get', /^\/tenant\/integrations\/calling\/calls\/[^/]+\/timeline$/, ({ path }) => { const c = callLogs().find((x) => x.id === path.split('/')[5]) || callLogs()[0]; const t0 = new Date(c.started_at).getTime(); const at = (s) => new Date(t0 + s * 1000).toISOString(); const answered = c.duration_seconds > 0; return ok({ call: c, events: [{ event_type: 'dialing', source: 'agent', occurred_at: at(0) }, { event_type: 'ringing', source: 'provider', occurred_at: at(3) }, ...(answered ? [{ event_type: 'answered', source: 'provider', occurred_at: at(11) }] : []), { event_type: 'ended', source: c.ended_by === 'customer' ? 'provider' : 'agent', occurred_at: at(11 + (c.duration_seconds || 25)) }], transfers: c.transfer ? [{ created_at: at(60), target_label: c.transfer.to, status: c.transfer.status }] : [] }); }],
  ['post', /^\/tenant\/integrations\/calling\/logs\/bulk-download$/, () => { const recs = callLogs().filter((c) => c.has_recording); return ok({ count: recs.length, recordings: recs.map((c) => ({ id: c.id, leadName: c.lead_name, leadCode: c.lead_code, telecaller: c.telecaller, downloadUrl: '#' })) }); }],
  ['get', /^\/tenant\/integrations\/calling\/dialer\/setup$/, () => ok({ ready: true, columns: ['Phone', 'Name', 'Email', 'City'], phoneColumn: 'Phone', maxRows: 5000 })],
  ['get', /^\/tenant\/integrations\/calling\/dialer\/campaigns$/, () => ok(dialerCampaigns())],
  ['post', /^\/tenant\/integrations\/calling\/dialer\/campaigns$/, ({ body }) => { const c = dialerCampaign(`dc-${Date.now()}`, body.name, 'active', 0, body.description); dialerCampaigns().unshift(c); return ok(c); }],
  ['get', /^\/tenant\/integrations\/calling\/dialer\/campaigns\/[^/]+$/, ({ path }) => ok(dialerCampaigns().find((c) => c.campaignId === path.split('/').pop()) || dialerCampaigns()[0])],
  ['post', /^\/tenant\/integrations\/calling\/dialer\/campaigns\/[^/]+\/archive$/, ({ path }) => { const c = dialerCampaigns().find((x) => x.campaignId === path.split('/')[6]); if (c) c.status = 'archived'; return ok(c); }],
  ['get', /^\/tenant\/integrations\/calling\/dialer\/campaigns\/[^/]+\/contacts$/, ({ path, params }) => { const c = dialerCampaigns().find((x) => x.campaignId === path.split('/')[6]) || dialerCampaigns()[0]; const group = { waiting: ['queued', 'sent'], failed: ['failed', 'invalid', 'not_sent'] }; const rows = dialerContacts(c).filter((r) => (!params?.status || (group[params.status] || [params.status]).includes(r.status)) && (!params?.search || `${r.phone} ${r.name}`.toLowerCase().includes(String(params.search).toLowerCase()))); const page = Number(params?.page || 1); const limit = Number(params?.limit || 25); return ok({ contacts: rows.slice((page - 1) * limit, page * limit), pagination: { total: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)) } }); }],
  ['get', /^\/tenant\/tickets$/, ({ params }) => {
    const MAP = { open: 'OPEN', in_progress: 'IN_PROGRESS', pending: 'PENDING_CLIENT', resolved: 'RESOLVED', closed: 'CLOSED' };
    const CATS = [['Account & Login', 'Password reset'], ['Billing', 'Invoice'], ['Data import', 'Leads'], ['Feature request', null], ['Messaging', 'SMS'], ['Reports', 'Exports']];
    const all = seed.tickets.map((x, i) => ({ ...x, status: MAP[x.status] || String(x.status).toUpperCase(), priority: x.priority === 'critical' ? 'urgent' : x.priority, category_name: CATS[i % 6][0], sub_category_name: CATS[i % 6][1], needs_triage: i === 3, description: `Reported by ${x.company_name || 'your team'}: ${x.subject.toLowerCase()} since this morning. Steps and screenshots are in the chat.` }));
    const q = String(params?.search || '').toLowerCase();
    const rows = all.filter((x) => (!params?.status || x.status === params.status) && (!q || `${x.ticket_number} ${x.subject} ${x.category_name}`.toLowerCase().includes(q)));
    const page = Number(params?.page) || 1; const limit = Number(params?.limit) || 20;
    const count = (s) => all.filter((x) => s.includes(x.status)).length;
    return ({ success: true, data: rows.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / limit)) }, stats: { total: all.length, open: count(['OPEN']), in_progress: count(['IN_PROGRESS', 'PENDING_CLIENT']), resolved: count(['RESOLVED', 'CLOSED']) } });
  }],
  ['get', /^\/documents$/, () => ok(DOC_LIBRARY)],
  ['post', /^\/documents$/, ({ body, persona }) => { const d = { id: `doc-${Date.now()}`, source_type: 'builder', template_key: body.templateKey, title: body.title, category: body.category, signature_status: body.signatureStatus, expiry_date: body.expiryDate || null, reminder_days: body.reminderDays, header_html: body.headerHtml, footer_html: body.footerHtml, pages_html: body.pages, style: body.style, has_editable_content: true, created_by_name: persona?.user?.user_name || 'You', created_by_role: 'Client Admin', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; DOC_LIBRARY.unshift(d); return ok(d); }],
  ['post', /^\/documents\/upload$/, ({ body, persona }) => { const d = { id: `doc-${Date.now()}`, source_type: 'uploaded', title: body.fileName, original_filename: body.fileName, mime_type: body.mimeType, category: body.category, signature_status: body.signatureStatus, expiry_date: body.expiryDate, reminder_days: body.reminderDays, created_by_name: persona?.user?.user_name || 'You', created_by_role: 'Client Admin', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; DOC_LIBRARY.unshift(d); return ok(d); }],
  ['patch', /^\/documents\/([^/]+)\/metadata$/, ({ path, body }) => { const d = DOC_LIBRARY.find((x) => x.id === path.split('/')[2]); if (d) Object.assign(d, { category: body.category, signature_status: body.signatureStatus, expiry_date: body.expiryDate, reminder_days: body.reminderDays, updated_at: new Date().toISOString() }); return ok(d); }],
  ['post', /^\/documents\/([^/]+)\/signature$/, ({ path }) => { const d = DOC_LIBRARY.find((x) => x.id === path.split('/')[2]); if (d) Object.assign(d, { has_signature: true, signature_status: 'signed', updated_at: new Date().toISOString() }); return ok(d); }],
  ['get', /^\/documents\/([^/]+)\/file$/, () => ok(new Blob(['%PDF-1.4\n%mock\n'], { type: 'application/pdf' }))],
  ['get', /^\/documents\/([^/]+)$/, ({ path }) => { const d = DOC_LIBRARY.find((x) => x.id === path.split('/')[2]); return d ? ok(d) : err(404, 'NOT_FOUND', 'Document not found'); }],
  ['put', /^\/documents\/([^/]+)$/, ({ path, body }) => { const d = DOC_LIBRARY.find((x) => x.id === path.split('/')[2]); if (d) Object.assign(d, { title: body.title, template_key: body.templateKey, header_html: body.headerHtml, footer_html: body.footerHtml, pages_html: body.pages, style: body.style, category: body.category, signature_status: body.signatureStatus, expiry_date: body.expiryDate || null, reminder_days: body.reminderDays, updated_at: new Date().toISOString() }); return ok(d); }],
  ['delete', /^\/documents\/([^/]+)$/, ({ path }) => { const i = DOC_LIBRARY.findIndex((x) => x.id === path.split('/')[2]); if (i >= 0) DOC_LIBRARY.splice(i, 1); return ok({}); }],
  ['get', /^\/catalog\/settings$/, () => ok(catSettings())],
  ['put', /^\/catalog\/settings$/, ({ body }) => { ['currency', 'billing_types', 'tax_rates', 'field_definitions'].forEach((k) => { if (body?.[k] !== undefined) CAT_SETTINGS[k] = body[k]; }); return ok(catSettings()); }],
  ['put', /^\/catalog\/types\/reorder$/, ({ body }) => { (body?.entries || []).forEach((e) => { const t = CAT_SETTINGS.types.find((x) => x.type_id === e.type_id); if (t) t.sort_order = e.sort_order; }); return ok(CAT_SETTINGS.types); }],
  ['post', /^\/catalog\/types$/, ({ body }) => { const t = { type_id: `type-${Date.now()}`, type_key: String(body.name || 'type').toLowerCase().replace(/\W+/g, '_'), next_code_number: 1001, is_active: true, field_definitions: [], item_count: 0, ...body }; CAT_SETTINGS.types.push(t); return ok(t); }],
  ['put', /^\/catalog\/types\/([^/]+)$/, ({ path, body }) => { const t = CAT_SETTINGS.types.find((x) => x.type_id === path.split('/').pop()); if (t) Object.assign(t, body); return ok(t); }],
  ['delete', /^\/catalog\/types\/([^/]+)$/, ({ path }) => { const i = CAT_SETTINGS.types.findIndex((x) => x.type_id === path.split('/').pop()); if (i >= 0) CAT_SETTINGS.types.splice(i, 1); return ok({}); }],
  ['get', /^\/catalog\/lookups\/[^/]+$/, () => ok(seed.tenantUsers.slice(0, 6).map((u) => ({ value: u.user_id, label: u.user_name })))],
  ['put', /^\/catalog\/categories\/reorder$/, ({ body }) => { (body?.entries || []).forEach((e) => { const c = CAT_CATEGORIES.find((x) => x.category_id === e.category_id); if (c) c.sort_order = e.sort_order; }); return ok(CAT_CATEGORIES); }],
  ['get', /^\/catalog\/categories$/, () => { catCounts(); return ok(CAT_CATEGORIES); }],
  ['post', /^\/catalog\/categories$/, ({ body }) => { const c = { category_id: `cat-${Date.now()}`, type_ids: [], is_active: true, item_count: 0, sort_order: CAT_CATEGORIES.length + 1, ...body, parent_id: body.parent_id || null }; CAT_CATEGORIES.push(c); return ok(c); }],
  ['put', /^\/catalog\/categories\/([^/]+)$/, ({ path, body }) => { const c = CAT_CATEGORIES.find((x) => x.category_id === path.split('/').pop()); if (c) Object.assign(c, body, body.parent_id !== undefined ? { parent_id: body.parent_id || null } : {}); return ok(c); }],
  ['delete', /^\/catalog\/categories\/([^/]+)$/, ({ path }) => { const i = CAT_CATEGORIES.findIndex((x) => x.category_id === path.split('/').pop()); if (i >= 0) CAT_CATEGORIES.splice(i, 1); return ok({}); }],
  ['get', /^\/catalog\/items$/, ({ params }) => catItems(params)],
  ['post', /^\/catalog\/items$/, ({ body }) => { const type = CAT_SETTINGS.types.find((t) => t.type_id === body.type_id) || CAT_SETTINGS.types[0]; const x = catItemFrom({ status: 'active', code: body.code || `${type.code_prefix}-${type.next_code_number++}`, ...body }, { item_id: `item-${Date.now()}`, created_at: new Date().toISOString() }); CAT_ITEMS.unshift(x); return ok(x); }],
  ['patch', /^\/catalog\/items\/([^/]+)\/status$/, ({ path, body }) => { const x = CAT_ITEMS.find((i) => i.item_id === path.split('/')[3]); if (x) { x.status = body.status; x.updated_at = new Date().toISOString(); } return ok(x); }],
  ['get', /^\/catalog\/items\/([^/]+)$/, ({ path }) => { const x = CAT_ITEMS.find((i) => i.item_id === path.split('/').pop()); return x ? ok({ item: x }) : err(404, 'NOT_FOUND', 'Product not found'); }],
  ['put', /^\/catalog\/items\/([^/]+)$/, ({ path, body }) => { const i = CAT_ITEMS.findIndex((x) => x.item_id === path.split('/').pop()); if (i >= 0) CAT_ITEMS[i] = catItemFrom(body, CAT_ITEMS[i]); return ok(CAT_ITEMS[i]); }],
  ['delete', /^\/catalog\/items\/([^/]+)$/, ({ path }) => { const x = CAT_ITEMS.find((i) => i.item_id === path.split('/').pop()); if (x) x.status = 'archived'; return ok({}); }],
  ['get', /^\/catalog\/(export|template)$/, () => ok(new Blob(['name,code,price\n'], { type: 'text/csv' }))],
  ['get', /^\/platform\/departments\/[^/]+\/members$/, ({ path }) => {
    const deptId = path.split('/')[3];
    const dept = seed.departments.find((d) => d.department_id === deptId) || seed.departments[0];
    const total = Number(dept.total_member_count) || 3;
    const offset = seed.departments.indexOf(dept) * 2;
    return listBody(Array.from({ length: total }, (_, i) => {
      const u = seed.platformUsers[1 + ((offset + i) % (seed.platformUsers.length - 1))];
      return {
        department_member_id: `${deptId}-m${i + 1}`, id: `${deptId}-m${i + 1}`, department_id: deptId,
        platform_user_id: u.platform_user_id, platform_user_name: u.platform_user_name, platform_user_email: u.platform_user_email,
        role: u.role, platform_user_status: 'active', is_active: i < (Number(dept.active_member_count) || total),
        is_eligible_for_assignment: i % 3 !== 2, receives_unassigned_alerts: i === 0, created_at: u.created_at,
      };
    }));
  }],
  ['get', /^\/platform\/hierarchy$/, () => {
    // Super Admin is the root; users without a manager hang directly under it.
    const users = collections.get('/platform/users');
    const root = users.find((u) => u.role === 'super_admin');
    const build = (user) => ({
      ...user,
      children: users
        .filter((u) => u !== root && u.platform_user_status === 'active' && (u.reports_to_id === user.platform_user_id || (user === root && !u.reports_to_id)))
        .map(build),
    });
    return ok(root ? [build(root)] : []);
  }],
  ['patch', /^\/platform\/hierarchy\/users\/[^/]+\/reports-to$/, ({ path, body }) => {
    const users = collections.get('/platform/users');
    const user = users.find((u) => u.platform_user_id === path.split('/')[4]);
    const managerId = body?.reports_to_id ?? body?.reportsToId ?? null;
    const manager = users.find((u) => u.platform_user_id === managerId);
    if (user) Object.assign(user, { reports_to_id: managerId, reports_to_platform_user_id: managerId, reports_to_name: manager?.platform_user_name || null });
    return ok(user);
  }],
  ['get', /^\/platform\/access\/catalog$/, () => ok(PLATFORM_NAVIGATION.filter((m) => m.key !== 'dashboard').map((m) => ({
    ...m, subItems: m.subItems.map((s) => ({ ...s, key: s.key || s.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') })),
  })))],
  ['get', /^\/platform\/access$/, () => ok([])],
  ['get', /^\/platform\/shifts$/, () => ok(seed.shifts)],
  ['get', /^\/platform\/shifts\/[^/]+\/members$/, ({ path }) => ok(seed.shiftRoster
    .filter((u) => u.shift_id === path.split('/')[3])
    .map((u) => ({
      ...u, department_name: u.department_names, is_active: true,
    })))],
  ['get', /^\/platform\/shifts\/roster$/, () => ok(seed.shiftRoster)],
  ['get', /^\/platform\/shifts\/departments$/, () => ok(seed.departments)],
  ['patch', /^\/platform\/shifts\/[^/]+\/status$/, ({ path, body }) => {
    const shift = seed.shifts.find((s) => s.shift_id === path.split('/')[3]);
    if (shift) shift.is_active = body?.is_active ?? !shift.is_active;
    return ok(shift);
  }],
  ['get', /^\/platform\/roles$/, () => ok(seed.platformRoles)],
  ['post', /^\/platform\/roles\/([^/]+)\/level\/preview$/, ({ path }) => {
    const role = seed.platformRoles.find((r) => r.role_code === decodeURIComponent(path.split('/')[3]));
    return ok({ can_apply: true, affected_user_count: role?.user_count || 0, affected_relationship_count: Math.max(0, (role?.user_count || 0) - 1), preserved_violation_count: role?.violation_count || 0, conflicts: [], errors: [] });
  }],
  ['patch', /^\/platform\/roles\/([^/]+)\/level$/, ({ path, body }) => {
    const role = seed.platformRoles.find((r) => r.role_code === decodeURIComponent(path.split('/')[3]));
    if (role) Object.assign(role, { hierarchy_level: Number(body.hierarchy_level), is_active: true });
    return ok(role);
  }],
  ['get', /^\/platform\/audit-logs$/, ({ params }) => {
    const q = String(params?.search || '').trim().toLowerCase();
    const page = Math.max(1, Number(params?.page) || 1);
    const limit = Math.max(1, Number(params?.limit) || 20);
    const rows = AUDIT_LOGS.filter((l) => !q || JSON.stringify(l).toLowerCase().includes(q));
    const totalPages = Math.max(1, Math.ceil(rows.length / limit));
    return { success: true, data: rows.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: rows.length, totalPages } };
  }],
  ['get', /^\/platform\/settings$/, () => ok(PLATFORM_SETTINGS)],
  ['put', /^\/platform\/settings\/general$/, ({ body }) => ok(Object.entries(body || {}).map(([key, value]) => {
    const row = PLATFORM_SETTINGS.find((s) => s.setting_key === key);
    if (row) Object.assign(row, { setting_value: value, updated_at: new Date().toISOString() });
    return row;
  }).filter(Boolean))],
  ['get', /^\/platform\/settings\/email$/, () => ok(EMAIL_SETTINGS)],
  ['put', /^\/platform\/settings\/email$/, ({ body }) => {
    const { password, clear_password: clear, ...rest } = body || {};
    Object.assign(EMAIL_SETTINGS.settings, rest);
    if (password) Object.assign(EMAIL_SETTINGS, { password_set: true, password_source: 'portal' });
    if (clear) Object.assign(EMAIL_SETTINGS, { password_source: 'env' });
    EMAIL_SETTINGS.status = EMAIL_SETTINGS.settings.enabled ? { state: 'SENDING' } : { state: 'DISABLED', reason: 'MAIL_DISABLED' };
    return ok(EMAIL_SETTINGS);
  }],
  ['get', /^\/platform\/settings\/email\/stats$/, () => ok({
    available: true, queued: 3, last_24h: { SENT: 128, FAILED: 2, SUPPRESSED: 5 },
    last_problem: { updated_at: minutesAgo(48), event_type: 'TICKET_REPLY', to_email: 'ops@orbit.example', last_error: 'Mailbox full (552)' },
  })],
  ['post', /^\/platform\/settings\/email\/test-connection$/, () => ok({ ok: true, message: 'Connected to smtp.hostinger.com:465 (mock).' })],
  ['post', /^\/platform\/settings\/email\/test-email$/, ({ body }) => ok({ ok: true, message: `Test email queued for ${body?.to} (mock).` })],
  ['put', /^\/platform\/settings\/[^/]+$/, ({ path, body }) => {
    const row = PLATFORM_SETTINGS.find((s) => s.setting_key === decodeURIComponent(path.split('/')[3]));
    if (row) Object.assign(row, { setting_value: body?.value ?? body?.setting_value ?? body, updated_at: new Date().toISOString() });
    return ok(row);
  }],
  ['get', /^\/platform\/modules$/, ({ params }) => {
    const q = String(params?.search || '').trim().toLowerCase();
    const match = (m) => (!params?.category || m.category_code === params.category)
      && (!params?.status || (params.status === 'active' ? m.active : !m.active))
      && (params?.isCore === undefined || String(Boolean(m.is_core || m.category_code === 'BASE')) === String(params.isCore))
      && (!params?.industry || (m.configuration?.industries || []).includes(params.industry) || m.code === params.industry)
      && (!q || `${m.name} ${m.code} ${m.description}`.toLowerCase().includes(q) || (m.children || []).some((c) => `${c.name} ${c.code}`.toLowerCase().includes(q)));
    const all = MODULE_CATALOG;
    return ok({
      metrics: {
        totalModules: all.length,
        baseModules: all.filter((m) => m.category_code === 'BASE').length,
        commonModules: all.filter((m) => m.category_code === 'COMMON').length,
        industryModules: all.filter((m) => m.category_code === 'INDUSTRY').length,
        activeModules: all.filter((m) => m.active).length,
        inactiveModules: all.filter((m) => !m.active).length,
      },
      modules: all.filter(match).map(withUsage),
    });
  }],
  ['get', /^\/platform\/modules\/[^/]+$/, ({ path }) => {
    const mod = findModule(path.split('/')[3]);
    return ok(mod ? { ...mod, tenants: seed.clients.slice(0, mod.tenant_count % 6 + 1).map((c) => ({ tenant_id: c.tenant_id, tenant_name: c.company_name, company_code: c.company_code, enabled: true, source: 'PLAN' })) } : null);
  }],
  ['post', /^\/platform\/modules\/[^/]+\/(activate|deactivate)$/, ({ path }) => {
    const mod = findModule(path.split('/')[3]);
    if (mod) mod.active = path.endsWith('/activate');
    return ok(mod);
  }],
  ['patch', /^\/platform\/modules\/[^/]+$/, ({ path, body }) => {
    const mod = findModule(path.split('/')[3]);
    if (mod) Object.assign(mod, body || {});
    return ok(mod);
  }],
  ['get', /^\/platform\/tenants\/[^/]+\/modules$/, ({ path }) => {
    const id = path.split('/')[3];
    const client = seed.clients.find((c) => c.tenant_id === id) || seed.clients[0];
    const saved = TENANT_MODULES.get(client.tenant_id) || {};
    const seedOn = (code, i) => (saved[code] !== undefined ? saved[code] : (i + client.company_code.length) % 3 !== 0);
    const map = (m, i) => ({
      id: m.id, code: m.code, name: m.name, description: m.description,
      enabled: m.category_code === 'BASE' ? true : seedOn(m.code, i), source: saved[m.code] !== undefined ? 'CUSTOM' : 'PLAN',
      isCore: m.category_code === 'BASE', required: m.category_code === 'BASE', configuration: {},
      children: (m.children || []).map(map),
    });
    const cat = (code) => MODULE_CATALOG.filter((m) => m.category_code === code).map(map);
    return ok({
      tenant: { id: client.tenant_id, name: client.tenant_name || client.company_name, companyCode: client.company_code, industry: client.industry, slug: client.tenant_slug, status: client.tenant_status, plan: { name: client.plan_name, moduleAccess: ['lead_management', 'tasks', 'reports'] } },
      categories: { BASE: cat('BASE'), COMMON: cat('COMMON'), INDUSTRY: cat('INDUSTRY') },
    });
  }],
  ['put', /^\/platform\/tenants\/[^/]+\/modules$/, ({ path, body }) => {
    const id = path.split('/')[3];
    const saved = TENANT_MODULES.get(id) || {};
    (body?.modules || []).forEach((m) => { saved[m.code] = Boolean(m.enabled); });
    TENANT_MODULES.set(id, saved);
    return ok({ saved: (body?.modules || []).length });
  }],
  ['get', /^\/platform\/tenants\/[^/]+\/lead-form-permission$/, () => ok({ can_customize_lead_form: true })],
  ['get', /^\/platform\/lead-integrations\/providers$/, () => ok(LEAD_PROVIDERS)],
  ['get', /^\/platform\/tenants\/[^/]+\/lead-integrations\/overrides$/, () => ok([])],
  ['get', /^\/platform\/tenants\/[^/]+\/lead-integrations\/health$/, () => ok(LEAD_PROVIDERS.map((p, i) => ({
    provider_code: p.provider_code, total_integrations: i + 1, active_count: i + (i % 2 ? 0 : 1), error_count: i === 2 ? 1 : 0, latest_error: i === 2 ? 'Token expired' : null,
  })))],
  ['get', /^\/platform\/lead-integrations\/matrix$/, ({ params }) => {
    const reasons = ['DISABLED_FOR_CLIENT', 'ADAPTER_NOT_BUILT', 'PLATFORM_CREDENTIALS_MISSING'];
    const tenants = seed.clients.map((c, i) => {
      const on = MATRIX_SWITCH.has(c.tenant_id) ? MATRIX_SWITCH.get(c.tenant_id) : i % 4 !== 3;
      return {
        tenant_id: c.tenant_id, tenant_name: c.company_name, tenant_slug: c.tenant_slug, company_code: c.company_code, master_switch_enabled: on,
        providers: LEAD_PROVIDERS.map((p, j) => {
          const available = on && p.default_enabled && (i + j) % 5 !== 0;
          return { provider_code: p.provider_code, name: p.name, available, reason: available ? 'AVAILABLE' : !on ? 'MASTER_SWITCH_OFF' : !p.default_enabled ? 'DISABLED_PLATFORM_WIDE' : reasons[(i + j) % 3], override_state: (i + j) % 7 === 0 ? 'enabled' : 'inherit' };
        }),
      };
    }).filter((t) => !params?.status || (params.status === 'enabled' ? t.master_switch_enabled : !t.master_switch_enabled));
    return ok({ tenants, providers: LEAD_PROVIDERS });
  }],
  ['patch', /^\/platform\/tenants\/[^/]+\/lead-integrations\/master-switch$/, ({ path, body }) => {
    MATRIX_SWITCH.set(path.split('/')[3], Boolean(body?.enabled));
    return ok({ enabled: Boolean(body?.enabled) });
  }],
  ['post', /^\/platform\/lead-integrations\/bulk-override$/, ({ body }) => ok({ updated: (body?.tenantIds || []).length })],
  ['get', /^\/platform\/lead-integrations\/policy$/, () => ok({ enabled_by_default: true, allow_client_self_service: false })],
  ['get', /^\/tenant\/me$/, ({ persona }) => ok({ mobile: '+91 98400 12345', ...(persona?.user || {}), user_name: persona?.user?.user_name || persona?.user?.name, role_name: persona?.user?.role?.role_name || persona?.user?.role_name, created_at: daysAgo(120) })],
];

const MATRIX_SWITCH = new Map();

const LEAD_PROVIDERS = [
  ['meta_lead_ads', 'Meta Lead Ads', 'GA'], ['google_ads', 'Google Ads lead forms', 'GA'], ['indiamart', 'IndiaMART', 'GA'],
  ['justdial', 'Justdial', 'Beta'], ['website_form', 'Website forms', 'GA'], ['webhook', 'Generic webhook', 'GA'],
].map(([provider_code, name, release], i) => ({ provider_code, name, release, default_enabled: i !== 3 }));

const TENANT_MODULES = new Map();

// Module catalogue: BASE (required), COMMON (cross-industry), INDUSTRY (vertical packs).
const MODULE_CATALOG = (() => {
  let n = 0;
  const mk = (category_code, code, name, description, extra = {}, children = []) => {
    n += 1;
    const id = `mod-${String(n).padStart(3, '0')}`;
    return {
      id, code, name, description, category_code, active: extra.active ?? true, is_core: category_code === 'BASE',
      tenant_count: extra.tenants ?? 6 + (n * 7) % 14, sort_order: n, configuration: { industries: extra.industries || [] },
      updated_at: new Date(Date.now() - n * 86400000).toISOString(),
      children: children.map(([c, nm, d, ex = {}]) => {
        n += 1;
        return { id: `mod-${String(n).padStart(3, '0')}`, code: c, name: nm, description: d, category_code, active: ex.active ?? true, is_core: false, parent_code: code, tenant_count: ex.tenants ?? 3 + (n * 5) % 9, configuration: { industries: [] }, children: [] };
      }),
    };
  };
  return [
    mk('BASE', 'dashboard', 'Dashboard', 'Workspace overview, KPIs and quick actions.', { tenants: 18 }),
    mk('BASE', 'contacts', 'Contacts', 'People and companies with a shared timeline.', { tenants: 18 }),
    mk('BASE', 'users_roles', 'Users & roles', 'Team members, roles, hierarchy and access policies.', { tenants: 18 }),
    mk('COMMON', 'lead_management', 'Lead management', 'Capture, qualify and convert leads from every channel.', { tenants: 16 }, [
      ['lead_capture', 'Lead capture forms', 'Website and campaign forms.'],
      ['lead_scoring', 'Lead scoring', 'Rule-based scoring and grading.'],
      ['lead_integrations', 'Lead integrations', 'Meta, Google Ads, IndiaMART connectors.', { active: false, tenants: 4 }],
    ]),
    mk('COMMON', 'deals', 'Deals & pipeline', 'Stage-based pipelines with forecasting.', { tenants: 12 }),
    mk('COMMON', 'tasks', 'Tasks & follow-ups', 'Assignments, reminders and SLAs for teams.', { tenants: 17 }),
    mk('COMMON', 'communication', 'Communication', 'Mail, SMS, calling and WhatsApp in one inbox.', { tenants: 11 }, [
      ['comm_mail', 'Mail', 'Shared inbox and tracked email.'],
      ['comm_sms_msg91', 'SMS (MSG91)', 'Transactional and promotional SMS.'],
      ['comm_calling', 'Calling', 'Click-to-call and call logging.'],
      ['comm_whatsapp', 'WhatsApp', 'WhatsApp Business conversations.', { tenants: 5 }],
    ]),
    mk('COMMON', 'reports', 'Reports & analytics', 'Dashboards, exports and scheduled reports.', { tenants: 14 }),
    mk('COMMON', 'catalog', 'Products & services', 'Catalogue, pricing, tax and billing types.', { tenants: 9 }),
    mk('COMMON', 'meetings', 'Meetings', 'Calendar sync and video meetings.', { tenants: 7, active: false }),
    mk('INDUSTRY', 'education', 'Education management', 'Admissions, courses, batches and counselling.', { tenants: 4, industries: ['education'] }),
    mk('INDUSTRY', 'healthcare', 'Healthcare CRM', 'Patients, appointments, doctors and prescriptions.', { tenants: 3, industries: ['healthcare'] }, [
      ['hc_appointments', 'Appointments', 'Doctor schedules and booking.'],
      ['hc_records', 'Patient records', 'Visits, notes and documents.'],
    ]),
    mk('INDUSTRY', 'field_sales', 'Field force management', 'Beat plans, visits, attendance and expenses.', { tenants: 5, industries: ['field_sales'] }, [
      ['ff_visits', 'Visits & beat plans', 'Route planning and check-ins.'],
      ['ff_expenses', 'Expenses', 'Claims and approvals.'],
    ]),
    mk('INDUSTRY', 'sales_operations', 'Sales operations', 'Territories, quotas and incentive tracking.', { tenants: 2, industries: ['sales_operations'], active: false }),
    mk('INDUSTRY', 'banking', 'Banking', 'Loan leads, KYC checklists and branch routing.', { tenants: 1, industries: ['banking'] }),
  ];
})();

// Tenant usage rows for the module details dialog.
const withUsage = (m) => ({
  ...m,
  tenant_usage: seed.clients.slice(0, Math.min(seed.clients.length, m.tenant_count || 0)).slice(0, 6).map((c, i) => ({
    tenant_id: c.tenant_id, tenant_name: c.company_name, company_code: c.company_code, industry_type: c.industry, source: ['PLAN', 'CUSTOM', 'ADDON'][i % 3],
  })),
  children: (m.children || []).map(withUsage),
});

const findModule = (id) => {
  const walk = (list) => list.reduce((found, m) => found || (m.id === id || m.code === id ? m : walk(m.children || [])), null);
  return walk(MODULE_CATALOG);
};

// ── Communication providers (platform) ───────────────────────────────────────
const ZOOM_STATUS = {
  configured: true, connected: true, oauthMode: 'confidential', zoomEmail: 'platform@onecrm.example',
  localPublicClientId: 'dev_PKCE_7hQ2', productionClientId: 'prod_Zm91Kc', productionClientSecretConfigured: true,
  registeredRedirectUri: 'https://api.onecrm.example/api/platform/meetings/zoom/callback',
};
const ZOOM_MEETINGS = [
  ['Quarterly business review · Acme Academy', 0.15, 60], ['Onboarding call · Nova Retail', 0.3, 30], ['SLA escalation sync', 1.1, 45],
  ['Product demo · Harbor Insurance', 1.4, 30], ['Renewal discussion · Zenith Support', 3.2, 45], ['Support team stand-up', 4.05, 15],
].map(([topic, days, duration], i) => ({
  id: String(8812345670 + i), topic, duration, join_url: `https://zoom.us/j/88123456${70 + i}`,
  start_time: new Date(Math.floor((Date.now() + days * 86400000) / 1800000) * 1800000).toISOString(),
}));
const PROVIDER_CONFIGS = {
  google: { configured: true, clientId: '1048-meet.apps.googleusercontent.com', clientSecretConfigured: true },
  zoho: { configured: false, accountsServer: 'https://accounts.zoho.in' },
  outlook: { configured: true, clientId: '6b1f-teams-entra', clientSecretConfigured: true },
};
const MAIL_CONFIGS = {
  gmail: { configured: true, clientId: '2231-mail.apps.googleusercontent.com', secretConfigured: true },
  zoho_mail: { configured: false, accountsServer: 'https://accounts.zoho.com' },
  outlook_mail: { configured: true, clientId: '9c4e-mail-entra', secretConfigured: true },
};

const SMS_OPTIONS = {
  providers: [
    { key: 'msg91', name: 'MSG91', fields: [{ name: 'authKey', label: 'Auth key', type: 'secret', required: true, help: 'From MSG91 → API → Auth key.' }] },
    { key: 'textlocal', name: 'Textlocal', fields: [{ name: 'apiKey', label: 'API key', type: 'secret', required: true }, { name: 'username', label: 'Account email', type: 'text', required: false }] },
  ],
  variableSources: [
    { value: '', label: 'Typed by the sender' }, { value: 'lead.name', label: 'Lead name' }, { value: 'lead.phone', label: 'Lead phone' },
    { value: 'lead.email', label: 'Lead email' }, { value: 'company.name', label: 'Company name' }, { value: 'user.name', label: 'Sender name' },
  ],
};
const SMS_STATUS_CYCLE = ['active', 'validated', 'active', 'error', 'suspended', null, 'active', 'not_enabled'];
const SMS_SETUPS = {};
function smsTenants() { return seed.clients.slice(0, 10); }
function smsSetupFor(tenantId) {
  if (SMS_SETUPS[tenantId]) return SMS_SETUPS[tenantId];
  const clients = smsTenants();
  const index = Math.max(0, clients.findIndex((c) => String(c.tenant_id) === String(tenantId)));
  const client = clients[index] || clients[0];
  const name = client.company_name || client.tenant_name || `Company ${index + 1}`;
  const status = SMS_STATUS_CYCLE[index % SMS_STATUS_CYCLE.length];
  const enabled = status !== 'not_enabled';
  const sender = name.replace(/[^A-Za-z]/g, '').slice(0, 6).toUpperCase();
  SMS_SETUPS[tenantId] = {
    tenant: { tenantId: client.tenant_id, tenantName: name, companyCode: client.company_code },
    smsEnabled: enabled,
    entitledProviderKey: enabled ? 'msg91' : null,
    entitledProviderName: enabled ? 'MSG91' : null,
    config: enabled && status ? {
      status, providerKey: 'msg91', providerName: 'MSG91', senderId: sender, dltEntityId: '1201159' + String(482731 + index), defaultCountryCode: '91',
      hasCredentials: true, publicCredentials: {}, lastError: status === 'error' ? 'MSG91 rejected the auth key (401). Ask the company for a fresh key.' : null,
      updatedAt: new Date(Date.now() - index * 86400000).toISOString(),
    } : null,
    templates: enabled && status ? [
      { templateId: `tpl-${index}-1`, name: 'Lead welcome', providerTemplateId: `6512${index}a01`, dltTemplateId: `1107${index}6001`, body: 'Hi ##name##, thanks for your interest in ##company##. Our team will call you shortly.', variables: [{ key: 'name', label: 'Lead name', mapTo: 'lead.name' }, { key: 'company', label: 'Company', mapTo: 'company.name' }], isActive: true },
      { templateId: `tpl-${index}-2`, name: 'Appointment reminder', providerTemplateId: `6512${index}a02`, dltTemplateId: `1107${index}6002`, body: 'Reminder: your appointment with ##agent## is on ##date##. Reply STOP to opt out.', variables: [{ key: 'agent', label: 'Agent', mapTo: 'user.name' }, { key: 'date', label: 'Date', mapTo: '' }], isActive: index % 2 === 0 },
    ] : [],
  };
  return SMS_SETUPS[tenantId];
}
function smsTenantRow(client) {
  const s = smsSetupFor(client.tenant_id);
  return {
    tenantId: s.tenant.tenantId, tenantName: s.tenant.tenantName, companyCode: s.tenant.companyCode, smsEnabled: s.smsEnabled,
    status: s.smsEnabled ? (s.config ? s.config.status : 'not_set_up') : 'not_enabled', senderId: s.config?.senderId || null,
    providerKey: s.config?.providerKey || null, templateCount: s.templates.filter((t) => t.isActive).length, lastError: s.config?.lastError || null,
  };
}

const CALL_STATUS_CYCLE = ['active', 'ready', 'active', 'suspended', 'active', null, 'not_enabled', 'active', 'error', 'active'];
const CALL_SETUPS = {};
function callSetupFor(tenantId) {
  if (CALL_SETUPS[tenantId]) return CALL_SETUPS[tenantId];
  const clients = smsTenants();
  const index = Math.max(0, clients.findIndex((c) => String(c.tenant_id) === String(tenantId)));
  const client = clients[index] || clients[0];
  const name = client.company_name || client.tenant_name || `Company ${index + 1}`;
  const status = CALL_STATUS_CYCLE[index % CALL_STATUS_CYCLE.length];
  const enabled = status !== 'not_enabled';
  const people = seed.tenantUsers.slice(0, 5);
  const accounts = enabled && status ? [0, 1].slice(0, index % 3 === 0 ? 2 : 1).map((a) => {
    const accountId = `acct-${index}-${a}`;
    const accountName = a === 0 ? 'Primary TCN' : 'Collections TCN';
    const lines = [0, 1, 2].slice(0, 2 + (a === 0 ? 1 : 0)).map((l) => ({
      lineId: `line-${index}-${a}-${l}`, accountId, accountName, name: ['Sales desk', 'Support desk', 'Renewals'][l], profileName: ['Sales desk', 'Support desk', 'Renewals'][l],
      callerId: `+91 44 4${index}0${a}${l} 2${l}00`, clientSid: `CS${7310 + index * 10 + l}`, agentSid: `AG${5100 + l}`, huntGroupSid: `HG${210 + a}`,
      extension: String(201 + l), isDefault: l === 0, isActive: true, isConnected: l !== 2, signedIn: l === 0, hasWebhookSecret: l !== 1, softphoneUsername: `agent${l + 1}@tcn`,
    }));
    return { accountId, name: accountName, clientId: `tcn_client_${index}${a}`, authUrl: 'https://auth.tcn.com/token', apiBaseUrl: 'https://api.tcn.com', redirectUri: 'https://api.onecrm.example/api/calling/tcn/callback', isDefault: a === 0, status: 'active', connectedAgentsCount: 2 + a, hasClientSecret: true, hasFallbackRefreshToken: a === 0, lines };
  }) : [];
  const lines = accounts.flatMap((a) => a.lines);
  CALL_SETUPS[tenantId] = {
    tenant: { tenantId: client.tenant_id, tenantName: name, companyCode: client.company_code },
    callingEnabled: enabled,
    config: enabled && status ? { status, lastError: status === 'error' ? 'TCN rejected the client secret for Collections TCN.' : null } : null,
    accounts, lines,
    agents: lines.length ? people.slice(0, 3 + (index % 2)).map((u, i) => ({ userId: u.user_id, name: u.user_name, email: u.email, lineId: lines[i % lines.length].lineId, agentSid: `AG${5100 + i}`, needsReconnect: i === 2 })) : [],
    dialer: { hasToken: index % 2 === 0, importTemplate: '4021', scheduleTemplate: '4022', country: 'India', columns: 'Phone Number,Customer Name,Lead Code', backofficeUrl: 'https://sg.tcnp3.com/backoffice' },
    defaults: { authUrl: 'https://auth.tcn.com/token', apiBaseUrl: 'https://api.tcn.com' },
    webhookUrls: { callResult: `https://api.onecrm.example/api/webhooks/tcn/${client.tenant_id}/call-result` },
  };
  return CALL_SETUPS[tenantId];
}
function callTenantRow(tenantId) {
  const s = callSetupFor(tenantId);
  return { tenantId: s.tenant.tenantId, tenantName: s.tenant.tenantName, companyCode: s.tenant.companyCode, callingEnabled: s.callingEnabled, status: s.callingEnabled ? (s.config ? s.config.status : 'not_set_up') : 'not_enabled', lineCount: s.lines.length, agentCount: s.agents.length };
}
function callUsersFor(tenantId) {
  const s = callSetupFor(tenantId);
  return seed.tenantUsers.slice(0, 7).map((u, i) => {
    const agent = s.agents.find((a) => a.userId === u.user_id);
    return { userId: u.user_id, id: u.user_id, name: u.user_name, email: u.email, roleName: u.role_name || ['Sales Manager', 'Sales Executive', 'Support Agent'][i % 3], status: 'active', lines: agent ? [agent.lineId] : [], connections: agent ? [{ lineId: agent.lineId, signedIn: !agent.needsReconnect }] : [] };
  });
}

// WhatsApp (Meta Cloud API) mock state, platform + workspace.
const WA_PLATFORM = { configured: true, appId: '1048213377120', appSecretConfigured: true, signupConfigId: '880145521903', graphVersion: 'v26.0', verifyTokenConfigured: true, webhookPublic: true, webhookUrl: 'https://api.onecrm.example/api/webhooks/whatsapp' };
let WA_TENANTS = null;
function waTenants() {
  if (!WA_TENANTS) WA_TENANTS = smsTenants().map((c, i) => ({ tenantId: c.tenant_id, tenantName: c.company_name || c.tenant_name, enabled: i % 3 !== 2, connected: i % 3 === 0, phoneNumber: i % 3 === 0 ? `+91 98${String(40000000 + i * 1371).slice(0, 8)}` : null }));
  return WA_TENANTS;
}
const WA_CONNECTION = { configured: true, connected: true, appId: '1048213377120', signupConfigId: '880145521903', graphVersion: 'v26.0', businessName: 'Acme Academy', phoneNumber: '+91 98400 12345' };
const WA_RECIPIENTS = [
  ['Priya Sharma', 'Website enquiry', 'priya.sharma@example.com', '+91 98450 11223'],
  ['Rahul Verma', 'Annual plan renewal', 'rahul.v@example.com', '+91 99000 44556'],
  ['Ananya Iyer', 'Demo request', 'ananya@example.com', '+91 98840 77889'],
  ['Karthik Nair', 'Campus visit', null, '+91 97420 33445'],
  ['Meera Pillai', 'Pricing question', 'meera.p@example.com', '+91 90030 66778'],
  ['Arjun Reddy', 'Referral lead', 'arjun.r@example.com', '+91 93800 99001'],
  ['Sneha Kapoor', 'Trade show', 'sneha.k@example.com', '+91 98110 22334'],
].map(([personName, leadName, email, phone], i) => ({ leadId: `lead-wa-${i + 1}`, personName, leadName, email, phone }));
const waAgo = (min) => new Date(Date.now() - min * 60000).toISOString();
let waMsgSeq = 100;
const WA_MESSAGES = [
  ['lead-wa-1', 'inbound', 'Hi, I filled the form on your website. Can you share the course fee details?', 190, 'read'],
  ['lead-wa-1', 'outbound', 'Hello Priya! Thanks for reaching out. The full programme is ₹48,000 with an EMI option.', 182, 'read'],
  ['lead-wa-1', 'inbound', 'Great, is there a weekend batch?', 40, 'read'],
  ['lead-wa-2', 'outbound', 'Hi Rahul, your annual plan renews on 15 Dec. Reply YES to confirm.', 1500, 'delivered'],
  ['lead-wa-3', 'inbound', 'Can we schedule the demo for Thursday 4 PM?', 12, 'read'],
  ['lead-wa-3', 'outbound', 'Thursday 4 PM works. I have sent a calendar invite.', 8, 'sent'],
  ['lead-wa-5', 'inbound', 'Do you offer group discounts?', 2900, 'read'],
].map(([lead_id, direction, body, min, status]) => ({ message_id: `wamid.${waMsgSeq++}`, lead_id, direction, body, message_type: 'text', status, timestamp: waAgo(min) }))
  .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
const WA_TEMPLATES = [
  { id: 'wa-1', status: 'APPROVED', name: 'welcome_enquiry', language: 'en', category: 'MARKETING', components: [{ type: 'BODY', text: 'Hi {{1}}, thanks for your interest in {{2}}. Our counsellor will call you shortly.' }] },
  { id: 'wa-2', status: 'APPROVED', name: 'demo_reminder', language: 'en', category: 'UTILITY', components: [{ type: 'BODY', text: 'Reminder: your demo is scheduled for {{1}}. Reply to reschedule.' }] },
  { id: 'wa-3', status: 'PENDING', name: 'renewal_notice', language: 'en', category: 'UTILITY', components: [{ type: 'BODY', text: 'Your plan renews soon. Reply YES to continue without interruption.' }] },
];
const WA_CAMPAIGNS = [
  { campaignId: 'wac-3', name: 'December batch launch', templateName: 'welcome_enquiry', status: 'completed', createdAt: waAgo(60 * 26), totalRecipients: 64, accepted: 64, delivered: 61, read: 44, failed: 3 },
  { campaignId: 'wac-2', name: 'Demo follow-up', templateName: 'demo_reminder', status: 'sending', createdAt: waAgo(35), totalRecipients: 18, accepted: 12, delivered: 9, read: 4, failed: 0 },
  { campaignId: 'wac-1', name: 'Renewal reminders', templateName: 'renewal_notice', status: 'completed_with_errors', createdAt: waAgo(60 * 24 * 6), totalRecipients: 40, accepted: 40, delivered: 35, read: 30, failed: 5 },
];

// Workspace integrations, mail inbox, meetings and calendar notes.
const TENANT_INTEGRATIONS = [
  ['zoom', 'Zoom', true, 'meet@acme-academy.com'],
  ['google_meet', 'Google Meet', true, 'calendar@acme-academy.com'],
  ['microsoft_teams', 'Outlook / Microsoft Teams', false, null],
  ['gmail', 'Gmail', true, 'sales@acme-academy.com'],
  ['outlook_mail', 'Outlook Mail', true, 'admissions@acme-academy.com'],
  ['zoho_mail', 'Zoho Mail', false, null],
  ['whatsapp', 'WhatsApp', true, null],
  ['sms', 'SMS', true, null],
  ['calling', 'Calling', true, null],
].map(([key, name, connected, accountEmail]) => ({ key, code: key.toUpperCase(), name, connected, configured: true, supported: true, accountEmail, ...(key === 'whatsapp' ? { appId: '1048213377120', signupConfigId: '880145521903', graphVersion: 'v26.0' } : {}) }));
const tiAgo = (min) => new Date(Date.now() - min * 60000).toISOString();
const tiAhead = (min) => new Date(Date.now() + min * 60000).toISOString();
let MAIL_CONVERSATIONS = null;
function mailConversations() {
  if (MAIL_CONVERSATIONS) return MAIL_CONVERSATIONS;
  const threads = [
    ['Fee structure for the 2027 batch', ['Could you send the detailed fee structure and scholarship options?', 'Sure — attached is the 2027 fee sheet. Scholarships of up to 30% are available.', 'Thanks! Is the EMI option interest-free?'], 1, 'gmail', 34],
    ['Demo follow-up', ['Thank you for the demo yesterday. Our team liked the reporting module.', 'Glad to hear it! Shall I set up a trial workspace for your team?'], 0, 'outlook_mail', 180],
    ['Invoice INV-2026-118', ['Please find the invoice for November attached.'], 0, 'gmail', 600],
    ['Campus visit on Saturday', ['Can we bring two parents along for the campus visit?', 'Absolutely, I have added three visitor passes.', 'Perfect, see you at 11.'], 2, 'gmail', 1440],
    ['Renewal quote', ['We would like a quote for 40 seats for next year.'], 1, 'outlook_mail', 2900],
    ['Partnership proposal', ['Sharing our partnership deck for your review.', 'Thanks, we will review and revert by Friday.'], 0, 'gmail', 5000],
  ];
  MAIL_CONVERSATIONS = threads.map(([subject, bodies, unread, provider, min], i) => {
    const lead = seed.leads[i];
    const account = TENANT_INTEGRATIONS.find((p) => p.key === provider).accountEmail;
    const messages = bodies.map((body, j) => {
      const outbound = j % 2 === 1;
      return { id: `mail-${i}-${j}`, threadId: `thr-${i}`, from: outbound ? account : lead.email, to: outbound ? lead.email : account, subject: j ? `Re: ${subject}` : subject, body, sentAt: tiAgo(min + (bodies.length - j) * 45), unread: !outbound && j >= bodies.length - unread, outbound, attachments: i === 2 || (i === 0 && j === 1) ? [{ name: i === 2 ? 'INV-2026-118.pdf' : 'fee-structure-2027.pdf' }] : [] };
    });
    return { id: `conv-${i}`, provider, threadId: `thr-${i}`, threadIds: [`thr-${i}`], leadId: lead.id, leadName: lead.name, leadEmail: lead.email, subject, preview: bodies[bodies.length - 1], latestAt: messages[messages.length - 1].sentAt, unreadCount: unread, messages };
  });
  return MAIL_CONVERSATIONS;
}
const MAIL_CAMPAIGNS = [
  { campaignId: 'mc-2', name: 'December open house', provider: 'gmail', status: 'completed', total: 120, sent: 118, opened: 71, opens: 96, clicked: 24, clicks: 31, bounced: 2, unsubscribed: 1, failed: 2, createdAt: tiAgo(60 * 30) },
  { campaignId: 'mc-1', name: 'Scholarship announcement', provider: 'outlook_mail', status: 'completed', total: 80, sent: 80, opened: 52, opens: 64, clicked: 19, clicks: 22, bounced: 0, unsubscribed: 0, failed: 0, createdAt: tiAgo(60 * 24 * 8) },
];
let MAIL_SUPPRESSIONS = [{ email: 'no-reply@example.com', reason: 'Do not email', createdAt: tiAgo(60 * 24 * 3) }];
let MEETING_RECORDS = null;
function meetingRecords() {
  if (MEETING_RECORDS) return MEETING_RECORDS;
  const topics = ['Product demo', 'Fee discussion', 'Campus walkthrough', 'Renewal review', 'Onboarding call', 'Counselling session', 'Pricing Q&A', 'Kick-off'];
  MEETING_RECORDS = topics.map((topic, i) => {
    const lead = seed.leads[i + 2]; const owner = seed.tenantUsers[i % 5];
    const offset = [-2880, -60, 90, 240, 1500, 2950, 4400, 8700][i];
    return { id: `mtg-${i + 1}`, meeting_record_id: `mr-${i + 1}`, provider: i % 3 === 2 ? 'google_meet' : 'zoom', topic, lead_id: lead.id, lead_name: lead.name, lead_email: lead.email, assigned_to: owner.user_id, assigned_to_name: owner.user_name, start_time: tiAhead(offset), duration: [30, 45, 60, 30, 30, 45, 15, 60][i], join_url: `https://zoom.example/j/8${i}41${i}22`, is_active: i !== 5, agenda: '' };
  });
  return MEETING_RECORDS;
}
function dialerCampaign(campaignId, name, status, scale, description) {
  const n = (k) => Math.round(k * scale);
  const stats = { total: n(100), queued: n(4), waiting: n(14), connected: n(30 + scale * 4), noAnswer: n(30 - scale * 3), busy: n(9), failed: n(6), blocked: n(3), notSent: n(4) };
  return { campaignId, name, description: description || null, status, stats, createdAt: tiAgo(scale * 900 + 120), createdBy: seed.tenantUsers[Math.round(scale) % 4].user_name, lastPushedAt: scale ? tiAgo(60) : null,
    uploads: scale ? [
      { uploadId: `${campaignId}-u1`, source: 'file', fileName: `${name.toLowerCase().replace(/\W+/g, '-')}.xlsx`, status: 'sent', totalRows: n(80) + 6, validRows: n(80), sentRows: n(80), invalidRows: 4, duplicateRows: 2, leadsCreated: n(12), createdAt: tiAgo(scale * 900), createdBy: seed.tenantUsers[1].user_name },
      { uploadId: `${campaignId}-u2`, source: 'leads', fileName: null, status: status === 'active' ? 'sending' : 'sent', totalRows: n(20), validRows: n(20), sentRows: n(14), invalidRows: 0, duplicateRows: 0, leadsCreated: 0, createdAt: tiAgo(90), createdBy: seed.tenantUsers[2].user_name },
    ] : [] };
}
let DIALER_CAMPAIGNS = null;
function dialerCampaigns() {
  if (!DIALER_CAMPAIGNS) DIALER_CAMPAIGNS = [['November admissions follow-up', 'active', 4.2, 'Enquiries from the website form'], ['Scholarship callbacks', 'active', 1.8, null], ['Renewal reminders Q4', 'archived', 3.1, 'Existing customers'], ['Trade show leads', 'archived', .9, null]].map(([name, status, scale, d], i) => dialerCampaign(`dc-${i + 1}`, name, status, scale, d));
  return DIALER_CAMPAIGNS;
}
const DIALER_CONTACTS = {};
function dialerContacts(c) {
  if (!DIALER_CONTACTS[c.campaignId]) {
    const order = ['connected', 'no_answer', 'connected', 'sent', 'busy', 'connected', 'queued', 'failed', 'connected', 'no_answer', 'blocked', 'connected', 'invalid', 'sent', 'connected', 'not_sent'];
    DIALER_CONTACTS[c.campaignId] = Array.from({ length: Math.min(c.stats.total, 60) }, (_, i) => {
      const status = order[i % order.length]; const lead = seed.leads[i % seed.leads.length];
      return { contactId: `${c.campaignId}-k${i}`, phone: `+91 9${String(845000000 + i * 104729).slice(0, 9)}`, name: i % 5 === 3 ? null : lead.name, leadId: i % 3 === 0 ? lead.id : null, leadName: lead.name, status, attempts: ['queued', 'sent'].includes(status) ? 0 : 1 + (i % 3), lastCalledAt: ['queued', 'sent'].includes(status) ? null : tiAgo(i * 17 + 5), lastResult: { connected: 'Answered · 2m 14s', no_answer: 'Rang out', busy: 'Line busy' }[status] || null, error: { failed: 'Carrier error', invalid: 'Not a valid mobile number', blocked: 'On the do-not-call list', not_sent: 'Duplicate in list' }[status] || null };
    });
  }
  return DIALER_CONTACTS[c.campaignId];
}
let CALL_LOGS = null;
function callLogs() {
  if (CALL_LOGS) return CALL_LOGS;
  const statuses = ['completed', 'completed', 'no_answer', 'completed', 'missed', 'busy', 'completed', 'failed', 'completed', 'completed', 'missed', 'no_answer', 'completed', 'rejected', 'completed', 'completed', 'busy', 'completed', 'missed', 'completed', 'completed', 'no_answer', 'completed', 'completed'];
  CALL_LOGS = statuses.map((status, i) => {
    const lead = seed.leads[i % seed.leads.length]; const agent = seed.tenantUsers[1 + (i % 4)]; const mgr = seed.tenantUsers[0];
    const inbound = status === 'missed' || i % 4 === 1;
    const dur = status === 'completed' ? 45 + ((i * 97) % 520) : 0;
    return { id: `call-${1000 + i}`, lead_id: lead.id, lead_code: `LD-${String(10234 + i * 7)}`, lead_name: lead.name, lead_phone: `+91 9${String(845000000 + i * 104729).slice(0, 9)}`, type: inbound ? 'inbound' : 'outbound', status, duration_seconds: dur, ended_by: dur ? ['agent', 'customer'][i % 2] : (status === 'missed' ? 'customer' : 'system'), has_recording: dur > 0 && i % 3 !== 2, recording_url: null, manager: mgr.user_name, manager_id: mgr.user_id, telecaller: agent.user_name, telecaller_id: agent.user_id, campaign_id: i % 5 === 0 ? `dc-${1 + (i % 2)}` : null, caller_id: ['+91 80 4710 2200', '+91 44 4000 1100'][i % 2], started_at: tiAgo(i * 38 + 4), end_reason: status === 'failed' ? 'Carrier rejected the call' : null, transfer: i === 6 ? { to: seed.tenantUsers[3].user_name, type: 'agent', status: 'completed', conferenced: false } : null };
  });
  return CALL_LOGS;
}
let TENANT_SMS = null;
function tenantSmsMessages() {
  if (TENANT_SMS) return TENANT_SMS;
  const bodies = ['Hi {n}, thanks for your interest in Acme Academy. Our counsellor will call you shortly.', 'Reminder: your campus visit is on Saturday at 11 AM. Reply STOP to opt out.', 'Hi {n}, your fee receipt for December has been emailed to you.', 'Your demo is confirmed for Thursday 4 PM. See you then!', 'Hi {n}, scholarships of up to 30% are open until 20 Dec.'];
  const statuses = ['delivered', 'delivered', 'sent', 'delivered', 'failed', 'queued', 'delivered', 'rejected', 'delivered', 'unknown', 'delivered', 'sent', 'delivered', 'delivered'];
  TENANT_SMS = statuses.map((status, i) => {
    const lead = seed.leads[i]; const by = seed.tenantUsers[i % 4];
    return { message_id: `sms-${i + 1}`, lead_id: i === 9 ? null : lead.id, lead_name: lead.name, recipient: `91${String(9845011223 + i * 7311)}`, body: bodies[i % bodies.length].replace('{n}', lead.name.split(' ')[0]), status, error_message: status === 'failed' ? 'Handset unreachable' : status === 'rejected' ? 'Number is on the DND registry' : null, sent_by_name: by.user_name, sent_at: tiAgo(i * 95 + 6) };
  });
  return TENANT_SMS;
}
let CAL_NOTES = null;
function calendarNotes() {
  if (!CAL_NOTES) {
    const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); };
    CAL_NOTES = [[0, 'Send proposal to Ananya'], [2, 'Prepare demo deck'], [5, 'Quarterly review with team'], [-3, 'Follow up on invoice INV-118']].map(([n, text], i) => ({ note_id: `note-${i + 1}`, note_date: d(n), note_text: text }));
  }
  return CAL_NOTES;
}

const PLATFORM_SETTINGS = [
  ['platform_name', 'ONE CRM'],
  ['support_email', 'support@onecrm.example'],
  ['default_timezone', 'Asia/Kolkata'],
  ['maintenance_mode', false],
  ['security_policy', { session_timeout_minutes: 30, enforce_mfa: true, password_min_length: 10 }],
  ['file_upload_limits', { max_file_mb: 25, allowed_types: ['pdf', 'png', 'jpg', 'xlsx'] }],
  ['ticket_defaults', { auto_close_days: 7, reopen_window_days: 14 }],
  ['payment_gateway_keys', null, true],
].map(([key, value, encrypted], i) => ({
  id: `ps-${i + 1}`, setting_key: key, setting_value: value, is_encrypted: Boolean(encrypted), updated_at: new Date(Date.now() - (i + 1) * 86400000 * 3).toISOString(),
}));

const EMAIL_SETTINGS = {
  settings: {
    enabled: true, host: 'smtp.hostinger.com', port: 465, encryption: 'ssl', username: 'tickets@onecrm.example',
    from_address: 'tickets@onecrm.example', from_name: 'ONE CRM Support', redirect_to: 'qa-inbox@onecrm.example',
    platform_app_url: 'https://admin.onecrm.example', client_portal_protocol: 'https', client_portal_port: '',
  },
  status: { state: 'SENDING' },
  password_set: true, password_source: 'portal', encryption_key_configured: true, password_unreadable: false,
  redirect_required: true, environment: 'staging',
};

// Platform audit trail: ~40 events over the last 9 days.
const AUDIT_LOGS = (() => {
  const people = [
    { name: 'Sanjay Rao', email: 'superadmin@demo.com', id: 'pu-1' },
    { name: 'Divya Menon', email: 'support@demo.com', id: 'pu-2' },
    { name: 'Arun Kumar', email: 'arun.kumar@demo.com', id: 'pu-3' },
  ];
  const templates = [
    ['CLIENT_CREATED', 'CREATE', 'CLIENTS', 'TENANT', () => ({ client: { name: 'Helix Labs', email: 'admin@helix.example', status: 'ACTIVE' } }), null],
    ['CLIENT_SUSPENDED', 'UPDATE', 'CLIENTS', 'TENANT', () => ({ client: { name: 'Summit Realty', status: 'SUSPENDED' } }), () => ({ client: { name: 'Summit Realty', status: 'ACTIVE' } })],
    ['PLATFORM_USER_CREATED', 'CREATE', 'USERS', 'PLATFORM_USER', () => ({ user: { name: 'Meera Pillai', email: 'meera@demo.com', role: 'support_agent' } }), null],
    ['PLATFORM_USER_UPDATED', 'UPDATE', 'USERS', 'PLATFORM_USER', () => ({ user: { name: 'Arun Kumar', role: 'support_manager', is_active: true } }), () => ({ user: { name: 'Arun Kumar', role: 'support_agent', is_active: true } })],
    ['PLATFORM_USER_DELETED', 'DELETE', 'USERS', 'PLATFORM_USER', () => null, () => ({ user: { name: 'Temp Contractor', email: 'temp@demo.com' } })],
    ['LOGIN_SUCCESS', 'SECURITY', 'AUTH', 'PLATFORM_USER', () => null, null],
    ['LOGIN_FAILED', 'SECURITY', 'AUTH', 'PLATFORM_USER', () => ({ reason: 'Invalid password', attempts: 3 }), null],
    ['MODULE_ASSIGNED', 'UPDATE', 'MODULES', 'TENANT', () => ({ client: { name: 'Acme Health', module: 'calling', enabled: true } }), () => ({ client: { name: 'Acme Health', module: 'calling', enabled: false } })],
    ['SLA_POLICY_UPDATED', 'UPDATE', 'SLA', 'SLA_POLICY', () => ({ priority: 'HIGH', response_minutes: 30 }), () => ({ priority: 'HIGH', response_minutes: 60 })],
    ['DEPARTMENT_CREATED', 'CREATE', 'DEPARTMENTS', 'DEPARTMENT', () => ({ name: 'Onboarding', is_active: true }), null],
    ['SETTINGS_UPDATED', 'UPDATE', 'SETTINGS', 'SETTINGS', () => ({ session_timeout_minutes: 30, enforce_mfa: true }), () => ({ session_timeout_minutes: 60, enforce_mfa: false })],
    ['TICKET_ESCALATED', 'UPDATE', 'TICKETS', 'TICKET', () => ({ ticket_number: 'TCK-1042', priority: 'URGENT' }), () => ({ ticket_number: 'TCK-1042', priority: 'HIGH' })],
  ];
  return Array.from({ length: 42 }, (_, i) => {
    const [action, category, module, entity, next, prev] = templates[(i * 5) % templates.length];
    const who = people[i % people.length];
    const minutes = 14 + i * 297 + (i % 4) * 23;
    return {
      platform_audit_log_id: `pal-${String(1000 + i)}`,
      action, category, module, entity_type: entity,
      entity_id: `${entity.toLowerCase().slice(0, 3)}-${(7919 * (i + 3)) % 9973}`,
      platform_user_id: who.id,
      performedBy: { name: who.name, email: who.email },
      ip_address: `10.24.${(i * 7) % 255}.${(i * 13) % 255}`,
      user_agent: i % 3 ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0' : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Safari/17.5',
      new_data: next(),
      old_data: prev ? prev() : null,
      created_at: new Date(Date.now() - minutes * 60000).toISOString(),
    };
  });
})();

// ── Generic CRUD fallback ────────────────────────────────────────────────────
function generic(method, path, body) {
  const segs = path.split('/').filter(Boolean);
  const last = segs[segs.length - 1] || '';
  const hasId = isIdSegment(last);
  const collectionPath = hasId ? `/${segs.slice(0, -1).join('/')}` : path;

  if (method === 'get') {
    if (hasId) {
      const rows = getCollection(collectionPath);
      const found = rows.find((r) => String(rowId(r)) === last) || { ...genericRow(singular(segs[segs.length - 2] || 'item'), 0), id: last };
      return ok(found);
    }
    // Sub-resource of a record (e.g. /tickets/ticket-1/messages) or a plain list.
    return listBody(getCollection(collectionPath));
  }

  if (method === 'post' && !hasId) {
    const rows = getCollection(collectionPath);
    const entity = singular(last);
    const id = `${entity}-${Date.now()}`;
    const created = { ...genericRow(entity, rows.length), ...body, id, [`${entity}_id`]: id, created_at: new Date().toISOString() };
    rows.unshift(created);
    return { ...ok(created), message: 'Created (mock)' };
  }

  if ((method === 'put' || method === 'patch') && hasId) {
    const rows = getCollection(collectionPath);
    const row = rows.find((r) => String(rowId(r)) === last);
    if (row) Object.assign(row, body, { updated_at: new Date().toISOString() });
    return { ...ok(row || { id: last, ...body }), message: 'Updated (mock)' };
  }

  if (method === 'delete' && hasId) {
    const rows = getCollection(collectionPath);
    const idx = rows.findIndex((r) => String(rowId(r)) === last);
    if (idx >= 0) rows.splice(idx, 1);
    return { ...ok({ id: last, deleted: true }), message: 'Deleted (mock)' };
  }

  // Actions like /:id/status, /:id/assign, /bulk, /test, etc.
  // If the parent is a record, apply the body to it so status toggles stick.
  if (segs.length >= 2 && isIdSegment(segs[segs.length - 2])) {
    const id = segs[segs.length - 2];
    const rows = getCollection(`/${segs.slice(0, -2).join('/')}`);
    const row = rows.find((r) => String(rowId(r)) === id);
    if (row && body && typeof body === 'object') Object.assign(row, body);
    return ok(row || { id, ...body });
  }
  return ok({ ...body, id: `${singular(last)}-${Date.now()}` });
}

// ── Adapter ──────────────────────────────────────────────────────────────────
export async function mockAdapter(config) {
  const method = String(config.method || 'get').toLowerCase();
  const rawUrl = config.url || '';
  const path = ('/' + rawUrl.replace(/^https?:\/\/[^/]+/, '').replace(/^\/?api(\/v1)?\//, '').replace(/^\//, '')).split('?')[0].replace(/\/+$/, '') || '/';
  const query = Object.fromEntries(new URLSearchParams(rawUrl.split('?')[1] || ''));
  const params = { ...query, ...(config.params || {}) };
  const body = parseBody(config.data);
  const persona = personaFromConfig(config);

  await new Promise((r) => setTimeout(r, LATENCY_MS));

  let result;
  if (config.responseType === 'blob' || config.responseType === 'arraybuffer') {
    const blob = new Blob(['Mock file content'], { type: 'text/plain' });
    result = config.responseType === 'blob' ? blob : await blob.arrayBuffer();
  } else {
    const route = ROUTES.find(([m, re]) => m === method && re.test(path));
    result = route ? route[2]({ body, params, persona, path }) : generic(method, path, body);
  }

  const status = result?.__status || 200;
  if (result?.__status) delete result.__status;
  const response = { data: result, status, statusText: status === 200 ? 'OK' : 'Error', headers: { 'content-type': 'application/json' }, config, request: {} };

  if (import.meta.env.DEV) console.debug(`[mock] ${method.toUpperCase()} ${path}`, params, '→', result);

  if (status >= 400) {
    const error = new Error(result?.error?.message || 'Mock request failed');
    error.config = config;
    error.response = response;
    error.isAxiosError = true;
    throw error;
  }
  return response;
}

export default mockAdapter;
