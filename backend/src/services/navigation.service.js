const { tenantQuery } = require('../config/db');

// ---------------------------------------------------------------------------
// PLATFORM NAVIGATION — Super Admin only (type = 'platform')
// This is a static config. Super Admin manages the CRM platform itself,
// not individual tenant CRM data (Leads, Contacts, etc.).
// ---------------------------------------------------------------------------
const PLATFORM_NAVIGATION = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    path: '/platform',
    icon: '⌂',
    isAlwaysAllowed: true,
    subItems: ['Overview Widgets', 'Growth Charts', 'Alerts']
  },
  {
    key: 'clients',
    module: 'clients',
    label: 'Client Management',
    path: '/platform/clients',
    icon: '🏢',
    subItems: ['All Clients', 'Client Onboarding', 'Client Profile']
  },
  {
    key: 'billing',
    module: 'billing',
    label: 'Subscription & Billing',
    path: '/platform/billing',
    icon: '💳',
    subItems: ['Plans', 'Invoices', 'Payments']
  },
  {
    key: 'users',
    module: 'users',
    label: 'User Management',
    path: '/platform/users',
    icon: '👥',
    subItems: ['All Users', 'Roles & Permissions']
  },
  {
    key: 'modules',
    module: 'modules',
    label: 'Industry Modules',
    path: '/platform/modules',
    icon: '✦',
    subItems: ['Module Library', 'Module Assignment']
  },
  {
    key: 'reports',
    module: 'reports',
    label: 'Reports & Analytics',
    path: '/platform/reports',
    icon: '📈',
    subItems: ['Usage Reports', 'Revenue Reports', 'Export']
  },
  {
    key: 'settings',
    module: 'settings',
    label: 'System Settings',
    path: '/platform/settings',
    icon: '⚙',
    subItems: ['General Settings', 'Email/SMS Templates', 'Notifications', 'Audit Log']
  },
  {
    key: 'support',
    module: 'support',
    label: 'Support / Tickets',
    path: '/platform/support',
    icon: '💬',
    subItems: ['Ticket List', 'Knowledge Base']
  }
];

// ---------------------------------------------------------------------------
// TENANT MODULE META — used for DB-driven RBAC navigation (tenant users)
// ---------------------------------------------------------------------------
const MODULE_META = {
  dashboard: {
    label: 'Dashboard',
    icon: '⌂',
    path: '/',
    isAlwaysAllowed: true,
    getSubItems: () => ['Overview', 'Analytics']
  },
  leads: {
    label: 'Leads',
    icon: '◉',
    path: '/module/leads',
    getSubItems: (scope) => {
      if (scope === 'all') return ['All Leads', 'My Leads', 'Team Leads', 'Lead Conversation', 'Lead Conversion'];
      if (scope === 'team') return ['All Leads', 'My Leads', 'Team Leads', 'Lead Conversation'];
      return ['My Leads', 'Lead Conversation'];
    }
  },
  contacts: {
    label: 'Contacts',
    icon: '▣',
    path: '/module/contacts',
    getSubItems: (scope) => {
      if (scope === 'all' || scope === 'team') return ['All Contacts', 'Timeline'];
      return ['My Contacts', 'Timeline'];
    }
  },
  accounts: {
    label: 'Accounts',
    icon: '◈',
    path: '/module/accounts',
    getSubItems: () => ['All Accounts']
  },
  deals: {
    label: 'Deals',
    icon: '◆',
    path: '/module/deals',
    getSubItems: (scope) => {
      if (scope === 'all' || scope === 'team') return ['Pipeline', 'Deal List', 'Won/Lost Reasons'];
      return ['My Deals', 'Deal List'];
    }
  },
  industry: {
    label: 'Industry',
    icon: '✦',
    path: '/module/industry',
    getSubItems: () => ['Customers', 'KYC', 'Loans']
  },
  activities: {
    label: 'Activities',
    icon: '▤',
    path: '/module/activities',
    getSubItems: () => ['Tasks', 'Calls', 'Meetings', 'Calendar']
  },
  tasks: {
    label: 'Tasks',
    icon: '✓',
    path: '/module/activities',
    getSubItems: () => ['Tasks', 'Due Today', 'Completed']
  },
  calls: {
    label: 'Calls',
    icon: '☎',
    path: '/module/activities',
    getSubItems: () => ['Calls', 'Scheduled', 'Call History']
  },
  meetings: {
    label: 'Meetings',
    icon: '📅',
    path: '/module/activities',
    getSubItems: () => ['Meetings', 'Calendar', 'Notes']
  },
  reports: {
    label: 'Reports',
    icon: '📈',
    path: '/module/reports',
    getSubItems: (scope) => {
      if (scope === 'all') return ['Sales Reports', 'Lead Source Reports', 'Activity Reports', 'Export'];
      if (scope === 'team') return ['Team Sales Report', 'Individual Performance Report', 'Export'];
      return ['My Performance'];
    }
  },
  team: {
    label: 'Team',
    icon: '☰',
    path: '/module/team',
    getSubItems: () => ['Team Members', 'Assign Leads', 'Assign Tasks', 'Performance']
  },
  settings: {
    label: 'Settings',
    icon: '⚙',
    path: '/module/settings',
    getSubItems: () => ['Company Profile', 'Users & Roles', 'Integrations', 'Notifications']
  },
  clients: {
    label: 'Clients',
    icon: '🏢',
    path: '/module/clients',
    getSubItems: () => ['All Clients', 'Onboarding', 'Client Profile']
  },
  billing: {
    label: 'Billing',
    icon: '💳',
    path: '/module/billing',
    getSubItems: () => ['Plans', 'Invoices', 'Payments']
  },
  users: {
    label: 'Users',
    icon: '◈',
    path: '/module/users',
    getSubItems: () => ['All Users', 'Roles & Permissions']
  },
  modules: {
    label: 'Modules',
    icon: '✦',
    path: '/module/modules',
    getSubItems: () => ['Module Library', 'Module Assignment']
  },
  support: {
    label: 'Support',
    icon: '💬',
    path: '/module/support',
    getSubItems: () => ['Tickets', 'Knowledge Base']
  }
};

