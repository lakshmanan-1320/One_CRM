/**
 * frontend/src/pages/ClientManagementPage.jsx
 *
 * Super Admin Client Workspace Management Page.
 * Uses useClientStore for operational state and reusable form components.
 * Supports switching between "Create Client Admin" and "All Clients".
 */

import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Building2,
  UserPlus,
  Search,
  RefreshCw,
  Loader2,
  PlusCircle,
  Edit,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import * as clientService from '../features/clients/services/clientService';
import { useClientStore } from '../features/clients/store/useClientStore';
import { CompanyInformationForm, INDUSTRY_OPTIONS, TIMEZONE_OPTIONS, CURRENCY_OPTIONS } from '../features/clients/components/CompanyInformationForm';
import { ClientAdminForm } from '../features/clients/components/ClientAdminForm';
import { CreateClientSummary } from '../features/clients/components/CreateClientSummary';
import { FormError } from '../components/form/FormError';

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

export function ClientManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const activeTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    activeTabParam === 'all-clients' ? 'all' : 'create'
  );

  // Local form state
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [validationErrors, setValidationErrors] = useState({});
  const [clientSearch, setClientSearch] = useState('');

  // Edit & Delete Modal States
  const [editingClient, setEditingClient] = useState(null);
  const [editFormData, setEditFormData] = useState({});
  const [deletingClient, setDeletingClient] = useState(null);

  // Zustand client store
  const isCreating = useClientStore((state) => state.isCreating);
  const createError = useClientStore((state) => state.createError);
  const fieldErrors = useClientStore((state) => state.fieldErrors);
  const createdClient = useClientStore((state) => state.createdClient);
  const createClientAction = useClientStore((state) => state.createClient);
  const resetCreateState = useClientStore((state) => state.resetCreateState);
  const clearErrors = useClientStore((state) => state.clearErrors);

  const isUpdating = useClientStore((state) => state.isUpdating);
  const updateError = useClientStore((state) => state.updateError);
  const updateClientAction = useClientStore((state) => state.updateClient);

  const isDeleting = useClientStore((state) => state.isDeleting);
  const deleteError = useClientStore((state) => state.deleteError);
  const deleteClientAction = useClientStore((state) => state.deleteClient);

  const clients = useClientStore((state) => state.clients);
  const isLoadingClients = useClientStore((state) => state.isLoadingClients);
  const fetchClients = useClientStore((state) => state.fetchClients);

  // Sync tab with URL
  useEffect(() => {
    if (activeTabParam === 'all-clients') {
      setActiveTab('all');
    } else if (activeTabParam === 'create-client' || activeTabParam === 'create-client-admin') {
      setActiveTab('create');
    }
  }, [activeTabParam]);

  // Load clients on initial mount or tab switch to 'all'
  useEffect(() => {
    if (activeTab === 'all') {
      fetchClients();
    }
  }, [activeTab, fetchClients]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'all' ? { tab: 'all-clients' } : { tab: 'create-client' });
    if (tab === 'all') {
      fetchClients();
    }
  };

  const handleFieldChange = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));

    if (validationErrors[name] || fieldErrors[name]) {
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

    const companyName = (formData.company_name || '').trim();
    if (!companyName) {
      errs.company_name = 'Company Name is required';
    } else if (companyName.length < 2 || companyName.length > 200) {
      errs.company_name = 'Company Name must be between 2 and 200 characters';
    }

    const companyCode = (formData.company_code || '').trim();
    if (!companyCode) {
      errs.company_code = 'Company Code is required';
    } else if (companyCode.length < 2 || companyCode.length > 80) {
      errs.company_code = 'Company Code must be between 2 and 80 characters';
    } else if (!/^[A-Za-z0-9_-]+$/.test(companyCode)) {
      errs.company_code = 'Company Code must contain only alphanumeric characters, dashes, or underscores';
    }

    if (!(formData.industry || '').trim()) errs.industry = 'Industry selection is required';

    const companyEmail = (formData.company_email || '').trim();
    if (!companyEmail) {
      errs.company_email = 'Company Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail)) {
      errs.company_email = 'Please enter a valid company email address';
    }

    const companyPhone = (formData.company_phone || '').trim();
    if (!companyPhone) {
      errs.company_phone = 'Company Phone is required';
    } else if (!/^\+?[0-9\s\-()]{7,25}$/.test(companyPhone)) {
      errs.company_phone = 'Please enter a valid phone number (e.g. +919876543210)';
    }

    if (!(formData.country || '').trim()) errs.country = 'Country is required';
    if (!(formData.timezone || '').trim()) errs.timezone = 'Timezone is required';

    const currency = (formData.currency || '').trim().toUpperCase();
    if (!currency) {
      errs.currency = 'Currency is required';
    } else if (currency.length !== 3) {
      errs.currency = 'Currency must be a 3-character code (e.g. INR, USD)';
    }

    const domain = (formData.domain || '').trim().toLowerCase();
    if (!domain) {
      errs.domain = 'Workspace Domain is required';
    } else if (domain.includes('://') || domain.includes('/') || domain.includes('?')) {
      errs.domain = 'Please enter a valid hostname without http://, slashes, or query parameters';
    } else if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(domain)) {
      errs.domain = 'Invalid hostname format (e.g. abc.yourcrm.com)';
    }

    const adminFirstName = (formData.admin_first_name || '').trim();
    if (!adminFirstName) errs.admin_first_name = 'Admin First Name is required';

    const adminEmail = (formData.admin_email || '').trim();
    if (!adminEmail) {
      errs.admin_email = 'Admin Login Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      errs.admin_email = 'Please enter a valid administrator email address';
    }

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
      toast.success('Client workspace created successfully!');
      setFormData(INITIAL_FORM);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      toast.error(result.error || 'Failed to create client workspace');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCreateAnother = () => {
    resetCreateState();
    setFormData(INITIAL_FORM);
    setValidationErrors({});
  };

  const handleOpenEdit = async (client) => {
    let s = client.settings || {};
    if (typeof s === 'string') {
      try { s = JSON.parse(s); } catch (e) { s = {}; }
    }
    const sAddr = (typeof s.address === 'object' && s.address !== null) ? s.address : {};
    const sAdmin = (typeof s.admin_contact === 'object' && s.admin_contact !== null) ? s.admin_contact : {};

    let fName = client.admin_first_name || sAdmin.first_name || '';
    let lName = client.admin_last_name || sAdmin.last_name || '';
    if (!fName && !lName && client.admin_name) {
      const parts = client.admin_name.split(' ');
      fName = parts[0] || '';
      lName = parts.slice(1).join(' ') || '';
    }

    setEditingClient(client);
    setEditFormData({
      company_name: client.company_name || '',
      company_code: client.company_code || '',
      industry: client.industry || s.industry || 'general',
      company_email: client.company_email || s.company_email || '',
      company_phone: client.company_phone || s.company_phone || '',
      website: client.website || s.website || '',
      country: client.country || sAddr.country || s.country || 'India',
      state: client.state || sAddr.state || s.state || '',
      city: client.city || sAddr.city || s.city || '',
      address: client.address || sAddr.address || (typeof s.address === 'string' ? s.address : '') || '',
      postal_code: client.postal_code || sAddr.postal_code || s.postal_code || '',
      timezone: client.timezone || s.timezone || 'Asia/Kolkata',
      currency: client.currency || s.currency || 'INR',
      domain: client.domain || '',
      tenant_status: client.tenant_status || 'ACTIVE',
      // Client Admin fields
      admin_first_name: fName,
      admin_last_name: lName,
      admin_email: client.admin_email || sAdmin.email || '',
      admin_phone: client.admin_phone || sAdmin.phone || '',
      admin_password: '',
    });

    // Also fetch fresh client details from API by ID
    try {
      const fresh = await clientService.getClientById(client.tenant_id);
      if (fresh) {
        let fs = fresh.settings || {};
        if (typeof fs === 'string') {
          try { fs = JSON.parse(fs); } catch (e) { fs = {}; }
        }
        const fsAddr = (typeof fs.address === 'object' && fs.address !== null) ? fs.address : {};
        const fsAdmin = (typeof fs.admin_contact === 'object' && fs.admin_contact !== null) ? fs.admin_contact : {};

        let freshFName = fresh.admin_first_name || fsAdmin.first_name || fName;
        let freshLName = fresh.admin_last_name || fsAdmin.last_name || lName;

        setEditFormData((prev) => ({
          ...prev,
          company_name: fresh.company_name || prev.company_name,
          company_code: fresh.company_code || prev.company_code,
          industry: fresh.industry || fs.industry || prev.industry,
          company_email: fresh.company_email || fs.company_email || prev.company_email,
          company_phone: fresh.company_phone || fs.company_phone || prev.company_phone,
          website: fresh.website || fs.website || prev.website,
          country: fresh.country || fsAddr.country || prev.country,
          state: fresh.state || fsAddr.state || prev.state,
          city: fresh.city || fsAddr.city || prev.city,
          address: fresh.address || fsAddr.address || prev.address,
          postal_code: fresh.postal_code || fsAddr.postal_code || prev.postal_code,
          timezone: fresh.timezone || fs.timezone || prev.timezone,
          currency: fresh.currency || fs.currency || prev.currency,
          domain: fresh.domain || prev.domain,
          tenant_status: fresh.tenant_status || prev.tenant_status,
          admin_first_name: freshFName,
          admin_last_name: freshLName,
          admin_email: fresh.admin_email || fsAdmin.email || prev.admin_email,
          admin_phone: fresh.admin_phone || fsAdmin.phone || prev.admin_phone,
        }));
      }
    } catch (err) {
      // Ignore background refresh failure
    }
  };

  // const handleSaveEdit = async (e) => {
  //   e.preventDefault();
  //   if (!editingClient) return;
  //   const payload = { ...editFormData };
  //   if (!payload.admin_password || !payload.admin_password.trim()) {
  //     delete payload.admin_password;
  //   }
  //   const res = await updateClientAction(editingClient.tenant_id, payload);
  //   if (res.success) {
  //     toast.success('Client profile updated successfully!');
  //     setEditingClient(null);
  //     fetchClients();
  //   } else {
  //     toast.error(res.error || 'Failed to update client profile');
  //   }
  // };

  const handleSaveEdit = async (e) => {
  e.preventDefault();

  if (!editingClient) return;

  const originalStatus = editingClient.tenant_status;
  const newStatus = editFormData.tenant_status;

  const payload = { ...editFormData };

  // Status has its own API endpoint
  delete payload.tenant_status;

  // Keep existing password when no new password is entered
  if (!payload.admin_password || !payload.admin_password.trim()) {
    delete payload.admin_password;
  }

  // Update normal client information
  const res = await updateClientAction(
    editingClient.tenant_id,
    payload
  );

  if (!res.success) {
    toast.error(res.error || 'Failed to update client profile');
    return;
  }

  // Update status separately only if it changed
if (originalStatus !== newStatus) {
  try {
    const statusMap = {
      ACTIVE: 'active',
      SUSPENDED: 'suspended',
      DISABLED: 'inactive',
    };

    const apiStatus = statusMap[newStatus];

    const statusRes = await clientService.updateClientStatus(
      editingClient.tenant_id,
      apiStatus
    );

    if (!statusRes.success) {
      toast.error(
        statusRes.error || 'Client profile updated, but status update failed'
      );
      fetchClients();
      return;
    }
  } catch (error) {
    toast.error(
      error.response?.data?.message ||
      error.message ||
      'Failed to update client status'
    );
    fetchClients();
    return;
  }
}

  //     if (!statusRes.success) {
  //       toast.error(
  //         statusRes.error || 'Client profile updated, but status update failed'
  //       );
  //       fetchClients();
  //       return;
  //     }
  //   } catch (error) {
  //     toast.error(
  //       error.response?.data?.message ||
  //       error.message ||
  //       'Failed to update client status'
  //     );
  //     fetchClients();
  //     return;
  //   }
  // }

  toast.success('Client profile updated successfully!');
  setEditingClient(null);
  fetchClients();
};

  const handleConfirmDelete = async () => {
    if (!deletingClient) return;
    const res = await deleteClientAction(deletingClient.tenant_id);
    if (res.success) {
      toast.success('Client deleted successfully!');
      setDeletingClient(null);
      fetchClients();
    } else {
      toast.error(res.error || 'Failed to delete client');
    }
  };

  const combinedErrors = {
    ...validationErrors,
    ...fieldErrors,
  };

  const filteredClients = clients.filter((c) => {
    const q = clientSearch.toLowerCase();
    return (
      (c.company_name && c.company_name.toLowerCase().includes(q)) ||
      (c.company_code && c.company_code.toLowerCase().includes(q)) ||
      (c.domain && c.domain.toLowerCase().includes(q)) ||
      (c.industry && c.industry.toLowerCase().includes(q))
    );
  });

  return (
    <div style={{ width: '100%', margin: '0', padding: '0 0 60px' }}>
      {/* Page Header */}
      <div
        style={{
          marginBottom: '28px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1
            style={{
              fontSize: '28px',
              fontWeight: '800',
              color: '#0f172a',
              margin: '0 0 6px',
              letterSpacing: '-0.02em',
            }}
          >
            Client Management
          </h1>
        </div>

        {/* Tab Toggle Navigation */}
        <div
          style={{
            display: 'inline-flex',
            background: '#f1f5f9',
            padding: '5px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={() => handleTabChange('create')}
            style={{
              padding: '10px 20px',
              borderRadius: '9px',
              fontWeight: '700',
              fontSize: '14.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'create' ? '#ffffff' : 'transparent',
              color: activeTab === 'create' ? '#0f172a' : '#64748b',
              boxShadow: activeTab === 'create' ? '0 2px 8px rgba(0,0,0,0.06)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <UserPlus size={17} color={activeTab === 'create' ? 'var(--accent)' : '#64748b'} />
            <span>Create Client</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('all')}
            style={{
              padding: '10px 20px',
              borderRadius: '9px',
              fontWeight: '700',
              fontSize: '14.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: activeTab === 'all' ? '#ffffff' : 'transparent',
              color: activeTab === 'all' ? '#0f172a' : '#64748b',
              boxShadow: activeTab === 'all' ? '0 2px 8px rgba(0,0,0,0.06)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <Building2 size={17} color={activeTab === 'all' ? 'var(--accent)' : '#64748b'} />
            <span>All Clients</span>
            {clients.length > 0 && (
              <span
                style={{
                  background: '#e2e8f0',
                  color: '#334155',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontSize: '12px',
                  fontWeight: '800',
                }}
              >
                {clients.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: CREATE CLIENT */}
      {activeTab === 'create' && (
        <div>
          {/* Server Error Banner */}
          <FormError message={createError} onDismiss={clearErrors} />

          {/* Success Summary View */}
          {createdClient ? (
            <CreateClientSummary
              clientData={createdClient}
              onCreateAnother={handleCreateAnother}
              onNavigateToList={() => handleTabChange('all')}
            />
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <CompanyInformationForm
                formData={formData}
                errors={combinedErrors}
                onChange={handleFieldChange}
                disabled={isCreating}
              />

              <ClientAdminForm
                formData={formData}
                errors={combinedErrors}
                onChange={handleFieldChange}
                disabled={isCreating}
              />

              {/* Action Buttons */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '16px',
                  marginTop: '24px',
                  paddingTop: '8px',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    handleTabChange('all');
                  }}
                  disabled={isCreating}
                  style={{
                    padding: '12px 24px',
                    borderRadius: '10px',
                    fontSize: '14.5px',
                    fontWeight: '700',
                    color: '#64748b',
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    cursor: isCreating ? 'not-allowed' : 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  style={{
                    padding: '12px 32px',
                    borderRadius: '10px',
                    fontSize: '15px',
                    fontWeight: '800',
                    color: '#ffffff',
                    background: isCreating ? '#94a3b8' : 'var(--accent, #f26b38)',
                    border: 'none',
                    boxShadow: isCreating ? 'none' : '0 4px 14px rgba(242, 107, 56, 0.28)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: isCreating ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isCreating ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Creating Client...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus size={18} />
                      <span>Create Client</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: ALL CLIENTS */}
      {activeTab === 'all' && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '28px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
          }}
        >
          {/* Table Toolbar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '16px',
              marginBottom: '24px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ position: 'relative', width: '320px', maxWidth: '100%' }}>
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search by name, code or domain..."
                style={{
                  width: '100%',
                  height: '44px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  padding: '0 16px 0 40px',
                  fontSize: '14px',
                }}
              />
              <Search
                size={17}
                color="#94a3b8"
                style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={fetchClients}
                disabled={isLoadingClients}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: '14px',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={15} className={isLoadingClients ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabChange('create')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 20px',
                  borderRadius: '10px',
                  background: 'var(--accent, #f26b38)',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: '700',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <UserPlus size={16} />
                <span>New Client</span>
              </button>
            </div>
          </div>

          {/* Table Container */}
          {isLoadingClients ? (
            <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
              <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: '15px', fontWeight: '600' }}>Loading clients...</div>
            </div>
          ) : filteredClients.length === 0 ? (
            <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
              <Building2 size={40} color="#cbd5e1" style={{ margin: '0 auto 14px' }} />
              <div style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
                {clientSearch ? 'No matching clients found' : 'No clients created yet'}
              </div>
              <p style={{ fontSize: '14px', margin: '0 0 20px' }}>
                {clientSearch ? 'Try a different search query' : 'Get started by creating your first client tenant workspace.'}
              </p>
              {!clientSearch && (
                <button
                  type="button"
                  onClick={() => handleTabChange('create')}
                  style={{
                    background: 'var(--accent, #f26b38)',
                    color: '#fff',
                    padding: '10px 22px',
                    borderRadius: '10px',
                    fontSize: '14px',
                    fontWeight: '700',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  Create Client
                </button>
              )}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #f1f5f9' }}>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Company</th>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Code</th>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Domain</th>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Industry</th>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Created</th>
                    <th style={{ padding: '14px 16px', fontSize: '13px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClients.map((client) => (
                    <tr key={client.tenant_id} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}>
                      <td style={{ padding: '16px', fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>
                        {client.company_name}
                      </td>
                      <td style={{ padding: '16px', fontSize: '13.5px', fontWeight: '700', color: '#475569' }}>
                        <span style={{ background: '#f1f5f9', padding: '4px 10px', borderRadius: '6px' }}>
                          {client.company_code || '—'}
                        </span>
                      </td>
                      <td style={{ padding: '16px', fontSize: '14px', fontWeight: '600', color: '#2563eb' }}>
                        {client.domain || `${client.tenant_slug}.localhost`}
                      </td>
                      <td style={{ padding: '16px', fontSize: '14px', color: '#475569', textTransform: 'capitalize' }}>
                        {client.industry || 'general'}
                      </td>
                      <td style={{ padding: '16px' }}>
                        <span
                          style={{
                            background: client.tenant_status === 'ACTIVE' ? '#dcfce7' : '#fee2e2',
                            color: client.tenant_status === 'ACTIVE' ? '#15803d' : '#b91c1c',
                            fontSize: '12px',
                            fontWeight: '800',
                            padding: '4px 10px',
                            borderRadius: '12px',
                          }}
                        >
                          {client.tenant_status || 'ACTIVE'}
                        </span>
                      </td>
                      <td style={{ padding: '16px', fontSize: '13.5px', color: '#64748b' }}>
                        {client.created_at ? new Date(client.created_at).toLocaleDateString() : 'Recent'}
                      </td>
                      <td style={{ padding: '16px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(client)}
                            title="Edit Client Profile"
                            style={{
                              padding: '6px 12px',
                              borderRadius: '8px',
                              background: '#f1f5f9',
                              border: '1px solid #cbd5e1',
                              color: '#334155',
                              fontSize: '13px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Edit size={14} color="#2563eb" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingClient(client)}
                            title="Delete Client Tenant"
                            style={{
                              padding: '6px 12px',
                              borderRadius: '8px',
                              background: '#fef2f2',
                              border: '1px solid #fca5a5',
                              color: '#b91c1c',
                              fontSize: '13px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Trash2 size={14} color="#dc2626" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* EDIT CLIENT MODAL */}
      {editingClient && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 100,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '750px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
              padding: '32px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#0f172a', margin: '0 0 4px' }}>
                  Edit Client Profile
                </h2>
                <p style={{ fontSize: '13.5px', color: '#64748b', margin: 0 }}>
                  Update company details and workspace configuration.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
              >
                <X size={18} color="#64748b" />
              </button>
            </div>

            {updateError && (
              <div style={{ background: '#fef2f2', color: '#991b1b', padding: '12px 16px', borderRadius: '10px', fontSize: '14px', marginBottom: '18px', border: '1px solid #fca5a5' }}>
                {updateError}
              </div>
            )}

            <form onSubmit={handleSaveEdit}>
              {/* Section Header */}
              <div style={{ marginBottom: '16px', borderBottom: '1px solid #e2e8f0', pb: '8px', paddingBottom: '8px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Company Information
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 20px', marginBottom: '20px' }}>
                {/* Company Name */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Company Name *</label>
                  <input
                    type="text"
                    value={editFormData.company_name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_name: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Company Code */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Company Code *</label>
                  <input
                    type="text"
                    value={editFormData.company_code || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_code: e.target.value.toUpperCase() })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Industry */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Industry</label>
                  <select
                    value={editFormData.industry || 'general'}
                    onChange={(e) => setEditFormData({ ...editFormData, industry: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#fff' }}
                  >
                    {INDUSTRY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Company Email */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Company Email *</label>
                  <input
                    type="email"
                    value={editFormData.company_email || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_email: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Company Phone */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Company Phone *</label>
                  <input
                    type="tel"
                    value={editFormData.company_phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_phone: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Website */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Website</label>
                  <input
                    type="text"
                    value={editFormData.website || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, website: e.target.value })}
                    placeholder="https://example.com"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Country */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Country *</label>
                  <input
                    type="text"
                    value={editFormData.country || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, country: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* State */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>State</label>
                  <input
                    type="text"
                    value={editFormData.state || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, state: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* City */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>City</label>
                  <input
                    type="text"
                    value={editFormData.city || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, city: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Postal Code */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Postal Code</label>
                  <input
                    type="text"
                    value={editFormData.postal_code || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, postal_code: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Timezone */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Timezone *</label>
                  <select
                    value={editFormData.timezone || 'Asia/Kolkata'}
                    onChange={(e) => setEditFormData({ ...editFormData, timezone: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#fff' }}
                  >
                    {TIMEZONE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Currency */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Currency *</label>
                  <select
                    value={editFormData.currency || 'INR'}
                    onChange={(e) => setEditFormData({ ...editFormData, currency: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#fff' }}
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Full Width Domain */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Workspace Domain *</label>
                <input
                  type="text"
                  value={editFormData.domain || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, domain: e.target.value })}
                  required
                  style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                />
                <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', borderRadius: '8px', padding: '10px 14px', marginTop: '6px', fontSize: '12.5px', color: '#b45309', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={15} color="#d97706" style={{ flexShrink: 0 }} />
                  <span>Changing the workspace domain will change the URL used to access this client workspace.</span>
                </div>
              </div>

              {/* Full Width Registered Address */}
              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Registered Address</label>
                <textarea
                  value={editFormData.address || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, address: e.target.value })}
                  rows={3}
                  placeholder="Enter full street address"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', fontFamily: 'inherit', resize: 'vertical' }}
                />
              </div>

              {/* Initial Client Admin Section Header */}
              <div style={{ marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Initial Client Admin
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 20px', marginBottom: '24px' }}>
                {/* Admin First Name */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>First Name *</label>
                  <input
                    type="text"
                    value={editFormData.admin_first_name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_first_name: e.target.value })}
                    placeholder="e.g. John"
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Admin Last Name */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Last Name</label>
                  <input
                    type="text"
                    value={editFormData.admin_last_name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_last_name: e.target.value })}
                    placeholder="e.g. Doe"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Admin Login Email */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Admin Login Email *</label>
                  <span style={{ display: 'block', fontSize: '11.5px', color: '#64748b', marginBottom: '6px' }}>Will be used by the Client Admin to log in</span>
                  <input
                    type="email"
                    value={editFormData.admin_email || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_email: e.target.value })}
                    placeholder="e.g. admin@company.com"
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Admin Contact Phone */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Admin Contact Phone</label>
                  <span style={{ display: 'block', fontSize: '11.5px', color: '#64748b', marginBottom: '6px' }}>Direct phone number</span>
                  <input
                    type="tel"
                    value={editFormData.admin_phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_phone: e.target.value })}
                    placeholder="e.g. +919876543210"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>

                {/* Reset Password (Optional) */}
                <div style={{ gridColumn: 'span 2' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>Initial Password / Reset Password</label>
                  <span style={{ display: 'block', fontSize: '11.5px', color: '#64748b', marginBottom: '6px' }}>Leave blank to keep existing password, or enter at least 8 characters to reset</span>
                  <input
                    type="password"
                    value={editFormData.admin_password || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_password: e.target.value })}
                    placeholder="e.g. Temp@12345 (leave blank to keep current)"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }}
                  />
                </div>
              </div>

              {/* Workspace Status Section Header */}
              <div style={{ marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Workspace Status
                </h3>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Tenant Status</label>
                <select
                  value={editFormData.tenant_status || 'ACTIVE'}
                  onChange={(e) => setEditFormData({ ...editFormData, tenant_status: e.target.value })}
                  style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#fff', fontWeight: '600' }}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                  <option value="DISABLED">DISABLED</option>
                </select>
              </div>

              {/* Footer Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setEditingClient(null)}
                  disabled={isUpdating}
                  style={{ padding: '10px 20px', borderRadius: '8px', background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  style={{ padding: '10px 24px', borderRadius: '8px', background: 'var(--accent, #f26b38)', color: '#fff', border: 'none', fontWeight: '800', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  {isUpdating ? <Loader2 size={16} className="animate-spin" /> : null}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingClient && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 100,
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '480px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
              padding: '28px',
              border: '1px solid #fca5a5',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
              <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: '#fef2f2', color: '#dc2626', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: '0 0 4px' }}>
                  Delete Client Tenant?
                </h3>
                <p style={{ fontSize: '13.5px', color: '#64748b', margin: 0 }}>
                  This action cannot be undone.
                </p>
              </div>
            </div>

            <p style={{ fontSize: '14.5px', color: '#334155', lineHeight: 1.5, marginBottom: '24px' }}>
              Are you sure you want to delete <strong>{deletingClient.company_name}</strong> (<code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px' }}>{deletingClient.company_code}</code>)? This will permanently drop the dedicated PostgreSQL database and remove all domain configurations.
            </p>

            {deleteError && (
              <div style={{ background: '#fef2f2', color: '#991b1b', padding: '10px 14px', borderRadius: '8px', fontSize: '13.5px', marginBottom: '18px', border: '1px solid #fca5a5' }}>
                {deleteError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setDeletingClient(null)}
                disabled={isDeleting}
                style={{ padding: '10px 18px', borderRadius: '8px', background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#475569', fontWeight: '700', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                style={{ padding: '10px 22px', borderRadius: '8px', background: '#dc2626', color: '#fff', border: 'none', fontWeight: '800', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                {isDeleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                <span>Delete Tenant</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ClientManagementPage;
