/**
 * frontend/src/components/Sidebar.jsx
 *
 * Polished, modern enterprise sidebar using Lucide React icons (strictly zero emojis).
 */

import React, { useState } from 'react';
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
} from 'lucide-react';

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
  meetings: Calendar,
  reports: FileText,
  team: Users,
  billing: CreditCard,
  modules: Package,
  settings: Settings,
  support: HelpCircle,
  users: Users,
};

function getNavIcon(item) {
  const key = (item.module || item.key || item.icon || '').toLowerCase();
  const IconComponent = ICON_MAP[key] || Building2;
  return <IconComponent size={20} strokeWidth={2} />;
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
  const getInitial = (name) => (name ? name.slice(0, 1).toUpperCase() : 'U');

  // Track expanded state of submodules
  const [expandedItems, setExpandedItems] = useState({});

  const toggleExpand = (itemKey, e) => {
    e.stopPropagation();
    setExpandedItems((prev) => ({
      ...prev,
      [itemKey]: prev[itemKey] !== undefined ? !prev[itemKey] : false,
    }));
  };

  const isItemExpanded = (item, index) => {
    const key = item.key || item.label || index;
    if (expandedItems[key] !== undefined) {
      return expandedItems[key];
    }
    // Default open for modules with submodules
    return true;
  };

  const isItemActive = (itemPath, index) => {
    if (activePath === '/' && index === 0) return true;
    if (itemPath === '/') return activePath === '/';
    return activePath.startsWith(itemPath);
  };

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* Brand Header */}
      <div className="side-brand">
        <span className="logo">
          <Sparkles size={20} color="#ffffff" />
        </span>
        {!collapsed && (
          <div>
            <b>One CRM</b>
            <small>Enterprise Workspace</small>
          </div>
        )}
      </div>

      {/* Collapse Toggle */}
      <button
        className="collapse"
        onClick={onToggleCollapse}
        title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
      >
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </button>

      {/* Navigation */}
      <nav>
        {navigation.map((item, index) => {
          const itemKey = item.key || item.label || index;
          const active = isItemActive(item.path, index);
          const hasSubItems = item.subItems && item.subItems.length > 0;
          const expanded = isItemExpanded(item, index);

          return (
            <div key={itemKey} className="nav-group" style={{ marginBottom: '4px' }}>
              <button
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  if (hasSubItems && !collapsed) {
                    setExpandedItems((prev) => ({
                      ...prev,
                      [itemKey]: !expanded,
                    }));
                  }
                  onNavigate(item.path);
                }}
              >
                <span className="nav-icon">{getNavIcon(item)}</span>
                {!collapsed && (
                  <>
                    <span className="nav-text">{item.label}</span>
                    {hasSubItems && (
                      <span
                        className="nav-chevron"
                        onClick={(e) => toggleExpand(itemKey, e)}
                        title={expanded ? 'Close submodules' : 'Open submodules'}
                        style={{ padding: '4px', borderRadius: '4px' }}
                      >
                        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </span>
                    )}
                  </>
                )}
              </button>

              {!collapsed && hasSubItems && expanded && (
                <div className="sub-menu">
                  {item.subItems.map((sub, sIdx) => {
                    const subLabel = typeof sub === 'string' ? sub : sub.label;
                    const subSlug = subLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                    const subPath = typeof sub === 'string'
                      ? `${item.path}?tab=${subSlug}`
                      : sub.path;
                    const searchUrl = window.location.search;
                    const isSubActive = typeof sub === 'string'
                      ? searchUrl.includes(subSlug) ||
                        (!searchUrl.includes('tab=') && sIdx === 0 && active)
                      : activePath === subPath;

                    return (
                      <button
                        key={sIdx}
                        className={`sub-nav-item ${isSubActive ? 'active' : ''}`}
                        onClick={() => onNavigate(subPath)}
                      >
                        <span className={`sub-dot ${isSubActive ? 'active-dot' : ''}`} />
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
          <div className="avatar">{getInitial(safeUser.name)}</div>
          {!collapsed && (
            <div>
              <b>{safeUser.name || 'User'}</b>
              <small>{panelTitle}</small>
            </div>
          )}
        </div>

        {!collapsed && (
          <button className="logout" onClick={onLogout}>
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </aside>
  );
}

export default Sidebar;
