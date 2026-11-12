
/**
 * frontend/src/components/Sidebar.jsx
 *
 * Enterprise sidebar with a fallback navigation menu for Super Admin.
 */

import React, { useEffect, useState } from 'react';
import {
  Building2,
  LayoutDashboard,
  Users,
  CreditCard,
  Package,
  FileText,
  Settings,
  HelpCircle,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  LogOut,
  Sparkles,
  Phone,
  Calendar,
  CheckSquare,
  Briefcase,
  Activity,
  Contact,
  Layers,
  LifeBuoy,
  Ticket,
  GitFork,
  Clock,
  MessageCircle,
  ArrowUpRight,
  ArrowDownLeft,
  PhoneMissed,
  Download,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCompanyProfileStore } from '../features/company/store/useCompanyProfileStore';
import { assetUrl, companyInitials } from '../utils/branding';

const ICON_MAP = {
  clients: Building2,
  building: Building2,
  dashboard: LayoutDashboard,
  leads: Users,
  contacts: Contact,
  accounts: Building2,
  deals: Briefcase,
  industry: Layers,
  activities: Activity,
  tasks: CheckSquare,
  calls: Phone,
  call_logs: Phone,
  meetings: Calendar,
  communication: MessageCircle,
  reports: FileText,
  team: Users,
  billing: CreditCard,
  modules: Package,
  package: Package,
  catalog: Package,
  settings: Settings,
  support: HelpCircle,
  users: Users,
  departments: Layers,
  hierarchy: GitFork,
  shifts: Clock,
  shift_management: Clock,
  ticket_management: LifeBuoy,
  tickets: LifeBuoy,
  ticket: Ticket,
  subscription: CreditCard,
  'audit-logs': FileText,
  'file-text': FileText,
  'chart-no-axes-column': FileText,
  field_sales: Layers,
  pricing_discounts: CreditCard,
};

function getFlyoutSubIcon(iconType, label) {
  const l = String(label || '').toLowerCase();

  if (l.includes('call')) {
    return <Phone size={15} />;
  }

  if (l.includes('mail')) {
    return <MessageCircle size={15} />;
  }

  if (l.includes('whatsapp') || l.includes('sms')) {
    return <MessageCircle size={15} />;
  }

  if (iconType === 'all' || l.includes('all calls')) {
    return <ArrowUpRight size={15} />;
  }

  if (iconType === 'inbound' || l.includes('inbound')) {
    return <ArrowDownLeft size={15} />;
  }

  if (iconType === 'outbound' || l.includes('outbound')) {
    return <ArrowUpRight size={15} />;
  }

  if (iconType === 'missed' || l.includes('missed')) {
    return <PhoneMissed size={15} />;
  }

  if (iconType === 'download' || l.includes('download')) {
    return <Download size={15} />;
  }

  return <ArrowUpRight size={15} />;
}

const CLIENT_ADMIN_MENU = [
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
    key: 'users',
    module: 'users',
    label: 'User Management',
    path: '/module/users/add',
    icon: 'users',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Add Users', path: '/module/users/add' },
      { label: 'Create hierarchy', path: '/module/users/roles' },
    ],
  },
  {
    key: 'activities',
    module: 'activities',
    label: 'Activities',
    path: '/module/activities',
    icon: 'activities',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Task', path: '/module/tasks' },
      { label: 'Meetings', path: '/module/meetings' },
      { label: 'Follow-ups', path: '/module/follow-ups' },
      { label: 'Calls', path: '/module/calls' },
      { label: 'Notes', path: '/module/notes' },
      { label: 'Calendar', path: '/module/calendar' },
    ],
  },
  {
    key: 'settings',
    module: 'settings',
    label: 'Settings',
    path: '/module/settings/master-data',
    icon: 'settings',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Company Profile', path: '/module/settings/company' },
      { label: 'Master Data', path: '/module/settings/master-data' },
    ],
  },
  {
    key: 'support',
    module: 'support',
    label: 'Support Tickets',
    path: '/support/tickets',
    icon: 'support',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Tickets', path: '/support/tickets' },
      { label: 'Create Ticket', path: '/support/tickets/create' },
    ],
  },
  {
    key: 'communication',
    module: 'communication',
    label: 'Communication',
    path: '/module/mail-inbox',
    icon: 'communication',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Mail Inbox', path: '/module/mail-inbox' },
      { label: 'WhatsApp', path: '/module/whatsapp' },
      { label: 'SMS', path: '/module/sms' },
      { label: 'Call Logs', path: '/module/calls' },
    ],
  },
  {
    key: 'documents',
    module: 'documents',
    label: 'Documents',
    path: '/module/documents',
    icon: 'file-text',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'All Documents', path: '/module/documents' },
      { label: 'Document Builder', path: '/module/documents/builder' },
    ],
  },
];

