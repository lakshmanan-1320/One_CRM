const panelRepository = require('./panel.repository');
const { filterModuleNavigationRows } = require('./moduleNavigation');

const FIELD_FORCE_SUBMENUS = Object.freeze([
  { key: 'field-dashboard', label: 'Field Dashboard', path: '/module/field-sales/dashboard', feature: 'field_sales_dashboard' },
  { key: 'customers', label: 'Customers', path: '/module/field-sales/customers', feature: 'field_sales_customers' },
  { key: 'field-team', label: 'Field Team', path: '/module/field-sales/team', feature: 'field_sales_team' },
  { key: 'gps-location-tracking', label: 'GPS & Location Tracking', path: '/module/field-sales/gps', feature: 'field_sales_gps' },
  { key: 'visits-check-in', label: 'Visits / Check-in', path: '/module/field-sales/visits', feature: 'field_sales_visits' },
  { key: 'field-attendance', label: 'Field Attendance', path: '/module/field-sales/attendance', feature: 'field_sales_attendance' },
  { key: 'expense-management', label: 'Expense Management', path: '/module/field-sales/expenses', feature: 'field_sales_expenses' },
  { key: 'field-reports', label: 'Field Reports', path: '/module/field-sales/reports', feature: 'field_sales_reports' },
  { key: 'field-force-settings', label: 'Field Force Settings', path: '/module/field-sales/settings', feature: 'field_sales_settings' },
]);

const HEALTHCARE_SUBMENUS = Object.freeze([
  { key: 'patients', label: 'Patient Management', path: '/module/healthcare/patients', feature: 'hc_patient_management', subItems: [
    { key: 'patient-registration', label: 'Patient Registration', path: '/module/healthcare/patients', feature: 'hc_patient_management' },
    { key: 'appointments', label: 'Appointment', path: '/module/healthcare/appointments', feature: 'hc_appointment_management' },
    { key: 'feedback', label: 'Feedback & Complaints', path: '/module/healthcare/feedback', feature: 'hc_feedback_complaints' },
  ] },
  { key: 'doctors', label: 'Doctor Management', path: '/module/healthcare/doctors', feature: 'hc_doctor_management' },
  { key: 'departments', label: 'Department Management', path: '/module/healthcare/departments', feature: 'hc_department_management' },
  { key: 'corporate-tieups', label: 'Corporate / Insurance Tie-ups', path: '/module/healthcare/corporate-tieups', feature: 'hc_corporate_insurance_tieups' },
  { key: 'insurance', label: 'Insurance / TPA', path: '/module/healthcare/insurance', feature: 'hc_insurance_tpa' },
]);

function enabledHealthcareItems(items, enabledFeatureSet) {
  return items.flatMap((item) => {
    if (!enabledFeatureSet.has(item.feature)) return [];
    const children = item.subItems ? enabledHealthcareItems(item.subItems, enabledFeatureSet) : undefined;
    return [{ key: item.key, label: item.label, path: item.path, ...(children ? { subItems: children } : {}) }];
  });
}


