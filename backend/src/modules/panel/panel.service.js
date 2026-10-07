const panelRepository = require('./panel.repository');

const PLATFORM_NAVIGATION = [
  {
    key: 'dashboard',
    module: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    icon: 'dashboard',
    isAlwaysAllowed: true,
    subItems: [],
  },
  {
    key: 'clients',
    module: 'clients',
    label: 'Client Management',
    path: '/platform/clients',
    icon: 'building',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Create Client', path: '/platform/clients/create' },
      { label: 'All Clients', path: '/platform/clients' },
    ],
  },
  {
    key: 'users',
    module: 'users',
    label: 'User Management',
    path: '/platform/users',
    icon: 'users',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Create User', path: '/platform/users/create' },
      { label: 'Roles and Permissions', path: '/platform/users' },
    ],
  },
  {
    key: 'departments',
    module: 'departments',
    label: 'Departments',
    path: '/platform/departments',
    icon: 'departments',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Departments', path: '/platform/departments' },
    ],
  },
  {
    key: 'hierarchy',
    module: 'hierarchy',
    label: 'Organization Hierarchy',
    path: '/platform/hierarchy',
    icon: 'hierarchy',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Hierarchy Tree', path: '/platform/hierarchy' },
    ],
  },
  {
    key: 'shifts',
    module: 'shifts',
    label: 'Shift Management',
    path: '/platform/shifts',
    icon: 'shifts',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Shifts', path: '/platform/shifts' },
    ],
  },
  {
    key: 'ticket_management',
    module: 'ticket_management',
    label: 'Ticket Management',
    path: '/platform/tickets',
    icon: 'ticket_management',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Tickets', path: '/platform/tickets' },
      { label: 'Ticket Categories', path: '/platform/ticket-categories' },
    ],
  },
  {
    key: 'subscription',
    module: 'subscription',
    label: 'Subscription',
    path: '/platform/subscriptions',
    icon: 'billing',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Subscriptions', path: '/platform/subscriptions' },
      { label: 'Create Subscription', path: '/platform/subscriptions/create' },
      { label: 'Payments & Billing', path: '/platform/subscriptions/billing' },
    ],
  },
  {
    key: 'modules',
    module: 'modules',
    label: 'Module Management',
    path: '/platform/modules',
    icon: 'modules',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Module Library', path: '/platform/modules' },
      { label: 'Module Assignment', path: '/platform/modules' },
    ],
  },
  {
    key: 'audit-logs',
    module: 'audit-logs',
    label: 'Audit Logs',
    path: '/platform/audit-logs',
    icon: 'file-text',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Audit Logs', path: '/platform/audit-logs' },
    ],
  },
  {
    key: 'settings',
    module: 'settings',
    label: 'System Settings',
    path: '/platform/settings',
    icon: 'settings',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'System Settings', path: '/platform/settings' },
    ],
  },
  {
    key: 'reports',
    module: 'reports',
    label: 'Reports & Analytics',
    path: '/platform/reports',
    icon: 'chart-no-axes-column',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Reports & Analytics', path: '/platform/reports' },
    ],
  },
];