const PLATFORM_MENU = [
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
    icon: 'reports',
    isAlwaysAllowed: true,
    subItems: [
      { label: 'Reports & Analytics', path: '/platform/reports' },
    ],
  },
];

function getNavIcon(item) {
  const key = String(item.module || item.key || item.icon || '').toLowerCase();
  const IconComponent = ICON_MAP[key] || Building2;

  return <IconComponent size={20} strokeWidth={2} />;
}

function getSubItemPath(item, sub) {
  const parent = String(
    item.key || item.module || item.label || ''
  ).toLowerCase();

  const subLabel = typeof sub === 'string' ? sub : sub.label;
  const child = String(subLabel || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  const routeMap = {
    education: {
      courses: '/module/education/courses',
      applications: '/module/education/applications',
      students: '/module/education/students',
      counseling: '/module/education/counseling',
    },
    banking: {
      customers: '/module/banking/customers',
      kyc: '/module/banking/kyc',
      loans: '/module/banking/loans',
      accounts: '/module/banking/accounts',
    },
    field_sales: {
      visits: '/module/field-sales/visits',
      orders: '/module/field-sales/orders',
      targets: '/module/field-sales/targets',
    },
    'field-sales': {
      visits: '/module/field-sales/visits',
      orders: '/module/field-sales/orders',
      targets: '/module/field-sales/targets',
    },
    support: {
      'all-tickets': '/support/tickets',
      tickets: '/support/tickets',
      'create-ticket': '/support/tickets/create',
    },
    'support-tickets': {
      'all-tickets': '/support/tickets',
      tickets: '/support/tickets',
      'create-ticket': '/support/tickets/create',
    },
  };

  return (
    routeMap[parent]?.[child] ||
    (typeof sub === 'object' && sub.path
      ? sub.path
      : `${item.path || '/'}?tab=${child}`)
  );
}

function normalizeActivityMenu(item) {
  if (!item || item.key !== 'activities') return item;

  return {
    ...item,
    subItems: (item.subItems || [])
      .map((subItem) => {
        const label =
          typeof subItem === 'string' ? subItem : subItem.label;

        const key = String(label || '').trim().toLowerCase();

        if (key === 'reminder' || key === 'reminders') return null;

        if (key !== 'meetings' && key !== 'calendar') return subItem;

        return {
          ...(typeof subItem === 'object' ? subItem : {}),
          label: key === 'meetings' ? 'Meetings' : 'Calendar',
          path:
            key === 'meetings'
              ? '/module/meetings'
              : '/module/calendar',
        };
      })
      .filter(Boolean),
  };
}

function ensureActivityLinks(item) {
  const normalized = normalizeActivityMenu(item);

  if (!normalized) return normalized;

  return {
    ...normalized,
    subItems: [
      ...(normalized.subItems || []),
      ...CLIENT_ADMIN_MENU[2].subItems.filter(
        (required) =>
          ['/module/meetings', '/module/calendar'].includes(required.path) &&
          !(normalized.subItems || []).some(
            (subItem) => subItem.path === required.path
          )
      ),
    ],
  };
}

function normalizePlatformMenuItem(item) {
  if (!item) return item;

  const subItems = Array.isArray(item.subItems) ? item.subItems : [];
  const isCommunication =
    item.key === 'communication' || item.module === 'communication';

  let keptMeeting = false;

  return {
    ...item,
    subItems: subItems.filter((subItem) => {
      const label = String(
        (typeof subItem === 'string' ? subItem : subItem?.label) || ''
      )
        .trim()
        .toLowerCase();

      const path = String(
        typeof subItem === 'object' ? subItem?.path || '' : ''
      ).toLowerCase();

      const meetingLink =
        label.includes('meeting') || path.includes('meeting');

      const calendarLink =
        label.includes('calendar') || path.includes('calendar');

      if (isCommunication && meetingLink && !calendarLink && !keptMeeting) {
        keptMeeting = true;
        return true;
      }

      return !meetingLink && !calendarLink;
    }),
  };
}

export function Sidebar({
  navigation = [],
  collapsed = false,
  onToggleCollapse,
  activePath = '/',
  user = {},
  panelTitle = 'Workspace',
  onLogout,
  onNavigate,
}) {
  const safeUser = user || {};

  const [expandedItems, setExpandedItems] = useState({});
  const [hoveredFlyout, setHoveredFlyout] = useState(null);

  // Client users see their company's logo + name (Company Profile);
  // Super Admin keeps One CRM.
  const { isTenant } = useAuth();

  const companyProfile = useCompanyProfileStore(
    (state) => state.profile
  );

  const fetchCompanyProfile = useCompanyProfileStore(
    (state) => state.fetchProfile
  );

  const signedInKey = safeUser.user_id || safeUser.email || '';

  useEffect(() => {
    if (isTenant && signedInKey) {
      fetchCompanyProfile({ force: true });
    }
  }, [isTenant, signedInKey, fetchCompanyProfile]);

  const brand = isTenant && companyProfile ? companyProfile : null;
  const brandLogo = brand ? assetUrl(brand.logo_url) : null;

  const userRole = String(
    safeUser.role?.role_code ||
      safeUser.role_code ||
      safeUser.roleCode ||
      safeUser.role ||
      safeUser.panel ||
      ''
  ).toLowerCase();

  const isPlatformAdmin =
    userRole === 'super_admin' ||
    userRole === 'platform' ||
    userRole === 'platform_admin' ||
    String(panelTitle).toLowerCase().includes('super admin') ||
    String(panelTitle).toLowerCase().includes('platform');

  const isDelegatedPlatformUser =
    userRole === 'platform_user' ||
    String(panelTitle).toLowerCase().includes('platform portal');

  const isClientAdmin =
    userRole === 'client_admin' ||
    String(panelTitle).toLowerCase().includes('client admin');

  // Preserve core client admin links when /panel/me returns no navigation
  // or an older tenant returns only part of the menu.
  const visibleNavigation = isClientAdmin
    ? (() => {
        const supplied = Array.isArray(navigation) ? navigation : [];

        const dashboard =
          supplied.find((item) => item.key === 'dashboard') ||
          CLIENT_ADMIN_MENU.find((item) => item.key === 'dashboard');

        const suppliedUsers =
          supplied.find((item) => item.key === 'users') ||
          CLIENT_ADMIN_MENU.find((item) => item.key === 'users');

        const baseActivities = CLIENT_ADMIN_MENU.find(
          (item) => item.key === 'activities'
        );

        const suppliedActivities = supplied.find(
          (item) => item.key === 'activities'
        );

        const activities = ensureActivityLinks(
          suppliedActivities || baseActivities
        );

        const baseSettings = CLIENT_ADMIN_MENU.find(
          (item) => item.key === 'settings'
        );

        const suppliedSettings =
          supplied.find((item) => item.key === 'settings') ||
          baseSettings;

        const baseCommunication = CLIENT_ADMIN_MENU.find(
          (item) => item.key === 'communication'
        );

        const suppliedCommunication = supplied.find(
          (item) => item.key === 'communication'
        );

        const communication = {
          ...baseCommunication,
          ...suppliedCommunication,
          subItems: [
            ...baseCommunication.subItems,
            ...(suppliedCommunication?.subItems || []).filter(
              (item) =>
                !baseCommunication.subItems.some(
                  (required) =>
                    required.path === item.path ||
                    required.label === item.label
                )
            ),
          ],
        };

        const userManagement = {
          ...suppliedUsers,
          subItems: [
            ...(suppliedUsers.subItems || []).filter(
              (item) =>
                item.path !== '/module/users/all' &&
                String(item.label || '').toLowerCase() !== 'all users'
            ),
            ...CLIENT_ADMIN_MENU.find(
              (item) => item.key === 'users'
            ).subItems.filter(
              (required) =>
                !suppliedUsers.subItems?.some(
                  (item) => item.path === required.path
                )
            ),
          ],
        };

        const settings = {
          ...baseSettings,
          ...suppliedSettings,
          subItems: [
            ...baseSettings.subItems,
            ...(suppliedSettings.subItems || []).filter(
              (item) =>
                !baseSettings.subItems.some(
                  (required) =>
                    required.path === item.path ||
                    required.label === item.label
                )
            ),
          ],
        };

        const baseDocuments = CLIENT_ADMIN_MENU.find(
          (item) => item.key === 'documents'
        );

        const suppliedDocuments = supplied.find(
          (item) => item.key === 'documents'
        );

        const documents = {
          ...baseDocuments,
          ...suppliedDocuments,
          subItems: [
            ...baseDocuments.subItems,
            ...(suppliedDocuments?.subItems || []).filter(
              (item) =>
                !baseDocuments.subItems.some(
                  (required) => required.path === item.path
                )
            ),
          ],
        };

        return [
          dashboard,
          userManagement,
          activities,
          communication,
          settings,
          ...supplied.filter(
            (item) =>
              ![
                'dashboard',
                'users',
                'call_logs',
                'activities',
                'settings',
                'communication',
                'documents',
              ].includes(item.key)
          ),
          documents,
          ...(supplied.some((item) => item.key === 'support')
            ? []
            : [
                CLIENT_ADMIN_MENU.find(
                  (item) => item.key === 'support'
                ),
              ]),
        ].filter(Boolean);
      })()
    : Array.isArray(navigation) && navigation.length > 0
      ? navigation
      : isPlatformAdmin
        ? isDelegatedPlatformUser
          ? []
          : PLATFORM_MENU
        : [CLIENT_ADMIN_MENU[0]];

  const getInitial = (name) =>
    name ? String(name).slice(0, 1).toUpperCase() : 'U';

  const navigateTo = (path) => {
    if (typeof onNavigate === 'function' && path) {
      onNavigate(path);
    }
  };

  const toggleExpand = (itemKey, event) => {
    event.stopPropagation();

    setExpandedItems((previous) => ({
      ...previous,
      [itemKey]:
        previous[itemKey] !== undefined
          ? !previous[itemKey]
          : false,
    }));
  };

  const isItemExpanded = (item, index) => {
    const key = item.key || item.label || index;

    if (expandedItems[key] !== undefined) {
      return expandedItems[key];
    }

    return true;
  };

  const isItemActive = (itemPath, index) => {
    if (activePath === '/' && index === 0) {
      return true;
    }

    if (!itemPath) {
      return false;
    }

    if (itemPath === '/') {
      return activePath === '/';
    }

    return (
      activePath === itemPath ||
      activePath.startsWith(`${itemPath}/`)
    );
  };

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* Brand Header */}
      <div className="side-brand">
        {brand ? (
          <span
            className="logo"
            style={
              brandLogo
                ? {
                    background: '#ffffff',
                    overflow: 'hidden',
                    padding: 0,
                  }
                : undefined
            }
          >
            {brandLogo ? (
              <img
                src={brandLogo}
                alt={`${brand.company_name} logo`}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                }}
              />
            ) : (
              <b style={{ color: '#ffffff', fontSize: 14 }}>
                {companyInitials(brand.company_name)}
              </b>
            )}
          </span>
        ) : (
          <span className="logo">
            <Sparkles size={20} color="#ffffff" />
          </span>
        )}

        {!collapsed && (
          <div style={{ minWidth: 0 }}>
            <b
              style={
                brand
                  ? {
                      display: 'block',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }
                  : undefined
              }
              title={brand?.company_name}
            >
              {brand ? brand.company_name : 'One CRM'}
            </b>
            <small>
              {brand ? 'Client Workspace' : 'Enterprise Workspace'}
            </small>
          </div>
        )}
      </div>

      {/* Collapse Toggle */}
      <button
        type="button"
        className="collapse"
        onClick={onToggleCollapse}
        title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
      >
        {collapsed ? (
          <ChevronRight size={15} />
        ) : (
          <ChevronLeft size={15} />
        )}
      </button>

      {/* Navigation */}
      <nav>
        {visibleNavigation.map((item, index) => {
          const itemKey = item.key || item.label || index;
          const active = isItemActive(item.path, index);

          const hasSubItems =
            Array.isArray(item.subItems) && item.subItems.length > 0;

          const expanded = isItemExpanded(item, index);

          return (
            <div
              key={itemKey}
              className="nav-group"
              style={{
                marginBottom: '4px',
                position: 'relative',
              }}
              onMouseEnter={() => {
                if (collapsed && hasSubItems) {
                  setHoveredFlyout(itemKey);
                }
              }}
              onMouseLeave={() => {
                if (collapsed) {
                  setHoveredFlyout(null);
                }
              }}
            >
              <button
                type="button"
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  if (hasSubItems && !collapsed) {
                    setExpandedItems((previous) => ({
                      ...previous,
                      [itemKey]: !expanded,
                    }));
                  }

                  const firstAllowedPath =
                    !isClientAdmin && !isPlatformAdmin
                      ? item.subItems?.find(
                          (sub) =>
                            typeof sub === 'object' && sub.path
                        )?.path
                      : null;

                  navigateTo(firstAllowedPath || item.path);
                }}
              >
                <span className="nav-icon">
                  {getNavIcon(item)}
                </span>

                {!collapsed && (
                  <>
                    <span className="nav-text">{item.label}</span>

                    {hasSubItems && (
                      <span
                        className="nav-chevron"
                        onClick={(event) =>
                          toggleExpand(itemKey, event)
                        }
                        title={
                          expanded
                            ? 'Close submodules'
                            : 'Open submodules'
                        }
                        style={{
                          padding: '4px',
                          borderRadius: '4px',
                        }}
                      >
                        {expanded ? (
                          <ChevronUp size={16} />
                        ) : (
                          <ChevronDown size={16} />
                        )}
                      </span>
                    )}
                  </>
                )}
              </button>

              {/* Collapsed Mode Dark Flyout */}
              {collapsed &&
                hasSubItems &&
                hoveredFlyout === itemKey && (
                  <div
                    className="sidebar-dark-flyout"
                    style={{
                      position: 'absolute',
                      left: 'calc(100% + 12px)',
                      top: -4,
                      minWidth: 230,
                      backgroundColor: '#1E1E1E',
                      border: '1px solid #333333',
                      borderRadius: 14,
                      boxShadow: '0 16px 36px rgba(0, 0, 0, 0.55)',
                      padding: '14px 12px',
                      zIndex: 9999,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: '0.8px',
                        color: '#FF5C00',
                        textTransform: 'uppercase',
                        padding: '2px 10px 10px 10px',
                        borderBottom:
                          '1px solid rgba(255, 255, 255, 0.08)',
                        marginBottom: 4,
                      }}
                    >
                      {item.label}
                    </div>

                    {item.subItems.map((sub, sIdx) => {
                      const subLabel =
                        typeof sub === 'string' ? sub : sub.label;

                      const subPath =
                        typeof sub === 'object' && sub.path
                          ? sub.path
                          : `${item.path}?tab=${subLabel
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '-')}`;

                      const resolvedPath = getSubItemPath(item, sub);
                      const targetPath = resolvedPath || subPath;

                      const isSubActive =
                        activePath === targetPath ||
                        (sub.path && activePath === sub.path);

                      return (
                        <button
                          key={sIdx}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setHoveredFlyout(null);
                            navigateTo(targetPath);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '9px 12px',
                            borderRadius: 8,
                            border: 'none',
                            background: isSubActive
                              ? 'rgba(255, 92, 0, 0.16)'
                              : 'transparent',
                            color: isSubActive
                              ? '#FF5C00'
                              : '#E2E8F0',
                            fontSize: 13,
                            fontWeight: 600,
                            textAlign: 'left',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseEnter={(event) => {
                            if (!isSubActive) {
                              event.currentTarget.style.backgroundColor =
                                'rgba(255, 255, 255, 0.08)';
                              event.currentTarget.style.color = '#FFFFFF';
                            }
                          }}
                          onMouseLeave={(event) => {
                            if (!isSubActive) {
                              event.currentTarget.style.backgroundColor =
                                'transparent';
                              event.currentTarget.style.color = '#E2E8F0';
                            }
                          }}
                        >
                          <span
                            style={{
                              display: 'inline-flex',
                              opacity: 0.9,
                            }}
                          >
                            {getFlyoutSubIcon(sub.iconType, subLabel)}
                          </span>
                          <span>{subLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

              {!collapsed && hasSubItems && expanded && (
                <div className="sub-menu">
                  {item.subItems.map((sub, subIndex) => {
                    const subLabel =
                      typeof sub === 'string' ? sub : sub.label;

                    const subPath =
                      typeof sub === 'string'
                        ? `${item.path}?tab=${subLabel
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, '-')}`
                        : sub.path;

                    const resolvedPath = getSubItemPath(item, sub);

                    const subIsActive =
                      Boolean(subPath) &&
                      (activePath === subPath ||
                        resolvedPath === activePath);

                    return (
                      <button
                        type="button"
                        key={`${itemKey}-${subIndex}`}
                        className={`sub-nav-item ${
                          subIsActive ? 'active' : ''
                        }`}
                        onClick={() =>
                          navigateTo(resolvedPath || subPath)
                        }
                      >
                        <span
                          className={`sub-dot ${
                            subIsActive ? 'active-dot' : ''
                          }`}
                        />
                        <span>{subLabel}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="side-bottom">
        <div className="user-mini">
          <div className="avatar">
            {getInitial(safeUser.name)}
          </div>

          {!collapsed && (
            <div>
              <b>{safeUser.name || 'User'}</b>
              <small>{panelTitle}</small>
            </div>
          )}
        </div>

        {!collapsed && (
          <button
            type="button"
            className="logout"
            onClick={onLogout}
          >
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </aside>
  );
}

export default Sidebar;
