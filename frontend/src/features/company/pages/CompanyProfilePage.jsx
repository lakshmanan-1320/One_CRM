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
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatusChip } from '../../../components/ui/StatusChip';
import '../../../styles/settings-pages.css';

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
    return <main className="ui-page"><div className="ui-card st-loading"><Loader2 size={18} className="st-spin" /> Loading company profile…</div></main>;
  }
  if (!profile) {
    return <main className="ui-page"><div className="ui-card st-loading st-error">{error || 'Company profile is unavailable.'}</div></main>;
  }

  const location = [profile.city, profile.state, profile.country].filter(Boolean).join(', ');
  const filled = EDITABLE_FIELDS.filter((f) => profile[f.key]).length;

  return (
    <main className="ui-page cp-page">
      <PageHeader crumbs={['Settings', 'Company Profile']} title="Company Profile" icon={Building2}
        subtitle={canEdit ? 'Keep your company contact details and logo up to date.' : 'Your company details. Contact your Client Admin to change them.'} />

      <section className="ui-card cp-hero">
        <div className="cp-logo">
          {logoSrc ? <img src={logoSrc} alt={`${profile.company_name} logo`} /> : <span>{companyInitials(profile.company_name)}</span>}
        </div>
        <div className="cp-identity">
          <small>{profile.industry || 'Company'}</small>
          <h2>{profile.company_name}</h2>
          <p>{location || profile.website || '—'}</p>
          {canEdit && <div className="cp-logo-actions">
            <input ref={fileInput} type="file" accept={LOGO_ACCEPT} hidden onChange={handleLogoPick} />
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={isLogoBusy} onClick={() => fileInput.current?.click()}>
              {isLogoBusy ? <Loader2 size={14} className="st-spin" /> : <Upload size={14} />} {logoSrc ? 'Change logo' : 'Upload logo'}
            </button>
            {logoSrc && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm st-danger" disabled={isLogoBusy} onClick={handleLogoRemove}><Trash2 size={14} /> Remove</button>}
            <em>PNG, JPG, WebP or SVG, up to 1 MB.</em>
          </div>}
        </div>
        <dl className="cp-specs">
          {PROVIDER_FIELDS.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{f.key === 'tenant_status' && profile[f.key] ? <StatusChip tone={profile[f.key] === 'active' ? 'ok' : 'warn'} label={profile[f.key]} dot /> : profile[f.key] || '—'}</dd></div>)}
        </dl>
      </section>

      <div className="cp-body">
        <form onSubmit={handleSave} className="ui-card cp-contact">
          <header className="st-card-head">
            <div><h2>Contact &amp; Address</h2><p>{filled} of {EDITABLE_FIELDS.length} details filled in</p></div>
            {canEdit && !isEditing && <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={startEdit}><Pencil size={14} /> Edit</button>}
            {canEdit && isEditing && <div className="st-head-actions">
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => { setIsEditing(false); clearErrors(); }} disabled={isSaving}><X size={14} /> Cancel</button>
              <button type="submit" className="ui-btn ui-btn--primary ui-btn--sm" disabled={isSaving}>{isSaving ? <Loader2 size={14} className="st-spin" /> : <Save size={14} />} Save</button>
            </div>}
          </header>
          <div className="st-fields">
            {EDITABLE_FIELDS.map((f) => (
              <div key={f.key} className={`st-field ${f.wide ? 'is-wide' : ''}`}>
                <label htmlFor={`company-${f.key}`}>{f.label}</label>
                {isEditing ? <>
                  <input id={`company-${f.key}`} className={`ui-input ${fieldErrors[f.key] ? 'is-invalid' : ''}`} type={f.type} value={form[f.key] ?? ''} placeholder={f.placeholder}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))} aria-invalid={Boolean(fieldErrors[f.key])} />
                  {fieldErrors[f.key] && <small className="st-field-error">{fieldErrors[f.key]}</small>}
                </> : <div id={`company-${f.key}`} className="st-value">{profile[f.key] || <i>Not set</i>}</div>}
              </div>
            ))}
          </div>
        </form>

        {canEdit && <aside className="ui-card cp-locked">
          <span className="cp-lock"><Lock size={18} /></span>
          <h2>Managed by your provider</h2>
          <p>Company name, industry, workspace address, timezone, currency and status can only be changed by your CRM provider. Contact support to update them.</p>
          <ul>
            <li><b>Company name</b><span>{profile.company_name}</span></li>
            <li><b>Industry</b><span>{profile.industry || '—'}</span></li>
          </ul>
        </aside>}
      </div>
    </main>
  );
}