function submenuKeyFor(item) {
  return String(typeof item === 'string' ? item : item.key || item.label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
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
      { key: 'task', label: 'Task', path: '/module/tasks' },
      { key: 'meetings', label: 'Meetings', path: '/module/meetings' },
      { key: 'calendar', label: 'Calendar', path: '/module/calendar' },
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
          { label: 'Campaign Reports', path: '/module/reports/campaigns' },
          'Sales Reports',
          'Lead Source Reports',
          'Activity Reports',
          'Export',
        ];
      }

      if (scope === 'team') {
        return [
          { label: 'Campaign Reports', path: '/module/reports/campaigns' },
          'Team Sales Report',
          'Individual Performance Report',
          'Export',
        ];
      }

      return [{ label: 'Campaign Reports', path: '/module/reports/campaigns' }, 'My Performance'];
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
      { key: 'access-policies', label: 'Access Policies', path: '/module/users/access-policies' },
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
    label: 'Field Force Management',
    icon: 'field_sales',
    path: '/module/field-sales',
    getSubItems: (_scope, enabledFeatureSet = new Set()) =>
      FIELD_FORCE_SUBMENUS
        .filter(({ feature }) => enabledFeatureSet.has(feature))
        .map(({ key, label, path }) => ({ key, label, path })),
  },

  healthcare_crm: {
    label: 'Healthcare Management',
    icon: 'industry',
    path: '/module/healthcare',
    getSubItems: (_scope, enabledFeatureSet = new Set()) =>
      enabledHealthcareItems(HEALTHCARE_SUBMENUS, enabledFeatureSet),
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

async function buildRoleNavigationFromGrants(auth, includeAll = false) {
  const [catalogResult, accessResult, moduleResult, moduleDefinitions] = await Promise.all([
    panelRepository.getTenantNavigationCatalog(auth),
    includeAll ? Promise.resolve({ rows: [] }) : panelRepository.getTenantNavigationPermissions(auth),
    panelRepository.getTenantNavigationModules(auth.tenantId),
    panelRepository.getTenantNavigationModuleDefinitions(auth.tenantId),
  ]);
  // Build navigation entries from enabled module definitions. Metadata is
  // stored with each module as configuration.navigation_key and route.
  const dynamicRows = moduleResult.rows || [];
  const menuByCode = new Map(dynamicRows.filter((m) => !m.parent_id).map((m) => [m.code, m]));
  const seenLeadNavigationLabels = new Set();
  const filteredCatalogRows = filterModuleNavigationRows(catalogResult.rows, moduleDefinitions.rows)
    .filter((row) => !(row.menu_key === 'healthcare_crm' && ['enquiries','communication'].includes(row.submenu_key)))
    .filter((row) => {
      const label=String(row.submenu_label||'').trim().toLowerCase().replace(/\s+/g,' ');
      if (label === 'reminder' || label === 'reminders') return false;
      if (row.menu_key !== 'leads') return true;
      if (label !== 'all leads') return true;
      if (seenLeadNavigationLabels.has(label)) return false;
      seenLeadNavigationLabels.add(label);
      return true;
    })
    .map((row) => {
      if (row.menu_key !== 'healthcare_crm') return row;
      if (row.submenu_key === 'appointments') return { ...row, submenu_label: 'Appointment', parent_submenu_key: 'patients' };
      if (row.submenu_key === 'feedback') return { ...row, parent_submenu_key: 'patients' };
      return row;
    });
  const patientParent = filteredCatalogRows.find((row) => row.menu_key === 'healthcare_crm' && row.submenu_key === 'patients');
  if (patientParent && !filteredCatalogRows.some((row) => row.menu_key === 'healthcare_crm' && row.submenu_key === 'patient-registration')) {
    filteredCatalogRows.push({
      ...patientParent,
      submenu_key: 'patient-registration',
      submenu_label: 'Patient Registration',
      submenu_path: patientParent.submenu_path || '/module/healthcare/patients',
      submenu_sort_order: 1,
      parent_submenu_key: 'patients',
    });
  }
  const catalogRows = new Map(filteredCatalogRows.map((row) => [`${row.menu_key}.${row.submenu_key || ''}`, row]));
  for (const module of dynamicRows) {
    if (!module.parent_id || !menuByCode.has(module.parent_code)) continue;
    const parent = menuByCode.get(module.parent_code);
    const parentConfig = parent.configuration || {};
    const config = module.configuration || {};
    const key = config.navigation_key || module.code;
    const path = config.route;
    if (!path) continue;
    const menuKey = parentConfig.navigation_key || module.parent_code;
    const menuPath = parentConfig.route || `/module/${String(module.parent_code).replace(/_/g, '-')}`;
    const row = {
      menu_key: menuKey, menu_label: parent.name, menu_path: menuPath,
      icon: parentConfig.icon || 'modules', menu_sort_order: parent.sort_order,
      menu_module_code: parent.code, submenu_module_code: module.code,
      module_code: module.code, module_codes: [parent.code, module.code],
      submenu_key: key, submenu_label: module.name, submenu_path: path,
      submenu_sort_order: module.sort_order,
    };
    catalogRows.set(`${menuKey}.${key}`, row);
  }
  const viewGrants = new Map(accessResult.rows
    .filter((grant) => grant.action_code === 'view')
    .map((grant) => [`${grant.menu_key}.${grant.submenu_key || ''}`, grant]));
  const actionsFor = (menuKey, submenuKey) => includeAll
    ? ['view', 'create', 'edit', 'delete']
    : [...new Set(accessResult.rows
      .filter((grant) => grant.menu_key === menuKey && (grant.submenu_key || '') === (submenuKey || ''))
      .map((grant) => grant.action_code))];
  const menus = new Map();
  const seenAllLeads = new Set();
  const orderedCatalogRows = [...catalogRows.values()]
    .filter((row) => {
      const label=String(row.submenu_label||'').trim().toLowerCase().replace(/\s+/g,' ');
      if(label==='reminder'||label==='reminders')return false;
      if (row.menu_key !== 'leads') return true;
      if(label!=='all leads')return true;
      if(seenAllLeads.has(label))return false;
      seenAllLeads.add(label);
      return true;
    })
    .sort((a, b) => Number(Boolean(a.parent_submenu_key)) - Number(Boolean(b.parent_submenu_key)) || (a.submenu_sort_order || 0) - (b.submenu_sort_order || 0));
  for (const row of orderedCatalogRows) {
    const menuGrant = viewGrants.get(`${row.menu_key}.`);
    const submenuGrant = row.submenu_key
      ? viewGrants.get(`${row.menu_key}.${row.submenu_key}`)
      : null;
    const grant = includeAll
      ? { scope: 'all' }
      // A group's view grant only makes the dropdown available. Nested pages
      // require their own view grant so unselected children stay hidden.
      : submenuGrant || (!row.submenu_key ? menuGrant : null);
    if (!grant) continue;

    if (!menus.has(row.menu_key)) {
      menus.set(row.menu_key, {
        key: row.menu_key,
        module: row.menu_key,
        label: row.menu_label,
        path: row.menu_path || '/',
        icon: row.icon || 'modules',
        isAlwaysAllowed: false,
        actions: row.submenu_key ? [] : actionsFor(row.menu_key, ''),
        sortOrder: row.menu_sort_order,
        subItems: [],
      });
    }
    if (row.submenu_key) {
      // Older tenant catalogs stored Meetings/Calendar as Activities tab
      // URLs. Keep role navigation pointed at their dedicated pages even
      // before the catalog is refreshed by an admin visit.
      const submenuPath = row.menu_key === 'activities' && row.submenu_key === 'meetings'
        ? '/module/meetings'
        : row.menu_key === 'activities' && row.submenu_key === 'calendar'
          ? '/module/calendar'
          : row.submenu_path;
      const item = {
        key: row.submenu_key,
        label: row.submenu_label,
        path: submenuPath,
        sortOrder: row.submenu_sort_order,
        scope: grant.scope || (includeAll ? 'all' : 'own'),
        actions: actionsFor(row.menu_key, row.submenu_key),
        subItems: [],
      };
      const menu = menus.get(row.menu_key);
      if (row.parent_submenu_key) {
        let parent = menu.subItems.find((sub) => sub.key === row.parent_submenu_key);
        if (!parent) {
          const parentRow = catalogRows.get(`${row.menu_key}.${row.parent_submenu_key}`);
          if (parentRow) {
            parent = {
              key: parentRow.submenu_key,
              label: parentRow.submenu_label,
              path: parentRow.submenu_path,
              sortOrder: parentRow.submenu_sort_order,
              scope: grant.scope || (includeAll ? 'all' : 'own'),
              actions: actionsFor(row.menu_key, parentRow.submenu_key),
              subItems: [],
            };
            menu.subItems.push(parent);
          }
        }
        if (parent) parent.subItems.push(item);
      } else {
        const existing = menu.subItems.find((sub) => sub.key === item.key);
        if (existing) {
          existing.subItems.push(...item.subItems);
        } else {
          menu.subItems.push(item);
        }
      }
    }
  }

  return [...menus.values()].map((menu) => ({
    ...menu,
    path: menu.subItems[0]?.subItems?.[0]?.path || menu.subItems[0]?.path || menu.path,
  }));
}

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

  // Tenant navigation is always a direct projection of the tenant catalog.
  // Client admins see every active catalog entry; other users see only their
  // effective View grants. Do not infer menu entries from static module data.
  return buildRoleNavigationFromGrants(
    auth,
    auth.panel === 'client_admin' || Boolean(auth.user?.is_client_admin)
  );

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
      const res = await panelRepository.getEffectiveTenantPermissions(auth, auth.roleId, auth.userId);
      userPermissions = res.rows.map((r) => r.code || r.permission_code).filter(Boolean);
    } catch (err) {
      console.error('[getMe] Error fetching role permissions:', err.message);
      userPermissions = [];
    }
  }

  return {
    user: {
      id: auth.user.id || auth.user.user_id,
      name: auth.user.name || auth.user.user_name,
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

    navigation,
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

  const r = await panelRepository.getEffectiveTenantPermissions(auth, auth.roleId, auth.userId);

  return r.rows;
}

module.exports = {
  PLATFORM_NAVIGATION,
  MODULE_META,
  getRoleNavigation,
  getMe,
  getPermissions,
};
