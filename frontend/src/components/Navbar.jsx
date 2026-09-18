import React from 'react';

export function Navbar({
  user = {},
  tenant = {},
  panelTitle = 'Workspace',
  pageTitle = 'Dashboard'
}) {
  const getInitial = (name) => (name ? name.slice(0, 1).toUpperCase() : 'U');

  return (
    <header className="topbar">
      <div>
        <div className="crumb">Workspace / {panelTitle}</div>
        <h3>{pageTitle}</h3>
      </div>

      <div className="top-actions">
        <button className="icon-btn" title="Search">⌕</button>
        <button className="icon-btn" title="Notifications">◔</button>
        <div className="profile">
          <div className="avatar">{getInitial(user.name)}</div>
          <div>
            <b>{user.name || 'User'}</b>
            <span>{tenant.name || 'CRM Platform'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}

export default Navbar;
