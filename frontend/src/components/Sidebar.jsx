import React from 'react';

export function Sidebar({
  navigation = [],
  collapsed = false,
  onToggleCollapse,
  activePath = '/',
  user = {},
  panelTitle = 'Workspace',
  onLogout,
  onNavigate
}) {
  const safeUser = user || {};
  const getInitial = (name) => (name ? name.slice(0, 1).toUpperCase() : 'U');


  const isItemActive = (itemPath, index) => {
    if (activePath === '/' && index === 0) return true;
    if (itemPath === '/') return activePath === '/';
    return activePath.startsWith(itemPath);
  };

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* Brand Header */}
      <div className="side-brand">
        <span className="logo">O</span>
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
      >
        {collapsed ? '→' : '←'}
      </button>

      {/* Dynamic DB-Driven Role Navigation */}
      <nav>
        {navigation.map((item, index) => {
          const active = isItemActive(item.path, index);
          return (
            <div key={item.key || item.label || index}>
              {!collapsed && (
                <div className="menu-label">{item.label}</div>
              )}
              <button
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => onNavigate(item.path)}
              >
                <span>{item.icon || '▣'}</span>
                {!collapsed && (
                  <>
                    {item.label}
                    <em>›</em>
                  </>
                )}
              </button>

              {!collapsed && item.subItems && item.subItems.length > 0 && (
                <div className="sub-menu">
                  {item.subItems.map((sub, sIdx) => (
                    <button
                      key={sIdx}
                      className="sub-nav-item"
                      onClick={() => onNavigate(`${item.path}?tab=${sub.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)}
                    >
                      <span className="dot">•</span>
                      {sub}
                    </button>
                  ))}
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
            Sign out
          </button>
        )}
      </div>
    </aside>
  );
}

export default Sidebar;
