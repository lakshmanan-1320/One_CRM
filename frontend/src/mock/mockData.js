/**
 * frontend/src/mock/mockData.js
 *
 * Dummy data for UI-only development (`npm run dev:mock`).
 * Nothing here talks to a backend or database.
 */

export const MOCK_PASSWORD = 'Demo@123';

// ── Demo personas ────────────────────────────────────────────────────────────
export const MOCK_USERS = {
  'superadmin@demo.com': {
    persona: 'super_admin',
    type: 'platform',
    panel: 'super_admin',
    user: {
      id: 'p-0001', platform_user_id: 'p-0001', user_id: 'p-0001',
      name: 'Sanjay Rao', platform_user_name: 'Sanjay Rao', user_name: 'Sanjay Rao',
      email: 'superadmin@demo.com', platform_user_email: 'superadmin@demo.com',
      role: 'super_admin', type: 'platform',
    },
  },
  'support@demo.com': {
    persona: 'platform_user',
    type: 'platform',
    panel: 'platform_user',
    user: {
      id: 'p-0002', platform_user_id: 'p-0002', user_id: 'p-0002',
      name: 'Divya Menon', platform_user_name: 'Divya Menon', user_name: 'Divya Menon',
      email: 'support@demo.com', platform_user_email: 'support@demo.com',
      role: 'platform_user', type: 'platform',
    },
  },
  'admin@demo.com': {
    persona: 'client_admin',
    type: 'tenant',
    panel: 'client_admin',
    user: {
      id: 'u-0001', user_id: 'u-0001', name: 'Priya Kumar', user_name: 'Priya Kumar',
      email: 'admin@demo.com', mobile: '+91 98400 11111', tenant_id: 't-0001',
      tenant_name: 'BrightPath Learning', is_client_admin: true,
      role: { role_id: 'r-1', role_code: 'client_admin', role_name: 'Client Admin' },
      role_code: 'client_admin',
    },
  },
  'manager@demo.com': {
    persona: 'manager',
    type: 'tenant',
    panel: 'manager',
    user: {
      id: 'u-0002', user_id: 'u-0002', name: 'Arun Kumar', user_name: 'Arun Kumar',
      email: 'manager@demo.com', mobile: '+91 98400 22222', tenant_id: 't-0001',
      tenant_name: 'BrightPath Learning',
      role: { role_id: 'r-2', role_code: 'sales_manager', role_name: 'Sales Manager' },
      role_code: 'sales_manager',
    },
  },
  'employee@demo.com': {
    persona: 'employee',
    type: 'tenant',
    panel: 'employee',
    user: {
      id: 'u-0003', user_id: 'u-0003', name: 'Meera Nair', user_name: 'Meera Nair',
      email: 'employee@demo.com', mobile: '+91 98400 33333', tenant_id: 't-0001',
      tenant_name: 'BrightPath Learning',
      role: { role_id: 'r-3', role_code: 'sales_executive', role_name: 'Sales Executive' },
      role_code: 'sales_executive',
    },
  },
};

