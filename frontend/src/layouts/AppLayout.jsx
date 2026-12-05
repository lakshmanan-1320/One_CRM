import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Navbar from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';
import { pageTitle } from '../utils/helpers';
import FloatingChatWidget from '../features/chat/components/FloatingChatWidget';

const MOBILE_QUERY = '(max-width: 767px)';
const TABLET_QUERY = '(min-width: 768px) and (max-width: 1023px)';

function useMediaQuery(query) {
  const getMatch = () => typeof window !== 'undefined' && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(getMatch);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}

// Every page renders directly on the themed canvas (dark / warm light).
// isPlatformArea only distinguishes Super Admin pages for layout tweaks.
const isPlatformArea = (pathname) => pathname === '/' || pathname === '/dashboard' || pathname === '/platform' || pathname.startsWith('/platform/');

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const isTablet = useMediaQuery(TABLET_QUERY);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, tenant, isTenant, panel, panelTitle, navigation, logout } = useAuth();

  const activePageTitle = pageTitle(location.pathname, panelTitle);
  const isDarkPage = isPlatformArea(location.pathname);

  // <html data-area> scopes the page-level theme (theme.css) to the Super Admin
  // area; it sits on <html> so portalled modals follow it too.
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Every authenticated page now uses the themed canvas; the "platform"
    // name is kept because the theme selectors are keyed on it.
    root.dataset.area = 'platform';
  }, [isDarkPage]);

  useEffect(() => () => { delete document.documentElement.dataset.area; }, []);

  // Tablet always shows the icon rail; mobile uses a full-width drawer instead.
  const effectiveCollapsed = isMobile ? false : isTablet || collapsed;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  }, [isMobile]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setMobileOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  return (
    <div className={`app app--dark ${effectiveCollapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <Sidebar
        navigation={navigation || []}
        panel={panel}
        collapsed={effectiveCollapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        activePath={`${location.pathname}${location.search}`}
        user={user || {}}
        panelTitle={panelTitle}
        onLogout={logout}
        onNavigate={(path) => navigate(path)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      {mobileOpen && (
        <button
          type="button"
          className="side-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <main className="main">
        <Navbar
          user={user || {}}
          tenant={tenant || {}}
          panelTitle={panelTitle}
          pageTitle={activePageTitle}
          isClientAdmin={panel === 'client_admin'}
          navigation={navigation || []}
          onOpenMenu={() => setMobileOpen(true)}
        />

        <div className={`content content--area ${isDarkPage ? '' : 'content--workspace'} ${location.pathname === '/dashboard' || location.pathname === '/' ? 'content--dashboard' : ''}`}>
          <Outlet />
        </div>
      </main>

      <FloatingChatWidget isTenant={isTenant} />
    </div>
  );
}

export default AppLayout;
