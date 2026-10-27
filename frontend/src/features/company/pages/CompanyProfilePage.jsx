/**
 * frontend/src/features/company/pages/CompanyProfilePage.jsx
 *
 * Settings -> Company Profile.
 * - Every client user can view the company identity, contact details and address.
 * - Only the Client Admin can edit contact details / address and change the logo.
 *   The page only reflects `can_edit` from the server; the API enforces it.
 * - Name, code, industry, domain, timezone, currency and status are managed by
 *   the Super Admin and are read-only here.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Pencil, Save, X, Upload, Trash2, Loader2, Lock } from 'lucide-react';
import { toast } from 'react-toastify';
import { useCompanyProfileStore } from '../store/useCompanyProfileStore';
import { assetUrl, checkLogoFile, readLogoFile, companyInitials, LOGO_ACCEPT } from '../../../utils/branding';

const EDITABLE_FIELDS = [
  { key: 'company_email', label: 'Company Email', type: 'email', placeholder: 'e.g. admin@abc.com' },
  { key: 'company_phone', label: 'Company Phone', type: 'tel', placeholder: 'e.g. +91 98765 43210' },
  { key: 'website', label: 'Website', type: 'url', placeholder: 'e.g. https://abc.com' },
  { key: 'address', label: 'Address', type: 'text', placeholder: 'Street, building', wide: true },
  { key: 'city', label: 'City', type: 'text', placeholder: 'e.g. Chennai' },
  { key: 'state', label: 'State / Province', type: 'text', placeholder: 'e.g. Tamil Nadu' },
  { key: 'postal_code', label: 'Postal / ZIP Code', type: 'text', placeholder: 'e.g. 600040' },
  { key: 'country', label: 'Country', type: 'text', placeholder: 'e.g. India' },
];

const PROVIDER_FIELDS = [
  { key: 'company_code', label: 'Company Code' },
  { key: 'domain', label: 'Workspace Address' },
  { key: 'timezone', label: 'Timezone' },
  { key: 'currency', label: 'Currency' },
  { key: 'tenant_status', label: 'Status' },
];

const box = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 22 };
const labelStyle = { display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 };
const valueStyle = { fontSize: 14, color: '#0f172a', minHeight: 20, wordBreak: 'break-word' };
const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 14, background: '#fff' };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 18 };
const ghostBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' };

export default function CompanyProfilePage() {
  const { profile, isLoading, isSaving, isLogoBusy, error, fieldErrors, fetchProfile, saveProfile, uploadLogo, removeLogo, clearErrors } =
    useCompanyProfileStore();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({});
  const fileInput = useRef(null);

  useEffect(() => {
    fetchProfile({ force: true });
  }, [fetchProfile]);

  const canEdit = Boolean(profile?.can_edit);
  const logoSrc = assetUrl(profile?.logo_url);

  const startEdit = () => {
    clearErrors();
    setForm(Object.fromEntries(EDITABLE_FIELDS.map((f) => [f.key, profile?.[f.key] || ''])));
    setIsEditing(true);
  };

  // Send only fields that actually changed.
  const changes = useMemo(() => {
    if (!profile) return {};
    return Object.fromEntries(
      EDITABLE_FIELDS.map((f) => f.key)
        .filter((key) => (form[key] ?? '').trim() !== (profile[key] || ''))
        .map((key) => [key, (form[key] ?? '').trim()])
    );
  }, [form, profile]);

  const handleSave = async (event) => {
    event.preventDefault();
    if (!Object.keys(changes).length) {
      setIsEditing(false);
      return;
    }
    const res = await saveProfile(changes);
    if (res.success) {
      toast.success('Company details saved.');
      setIsEditing(false);
    } else {
      toast.error(res.error);
    }
  };

  const handleLogoPick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = checkLogoFile(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    const res = await uploadLogo(await readLogoFile(file));
    if (res.success) toast.success('Logo updated.');
    else toast.error(res.error);
  };

  const handleLogoRemove = async () => {
    if (!window.confirm('Remove the company logo? Your company initials will be shown instead.')) return;
    const res = await removeLogo();
    if (res.success) toast.success('Logo removed.');
    else toast.error(res.error);
  };

  if (isLoading && !profile) {
    return <main style={{ padding: 32, color: '#64748b' }}><Loader2 size={18} className="spin" /> Loading company profile…</main>;
  }
  if (!profile) {
    return <main style={{ padding: 32, color: '#b91c1c' }}>{error || 'Company profile is unavailable.'}</main>;
  }

  return (
    <main style={{ display: 'grid', gap: 20 }}>
      <section className="page-head">
        <div>
          <span className="eyebrow">SETTINGS</span>
          <h1>Company Profile</h1>
          <p>{canEdit ? 'Keep your company contact details and logo up to date.' : 'Your company details. Contact your Client Admin to change them.'}</p>
        </div>
      </section>

      {/* Identity */}
      <section style={{ ...box, display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div
          style={{
            width: 84, height: 84, borderRadius: 16, border: '1px solid #e2e8f0', background: logoSrc ? '#fff' : '#fff7ed',
            display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0,
            fontSize: 28, fontWeight: 800, color: '#ea580c',
          }}
        >
          {logoSrc ? <img src={logoSrc} alt={`${profile.company_name} logo`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /> : companyInitials(profile.company_name)}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={20} color="#64748b" /> {profile.company_name}
          </div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 4, textTransform: 'capitalize' }}>{profile.industry || '—'}</div>
        </div>
        {canEdit && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input ref={fileInput} type="file" accept={LOGO_ACCEPT} hidden onChange={handleLogoPick} />
            <button type="button" style={ghostBtn} disabled={isLogoBusy} onClick={() => fileInput.current?.click()}>
              {isLogoBusy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} {logoSrc ? 'Change logo' : 'Upload logo'}
            </button>
            {logoSrc && (
              <button type="button" style={{ ...ghostBtn, color: '#b91c1c', borderColor: '#fecaca' }} disabled={isLogoBusy} onClick={handleLogoRemove}>
                <Trash2 size={15} /> Remove
              </button>
            )}
          </div>
        )}
      </section>
      {canEdit && <p style={{ margin: '-10px 0 0', fontSize: 12, color: '#64748b' }}>Logo: PNG, JPG, WebP or SVG, up to 1 MB. Shown to everyone in your company.</p>}

      {/* Contact & address */}
      <form onSubmit={handleSave} style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Contact &amp; Address</h2>
          {canEdit && !isEditing && (
            <button type="button" style={ghostBtn} onClick={startEdit}><Pencil size={15} /> Edit</button>
          )}
          {canEdit && isEditing && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={ghostBtn} onClick={() => { setIsEditing(false); clearErrors(); }} disabled={isSaving}><X size={15} /> Cancel</button>
              <button type="submit" className="primary" disabled={isSaving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {isSaving ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Save
              </button>
            </div>
          )}
        </div>
        <div style={grid}>
          {EDITABLE_FIELDS.map((f) => (
            <div key={f.key} style={f.wide ? { gridColumn: '1 / -1' } : undefined}>
              <label htmlFor={`company-${f.key}`} style={labelStyle}>{f.label}</label>
              {isEditing ? (
                <>
                  <input
                    id={`company-${f.key}`}
                    type={f.type}
                    value={form[f.key] ?? ''}
                    placeholder={f.placeholder}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    style={{ ...inputStyle, borderColor: fieldErrors[f.key] ? '#f87171' : '#cbd5e1' }}
                    aria-invalid={Boolean(fieldErrors[f.key])}
                  />
                  {fieldErrors[f.key] && <div style={{ color: '#b91c1c', fontSize: 12, marginTop: 4 }}>{fieldErrors[f.key]}</div>}
                </>
              ) : (
                <div id={`company-${f.key}`} style={valueStyle}>{profile[f.key] || <span style={{ color: '#94a3b8' }}>—</span>}</div>
              )}
            </div>
          ))}
        </div>
      </form>

      {/* Managed by the provider (Client Admin only sees these) */}
      {canEdit && (
        <section style={{ ...box, background: '#f8fafc' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={16} color="#64748b" /> Managed by your provider
          </h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b' }}>
            Company name, industry and these settings can only be changed by your CRM provider. Contact support to update them.
          </p>
          <div style={grid}>
            {PROVIDER_FIELDS.map((f) => (
              <div key={f.key}>
                <span style={labelStyle}>{f.label}</span>
                <div style={valueStyle}>{profile[f.key] || '—'}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