// ---------------------------------------------------------------------------
// Main navigation builder
// ---------------------------------------------------------------------------
async function getRoleNavigation(auth) {
  // ── Platform user (Super Admin) ─────────────────────────────────────────
  // Return the static platform navigation — no DB query needed.
  // Super Admin manages the platform, not individual tenant CRM data.
  if (auth.type === 'platform') {
    return PLATFORM_NAVIGATION;
  }

  // ── Tenant user ─────────────────────────────────────────────────────────
  let permissionsRows = [];

  if (auth.panel === 'client_admin' || auth.user?.is_client_admin) {
    // Client Admin gets all tenant permissions
    const res = await tenantQuery(auth, `SELECT code, module, action FROM crm.permissions ORDER BY module, action`);
    permissionsRows = res.rows.map(r => ({ ...r, scope: 'all' }));
  } else {
    // Manager / Employee — DB-driven RBAC from role_permissions
    const res = await tenantQuery(
      auth,
      `SELECT p.code, p.module, p.action, rp.scope
       FROM crm.role_permissions rp
       JOIN crm.permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = $1
       ORDER BY p.module, p.action`,
      [auth.roleId]
    );
    permissionsRows = res.rows;
  }

  // Build map: module → highest scope ('all' > 'team' > 'own')
  const allowedModuleScopes = new Map();
  for (const row of permissionsRows) {
    const mod = row.module;
    const scope = row.scope || 'own';
    if (!allowedModuleScopes.has(mod)) {
      allowedModuleScopes.set(mod, scope);
    } else {
      const current = allowedModuleScopes.get(mod);
      if (scope === 'all' || (scope === 'team' && current !== 'all')) {
        allowedModuleScopes.set(mod, scope);
      }
    }
  }

  // Build navigation array — dashboard is always first
  const navigation = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      path: '/',
      icon: '⌂',
      isAlwaysAllowed: true,
      subItems: MODULE_META.dashboard.getSubItems('all')
    }
  ];

  const moduleOrder = [
    'leads', 'contacts', 'accounts', 'deals',
    'activities', 'tasks', 'calls', 'meetings',
    'reports', 'team', 'settings',
    'clients', 'billing', 'users', 'modules', 'support'
  ];
  const processed = new Set(['dashboard']);

  for (const modKey of moduleOrder) {
    if (processed.has(modKey)) continue;
    if (!allowedModuleScopes.has(modKey)) continue;

    processed.add(modKey);
    const scope = allowedModuleScopes.get(modKey);
    const meta = MODULE_META[modKey] || {
      label: modKey[0].toUpperCase() + modKey.slice(1),
      icon: '▣',
      path: `/module/${modKey}`,
      getSubItems: () => []
    };

    navigation.push({
      key: modKey,
      module: modKey,
      label: meta.label,
      path: meta.path,
      icon: meta.icon,
      subItems: meta.getSubItems(scope)
    });
  }

  return navigation;
}

module.exports = { getRoleNavigation, MODULE_META, PLATFORM_NAVIGATION };
