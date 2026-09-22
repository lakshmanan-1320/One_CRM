/**
 * frontend/src/components/Navbar.jsx
 *
 * Modern enterprise top navigation bar with Lucide React icons (zero emojis).
 */

import React from 'react';
import { Search, Bell } from 'lucide-react';

export function Navbar({
  user = {},
  tenant = {},
  panelTitle = 'Workspace',
  pageTitle = 'Dashboard',
}) {
  const safeUser = user || {};
  const safeTenant = tenant || {};

  const displayName =
    safeUser.platform_user_name || safeUser.name || safeUser.email || 'User';
  const displaySub =
    safeUser.platform_user_email ||
    safeTenant.company_name ||
    safeTenant.name ||
    safeUser.email ||
    '';

  const getInitial = (name) => (name ? name.slice(0, 1).toUpperCase() : 'U');

  return (
    <header className="topbar">
      <div>
        <div className="crumb">Workspace / {panelTitle}</div>
        <h3>{pageTitle}</h3>
      </div>

      <div className="top-actions">
        <button className="icon-btn" title="Search" aria-label="Search">
          <Search size={19} />
        </button>
        <button className="icon-btn" title="Notifications" aria-label="Notifications">
          <Bell size={19} />
        </button>
        <div className="profile">
          <div className="avatar">{getInitial(displayName)}</div>
          <div>
            <b>{displayName}</b>
            {displaySub && <span>{displaySub}</span>}
          </div>
        </div>
      </div>
    </header>
  );
}

export default Navbar;
