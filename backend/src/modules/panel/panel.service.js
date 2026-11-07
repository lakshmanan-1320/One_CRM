const panelRepository = require('./panel.repository');

const masterDb = require('../../infrastructure/masterDb');
const coreModulesService = require('../../common/services/coreModules.service');

function submenuKeyFor(item) {
  return String(typeof item === 'string' ? item : item.key || item.label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function mergeTenantCatalogNavigation(navigation, rows, grants = null, includeAll = false) {
  const catalogMenus = new Map();

  for (const row of rows) {
    if (!catalogMenus.has(row.menu_key)) {
      catalogMenus.set(row.menu_key, {
        key: row.menu_key,
        module: row.menu_key,
        label: row.menu_label,
        path: row.menu_path,
        icon: row.icon,
        isAlwaysAllowed: true,
        subItems: [],
      });
    }

    if (row.submenu_key) {
      catalogMenus.get(row.menu_key).subItems.push({
        key: row.submenu_key,
        label: row.submenu_label,
        path: row.submenu_path,
        sortOrder: row.submenu_sort_order,
      });
    }
  }

  const result = navigation.map((item) => ({
    ...item,
    subItems: [...(item.subItems || [])],
  }));

  for (const catalogMenu of catalogMenus.values()) {
    const allowedSubItems = includeAll
      ? catalogMenu.subItems
      : catalogMenu.subItems.filter((subItem) =>
          grants.has(`${catalogMenu.key}.${subItem.key}`)
        );

    if (!includeAll && catalogMenu.key !== 'dashboard' && !allowedSubItems.length) {
      continue;
    }

    const existing = result.find((item) => item.key === catalogMenu.key);

    if (!existing) {
      result.push({
        ...catalogMenu,
        subItems: allowedSubItems,
      });
      continue;
    }

    const existingKeys = new Set(existing.subItems.map(submenuKeyFor));

    existing.subItems = [
      ...existing.subItems,
      ...allowedSubItems.filter(
        (subItem) => !existingKeys.has(submenuKeyFor(subItem)) && !existingKeys.has(subItem.key) && !existing.subItems.some((e) => e.path === subItem.path)
      ),
    ];

    if (includeAll) {
      existing.isAlwaysAllowed = true;
    }
  }

  return result;
}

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
    key: 'ticket_management',
    module: 'ticket_management',
    label: 'Ticket Management',
    path: '/platform/tickets',
    icon: 'ticket_management',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Tickets', path: '/platform/tickets' },
      { label: 'Ticket Categories', path: '/platform/ticket-categories' },
      { label: 'SLA Policies', path: '/platform/sla' },
      { label: 'Support Hours', path: '/platform/support-hours' },
    ],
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
      { label: 'Add Users', path: '/platform/users' },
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
    path: '/platform/hierarchy/tree',
    icon: 'hierarchy',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Hierarchy Tree', path: '/platform/hierarchy/tree' },
      { label: 'Role Hierarchy', path: '/platform/hierarchy/roles' },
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
    key: 'communication',
    module: 'communication',
    label: 'Communication',
    path: '/platform/meetings',
    icon: 'communication',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Meeting', path: '/platform/meetings' },
      { label: 'Mail', path: '/platform/mail' },
      { label: 'SMS', path: '/platform/sms' },
      { label: 'Calling', path: '/platform/calling' },
      { label: 'WhatsApp', path: '/platform/whatsapp' },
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
      { label: 'Module Library', path: '/platform/modules?tab=library' },
      { label: 'Module Assignment', path: '/platform/modules?tab=assignment' },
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
          // 'Lead Conversation',
          'Lead Conversion',
        ];
      }

      if (scope === 'team') {
        return [
          'All Leads',
          'My Leads',
          'Team Leads',
          // 'Lead Conversation',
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
    isAlwaysAllowedForClientAdmin: true,
    getSubItems: () => [
      { label: 'Company Profile', path: '/module/settings/company' },
      { label: 'Master Data', path: '/module/settings/master-data' },
      { label: 'Integrations', path: '/module/settings/integrations' },
    ],
  },

  // Client Admin communication pages; SMS is merged in from the access catalog.
  communication: {
    label: 'Communication',
    icon: 'communication',
    path: '/module/mail-inbox',
    isAlwaysAllowedForClientAdmin: true,
    getSubItems: () => [
      { label: 'Mail Inbox', path: '/module/mail-inbox' },
      { label: 'WhatsApp', path: '/module/whatsapp' },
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
    label: 'User Management',
    icon: 'users',
    path: '/module/users/add',
    isAlwaysAllowedForClientAdmin: true,
    getSubItems: () => [
      { label: 'Add Users', path: '/module/users/add' },
      { label: 'Create hierarchy', path: '/module/users/roles' },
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

  catalog: {
    label: 'Catalogue',
    icon: 'package',
    path: '/module/catalog',
    isAlwaysAllowedForClientAdmin: true,
    getSubItems: () => [
      { label: 'Products & Services', path: '/module/catalog' },
      { label: 'Categories', path: '/module/catalog/categories' },
      { label: 'Catalogue Settings', path: '/module/catalog/settings' },
    ],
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
        if (menu.key === 'dashboard') {
          return grants.has('dashboard..view')
            ? {
                key: menu.key,
                module: menu.key,
                label: menu.label,
                path: menu.path,
                icon: menu.icon,
                subItems: [],
              }
            : null;
        }

        const subItems = (menu.subItems || [])
          .filter((subItem) =>
            grants.has(`${menu.key}.${subItem.key}.view`)
          )
          .map(({ key, label, path, actions }) => ({
            label,
            path,
            // Granted actions let pages hide controls the backend would reject.
            actions: (actions || []).filter((action) =>
              grants.has(`${menu.key}.${key}.${action}`)
            ),
          }));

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

    return allowedMenus;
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

  // User management is a core Client Admin area, independent of add-on modules
  // and older tenant databases that may not contain the seeded users permission.
  const isClientAdmin =
    auth.panel === 'client_admin' ||
    auth.user?.is_client_admin;

  if (
    isClientAdmin &&
    !allowedModuleScopes.has('users')
  ) {
    allowedModuleScopes.set('users', 'all');
  }

  // Intersect user permissions with tenant's enabled feature entitlements from Master DB
  const coreModuleCodes = await coreModulesService.getCoreModuleCodes();
  const enabledFeatureSet = new Set(coreModuleCodes);

  if (auth.tenantId) {
    try {
      const tenantFeaturesRes = await masterDb.query(
        `
          SELECT
            md.code,
            md.category_code,
            md.is_core,
            COALESCE(tf.enabled, false) AS enabled
          FROM public.module_definitions md
          LEFT JOIN public.tenant_features tf
            ON (tf.module_id = md.id OR tf.feature_code = md.code)
           AND tf.tenant_id = $1::uuid
          WHERE md.active = true;
        `,
        [auth.tenantId]
      );

      for (const row of tenantFeaturesRes.rows) {
        if (
          row.is_core ||
          row.category_code === 'BASE' ||
          row.enabled
        ) {
          enabledFeatureSet.add(row.code);
        }
      }
    } catch (err) {
      console.warn(
        '[buildNavigation] Could not load tenant features from masterDb:',
        err.message
      );
    }
  }

  // Feature dependency mapping: which platform feature code controls which navigation menu key
  const NAV_FEATURE_REQUIREMENT = {
    leads: 'lead_management',
    contacts: 'contacts_accounts',
    accounts: 'contacts_accounts',
    deals: 'sales_pipeline',
    activities: 'activities',
    tasks: 'activities',
    calls: 'activities',
    meetings: 'activities',
    reports: 'sales_reports',
    pricing_discounts: 'pricing_discounts',
    catalog: 'product_catalog',
    field_sales: 'field_sales',
    education: 'education_management',
    banking: 'banking',
    bfsi: 'bfsi',
    software: 'software_it_business',
    healthcare: 'healthcare_crm',
    sales_ops: 'sales_operations',
  };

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
    'catalog',
    'field_sales',
    'pricing_discounts',
    'activities',
    'tasks',
    'calls',
    'meetings',
    'reports',
    'team',
    'communication',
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

    // Always-allowed modules (e.g. support) don't need a role permission row,
    // so they still appear for tenants whose navigation catalog is missing.
    if (
      !allowedModuleScopes.has(modKey) &&
      !MODULE_META[modKey]?.isAlwaysAllowed &&
      !(isClientAdmin && MODULE_META[modKey]?.isAlwaysAllowedForClientAdmin)
    ) {
      continue;
    }

    // Verify feature entitlement: if feature is required and not enabled for tenant, omit it
    const requiredFeature = NAV_FEATURE_REQUIREMENT[modKey];

    if (
      requiredFeature &&
      !enabledFeatureSet.has(requiredFeature)
    ) {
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

    if (
      !allowedModuleScopes.has(modKey) &&
      !meta.isAlwaysAllowed &&
      !(isClientAdmin && meta.isAlwaysAllowedForClientAdmin)
    ) {
      continue;
    }

    processed.add(modKey);

    const finalScope =
      allowedModuleScopes.get(modKey) || 'all';

    navigation.push({
      key: modKey,
      module: modKey,
      label: meta.label,
      path: meta.path,
      icon: meta.icon,
      isAlwaysAllowed: Boolean(meta.isAlwaysAllowed || (isClientAdmin && meta.isAlwaysAllowedForClientAdmin)),
      subItems: meta.getSubItems(finalScope, enabledFeatureSet),
    });
  }

  try {
    const catalog =
      await panelRepository.getTenantNavigationCatalog(auth);

    // Filter catalog rows against enabledFeatureSet so disabled features in tenant DB are never merged
    const eligibleCatalogRows = (catalog.rows || []).filter((row) => {
      const requiredFeature = NAV_FEATURE_REQUIREMENT[row.menu_key];
      if (requiredFeature && !enabledFeatureSet.has(requiredFeature)) {
        return false;
      }
      return true;
    });

    if (isClientAdmin) {
      return mergeTenantCatalogNavigation(
        navigation,
        eligibleCatalogRows,
        null,
        true
      );
    }

    const access =
      await panelRepository.getTenantNavigationPermissions(auth);

    const grantedSubmenus = new Set(
      access.rows.map(
        (grant) =>
          `${grant.menu_key}.${grant.submenu_key}`
      )
    );

    const filteredNavigation = navigation
      .map((menu) => {
        const subItems = (menu.subItems || [])
          .map((subItem) => {
            const label =
              typeof subItem === 'string'
                ? subItem
                : subItem.label;

            const key = String(label || '')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '');

            const path =
              typeof subItem === 'object' &&
              subItem.path
                ? subItem.path
                : `${menu.path || '/'}?tab=${key}`;

            return grantedSubmenus.has(
              `${menu.key}.${key}`
            )
              ? {
                  ...(typeof subItem === 'object'
                    ? subItem
                    : {}),
                  label,
                  path,
                }
              : null;
          })
          .filter(Boolean);

        return {
          ...menu,
          subItems,
        };
      })
      .filter(
        (menu) =>
          menu.key === 'dashboard' ||
          menu.subItems.length > 0
      );

    return mergeTenantCatalogNavigation(
      filteredNavigation,
      eligibleCatalogRows,
      grantedSubmenus
    );
  } catch (navErr) {
    console.warn('[panel.service] Failed to resolve dynamic tenant navigation:', navErr.message);
    return navigation;
  }
}

/**
 * Every client user (admin, manager, employee) sees Settings -> Company Profile
 * and My Profile; editing is decided by the API, not by the menu. The page guard
 * (ProtectedRoute) only opens /module/* pages listed in this navigation.
 */
const COMPANY_PROFILE_SUBMENU = Object.freeze({ key: 'company-profile', label: 'Company Profile', path: '/module/settings/company' });
const MY_PROFILE_SUBMENU = Object.freeze({ key: 'my-profile', label: 'My Profile', path: '/module/profile' });

function withCompanyProfileMenu(navigation) {
  const menus = (navigation || []).map((item) => ({ ...item, subItems: [...(item.subItems || [])] }));
  let settings = menus.find((item) => item.key === 'settings');
  if (!settings) {
    settings = {
      key: 'settings',
      module: 'settings',
      label: 'Settings',
      path: COMPANY_PROFILE_SUBMENU.path,
      icon: 'settings',
      isAlwaysAllowed: true,
      subItems: [],
    };
    menus.push(settings);
  }
  // Drop the old placeholder (/module/settings?tab=company-profile) and add the real page once.
  settings.subItems = settings.subItems.filter((sub) => {
    const label = typeof sub === 'string' ? sub : sub.label;
    return String(label || '').toLowerCase() !== 'company profile';
  });
  settings.subItems.unshift({ ...COMPANY_PROFILE_SUBMENU });
  if (!settings.subItems.some((sub) => sub.path === MY_PROFILE_SUBMENU.path)) {
    settings.subItems.splice(1, 0, { ...MY_PROFILE_SUBMENU });
  }
  settings.isAlwaysAllowed = true;
  return menus;
}

/**
 * Communication -> SMS and Auto Dialer come from the tenant navigation catalog
 * (Client Admin gets them always, other users when granted in User Management).
 * Hide each one when the company does not have its module.
 */
const MODULE_PAGES = [
  { path: '/module/sms', feature: 'comm_sms' },
  { path: '/module/auto-dialer', feature: 'comm_calling' },
];

function withoutDisabledSms(navigation, enabledFeatureCodes) {
  const hidden = new Set(MODULE_PAGES.filter((page) => !enabledFeatureCodes.has(page.feature)).map((page) => page.path));
  if (!hidden.size) return navigation;
  return navigation
    .map((item) => (item.key !== 'communication' ? item : {
      ...item,
      subItems: (item.subItems || []).filter((sub) => !hidden.has(sub.path)),
    }))
    .filter((item) => item.key !== 'communication' || item.subItems.length > 0 || !hidden.has(item.path));
}

async function getMe(auth) {
  const navigation = await getRoleNavigation(auth);

  if (auth.type === 'platform') {
    return {
      panel:
        auth.panel ||
        (auth.user?.role === 'super_admin'
          ? 'super_admin'
          : 'platform_user'),
      navigation,
      user: auth.user,
    };
  }

  const f =
    await panelRepository.getTenantEnabledFeatures(
      auth,
      auth.tenantId
    );

  // Connect database module codes to existing navigation keys.
  const navigationFeatureMap = {
    leads: [
      'lead_management',
      'lead_qualification',
    ],

    contacts: [
      'contacts_accounts',
    ],

    accounts: [
      'contacts_accounts',
    ],

    deals: [
      'opportunity_management',
      'sales_pipeline',
    ],

    activities: [
      'activities',
    ],

    tasks: [
      'activities',
    ],

    calls: [
      'activities',
    ],

    meetings: [
      'activities',
    ],

    reports: [
      'sales_reports',
    ],

    team: [
      'team_targets',
    ],

    field_sales: [
      'field_sales',
    ],

    pricing_discounts: [
      'pricing_discounts',
    ],

    ai_sales_assistant: [
      'ai_sales_assistant',
    ],

    industry: [
      'student_management',
      'course_management',
      'counseling',
      'banking_customer_management',
      'kyc_management',
      'loan_management',
      'account_management',
      'test_module',
    ],
  };

  const isClientAdmin =
    auth.panel === 'client_admin' ||
    auth.user?.is_client_admin;

  const coreModuleCodes = await coreModulesService.getCoreModuleCodes();
  const enabledFeatureCodes = new Set(
    f.rows.map((feature) => feature.feature_code)
  );
  if (isClientAdmin) {
    for (const code of coreModuleCodes) {
      enabledFeatureCodes.add(code);
    }
  }

  const filteredNavigation = navigation.filter(
    (item) => {
      // Keep Dashboard and Client Admin user management visible.
      if (
        item.key === 'dashboard' ||
        item.isAlwaysAllowed ||
        (
          item.key === 'users' &&
          (
            isClientAdmin ||
            item.subItems.length > 0
          )
        )
      ) {
        return true;
      }

      const requiredFeatures =
        navigationFeatureMap[item.key] ||
        [item.key];

      return requiredFeatures.some(
        (code) =>
          enabledFeatureCodes.has(code)
      );
    }
  );

  let userPermissions = [];
  if (auth.type === 'platform') {
    userPermissions = ['*'];
  } else if (auth.panel === 'client_admin' || auth.user?.is_client_admin) {
    try {
      const res = await panelRepository.getAllSystemPermissions(auth);
      userPermissions = res.rows.map((r) => r.code || r.permission_code).filter(Boolean);
    } catch (err) {
      console.error('[getMe] Error fetching client admin permissions:', err.message);
      userPermissions = [];
    }
  } else if (auth.roleId) {
    try {
      const res = await panelRepository.getRolePermissions(auth, auth.roleId);
      userPermissions = res.rows.map((r) => r.code || r.permission_code).filter(Boolean);
    } catch (err) {
      console.error('[getMe] Error fetching role permissions:', err.message);
      userPermissions = [];
    }
  }

  return {
    user: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      mobile: auth.user.mobile,
      tenant_id: auth.tenantId || null,
    },

    tenant: auth.tenantId ? { tenant_id: auth.tenantId } : null,

    panel: auth.panel,

    role: {
      id: auth.roleId,
      code: auth.roleCode,
      hierarchyLevel: auth.hierarchyLevel,
    },

    navigation: withoutDisabledSms(withCompanyProfileMenu(filteredNavigation), enabledFeatureCodes),
    enabledFeatures: f.rows,
    permissions: userPermissions,
  };
}

async function getPermissions(auth) {
  if (auth.type === 'platform') {
    return {
      permissions: ['*'],
    };
  }

  const r =
    await panelRepository.getRolePermissions(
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