const MODULE_META = {
  dashboard: {
    label: 'Dashboard',
    icon: 'dashboard',
    path: '/',
    isAlwaysAllowed: true,
    getSubItems: () => ['Overview', 'Analytics'],
  },

  leads: {
    label: 'Leads',
    icon: 'leads',
    path: '/module/leads',
    getSubItems: (scope) => {
      if (scope === 'all') {
        return [
          'All Leads',
          'My Leads',
          'Team Leads',
          'Lead Conversation',
          'Lead Conversion',
        ];
      }

      if (scope === 'team') {
        return [
          'All Leads',
          'My Leads',
          'Team Leads',
          'Lead Conversation',
        ];
      }

      return ['My Leads', 'Lead Conversation'];
    },
  },

  contacts: {
    label: 'Contacts',
    icon: 'contacts',
    path: '/module/contacts',
    getSubItems: (scope) => {
      if (scope === 'all' || scope === 'team') {
        return ['All Contacts', 'Timeline'];
      }

      return ['My Contacts', 'Timeline'];
    },
  },

  accounts: {
    label: 'Accounts',
    icon: 'accounts',
    path: '/module/accounts',
    getSubItems: () => ['All Accounts'],
  },

  deals: {
    label: 'Deals',
    icon: 'deals',
    path: '/module/deals',
    getSubItems: (scope) => {
      if (scope === 'all' || scope === 'team') {
        return ['Pipeline', 'Deal List', 'Won/Lost Reasons'];
      }

      return ['My Deals', 'Deal List'];
    },
  },

  industry: {
    label: 'Industry',
    icon: 'industry',
    path: '/module/industry',
    getSubItems: () => ['Customers', 'KYC', 'Loans'],
  },

  activities: {
    label: 'Activities',
    icon: 'activities',
    path: '/module/activities',
    getSubItems: () => [
      'Tasks',
      'Calls',
      'Meetings',
      'Calendar',
    ],
  },

  tasks: {
    label: 'Tasks',
    icon: 'tasks',
    path: '/module/activities',
    getSubItems: () => [
      'Tasks',
      'Due Today',
      'Completed',
    ],
  },

  calls: {
    label: 'Calls',
    icon: 'calls',
    path: '/module/activities',
    getSubItems: () => [
      'Calls',
      'Scheduled',
      'Call History',
    ],
  },

  meetings: {
    label: 'Meetings',
    icon: 'meetings',
    path: '/module/activities',
    getSubItems: () => [
      'Meetings',
      'Calendar',
      'Notes',
    ],
  },

  reports: {
    label: 'Reports',
    icon: 'reports',
    path: '/module/reports',
    getSubItems: (scope) => {
      if (scope === 'all') {
        return [
          'Sales Reports',
          'Lead Source Reports',
          'Activity Reports',
          'Export',
        ];
      }

      if (scope === 'team') {
        return [
          'Team Sales Report',
          'Individual Performance Report',
          'Export',
        ];
      }

      return ['My Performance'];
    },
  },

  team: {
    label: 'Team',
    icon: 'team',
    path: '/module/team',
    getSubItems: () => [
      'Team Members',
      'Assign Leads',
      'Assign Tasks',
      'Performance',
    ],
  },

  settings: {
    label: 'Settings',
    icon: 'settings',
    path: '/module/settings',
    getSubItems: () => [
      'Company Profile',
      'Users & Roles',
      'Integrations',
      'Notifications',
    ],
  },

  clients: {
    label: 'Clients',
    icon: 'clients',
    path: '/module/clients',
    getSubItems: () => [
      'All Clients',
      'Onboarding',
      'Client Profile',
    ],
  },

  billing: {
    label: 'Billing',
    icon: 'billing',
    path: '/module/billing',
    getSubItems: () => [
      'Plans',
      'Invoices',
      'Payments',
    ],
  },

  users: {
    label: 'Users',
    icon: 'users',
    path: '/module/users',
    getSubItems: () => [
      'All Users',
      'Roles & Permissions',
    ],
  },

  modules: {
    label: 'Modules',
    icon: 'modules',
    path: '/module/modules',
    getSubItems: () => [
      'Module Library',
      'Module Assignment',
    ],
  },

  support: {
    label: 'Support Tickets',
    icon: 'support',
    path: '/support/tickets',
    isAlwaysAllowed: true,
    getSubItems: () => [
      { label: 'All Tickets', path: '/support/tickets' },
      { label: 'Create Ticket', path: '/support/tickets/create' },
    ],
  },

  field_sales: {
    label: 'Field Sales',
    icon: 'field_sales',
    path: '/module/field-sales',
    getSubItems: () => ['Field Activities', 'Visit Tracking'],
  },

  pricing_discounts: {
    label: 'Pricing & Discounts',
    icon: 'pricing_discounts',
    path: '/module/pricing-discounts',
    getSubItems: () => ['Pricing Rules', 'Discount Management'],
  },
};

