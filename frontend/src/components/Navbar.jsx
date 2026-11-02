/**
 * frontend/src/components/Navbar.jsx
 *
 * Modern enterprise top navigation bar with Lucide React icons (zero emojis).
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Search, PlugZap, UserRound } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import NotificationBell from './NotificationBell';
import PhoneBar from '../features/calling/components/PhoneBar';

export function Navbar({
  user = {},
  tenant = {},
  panelTitle = 'Workspace',
  pageTitle = 'Dashboard',
  isClientAdmin = false,
}) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPassword, setSavingPassword] = useState(false);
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
      <div>
        <div className="crumb">Workspace / {panelTitle}</div>
        <h3>{pageTitle}</h3>
      </div>

      <div className="top-actions">
        <button className="icon-btn" title="Search" aria-label="Search">
          <Search size={19} />
        </button>
        {!safeUser.platform_user_id && <PhoneBar />}
        <NotificationBell isPlatform={Boolean(safeUser.platform_user_id)} />
        <div style={{ position: 'relative' }}>
          <button type="button" className="profile" onClick={() => setProfileOpen((open) => !open)} aria-expanded={profileOpen} aria-haspopup="menu" style={{ border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
            <div className="avatar">{getInitial(displayName)}</div>
            <div><b>{displayName}</b>{displaySub && <span>{displaySub}</span>}</div>
          </button>
          {profileOpen && <div role="menu" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', zIndex: 20, minWidth: 190, padding: 6, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface, #fff)', boxShadow: '0 8px 24px rgba(15, 23, 42, .15)' }}>
            {!safeUser.platform_user_id && <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); navigate('/module/profile'); }} style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '10px 12px', border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left' }}><UserRound size={16} />My Profile</button>}
            <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); setPasswordOpen(true); }} style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '10px 12px', border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left' }}><KeyRound size={16} />Change Password</button>
            {isClientAdmin && <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); navigate('/module/settings/integrations'); }} style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '10px 12px', border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left' }}><PlugZap size={16} />Integrations</button>}
          </div>}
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
