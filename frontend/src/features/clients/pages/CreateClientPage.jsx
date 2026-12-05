/**
 * frontend/src/features/clients/pages/CreateClientPage.jsx
 *
 * Super Admin Client Tenant Creation Page.
 * Collects Company & Initial Client Admin credentials and provisions an isolated tenant database.
 * Strictly uses Axios + Zustand store and reusable form components.
 */

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Database, Building2, Check, AlertCircle } from 'lucide-react';
import { useClientStore } from '../store/useClientStore';
import { CompanyInformationForm } from '../components/CompanyInformationForm';
import { ClientAdminForm } from '../components/ClientAdminForm';
import { CreateClientSummary } from '../components/CreateClientSummary';
import { FormError } from '../../../components/form/FormError';
import { toast } from 'react-toastify';
import { LogoPicker } from '../components/LogoPicker';
import { readLogoFile, companyInitials } from '../../../utils/branding';
import PageHeader from '../../../components/ui/PageHeader';
import './create-client.css';

const INITIAL_FORM = {
  company_name: '',
  company_code: '',
  industry: 'education',
  company_email: '',
  company_phone: '',
  website: '',
  country: 'India',
  state: '',
  city: '',
  address: '',
  postal_code: '',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  domain: '',
  admin_first_name: '',
  admin_last_name: '',
  admin_email: '',
  admin_phone: '',
  admin_password: '',
};