// ── Navigation ───────────────────────────────────────────────────────────────
export const PLATFORM_NAVIGATION = [
  { key: 'dashboard', module: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: 'dashboard', isAlwaysAllowed: true, subItems: [] },
  { key: 'ticket_management', module: 'ticket_management', label: 'Ticket Management', path: '/platform/tickets', icon: 'ticket_management', isAlwaysAllowed: true, subItems: [
    { label: 'All Tickets', path: '/platform/tickets' },
    { label: 'Ticket Categories', path: '/platform/ticket-categories' },
    { label: 'SLA Policies', path: '/platform/sla' },
    { label: 'Support Hours', path: '/platform/support-hours' },
  ] },
  { key: 'clients', module: 'clients', label: 'Client Management', path: '/platform/clients', icon: 'building', isAlwaysAllowed: true, subItems: [
    { label: 'Create Client', path: '/platform/clients/create' },
    { label: 'All Clients', path: '/platform/clients' },
  ] },
  { key: 'users', module: 'users', label: 'User Management', path: '/platform/users', icon: 'users', isAlwaysAllowed: true, subItems: [
    { label: 'Add Users', path: '/platform/users' },
  ] },
  { key: 'departments', module: 'departments', label: 'Departments', path: '/platform/departments', icon: 'departments', isAlwaysAllowed: true, subItems: [
    { label: 'All Departments', path: '/platform/departments' },
  ] },
  { key: 'hierarchy', module: 'hierarchy', label: 'Organization Hierarchy', path: '/platform/hierarchy/tree', icon: 'hierarchy', isAlwaysAllowed: true, subItems: [
    { label: 'Hierarchy Tree', path: '/platform/hierarchy/tree' },
    { label: 'Role Hierarchy', path: '/platform/hierarchy/roles' },
  ] },
  { key: 'shifts', module: 'shifts', label: 'Shift Management', path: '/platform/shifts', icon: 'shifts', isAlwaysAllowed: true, subItems: [
    { label: 'All Shifts', path: '/platform/shifts' },
  ] },
  { key: 'communication', module: 'communication', label: 'Communication', path: '/platform/meetings', icon: 'communication', isAlwaysAllowed: true, subItems: [
    { label: 'Meeting', path: '/platform/meetings' },
    { label: 'Mail', path: '/platform/mail' },
    { label: 'SMS', path: '/platform/sms' },
    { label: 'Calling', path: '/platform/calling' },
    { label: 'WhatsApp', path: '/platform/whatsapp' },
  ] },
  { key: 'subscription', module: 'subscription', label: 'Subscription', path: '/platform/subscriptions', icon: 'billing', isAlwaysAllowed: true, subItems: [
    { label: 'All Subscriptions', path: '/platform/subscriptions' },
    { label: 'Create Subscription', path: '/platform/subscriptions/create' },
    { label: 'Payments & Billing', path: '/platform/subscriptions/billing' },
  ] },
  { key: 'modules', module: 'modules', label: 'Module Management', path: '/platform/modules', icon: 'modules', isAlwaysAllowed: true, subItems: [
    { label: 'Module Library', path: '/platform/modules?tab=library' },
    { label: 'Module Assignment', path: '/platform/modules?tab=assignment' },
  ] },
  { key: 'audit-logs', module: 'audit-logs', label: 'Audit Logs', path: '/platform/audit-logs', icon: 'file-text', isAlwaysAllowed: true, subItems: [
    { label: 'Audit Logs', path: '/platform/audit-logs' },
  ] },
  { key: 'settings', module: 'settings', label: 'System Settings', path: '/platform/settings', icon: 'settings', isAlwaysAllowed: true, subItems: [
    { label: 'System Settings', path: '/platform/settings' },
  ] },
  { key: 'reports', module: 'reports', label: 'Reports & Analytics', path: '/platform/reports', icon: 'chart-no-axes-column', isAlwaysAllowed: true, subItems: [
    { label: 'Reports & Analytics', path: '/platform/reports' },
  ] },
];

const ALL = ['view', 'create', 'edit', 'delete'];
const sub = (key, label, path, extra = {}) => ({ key, label, path, scope: 'all', actions: ALL, subItems: [], ...extra });
const menu = (key, label, icon, subItems, extra = {}) => ({
  key, module: key, label, icon, path: subItems[0]?.subItems?.[0]?.path || subItems[0]?.path || '/dashboard',
  isAlwaysAllowed: false, actions: subItems.length ? [] : ALL, subItems, ...extra,
});

