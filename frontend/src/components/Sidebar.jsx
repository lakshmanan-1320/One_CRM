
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

const hideRemovedNavigationItems = (items = []) => items
  .filter((item) => item.key !== 'leave-management' && item.path !== '/module/healthcare/communication')
  .map((item) => Array.isArray(item.subItems)
    ? { ...item, subItems: hideRemovedNavigationItems(item.subItems) }
    : item);

const normalizeHealthcareNavigation = (items = []) => items.map((item) => {
  if (item.key !== 'healthcare_crm') return item;
  const subItems = Array.isArray(item.subItems) ? item.subItems : [];
  const patients = subItems.find((sub) => sub.key === 'patients' || sub.label === 'Patient Management');
  if (!patients) return { ...item, subItems: subItems.filter((sub) => !['enquiries','communication'].includes(sub.key)) };
  const existingChildren = Array.isArray(patients.subItems) ? patients.subItems : [];
  const patientRegistration = existingChildren.find((sub) => sub.key === 'patient-registration')
    || subItems.find((sub) => sub.key === 'patient-registration')
    || { key: 'patient-registration', label: 'Patient Registration', path: '/module/healthcare/patients' };
  const appointment = existingChildren.find((sub) => sub.key === 'appointments')
    || subItems.find((sub) => sub.key === 'appointments');
  const feedback = existingChildren.find((sub) => sub.key === 'feedback')
    || subItems.find((sub) => sub.key === 'feedback');
  const patientChildren = [
    patientRegistration,
    appointment && { ...appointment, label: 'Appointment', path: '/module/healthcare/appointments' },
    feedback,
  ].filter(Boolean);
  return {
    ...item,
    subItems: [
      { ...patients, label: 'Patient Management', subItems: patientChildren },
      ...subItems.filter((sub) => !['patients', 'patient-registration', 'appointments', 'feedback', 'enquiries','communication'].includes(sub.key)),
    ],
  };
});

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
  panel = '',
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

  const isClientAdmin = String(panel).toLowerCase() === 'client_admin';

  // Tenant menus are projected from the tenant navigation catalog by /panel/me.
  const navigationSource = Array.isArray(navigation) && navigation.length > 0
    ? navigation
    : isPlatformAdmin
      ? isDelegatedPlatformUser ? [] : PLATFORM_MENU
      : [];
  const visibleNavigation = hideRemovedNavigationItems(normalizeHealthcareNavigation(navigationSource));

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

                      const children = Array.isArray(sub.subItems) ? sub.subItems : [];
                      const nestedKey = `${itemKey}-${sub.key}`;
                      const nestedOpen = expandedItems[nestedKey] ?? children.some((child) => activePath === child.path || activePath.startsWith(`${child.path}/`));
                      const groupActive = subIsActive || children.some((child) => activePath === child.path || activePath.startsWith(`${child.path}/`));
                      return (
                        <div className="sub-nav-group" key={`${itemKey}-${subIndex}`}>
                          <button
                            type="button"
                            className={`sub-nav-item ${groupActive ? 'active' : ''}`}
                            aria-expanded={nestedOpen}
                            onClick={() => {
                              if (children.length) {
                                setExpandedItems((previous) => ({ ...previous, [nestedKey]: !nestedOpen }));
                                return;
                              }
                              navigateTo(resolvedPath || subPath);
                            }}
                          >
                            <span className={`sub-dot ${groupActive ? 'active-dot' : ''}`} />
                            <span>{subLabel}</span>
                            {children.length > 0 && (nestedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />)}
                          </button>
                          {children.length > 0 && nestedOpen && (
                            <div className="sub-menu sub-menu-nested">
                              {children.map((child, childIndex) => {
                                const childActive = activePath === child.path || activePath.startsWith(`${child.path}/`);
                                return <button type="button" key={`${itemKey}-${subIndex}-child-${childIndex}`} className={`sub-nav-item sub-nav-child ${childActive ? 'active' : ''}`} onClick={() => navigateTo(child.path)}><span className={`sub-dot ${childActive ? 'active-dot' : ''}`} /><span>{child.label}</span></button>;
                              })}
                            </div>
                          )}
                        </div>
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