export function CreateClientPage() {
  const navigate = useNavigate();

  // Local form state — strictly isolated from global state
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [validationErrors, setValidationErrors] = useState({});
  // Optional logo: uploaded right after the client is created (needs its tenant_id).
  const [logoFile, setLogoFile] = useState(null);

  // Zustand client store (manages API operation & contract response only)
  const isCreating = useClientStore((state) => state.isCreating);
  const createError = useClientStore((state) => state.createError);
  const fieldErrors = useClientStore((state) => state.fieldErrors);
  const createdClient = useClientStore((state) => state.createdClient);
  const createClientAction = useClientStore((state) => state.createClient);
  const resetCreateState = useClientStore((state) => state.resetCreateState);
  const clearErrors = useClientStore((state) => state.clearErrors);
  const uploadClientLogo = useClientStore((state) => state.uploadClientLogo);

  // Clear any existing creation states when entering the page fresh
  useEffect(() => {
    return () => {
      resetCreateState();
    };
  }, [resetCreateState]);

  // Merge local validation errors with server-returned field errors (e.g. DUPLICATE_COMPANY_CODE, DUPLICATE_DOMAIN)
  const combinedErrors = {
    ...validationErrors,
    ...fieldErrors,
  };

  const handleFieldChange = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));

    // Clear validation error on change
    if (combinedErrors[name]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      clearErrors();
    }
  };

  const validateForm = () => {
    const errs = {};

    // 1. Company Name
    const companyName = (formData.company_name || '').trim();
    if (!companyName) {
      errs.company_name = 'Company Name is required';
    } else if (companyName.length < 2 || companyName.length > 200) {
      errs.company_name = 'Company Name must be between 2 and 200 characters';
    }

    // 2. Company Code
    const companyCode = (formData.company_code || '').trim();
    if (!companyCode) {
      errs.company_code = 'Company Code is required';
    } else if (companyCode.length < 2 || companyCode.length > 80) {
      errs.company_code = 'Company Code must be between 2 and 80 characters';
    } else if (!/^[A-Za-z0-9_-]+$/.test(companyCode)) {
      errs.company_code = 'Company Code must contain only alphanumeric characters, dashes, or underscores';
    }

    // 3. Industry
    const industry = (formData.industry || '').trim();
    if (!industry) {
      errs.industry = 'Industry selection is required';
    }

    // 4. Company Email
    const companyEmail = (formData.company_email || '').trim();
    if (!companyEmail) {
      errs.company_email = 'Company Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail)) {
      errs.company_email = 'Please enter a valid company email address';
    }

    // 5. Company Phone
    const companyPhone = (formData.company_phone || '').trim();
    if (!companyPhone) {
      errs.company_phone = 'Company Phone is required';
    } else if (!/^\+?[0-9\s\-()]{7,25}$/.test(companyPhone)) {
      errs.company_phone = 'Please enter a valid phone number (e.g. +919876543210)';
    }

    // 6. Country, Timezone, Currency
    if (!(formData.country || '').trim()) {
      errs.country = 'Country is required';
    }
    if (!(formData.timezone || '').trim()) {
      errs.timezone = 'Timezone is required';
    }
    const currency = (formData.currency || '').trim().toUpperCase();
    if (!currency) {
      errs.currency = 'Currency is required';
    } else if (currency.length !== 3) {
      errs.currency = 'Currency must be a 3-character ISO code (e.g. INR, USD)';
    }

    // 7. Domain (Hostname check: no protocol, no slashes, no query)
    const domain = (formData.domain || '').trim().toLowerCase();
    if (!domain) {
      errs.domain = 'Workspace Domain is required';
    } else if (domain.includes('://') || domain.includes('/') || domain.includes('?')) {
      errs.domain = 'Please enter a valid hostname without http://, slashes, or query parameters';
    } else if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(domain)) {
      errs.domain = 'Invalid hostname format (e.g. abc.yourcrm.com)';
    }

    // 8. Admin First Name
    const adminFirstName = (formData.admin_first_name || '').trim();
    if (!adminFirstName) {
      errs.admin_first_name = 'Admin First Name is required';
    } else if (adminFirstName.length > 100) {
      errs.admin_first_name = 'First Name cannot exceed 100 characters';
    }

    // 9. Admin Email
    const adminEmail = (formData.admin_email || '').trim();
    if (!adminEmail) {
      errs.admin_email = 'Admin Login Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      errs.admin_email = 'Please enter a valid administrator email address';
    }

    // 10. Admin Phone (Optional format check if provided)
    const adminPhone = (formData.admin_phone || '').trim();
    if (adminPhone && !/^\+?[0-9\s\-()]{7,25}$/.test(adminPhone)) {
      errs.admin_phone = 'Please enter a valid phone number format';
    }

    // 11. Admin Password (Option B flow: min 8 characters)
    const adminPassword = formData.admin_password || '';
    if (!adminPassword) {
      errs.admin_password = 'Initial Admin Password is required';
    } else if (adminPassword.length < 8) {
      errs.admin_password = 'Password must be at least 8 characters long';
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    clearErrors();

    if (!validateForm()) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Construct exact payload required by POST /api/platform/clients
    // Zero frontend-generated database names, tenant_ids, or credentials sent
    const payload = {
      company_name: formData.company_name.trim(),
      company_code: formData.company_code.trim(),
      industry: formData.industry.trim(),
      company_email: formData.company_email.trim().toLowerCase(),
      company_phone: formData.company_phone.trim(),
      website: formData.website?.trim() || undefined,
      country: formData.country.trim(),
      state: formData.state?.trim() || undefined,
      city: formData.city?.trim() || undefined,
      address: formData.address?.trim() || undefined,
      postal_code: formData.postal_code?.trim() || undefined,
      timezone: formData.timezone.trim(),
      currency: formData.currency.trim().toUpperCase(),
      domain: formData.domain.trim().toLowerCase(),
      admin_first_name: formData.admin_first_name.trim(),
      admin_last_name: formData.admin_last_name?.trim() || undefined,
      admin_email: formData.admin_email.trim().toLowerCase(),
      admin_phone: formData.admin_phone?.trim() || undefined,
      admin_password: formData.admin_password,
    };

    const result = await createClientAction(payload);
    if (result.success) {
      if (logoFile && result.data?.tenant_id) {
        const logo = await uploadClientLogo(result.data.tenant_id, await readLogoFile(logoFile));
        if (!logo.success) toast.warning(`Client created, but the logo was not saved: ${logo.error} You can add it from All Clients > Edit.`);
      }
      setLogoFile(null);
      // Clear sensitive password from memory immediately
      setFormData(INITIAL_FORM);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCancel = () => {
    resetCreateState();
    navigate(-1);
  };

  const handleCreateAnother = () => {
    resetCreateState();
    setFormData(INITIAL_FORM);
    setValidationErrors({});
    setLogoFile(null);
  };

  const filled = (keys) => keys.every((k) => String(formData[k] || '').trim());
  const errorsIn = (keys) => keys.filter((k) => combinedErrors[k]).length;
  const COMPANY_KEYS = ['company_name', 'company_code', 'industry', 'company_email', 'company_phone', 'country', 'timezone', 'currency', 'domain'];
  const ADMIN_KEYS = ['admin_first_name', 'admin_email', 'admin_password'];
  const steps = [
    { id: 'cc-company', label: 'Company details', hint: 'Identity, contact & workspace domain', done: filled(COMPANY_KEYS), errors: errorsIn([...COMPANY_KEYS, 'website', 'state', 'city', 'address', 'postal_code']) },
    { id: 'cc-branding', label: 'Branding', hint: 'Optional company logo', done: Boolean(logoFile), optional: true, errors: 0 },
    { id: 'cc-admin', label: 'Client administrator', hint: 'First login for the workspace', done: filled(ADMIN_KEYS) && formData.admin_password.length >= 8, errors: errorsIn([...ADMIN_KEYS, 'admin_last_name', 'admin_phone']) },
  ];
  const doneCount = steps.filter((s) => s.done && !s.optional).length;
  const requiredCount = steps.filter((s) => !s.optional).length;

  const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="ui-page cc-page">
      <PageHeader
        icon={Building2}
        crumbs={['Platform', 'Clients', 'Create']}
        title="Create client"
        subtitle="Create a new client company and its initial administrator. An isolated tenant database is provisioned on submit."
        actions={(
          <button
            type="button"
            className="ui-btn ui-btn--secondary"
            onClick={() => navigate('/platform/clients')}
            disabled={isCreating}
          >
            <ArrowLeft size={16} />
            Back to clients
          </button>
        )}
      />

      {/* Global Server Error Banner */}
      <FormError
        message={createError}
        onDismiss={clearErrors}
      />

      {/* If creation succeeded, show the summary view */}
      {createdClient ? (
        <CreateClientSummary
          clientData={createdClient}
          onCreateAnother={handleCreateAnother}
          onNavigateToList={() => navigate('/platform/clients?tab=all-clients')}
        />
      ) : (
        <div className="cc-layout">
          <aside className="cc-rail">
            <div className="ui-card ui-card--tight cc-steps">
              <div className="cc-progress">
                <span>Setup progress</span>
                <b>{doneCount}/{requiredCount}</b>
              </div>
              <div className="ui-progress"><span style={{ width: `${(doneCount / requiredCount) * 100}%` }} /></div>
              <ol>
                {steps.map((step, index) => (
                  <li key={step.id}>
                    <button
                      type="button"
                      className={`cc-step ${step.done ? 'is-done' : ''} ${step.errors ? 'has-errors' : ''}`}
                      onClick={() => jumpTo(step.id)}
                    >
                      <span className="cc-step-mark" aria-hidden="true">
                        {step.errors ? <AlertCircle size={15} /> : step.done ? <Check size={15} /> : index + 1}
                      </span>
                      <span className="cc-step-text">
                        <b>{step.label}</b>
                        <small>
                          {step.errors
                            ? `${step.errors} field${step.errors === 1 ? '' : 's'} to fix`
                            : step.optional && !step.done ? `${step.hint}` : step.hint}
                        </small>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>

            <div className="ui-card ui-card--tight cc-preview" aria-label="Workspace preview">
              <span className="cc-preview-label">Workspace preview</span>
              <div className="cc-preview-head">
                <span className="cc-preview-logo">{companyInitials(formData.company_name || 'New client')}</span>
                <span>
                  <b>{formData.company_name || 'Company name'}</b>
                  <small>{formData.company_code || 'CODE'} · {formData.industry || 'industry'}</small>
                </span>
              </div>
              <dl>
                <div><dt>Domain</dt><dd>{formData.domain || 'workspace.yourcrm.com'}</dd></div>
                <div><dt>Admin</dt><dd>{formData.admin_email || 'admin@company.com'}</dd></div>
                <div><dt>Region</dt><dd>{[formData.timezone, formData.currency].filter(Boolean).join(' · ')}</dd></div>
              </dl>
            </div>
          </aside>

          <form onSubmit={handleSubmit} noValidate className="cc-form">
            <div id="cc-company" className="cc-anchor">
              <CompanyInformationForm
                formData={formData}
                errors={combinedErrors}
                onChange={handleFieldChange}
                disabled={isCreating}
              />
            </div>

            <section id="cc-branding" className="ui-card cc-anchor cc-branding">
              <div className="ui-card-head">
                <div>
                  <h3>Company logo</h3>
                  <p>Shown in the client&apos;s workspace. The Client Admin can change it later.</p>
                </div>
                <span className="ui-chip ui-chip--muted">Optional</span>
              </div>
              <LogoPicker
                file={logoFile}
                companyName={formData.company_name}
                onPick={setLogoFile}
                onRemove={() => setLogoFile(null)}
                disabled={isCreating}
              />
            </section>

            <div id="cc-admin" className="cc-anchor">
              <ClientAdminForm
                formData={formData}
                errors={combinedErrors}
                onChange={handleFieldChange}
                disabled={isCreating}
              />
            </div>

            <div className="cc-actions">
              <span className="ui-muted">
                {doneCount === requiredCount ? 'Ready to provision the workspace.' : 'Complete the required sections to continue.'}
              </span>
              <button type="button" className="ui-btn ui-btn--ghost" onClick={handleCancel} disabled={isCreating}>
                Cancel
              </button>
              <button type="submit" className="ui-btn ui-btn--primary" disabled={isCreating}>
                {isCreating ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Creating client…
                  </>
                ) : (
                  <>
                    <Database size={18} />
                    Create client
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default CreateClientPage;
