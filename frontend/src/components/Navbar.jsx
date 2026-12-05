/**
 * frontend/src/components/Navbar.jsx
 *
 * Top bar: page search (jumps to any page in the user's navigation, Ctrl/⌘+K),
 * calling bar, notifications and the profile menu.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, CornerDownLeft, KeyRound, Menu, Moon, PlugZap, Search, Sun, UserRound } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import NotificationBell from './NotificationBell';
import PhoneBar from '../features/calling/components/PhoneBar';
import { flattenNavigation, getInitials } from '../utils/navigation';
import { useTheme } from '../hooks/useTheme';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || '');


export function Navbar({
  user = {},
  tenant = {},
  isClientAdmin = false,
  navigation = [],
  onOpenMenu,
}) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const nextThemeLabel = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPassword, setSavingPassword] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const searchRef = useRef(null);
  const profileRef = useRef(null);
  const safeUser = user || {};
  const safeTenant = tenant || {};

  const displayName =
    safeUser.platform_user_name || safeUser.name || safeUser.user_name || safeUser.email || 'User';
  const displaySub =
    safeUser.platform_user_email ||
    safeUser.email ||
    safeTenant.company_name ||
    safeTenant.name ||
    '';

  const pages = useMemo(() => flattenNavigation(navigation), [navigation]);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return pages.slice(0, 6);
    return pages
      .filter((page) => `${page.label} ${page.group}`.toLowerCase().includes(term))
      .slice(0, 8);
  }, [pages, query]);

  // Ctrl/⌘ + K focuses the search field from anywhere.
  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close the profile menu on an outside click.
  useEffect(() => {
    if (!profileOpen) return undefined;
    const onDown = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [profileOpen]);

  useEffect(() => setHighlight(0), [query]);

  const goTo = (page) => {
    if (!page) return;
    navigate(page.path);
    setQuery('');
    setSearchOpen(false);
    searchRef.current?.blur();
  };

  const onSearchKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((value) => Math.min(value + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((value) => Math.max(value - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      goTo(results[highlight]);
    } else if (event.key === 'Escape') {
      setSearchOpen(false);
      searchRef.current?.blur();
    }
  };

  const submitPasswordChange = async (event) => {
    event.preventDefault();
    if (passwords.newPassword !== passwords.confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await axiosClient.put('/auth/change-password', {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      toast.success('Password changed. Please sign in again.');
      logout();
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <header className="topbar">
      <button type="button" className="topbar-menu" onClick={onOpenMenu} aria-label="Open navigation">
        <Menu size={20} />
      </button>

      <div className={`topbar-search ${searchOpen ? 'is-open' : ''}`}>
        <Search size={17} className="topbar-search-icon" aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder="Search anything..."
          aria-label="Search pages"
          aria-expanded={searchOpen}
          aria-controls="topbar-search-results"
          role="combobox"
          autoComplete="off"
          onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setTimeout(() => setSearchOpen(false), 120)}
          onKeyDown={onSearchKeyDown}
        />
        <kbd className="topbar-kbd">{isMac ? '⌘' : 'Ctrl'} K</kbd>

        {searchOpen && (
          <div className="topbar-results" id="topbar-search-results" role="listbox">
            {results.length === 0 ? (
              <div className="topbar-results-empty">No pages match “{query}”.</div>
            ) : (
              results.map((page, index) => (
                <button
                  type="button"
                  key={page.path}
                  role="option"
                  aria-selected={index === highlight}
                  className={`topbar-result ${index === highlight ? 'active' : ''}`}
                  onMouseEnter={() => setHighlight(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => goTo(page)}
                >
                  <span className="topbar-result-text">
                    <b>{page.label}</b>
                    <small>{page.group}</small>
                  </span>
                  {index === highlight && <CornerDownLeft size={14} aria-hidden="true" />}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="top-actions">
        {!safeUser.platform_user_id && <PhoneBar />}
        <button type="button" className="icon-btn topbar-theme" onClick={toggleTheme} aria-label={nextThemeLabel} title={nextThemeLabel}>
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>
        <NotificationBell isPlatform={Boolean(safeUser.platform_user_id)} />
        <div className="profile-wrap" ref={profileRef}>
          <button
            type="button"
            className="profile"
            onClick={() => setProfileOpen((open) => !open)}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
          >
            <div className="avatar">{getInitials(displayName)}</div>
            <div className="profile-text"><b>{displayName}</b>{displaySub && <span>{displaySub}</span>}</div>
            <ChevronDown size={16} className="profile-chevron" aria-hidden="true" />
          </button>
          {profileOpen && (
            <div role="menu" className="profile-menu">
              {!safeUser.platform_user_id && <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); navigate('/module/profile'); }}><UserRound size={16} />My Profile</button>}
              <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); setPasswordOpen(true); }}><KeyRound size={16} />Change Password</button>
              <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); toggleTheme(); }}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
              {isClientAdmin && <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); navigate('/module/settings/integrations'); }}><PlugZap size={16} />Integrations</button>}
            </div>
          )}
        </div>
      </div>

      {passwordOpen && <div onMouseDown={(event) => { if (event.target === event.currentTarget) setPasswordOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(15, 23, 42, .55)' }}>
        <form className="card" role="dialog" aria-modal="true" aria-labelledby="change-password-title" onSubmit={submitPasswordChange} style={{ width: 'min(100%, 440px)', display: 'grid', gap: 14 }}>
          <div><span className="eyebrow">ACCOUNT SECURITY</span><h2 id="change-password-title" style={{ margin: '4px 0' }}>Change Password</h2><p className="muted" style={{ margin: 0 }}>Enter your current password and choose a new one.</p></div>
          <label>Current password<input type="password" autoComplete="current-password" minLength={8} required value={passwords.currentPassword} onChange={(event) => setPasswords((value) => ({ ...value, currentPassword: event.target.value }))} /></label>
          <label>New password<input type="password" autoComplete="new-password" minLength={8} required value={passwords.newPassword} onChange={(event) => setPasswords((value) => ({ ...value, newPassword: event.target.value }))} /></label>
          <label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={passwords.confirmPassword} onChange={(event) => setPasswords((value) => ({ ...value, confirmPassword: event.target.value }))} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" className="ghost" onClick={() => setPasswordOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={savingPassword}>{savingPassword ? 'Saving...' : 'Change Password'}</button></div>
        </form>
      </div>}
    </header>
  );
}

export default Navbar;
