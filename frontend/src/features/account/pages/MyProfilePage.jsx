/**
 * frontend/src/features/account/pages/MyProfilePage.jsx
 *
 * My Profile for every client user: edit own name and mobile, change own
 * password. Email (login) and role are shown read-only.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRound, Pencil, Save, X, KeyRound, Loader2, Mail, Phone, Lock } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAccountStore } from '../store/useAccountStore';
import { useAuth } from '../../../hooks/useAuth';
import ConnectPhoneLine from '../../calling/components/ConnectPhoneLine';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatusChip } from '../../../components/ui/StatusChip';
import { Avatar } from '../../../components/ui/Avatar';
import '../../../styles/settings-pages.css';

export default function MyProfilePage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { me, isLoading, isSaving, isChangingPassword, error, fieldErrors, fetchMe, saveMe, changePassword, clearErrors } = useAccountStore();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ user_name: '', mobile: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const startEdit = () => {
    clearErrors();
    setForm({ user_name: me?.user_name || '', mobile: me?.mobile || '' });
    setIsEditing(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const changes = {};
    if (form.user_name.trim() !== (me?.user_name || '')) changes.user_name = form.user_name.trim();
    if (form.mobile.trim() !== (me?.mobile || '')) changes.mobile = form.mobile.trim();
    if (!Object.keys(changes).length) {
      setIsEditing(false);
      return;
    }
    const res = await saveMe(changes);
    if (res.success) {
      toast.success('Profile saved.');
      setIsEditing(false);
    } else {
      toast.error(res.error);
    }
  };

  const handlePassword = async (event) => {
    event.preventDefault();
    if (passwords.newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }
    const res = await changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
    if (res.success) {
      toast.success('Password changed. Please sign in again.');
      logout();
      navigate('/login', { replace: true });
    } else {
      toast.error(res.error);
    }
  };

  if (isLoading && !me) {
    return <main className="ui-page"><div className="ui-card st-loading"><Loader2 size={18} className="st-spin" /> Loading your profile…</div></main>;
  }
  if (!me) {
    return <main className="ui-page"><div className="ui-card st-loading st-error">{error || 'Your profile is unavailable.'}</div></main>;
  }

  const strength = (() => {
    const value = passwords.newPassword;
    if (!value) return 0;
    return [value.length >= 8, /[A-Z]/.test(value) && /[a-z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)].filter(Boolean).length;
  })();
  const strengthLabel = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][strength];
  const mismatch = passwords.confirmPassword && passwords.newPassword !== passwords.confirmPassword;

  return (
    <main className="ui-page mp-page">
      <PageHeader crumbs={['Account', 'My Profile']} title="My Profile" subtitle="Your personal details and sign-in security." icon={UserRound} />

      <div className="mp-layout">
        <aside className="ui-card mp-card">
          <div className="mp-cover" aria-hidden="true" />
          <Avatar name={me.user_name || me.email} size="lg" accent />
          <h2>{me.user_name || '—'}</h2>
          <StatusChip tone="info" label={me.role_name || 'Member'} />
          <dl>
            <div><dt><Mail size={13} /> Login email</dt><dd>{me.email}</dd></div>
            <div><dt><Phone size={13} /> Mobile</dt><dd>{me.mobile || '—'}</dd></div>
          </dl>
        </aside>

        <div className="mp-main">
          <form onSubmit={handleSave} className="ui-card mp-section">
            <header className="st-card-head">
              <div><h2>Personal details</h2><p>Email and role are managed by your Client Admin.</p></div>
              {!isEditing ? <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={startEdit}><Pencil size={14} /> Edit</button>
                : <div className="st-head-actions">
                  <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => { setIsEditing(false); clearErrors(); }} disabled={isSaving}><X size={14} /> Cancel</button>
                  <button type="submit" className="ui-btn ui-btn--primary ui-btn--sm" disabled={isSaving}>{isSaving ? <Loader2 size={14} className="st-spin" /> : <Save size={14} />} Save</button>
                </div>}
            </header>
            <div className="st-fields">
              {[{ key: 'user_name', label: 'Full Name', type: 'text' }, { key: 'mobile', label: 'Mobile', type: 'tel' }].map((f) => (
                <div key={f.key} className="st-field">
                  <label htmlFor={`me-${f.key}`}>{f.label}</label>
                  {isEditing ? <>
                    <input id={`me-${f.key}`} className={`ui-input ${fieldErrors[f.key] ? 'is-invalid' : ''}`} type={f.type} value={form[f.key]}
                      onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))} aria-invalid={Boolean(fieldErrors[f.key])} />
                    {fieldErrors[f.key] && <small className="st-field-error">{fieldErrors[f.key]}</small>}
                  </> : <div className="st-value">{me[f.key] || <i>Not set</i>}</div>}
                </div>
              ))}
              <div className="st-field"><span className="st-label">Login Email</span><div className="st-value st-locked"><Lock size={13} /> {me.email}</div></div>
              <div className="st-field"><span className="st-label">Role</span><div className="st-value st-locked"><Lock size={13} /> {me.role_name}</div></div>
            </div>
          </form>

          <form onSubmit={handlePassword} className="ui-card mp-section">
            <header className="st-card-head">
              <div><h2><KeyRound size={16} /> Change password</h2><p>At least 8 characters. You will be signed out everywhere afterwards.</p></div>
            </header>
            <div className="mp-password">
              {[
                { key: 'currentPassword', label: 'Current password', auto: 'current-password' },
                { key: 'newPassword', label: 'New password', auto: 'new-password' },
                { key: 'confirmPassword', label: 'Confirm new password', auto: 'new-password' },
              ].map((f) => (
                <div key={f.key} className="st-field">
                  <label htmlFor={`pw-${f.key}`}>{f.label}</label>
                  <input id={`pw-${f.key}`} className={`ui-input ${f.key === 'confirmPassword' && mismatch ? 'is-invalid' : ''}`} type="password" required autoComplete={f.auto}
                    value={passwords[f.key]} onChange={(e) => setPasswords((prev) => ({ ...prev, [f.key]: e.target.value }))} />
                  {f.key === 'newPassword' && <div className={`mp-strength s${strength}`} aria-live="polite"><span><i /><i /><i /><i /></span><small>{passwords.newPassword ? strengthLabel : 'Use letters, numbers and a symbol'}</small></div>}
                  {f.key === 'confirmPassword' && mismatch && <small className="st-field-error">Passwords do not match.</small>}
                </div>
              ))}
            </div>
            <footer className="mp-footer">
              <button type="submit" className="ui-btn ui-btn--primary" disabled={isChangingPassword}>{isChangingPassword ? <Loader2 size={15} className="st-spin" /> : <KeyRound size={15} />} Change password</button>
            </footer>
          </form>

          <div className="mp-phone"><ConnectPhoneLine /></div>
        </div>
      </div>
    </main>
  );
}