// Client Admin sees every module so all tenant pages can be reviewed.
export const CLIENT_ADMIN_NAVIGATION = [
  menu('dashboard', 'Dashboard', 'dashboard', [], { path: '/dashboard', isAlwaysAllowed: true }),
  menu('leads', 'Leads', 'leads', [
    sub('all-leads', 'All Leads', '/module/leads'),
  ]),
  menu('contacts', 'Contacts', 'contacts', [sub('all-contacts', 'All Contacts', '/module/contacts')]),
  menu('accounts', 'Accounts', 'accounts', [sub('all-accounts', 'All Accounts', '/module/accounts')]),
  menu('deals', 'Deals', 'deals', [sub('deal-list', 'Deal List', '/module/deals')]),
  menu('activities', 'Activities', 'activities', [
    sub('task', 'Task', '/module/tasks'),
    sub('notes', 'Notes', '/module/notes'),
    sub('meetings', 'Meetings', '/module/meetings'),
    sub('calendar', 'Calendar', '/module/calendar'),
  ]),
  menu('communication', 'Communication', 'communication', [
    sub('mail-inbox', 'Mail Inbox', '/module/mail-inbox'),
    sub('whatsapp', 'WhatsApp', '/module/whatsapp'),
    sub('sms', 'SMS', '/module/sms'),
    sub('call-logs', 'Call Logs', '/module/calls'),
    sub('auto-dialer', 'Auto Dialer', '/module/auto-dialer'),
  ]),
  menu('documents', 'Documents', 'file-text', [
    sub('all-documents', 'All Documents', '/module/documents'),
    sub('document-builder', 'Document Builder', '/module/documents/builder'),
  ]),
  menu('catalog', 'Catalogue', 'package', [
    sub('products', 'Products & Services', '/module/catalog'),
    sub('categories', 'Categories', '/module/catalog/categories'),
    sub('catalog-settings', 'Catalogue Settings', '/module/catalog/settings'),
  ]),
  menu('education', 'Education', 'industry', [
    sub('courses', 'Courses', '/module/education/courses'),
    sub('applications', 'Applications', '/module/education/applications'),
    sub('students', 'Students', '/module/education/students'),
    sub('counseling', 'Counseling', '/module/education/counseling'),
  ]),
  menu('banking', 'Banking / BFSI', 'industry', [
    sub('customers', 'Customers', '/module/banking/customers'),
    sub('kyc', 'KYC', '/module/banking/kyc'),
    sub('loans', 'Loans', '/module/banking/loans'),
    sub('accounts', 'Accounts', '/module/banking/accounts'),
  ]),
  menu('field_sales', 'Field Force Management', 'field_sales', [
    sub('field-dashboard', 'Field Dashboard', '/module/field-sales/dashboard'),
    sub('customers', 'Customers', '/module/field-sales/customers'),
    sub('field-team', 'Field Team', '/module/field-sales/team'),
    sub('gps-location-tracking', 'GPS & Location Tracking', '/module/field-sales/gps'),
    sub('visits-check-in', 'Visits / Check-in', '/module/field-sales/visits'),
    sub('field-attendance', 'Field Attendance', '/module/field-sales/attendance'),
    sub('expense-management', 'Expense Management', '/module/field-sales/expenses'),
    sub('field-orders', 'Orders', '/module/field-sales/orders'),
    sub('field-targets', 'Targets', '/module/field-sales/targets'),
    sub('field-reports', 'Field Reports', '/module/field-sales/reports'),
    sub('field-force-settings', 'Field Force Settings', '/module/field-sales/settings'),
  ]),
  menu('healthcare_crm', 'Healthcare Management', 'industry', [
    sub('patients', 'Patient Management', '/module/healthcare/patients', { subItems: [
      sub('patient-registration', 'Patient Registration', '/module/healthcare/patients'),
      sub('appointments', 'Appointment', '/module/healthcare/appointments'),
      sub('feedback', 'Feedback & Complaints', '/module/healthcare/feedback'),
    ] }),
    sub('doctors', 'Doctor Management', '/module/healthcare/doctors/registration', { subItems: [
      sub('doctor-registration', 'Doctor Registration', '/module/healthcare/doctors/registration'),
      sub('doctor-profile', 'Doctor Profile', '/module/healthcare/doctors/profile'),
      sub('doctor-roster', 'Duty Roster', '/module/healthcare/doctors/roster'),
      sub('doctor-availability', 'Availability & Leave', '/module/healthcare/doctors/availability'),
      sub('doctor-performance', 'Performance', '/module/healthcare/doctors/performance'),
      sub('doctor-reports', 'Doctor Reports', '/module/healthcare/doctors/reports'),
    ] }),
    sub('departments', 'Department Management', '/module/healthcare/departments'),
    sub('corporate-tieups', 'Corporate / Insurance Tie-ups', '/module/healthcare/corporate-tieups'),
    sub('insurance', 'Insurance / TPA', '/module/healthcare/insurance'),
    sub('ophthalmology', 'Ophthalmology', '/module/healthcare/ophthalmology/vision-refraction-tests', { subItems: [
      sub('oph-vision', 'Vision & Refraction', '/module/healthcare/ophthalmology/vision-refraction-tests'),
      sub('oph-exam', 'Eye Examination', '/module/healthcare/ophthalmology/eye-examination'),
      sub('oph-diagnostics', 'Diagnostics & Imaging', '/module/healthcare/ophthalmology/diagnostics-imaging'),
      sub('oph-treatment', 'Treatment Plan', '/module/healthcare/ophthalmology/treatment-plan'),
      sub('oph-surgery', 'Surgery Planning', '/module/healthcare/ophthalmology/surgery-planning'),
      sub('oph-optical', 'Optical & Prescription', '/module/healthcare/ophthalmology/optical-prescription'),
      sub('oph-reports', 'Ophthalmology Reports', '/module/healthcare/ophthalmology/reports'),
    ] }),
  ]),
  menu('helpdesk', 'Helpdesk', 'support', [sub('helpdesk-tickets', 'Helpdesk Tickets', '/module/helpdesk/tickets')]),
  menu('reports', 'Reports', 'reports', [sub('campaign-reports', 'Campaign Reports', '/module/reports/campaigns')]),
  menu('users', 'User Management', 'users', [
    sub('add-users', 'Add Users', '/module/users/add'),
    sub('all-users', 'All Users', '/module/users/all'),
    sub('create-hierarchy', 'Create hierarchy', '/module/users/roles'),
    sub('access-policies', 'Access Policies', '/module/users/access-policies'),
  ], { isAlwaysAllowed: true }),
  menu('support', 'Ticket Management', 'support', [
    sub('all-tickets', 'All Tickets', '/support/tickets'),
    sub('create-ticket', 'Create Ticket', '/support/tickets/create'),
  ], { isAlwaysAllowed: true }),
  menu('settings', 'Settings', 'settings', [
    sub('company', 'Company Profile', '/module/settings/company'),
    sub('master-data', 'Master Data', '/module/settings/master-data'),
    sub('integrations', 'Integrations', '/module/settings/integrations'),
    sub('my-profile', 'My Profile', '/module/profile'),
  ], { isAlwaysAllowed: true }),
];

