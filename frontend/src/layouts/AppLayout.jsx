import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';
import { pageTitle } from '../utils/helpers';
import FloatingChatWidget from '../features/chat/components/FloatingChatWidget';

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, tenant, isTenant, panel, panelTitle, navigation, logout } = useAuth();

  const activePageTitle = pageTitle(location.pathname, panelTitle);

  return (
    <div className={`app ${collapsed ? 'collapsed' : ''}`}>
      <Sidebar
        navigation={navigation || []}
        panel={panel}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        activePath={`${location.pathname}${location.search}`}
        user={user || {}}
        panelTitle={panelTitle}
        onLogout={logout}
        onNavigate={(path) => navigate(path)}
      />

      <main className="main">
        <Navbar
          user={user || {}}
          tenant={tenant || {}}
          panelTitle={panelTitle}
          pageTitle={activePageTitle}
          isClientAdmin={panel === 'client_admin'}
        />

        <div className="content">
          <Outlet />
        </div>
      </main>

      <FloatingChatWidget isTenant={isTenant} />
    </div>
  );
}

export default AppLayout;
