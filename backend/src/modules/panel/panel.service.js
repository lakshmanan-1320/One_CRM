const panelRepository = require('./panel.repository');

const PLATFORM_NAVIGATION = [
  {
    key: 'dashboard',
    module: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    icon: 'dashboard',
    isAlwaysAllowed: true,
  },

  {
    key: 'clients',
    module: 'clients',
    label: 'Client Management',
    path: '/platform/clients',
    icon: 'building',
    isAlwaysAllowed: true,
    subItems: [
      {
        label: 'Create Client',
        path: '/platform/clients/create',
      },
      {
        label: 'All Clients',
        path: '/platform/clients',
      },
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
      {
        label: 'Create User',
        path: '/platform/users/create',
      },
      {
        label: 'Roles and Permissions',
        path: '/platform/users',
      },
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
      {
        label: 'All Subscriptions',
        path: '/platform/subscriptions',
      },
      {
        label: 'Create Subscription',
        path: '/platform/subscriptions/create',
      },
      {
        label: 'Payments & Billing',
        path: '/platform/subscriptions/billing',
      },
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
    label: 'Support',
    icon: 'support',
    path: '/module/support',
    getSubItems: () => [
      'Tickets',
      'Knowledge Base',
    ],
  },
};

async function getRoleNavigation(auth) {
  if (auth.type === 'platform') {
    const menus = await panelRepository.getPlatformNavigation();
    const dashboard = PLATFORM_NAVIGATION.find((item) => item.module === 'dashboard');
    if (auth.user?.role === 'super_admin') {
      return [dashboard, ...menus.filter((menu) => menu.subItems.length).map((menu) => ({
        key: menu.key,
        module: menu.key,
        label: menu.label,
        path: menu.path,
        icon: menu.icon,
        isAlwaysAllowed: true,
        subItems: menu.subItems.map(({ label, path }) => ({ label, path })),
      }))];
    }
    const permissionResult = await panelRepository.getPlatformNavigationPermissions(auth.platformUserId);
    const grants = new Set(permissionResult.rows.map((row) => `${row.menu_key}.${row.submenu_key}.${row.action_code}`));
    const allowedMenus = menus.map((menu) => {
      const subItems = menu.subItems
        .filter((subItem) => subItem.actions.some((action) => grants.has(`${menu.key}.${subItem.key}.${action}`)))
        .map(({ label, path }) => ({ label, path }));
      return subItems.length ? {
        key: menu.key,
        module: menu.key,
        label: menu.label,
        path: subItems[0].path,
        icon: menu.icon,
        subItems,
      } : null;
    }).filter(Boolean);
    return [dashboard, ...allowedMenus];
  }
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

    if (!allowedModuleScopes.has(modKey)) {
      continue;
    }

    processed.add(modKey);

    const scope = allowedModuleScopes.get(modKey);

    const meta = MODULE_META[modKey] || {
      label:
        modKey[0].toUpperCase() +
        modKey.slice(1),
      icon: 'modules',
      path: `/module/${modKey}`,
      getSubItems: () => [],
    };

    navigation.push({
      key: modKey,
      module: modKey,
      label: meta.label,
      path: meta.path,
      icon: meta.icon,
      subItems: meta.getSubItems(scope),
    });
  }

  return navigation;
}

async function getMe(auth) {
  const navigation = await getRoleNavigation(auth);

  if (auth.type === 'platform') {
    return {
      panel: 'super_admin',
      navigation,
      user: auth.user,
    };
  }

  const f = await panelRepository.getTenantEnabledFeatures(
    auth,
    auth.tenantId
  );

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

    navigation,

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