const pick = (keys) => CLIENT_ADMIN_NAVIGATION.filter((m) => keys.includes(m.key));
const withScope = (items, scope, actions) => items.map((m) => ({
  ...m,
  actions: m.subItems.length ? [] : actions,
  subItems: m.subItems.map((s) => ({ ...s, scope, actions, subItems: (s.subItems || []).map((c) => ({ ...c, scope, actions })) })),
}));

export const MANAGER_NAVIGATION = withScope(
  pick(['dashboard', 'leads', 'contacts', 'accounts', 'deals', 'activities', 'communication', 'reports', 'support']),
  'team', ['view', 'create', 'edit'],
);
export const EMPLOYEE_NAVIGATION = withScope(
  pick(['dashboard', 'leads', 'contacts', 'deals', 'activities', 'support']),
  'own', ['view', 'create', 'edit'],
);
// Delegated platform user: tickets + clients only.
export const PLATFORM_USER_NAVIGATION = PLATFORM_NAVIGATION
  .filter((m) => ['dashboard', 'ticket_management', 'clients'].includes(m.key))
  .map((m) => ({ ...m, isAlwaysAllowed: false, subItems: m.subItems.map((s) => ({ ...s, actions: ['view', 'edit'] })) }));

export const ENABLED_FEATURES = [
  'leads', 'contacts', 'accounts', 'deals', 'activities', 'communication', 'catalog', 'documents',
  'education', 'bfsi', 'field_sales', 'healthcare_crm', 'helpdesk', 'workspace_settings_master_data',
  'hc_patient_management', 'hc_appointment_management', 'hc_feedback_complaints', 'hc_doctor_management',
  'hc_department_management', 'field_sales_dashboard', 'field_sales_customers', 'field_sales_visits',
].map((code) => ({ feature_code: code, code, enabled: true }));

// ── Deterministic generators ─────────────────────────────────────────────────
const FIRST = ['Aarav', 'Ananya', 'Rohan', 'Kavya', 'Vikram', 'Sneha', 'Karthik', 'Divya', 'Rahul', 'Lakshmi', 'Imran', 'Neha', 'Suresh', 'Pooja', 'Arjun', 'Fatima', 'Manoj', 'Deepa', 'Ganesh', 'Isha'];
const LAST = ['Sharma', 'Iyer', 'Reddy', 'Patel', 'Nair', 'Khan', 'Menon', 'Gupta', 'Pillai', 'Das', 'Rao', 'Singh', 'Joshi', 'Verma', 'Bose'];
const COMPANIES = ['Acme Academy', 'Apex Finance', 'Zenith Support', 'Nova Retail', 'Sunrise Hospitals', 'Bluewave Logistics', 'GreenLeaf Foods', 'Orbit Software', 'Lotus Pharma', 'Summit Realty', 'Pixel Studios', 'Harbor Insurance'];
const CITIES = ['Chennai', 'Bengaluru', 'Mumbai', 'Hyderabad', 'Pune', 'Delhi', 'Kochi', 'Coimbatore'];
const STATUSES = ['active', 'pending', 'inactive', 'completed', 'in_progress'];

