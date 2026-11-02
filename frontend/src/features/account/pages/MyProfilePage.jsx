/**
 * frontend/src/features/account/pages/MyProfilePage.jsx
 *
 * My Profile for every client user: edit own name and mobile, change own
 * password. Email (login) and role are shown read-only.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRound, Pencil, Save, X, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAccountStore } from '../store/useAccountStore';
import { useAuth } from '../../../hooks/useAuth';
import ConnectPhoneLine from '../../calling/components/ConnectPhoneLine';

const box = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 22 };
const labelStyle = { display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 };
const valueStyle = { fontSize: 14, color: '#0f172a', minHeight: 20, wordBreak: 'break-word' };
const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 14, background: '#fff' };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 18 };
const ghostBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' };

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
    return <main style={{ padding: 32, color: '#64748b' }}><Loader2 size={18} className="spin" /> Loading your profile…</main>;
  }
  if (!me) {
    return <main style={{ padding: 32, color: '#b91c1c' }}>{error || 'Your profile is unavailable.'}</main>;
  }

  return (
    <main style={{ display: 'grid', gap: 20 }}>
      <section className="page-head">
        <div>
          <span className="eyebrow">ACCOUNT</span>
          <h1>My Profile</h1>
          <p>Your personal details and sign-in security.</p>
        </div>
      </section>

      <form onSubmit={handleSave} style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserRound size={17} color="#64748b" /> Personal details
          </h2>
          {!isEditing ? (
            <button type="button" style={ghostBtn} onClick={startEdit}><Pencil size={15} /> Edit</button>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={ghostBtn} onClick={() => { setIsEditing(false); clearErrors(); }} disabled={isSaving}><X size={15} /> Cancel</button>
              <button type="submit" className="primary" disabled={isSaving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {isSaving ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Save
              </button>
            </div>
          )}
        </div>
        <div style={grid}>
          {[{ key: 'user_name', label: 'Full Name', type: 'text' }, { key: 'mobile', label: 'Mobile', type: 'tel' }].map((f) => (
            <div key={f.key}>
              <label htmlFor={`me-${f.key}`} style={labelStyle}>{f.label}</label>
              {isEditing ? (
                <>
                  <input
                    id={`me-${f.key}`}
                    type={f.type}
                    value={form[f.key]}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    style={{ ...inputStyle, borderColor: fieldErrors[f.key] ? '#f87171' : '#cbd5e1' }}
                    aria-invalid={Boolean(fieldErrors[f.key])}
                  />
                  {fieldErrors[f.key] && <div style={{ color: '#b91c1c', fontSize: 12, marginTop: 4 }}>{fieldErrors[f.key]}</div>}
                </>
              ) : (
                <div style={valueStyle}>{me[f.key] || <span style={{ color: '#94a3b8' }}>—</span>}</div>
              )}
            </div>
          ))}
          <div>
            <span style={labelStyle}>Login Email</span>
            <div style={valueStyle}>{me.email}</div>
          </div>
          <div>
            <span style={labelStyle}>Role</span>
            <div style={valueStyle}>{me.role_name}</div>
          </div>
        </div>
      </form>

      <form onSubmit={handlePassword} style={box}>
        <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <KeyRound size={17} color="#64748b" /> Change password
        </h2>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b' }}>
          Enter your current password and choose a new one (at least 8 characters). You will be signed out everywhere afterwards.
        </p>
        <div style={grid}>
          {[
            { key: 'currentPassword', label: 'Current password', auto: 'current-password' },
            { key: 'newPassword', label: 'New password', auto: 'new-password' },
            { key: 'confirmPassword', label: 'Confirm new password', auto: 'new-password' },
          ].map((f) => (
            <div key={f.key}>
              <label htmlFor={`pw-${f.key}`} style={labelStyle}>{f.label}</label>
              <input
                id={`pw-${f.key}`}
                type="password"
                required
                autoComplete={f.auto}
                value={passwords[f.key]}
                onChange={(e) => setPasswords((prev) => ({ ...prev, [f.key]: e.target.value }))}
                style={inputStyle}
              />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="submit" className="primary" disabled={isChangingPassword} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {isChangingPassword ? <Loader2 size={15} className="spin" /> : <KeyRound size={15} />} Change password
          </button>
        </div>
      </form>

      <ConnectPhoneLine />
    </main>
  );
}