async function getRoleNavigation(auth) {
  if (auth.type === 'platform') {
    const isSuperAdmin =
      auth.user?.role === 'super_admin' ||
      auth.panel === 'super_admin' ||
      auth.roleCode === 'super_admin';

    // Super Admin uses the predefined platform navigation.
    if (isSuperAdmin) {
      return PLATFORM_NAVIGATION;
    }

    // Other platform users use database-configured menus and permissions.
    const menus = await panelRepository.getPlatformNavigation();

    const permissionResult =
      await panelRepository.getPlatformNavigationPermissions(
        auth.platformUserId
      );

    const grants = new Set(
      permissionResult.rows.map(
        (row) =>
          `${row.menu_key}.${row.submenu_key}.${row.action_code}`
      )
    );

    const allowedMenus = menus
      .map((menu) => {
        const subItems = (menu.subItems || [])
          .filter((subItem) =>
            (subItem.actions || []).some((action) =>
              grants.has(
                `${menu.key}.${subItem.key}.${action}`
              )
            )
          )
          .map(({ label, path }) => ({ label, path }));

        return subItems.length
          ? {
              key: menu.key,
              module: menu.key,
              label: menu.label,
              path: subItems[0].path,
              icon: menu.icon,
              subItems,
            }
          : null;
      })
      .filter(Boolean);

    const dashboard = PLATFORM_NAVIGATION.find(
      (item) => item.module === 'dashboard'
    );

    return [dashboard, ...allowedMenus].filter(Boolean);
  }

  // Keep existing tenant navigation logic unchanged.
  let permissionsRows = [];

  if (
    auth.panel === 'client_admin' ||
    auth.user?.is_client_admin
  ) {
    const res = await panelRepository.getAllSystemPermissions(auth);

    permissionsRows = res.rows.map((r) => ({
      ...r,
      scope: 'all',
    }));
  } else {
    const res = await panelRepository.getRolePermissions(
      auth,
      auth.roleId
    );

    permissionsRows = res.rows;
  }

  const allowedModuleScopes = new Map();

  for (const row of permissionsRows) {
    const mod = row.module;
    const scope = row.scope || 'own';

    if (!allowedModuleScopes.has(mod)) {
      allowedModuleScopes.set(mod, scope);
    } else {
      const current = allowedModuleScopes.get(mod);

      if (
        scope === 'all' ||
        (scope === 'team' && current !== 'all')
      ) {
        allowedModuleScopes.set(mod, scope);
      }
    }
  }

  const navigation = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      path: '/',
      icon: 'dashboard',
      isAlwaysAllowed: true,
      subItems: MODULE_META.dashboard.getSubItems('all'),
    },
  ];

  const moduleOrder = [
    'leads',
    'contacts',
    'accounts',
    'deals',
    'field_sales',
    'pricing_discounts',
    'activities',
    'tasks',
    'calls',
    'meetings',
    'reports',
    'team',
    'settings',
    'clients',
    'billing',
    'users',
    'modules',
    'support',
  ];

  const processed = new Set(['dashboard']);

  for (const modKey of moduleOrder) {
    if (processed.has(modKey)) {
      continue;
    }

    const meta = MODULE_META[modKey] || {
      label: modKey[0].toUpperCase() + modKey.slice(1),
      icon: 'modules',
      path: `/module/${modKey}`,
      getSubItems: () => [],
    };

    if (!allowedModuleScopes.has(modKey) && !meta.isAlwaysAllowed) {
      continue;
    }

    processed.add(modKey);

    const scope = allowedModuleScopes.get(modKey) || 'all';

    navigation.push({
      key: modKey,
      module: modKey,
      label: meta.label,
      path: meta.path,
      icon: meta.icon,
      isAlwaysAllowed: Boolean(meta.isAlwaysAllowed),
      subItems: meta.getSubItems(scope),
    });
  }

  return navigation;
}

async function getMe(auth) {
  const navigation = await getRoleNavigation(auth);

  if (auth.type === 'platform') {
    return {
      panel: auth.panel || (auth.user?.role === 'super_admin' ? 'super_admin' : 'platform_user'),
      navigation,
      user: auth.user,
    };
  }

  const f = await panelRepository.getTenantEnabledFeatures(
    auth,
    auth.tenantId
  );

  // Connect database module codes to existing navigation keys.
  const navigationFeatureMap = {
    leads: ['lead_management', 'lead_qualification'],
    contacts: ['contacts_accounts'],
    accounts: ['contacts_accounts'],
    deals: ['opportunity_management', 'sales_pipeline'],
    activities: ['activities'],
    tasks: ['activities'],
    calls: ['activities'],
    meetings: ['activities'],
    reports: ['sales_reports'],
    team: ['team_targets'],
  };

  const enabledFeatureCodes = new Set(
    f.rows.map((feature) => feature.feature_code)
  );

  const filteredNavigation = navigation.filter((item) => {
    // Keep Dashboard and Support visible.
    if (item.key === 'dashboard' || item.key === 'support' || item.isAlwaysAllowed) {
      return true;
    }

    const requiredFeatures =
      navigationFeatureMap[item.key] || [item.key];

    return requiredFeatures.some((code) =>
      enabledFeatureCodes.has(code)
    );
  });

  return {
    user: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      mobile: auth.user.mobile,
    },

    panel: auth.panel,

    role: {
      id: auth.roleId,
      code: auth.roleCode,
      hierarchyLevel: auth.hierarchyLevel,
    },

    navigation: filteredNavigation,
    enabledFeatures: f.rows,
  };
}

async function getPermissions(auth) {
  if (auth.type === 'platform') {
    return {
      permissions: ['*'],
    };
  }

  const r = await panelRepository.getRolePermissions(
    auth,
    auth.roleId
  );

  return r.rows;
}

module.exports = {
  PLATFORM_NAVIGATION,
  MODULE_META,
  getRoleNavigation,
  getMe,
  getPermissions,
};