export const nameAt = (i) => `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
export const companyAt = (i) => COMPANIES[i % COMPANIES.length];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
export const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString();
export const daysAhead = (d) => new Date(Date.now() + d * 86400000).toISOString();
const title = (s) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** A row with many common column names, so unknown tables still render values. */
export function genericRow(entity, i) {
  const person = nameAt(i);
  const company = companyAt(i);
  const id = `${entity}-${i + 1}`;
  const label = `${title(entity)} ${i + 1}`;
  const status = STATUSES[i % STATUSES.length];
  return {
    id, uuid: id, [`${entity}_id`]: id, key: id, code: `${entity.slice(0, 3).toUpperCase()}-${1000 + i}`,
    name: i % 2 ? person : label, title: label, label, [`${entity}_name`]: label, display_name: label,
    user_name: person, full_name: person, first_name: person.split(' ')[0], last_name: person.split(' ')[1],
    owner_name: nameAt(i + 3), assigned_to_name: nameAt(i + 5), created_by_name: nameAt(i + 1),
    email: `${slug(person)}@${slug(company)}.com`, phone: `+91 9${String(800000000 + i * 1234567).slice(0, 9)}`,
    mobile: `+91 9${String(810000000 + i * 7654321).slice(0, 9)}`,
    company_name: company, organization: company, city: CITIES[i % CITIES.length], address: `${12 + i}, MG Road, ${CITIES[i % CITIES.length]}`,
    status, state: status, is_active: status !== 'inactive', active: status !== 'inactive', enabled: true,
    priority: ['low', 'medium', 'high', 'urgent'][i % 4], type: ['standard', 'premium', 'basic'][i % 3],
    category: ['General', 'Billing', 'Technical', 'Sales'][i % 4], description: `Sample ${title(entity).toLowerCase()} record for UI design.`,
    notes: 'Dummy note text.', amount: 5000 + i * 2750, value: 5000 + i * 2750, price: 999 + i * 250, quantity: 1 + (i % 9),
    count: 3 + i, total: 10 + i * 3, score: 40 + ((i * 13) % 60), progress: (i * 17) % 100, rating: 1 + (i % 5),
    date: daysAgo(i), start_date: daysAgo(i + 2), end_date: daysAhead(i + 5), due_date: daysAhead(i % 7),
    scheduled_at: daysAhead(i % 5), created_at: daysAgo(i * 2), updated_at: daysAgo(i), last_login_at: daysAgo(i % 3),
    sort_order: i + 1,
    // Type/key fields that some pages format with .replace()
    activity_type: ['visit', 'expense', 'attendance', 'order'][i % 4], activity_date: daysAgo(i), details: 'Sample details',
    template_key: ['quotation', 'invoice', 'proposal', 'offer-letter'][i % 4], document_type: ['quotation', 'invoice', 'proposal'][i % 3],
    file_name: `${entity}-${i + 1}.pdf`, mime_type: 'application/pdf', provider: ['zoom', 'google-meet', 'outlook'][i % 3],
    channel: ['email', 'sms', 'whatsapp'][i % 3], direction: i % 2 ? 'inbound' : 'outbound', duration: 30 + i * 17,
    latitude: 13.0827 + i * 0.01, longitude: 80.2707 + i * 0.01,
  };
}

export function generateRows(entity, n = 12) {
  return Array.from({ length: n }, (_, i) => genericRow(entity, i));
}

// ── Curated datasets ─────────────────────────────────────────────────────────
const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'CONVERTED', 'LOST'];
const SOURCES = [
  { source_id: 'src-1', id: 'src-1', name: 'Website', source_name: 'Website', active: true, is_active: true },
  { source_id: 'src-2', id: 'src-2', name: 'Referral', source_name: 'Referral', active: true, is_active: true },
  { source_id: 'src-3', id: 'src-3', name: 'Facebook Ads', source_name: 'Facebook Ads', active: true, is_active: true },
  { source_id: 'src-4', id: 'src-4', name: 'Walk-in', source_name: 'Walk-in', active: true, is_active: true },
  { source_id: 'src-5', id: 'src-5', name: 'Google Sheets', source_name: 'Google Sheets', active: false, is_active: false },
];
const LEAD_TYPES = [
  { lead_type_id: 'lt-1', id: 'lt-1', name: 'Hot', lead_type_name: 'Hot', color: '#ef4444' },
  { lead_type_id: 'lt-2', id: 'lt-2', name: 'Warm', lead_type_name: 'Warm', color: '#f59e0b' },
  { lead_type_id: 'lt-3', id: 'lt-3', name: 'Cold', lead_type_name: 'Cold', color: '#3b82f6' },
];

export function buildSeed() {
  const leads = Array.from({ length: 28 }, (_, i) => {
    const src = SOURCES[i % SOURCES.length];
    const lt = LEAD_TYPES[i % LEAD_TYPES.length];
    return {
      ...genericRow('lead', i),
      id: `lead-${i + 1}`, lead_id: `lead-${i + 1}`, name: nameAt(i), job_title: ['Director', 'Manager', 'Founder', 'Student', 'Analyst'][i % 5],
      status: LEAD_STATUSES[i % LEAD_STATUSES.length], business_type: i % 3 ? 'B2B' : 'B2C',
      source: src.name, source_id: src.source_id, source_name: src.name, lead_type_id: lt.lead_type_id, lead_type_name: lt.name,
      owner_name: i % 6 === 5 ? null : nameAt(i + 4), owner_user_id: i % 6 === 5 ? null : 'u-0003',
      next_follow_up_at: i % 3 ? daysAhead(i % 6) : null, custom_fields: { budget: 50000 + i * 5000 },
    };
  });

  const clients = COMPANIES.map((company, i) => ({
    ...genericRow('tenant', i),
    tenant_id: `t-${String(i + 1).padStart(4, '0')}`, id: `t-${String(i + 1).padStart(4, '0')}`,
    company_name: company, company_code: `CL${String(101 + i)}`, tenant_slug: slug(company).replace(/\./g, '-'),
    domain: `${slug(company).replace(/\./g, '-')}.localhost`,
    industry: ['education', 'bfsi', 'helpdesk', 'fmcg', 'healthcare', 'general'][i % 6],
    tenant_status: i % 5 === 4 ? 'SUSPENDED' : 'ACTIVE', status: i % 5 === 4 ? 'SUSPENDED' : 'ACTIVE',
    admin_name: nameAt(i + 2), admin_email: `admin@${slug(company)}.com`, plan_name: ['Starter', 'Growth', 'Enterprise'][i % 3],
    user_count: 5 + i * 3, logo_url: null,
  }));

  const plans = ['Starter', 'Growth', 'Business', 'Enterprise'].map((name, i) => ({
    ...genericRow('plan', i),
    plan_id: `plan-${i + 1}`, id: `plan-${i + 1}`, plan_name: name, name, plan_code: name.toUpperCase(),
    price: [999, 2999, 5999, 11999][i], monthly_price: [999, 2999, 5999, 11999][i], yearly_price: [9990, 29990, 59990, 119990][i],
    billing_cycle: 'monthly', max_users: [5, 25, 100, 1000][i], user_limit: [5, 25, 100, 1000][i], status: 'active', is_active: true,
  }));

  const platformUsers = Array.from({ length: 10 }, (_, i) => ({
    ...genericRow('platform_user', i),
    platform_user_id: `p-${String(i + 1).padStart(4, '0')}`, id: `p-${String(i + 1).padStart(4, '0')}`,
    platform_user_name: i === 0 ? 'Sanjay Rao' : nameAt(i), platform_user_email: i === 0 ? 'superadmin@demo.com' : `${slug(nameAt(i))}@crmplatform.com`,
    role: i === 0 ? 'super_admin' : ['support_agent', 'support_lead', 'account_manager'][i % 3],
    role_name: i === 0 ? 'Super Admin' : ['Support Agent', 'Support Lead', 'Account Manager'][i % 3],
    platform_user_status: 'active', reports_to_id: i === 0 ? null : 'p-0001',
  }));

  const tenantUsers = Array.from({ length: 12 }, (_, i) => ({
    ...genericRow('user', i),
    user_id: `u-${String(i + 1).padStart(4, '0')}`, id: `u-${String(i + 1).padStart(4, '0')}`,
    user_name: ['Priya Kumar', 'Arun Kumar', 'Meera Nair'][i] || nameAt(i), name: ['Priya Kumar', 'Arun Kumar', 'Meera Nair'][i] || nameAt(i),
    email: ['admin@demo.com', 'manager@demo.com', 'employee@demo.com'][i] || `${slug(nameAt(i))}@brightpath.com`,
    role_code: i === 0 ? 'client_admin' : i < 3 ? 'sales_manager' : 'sales_executive',
    role_name: i === 0 ? 'Client Admin' : i < 3 ? 'Sales Manager' : 'Sales Executive',
    user_status: 'active', reports_to_user_id: i === 0 ? null : i < 3 ? 'u-0001' : 'u-0002',
  }));

  const roles = [
    { role_id: 'r-1', role_code: 'client_admin', role_name: 'Client Admin', hierarchy_level: 1, parent_role_id: null },
    { role_id: 'r-2', role_code: 'sales_manager', role_name: 'Sales Manager', hierarchy_level: 2, parent_role_id: 'r-1' },
    { role_id: 'r-3', role_code: 'sales_executive', role_name: 'Sales Executive', hierarchy_level: 3, parent_role_id: 'r-2' },
    { role_id: 'r-4', role_code: 'support_executive', role_name: 'Support Executive', hierarchy_level: 3, parent_role_id: 'r-2' },
  ].map((r, i) => ({ ...genericRow('role', i), ...r, id: r.role_id, name: r.role_name, user_count: 4 - i }));

  const tickets = Array.from({ length: 16 }, (_, i) => ({
    ...genericRow('ticket', i),
    ticket_id: `ticket-${i + 1}`, id: `ticket-${i + 1}`, ticket_number: `TKT-${String(2401 + i)}`,
    subject: ['Unable to login', 'Invoice mismatch', 'Lead import failing', 'Need new module', 'SMS not delivered', 'Report export slow'][i % 6],
    status: ['open', 'in_progress', 'pending', 'resolved', 'closed'][i % 5], priority: ['low', 'medium', 'high', 'critical'][i % 4],
    tenant_id: clients[i % clients.length].tenant_id, company_name: clients[i % clients.length].company_name,
    assigned_to_name: i % 4 ? nameAt(i + 1) : null, department_name: ['Support', 'Billing', 'Technical'][i % 3],
    sla_due_at: daysAhead(i % 3), unread_count: i % 3,
  }));

  const departments = [
    ['Support', 'SUP'], ['Billing', 'BIL'], ['Technical', 'TEC'], ['Onboarding', 'ONB'],
  ].map(([name, code], i) => ({
    ...genericRow('department', i),
    department_id: `dept-${i + 1}`, id: `dept-${i + 1}`, department_name: name, name, department_code: code, code,
    member_count: [6, 3, 5, 2][i], is_active: true, status: 'active',
    total_member_count: [6, 3, 5, 2][i], active_member_count: [5, 3, 4, 1][i],
    description: [
      'First line for client tickets, live chat and escalations.',
      'Invoices, refunds, plan changes and payment failures.',
      'Integrations, API issues and bug triage with engineering.',
      'Workspace setup, data imports and admin training.',
    ][i],
    business_hours_is_24x7: i === 0, business_hours_name: [null, 'India business hours', 'India business hours', 'Night desk'][i],
    handover_policy: i === 2 ? 'ROUND_ROBIN' : 'NONE',
  }));

  // Parent categories with sub-categories, per department.
  const CATEGORY_TREE = [
    [0, 'Account access', 'ACC', 'high', ['Password reset', 'Locked account', 'Two-factor issues']],
    [0, 'General enquiry', 'GEN', 'low', ['How-to question']],
    [1, 'Invoices', 'INV', 'medium', ['Invoice mismatch', 'GST details']],
    [1, 'Refunds', 'REF', 'high', []],
    [2, 'Integrations', 'INT', 'urgent', ['SMS not delivered', 'WhatsApp webhook', 'Email bounce']],
    [2, 'Performance', 'PRF', 'medium', ['Report export slow']],
    [3, 'Data import', 'IMP', 'medium', ['Lead import failing', 'Field mapping']],
  ];
  const ticketCategories = [];
  CATEGORY_TREE.forEach(([deptIndex, name, code, priority, subs], ci) => {
    const dept = departments[deptIndex];
    const parentId = `cat-${ci + 1}`;
    const base = { department_id: dept.department_id, department_name: dept.department_name, department_code: dept.department_code };
    ticketCategories.push({
      ...genericRow('category', ci), ...base,
      category_id: parentId, id: parentId, category_name: name, category_code: code, parent_category_id: null,
      default_priority: priority, is_active: ci !== 3, sort_order: ci + 1, sub_category_count: subs.length,
      description: `${name} requests raised by client organizations.`,
    });
    subs.forEach((sub, si) => {
      const id = `cat-${ci + 1}${si + 1}`;
      ticketCategories.push({
        ...genericRow('category', ci + si), ...base,
        category_id: id, id, category_name: sub, category_code: `${code}-${si + 1}`, parent_category_id: parentId,
        parent_category_name: name, parent_category_code: code, default_priority: ['low', 'medium', 'high'][si % 3],
        is_active: !(ci === 4 && si === 2), sort_order: si + 1, sub_category_count: 0, description: '',
      });
    });
  });

  const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
  const businessHours = [
    { name: 'Round the clock', is_24x7: true, is_default: true, schedule: [], holidays: [], department_count: 2 },
    {
      name: 'India business hours', is_24x7: false, is_default: false, department_count: 1,
      schedule: [...weekdays.map((day) => ({ day, start: '09:00', end: '18:00' })), { day: 'saturday', start: '10:00', end: '14:00' }],
      holidays: ['2026-01-26', '2026-08-15', '2026-10-02'], description: 'Mon–Fri 9 AM–6 PM, Sat 10 AM–2 PM',
    },
    {
      name: 'Night desk', is_24x7: false, is_default: false, department_count: 1,
      schedule: weekdays.map((day) => ({ day, start: '22:00', end: '06:00' })), holidays: [], description: 'Weeknights 10 PM–6 AM',
    },
  ].map((plan, i) => ({
    ...genericRow('business_hours', i), ...plan,
    business_hours_id: `bh-${i + 1}`, id: `bh-${i + 1}`, timezone: 'Asia/Kolkata', is_active: true,
  }));

  const slaPolicies = [
    ['urgent', 30, 120, 60], ['high', 60, 240, 120], ['medium', 240, 1440, 360], ['low', 480, 2880, 720],
  ].map(([priority, fr, res, grace], i) => ({
    ...genericRow('sla_policy', i), sla_policy_id: `sla-${i + 1}`, id: `sla-${i + 1}`, priority,
    first_response_time_minutes: fr, resolution_time_minutes: res, manager_grace_time_minutes: grace,
    use_business_hours: true, is_active: true,
  }));

  // Platform role catalog (L1 Super Admin is implicit; level 0 = unranked draft).
  const platformRoles = [
    ['platform_admin', 'Platform Admin', 2, 2, 'Runs day-to-day platform operations'],
    ['support_manager', 'Support Manager', 3, 3, 'Owns ticket queues and SLA escalations'],
    ['billing_manager', 'Billing Manager', 3, 1, 'Subscriptions, invoices and refunds'],
    ['support_agent', 'Support Agent', 4, 6, 'Handles client tickets and live chat'],
    ['onboarding_specialist', 'Onboarding Specialist', 4, 2, 'Sets up new client workspaces'],
    ['qa_reviewer', 'QA Reviewer', 0, 0, 'Draft role for ticket quality reviews'],
  ].map(([role_code, role_name, hierarchy_level, user_count, description], i) => ({
    ...genericRow('platform_role', i), role_id: `prole-${i + 1}`, id: `prole-${i + 1}`, role_code, role_name,
    hierarchy_level, user_count, description, is_active: hierarchy_level !== 0, is_locked: false, violation_count: i === 3 ? 1 : 0,
  }));

  // Give platform users real roles, levels, managers, departments and access (Users / Hierarchy pages).
  const PU_ROLES = [
    null, ['platform_admin', 'Platform Admin', 2], ['support_manager', 'Support Manager', 3], ['billing_manager', 'Billing Manager', 3],
    ['support_agent', 'Support Agent', 4], ['support_agent', 'Support Agent', 4], ['onboarding_specialist', 'Onboarding Specialist', 4],
    ['support_agent', 'Support Agent', 4], ['support_agent', 'Support Agent', 4], ['onboarding_specialist', 'Onboarding Specialist', 4],
  ];
  const PU_MANAGER = [null, null, 1, 1, 2, 2, 1, 2, 2, 3];
  const PU_ACCESS = [
    ['ticket_management', 'all_tickets', ['view', 'create', 'edit']], ['clients', 'all_clients', ['view']],
    ['departments', 'all_departments', ['view', 'edit']], ['reports', 'reports_analytics', ['view']],
  ];
  platformUsers.forEach((u, i) => {
    u.hierarchy_level = i === 0 ? 1 : PU_ROLES[i][2];
    if (i > 0) [u.role, u.role_name] = PU_ROLES[i];
    const mgr = PU_MANAGER[i] === null ? null : platformUsers[PU_MANAGER[i]];
    u.reports_to_id = mgr?.platform_user_id || null;
    u.reports_to_platform_user_id = u.reports_to_id;
    u.reports_to_name = mgr?.platform_user_name || null;
    u.platform_user_status = i === 8 ? 'inactive' : 'active';
    const dept = i === 0 || i === 1 ? null : departments[(i - 2) % departments.length];
    u.departments = dept ? [{ department_id: dept.department_id, department_name: dept.department_name, is_active: true, department_is_active: true, is_eligible_for_assignment: u.hierarchy_level >= 4, max_workload: 5 }] : [];
    u.menu_access = i === 0 ? [] : PU_ACCESS.slice(0, 1 + (i % 4)).flatMap(([menu_key, submenu_key, actions]) =>
      actions.map((action_code) => ({ menu_key, submenu_key: submenu_key || null, action_code })));
  });

  const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
  const shifts = [
    ['General', 'GEN', '09:00', '18:00', WEEKDAYS, 4, true],
    ['Early bird', 'EARLY', '06:00', '14:00', [...WEEKDAYS, 'SATURDAY'], 2, true],
    ['Late desk', 'LATE', '14:00', '22:00', [...WEEKDAYS, 'SATURDAY'], 2, true],
    ['Night watch', 'NIGHT', '22:00', '06:00', ['SUNDAY', ...WEEKDAYS], 1, true],
    ['Weekend cover', 'WKND', '10:00', '16:00', ['SATURDAY', 'SUNDAY'], 0, false],
  ].map(([shift_name, shift_code, start_time, end_time, working_days, n, is_active], i) => ({
    ...genericRow('shift', i), shift_id: `shift-${i + 1}`, id: `shift-${i + 1}`, shift_name, shift_code, start_time, end_time,
    working_days, timezone: 'Asia/Kolkata', is_active, active_member_count: n, total_member_count: n,
  }));

  const hourNow = new Date().getHours();
  const onDutyNow = (s) => {
    const [a, b] = [Number(s.start_time.slice(0, 2)), Number(s.end_time.slice(0, 2))];
    return a < b ? hourNow >= a && hourNow < b : hourNow >= a || hourNow < b;
  };
  const shiftRoster = platformUsers.slice(1).map((u, i) => {
    const s = [shifts[0], shifts[0], shifts[1], shifts[2], shifts[0], shifts[3], shifts[1], shifts[2], null][i];
    const dept = departments[i % departments.length];
    return {
      platform_user_id: u.platform_user_id, name: u.platform_user_name, platform_user_name: u.platform_user_name,
      email: u.platform_user_email, platform_user_email: u.platform_user_email,
      departments: [{ department_id: dept.department_id, department_name: dept.department_name }], department_names: dept.department_name,
      shift_id: s?.shift_id || null, user_shift_id: s ? `us-${i + 1}` : null, shift_name: s?.shift_name || null, shift_code: s?.shift_code || null,
      start_time: s?.start_time || null, end_time: s?.end_time || null, is_on_duty: Boolean(s && onDutyNow(s)),
      current_duty_status: !s ? 'UNASSIGNED' : onDutyNow(s) ? 'ON_DUTY' : 'OFF_DUTY',
      effective_from: '2026-11-01', effective_to: null, in_rotation: i === 3,
      next_shift_name: i === 3 ? 'Early bird' : null, next_effective_from: i === 3 ? '2026-12-14' : null,
    };
  });

  return {
    shifts, shiftRoster,
    businessHours, slaPolicies, platformRoles,
    leads, clients, plans, platformUsers, tenantUsers, roles, tickets, departments, ticketCategories,
    sources: SOURCES, leadTypes: LEAD_TYPES,
    notifications: Array.from({ length: 6 }, (_, i) => ({
      ...genericRow('notification', i),
      notification_id: `n-${i + 1}`, id: `n-${i + 1}`,
      title: ['New lead assigned', 'Ticket updated', 'Follow-up due', 'Payment received', 'New comment', 'SLA breach warning'][i],
      message: 'This is a sample notification for UI design.', is_read: i > 2, read_at: i > 2 ? daysAgo(1) : null,
    })),
  };
}
