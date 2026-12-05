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
  Globe,
  LayoutGrid,
  Rows3,
} from 'lucide-react';
import { toast } from 'react-toastify';
import * as clientService from '../features/clients/services/clientService';
import { useClientStore } from '../features/clients/store/useClientStore';
import { CompanyInformationForm, INDUSTRY_OPTIONS, TIMEZONE_OPTIONS, CURRENCY_OPTIONS } from '../features/clients/components/CompanyInformationForm';
import { ClientAdminForm } from '../features/clients/components/ClientAdminForm';
import { CreateClientSummary } from '../features/clients/components/CreateClientSummary';
import { FormError } from '../components/form/FormError';
import { LogoPicker } from '../features/clients/components/LogoPicker';
import { assetUrl, companyInitials, readLogoFile } from '../utils/branding';
import Pagination from '../components/ui/Pagination';
import PageHeader from '../components/ui/PageHeader';
import SegmentedTabs from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import './platform/clients/clients.css';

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
  // This page is the client list. Creating a client happens on /platform/clients/create.
  const [activeTab, setActiveTab] = useState('all');

  // Local form state
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [validationErrors, setValidationErrors] = useState({});
  const [clientSearch, setClientSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [view, setView] = useState('table');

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
  const pagination = useClientStore((state) => state.pagination);
  const isLoadingClients = useClientStore((state) => state.isLoadingClients);
  const fetchClients = useClientStore((state) => state.fetchClients);
  const uploadClientLogo = useClientStore((state) => state.uploadClientLogo);
  const removeClientLogo = useClientStore((state) => state.removeClientLogo);
  const [isLogoBusy, setIsLogoBusy] = useState(false);

  // Edit dialog: logo changes apply immediately (separate from the Save button).
  const handleEditLogoPick = async (file) => {
    if (!editingClient) return;
    setIsLogoBusy(true);
    const res = await uploadClientLogo(editingClient.tenant_id, await readLogoFile(file));
    setIsLogoBusy(false);
    if (res.success) {
      setEditingClient((c) => ({ ...c, logo_url: res.logo_url }));
      toast.success('Logo updated.');
    } else {
      toast.error(res.error);
    }
  };

  const handleEditLogoRemove = async () => {
    if (!editingClient) return;
    setIsLogoBusy(true);
    const res = await removeClientLogo(editingClient.tenant_id);
    setIsLogoBusy(false);
    if (res.success) {
      setEditingClient((c) => ({ ...c, logo_url: null }));
      toast.success('Logo removed.');
    } else {
      toast.error(res.error);
    }
  };

  // Sync tab with URL
  useEffect(() => {
    // Old links (?tab=create-client) go to the dedicated Create Client page.
    if (activeTabParam === 'create-client' || activeTabParam === 'create-client-admin') {
      navigate('/platform/clients/create', { replace: true });
    }
  }, [activeTabParam]);

  // Load clients with pagination and search
  useEffect(() => {
    if (activeTab === 'all') {
      fetchClients({
        page: currentPage,
        limit: pageSize,
        search: clientSearch,
      });
    }
  }, [activeTab, currentPage, pageSize, clientSearch, fetchClients]);

  const handleTabChange = (tab) => {
    if (tab === 'create') {
      navigate('/platform/clients/create');
      return;
    }
    setActiveTab(tab);
    setSearchParams(tab === 'all' ? { tab: 'all-clients' } : { tab: 'create-client' });
    if (tab === 'all') {
      fetchClients({ page: currentPage, limit: pageSize, search: clientSearch });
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

  const activeCount = clients.filter((c) => (c.tenant_status || 'ACTIVE') === 'ACTIVE').length;
  const inactiveCount = clients.length - activeCount;
  const industryCount = new Set(clients.map((c) => c.industry || 'general')).size;
  const totalClients = pagination?.total ?? clients.length;

  const renderLogo = (client, size = 'sm') => (
    <span className={`cl-logo cl-logo--${size}`}>
      {client.logo_url
        ? <img src={assetUrl(client.logo_url)} alt="" />
        : companyInitials(client.company_name)}
    </span>
  );

  const renderStatus = (client) => {
    const status = client.tenant_status || 'ACTIVE';
    return <StatusChip status={status} tone={status === 'ACTIVE' ? 'ok' : status === 'SUSPENDED' ? 'warn' : 'bad'} />;
  };

  const renderActions = (client) => (
    <div className="cl-actions">
      <button
        type="button"
        className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
        onClick={() => handleOpenEdit(client)}
        title="Edit Client Profile"
        aria-label={`Edit ${client.company_name}`}
      >
        <Edit size={15} />
      </button>
      <button
        type="button"
        className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm cl-danger"
        onClick={() => setDeletingClient(client)}
        title="Delete Client Tenant"
        aria-label={`Delete ${client.company_name}`}
      >
        <Trash2 size={15} />
      </button>
    </div>
  );

  return (
    <div className="ui-page cl-page">
      <PageHeader
        variant="banner"
        icon={Building2}
        crumbs={['Platform', 'Clients']}
        title="Client workspaces"
        subtitle="Every tenant on the platform: its workspace domain, industry and access status."
        actions={(
          <button type="button" className="ui-btn ui-btn--invert" onClick={() => navigate('/platform/clients/create')}>
            <UserPlus size={17} />
            Create client
          </button>
        )}
      />

      <div className="ui-card ui-card--tight cl-strip">
        <div className="ui-stats">
          <div className="ui-stat"><span>Total clients</span><b>{totalClients}</b></div>
          <div className="ui-stat"><span>Active on this page</span><b className="cl-ok">{activeCount}</b></div>
          <div className="ui-stat"><span>Suspended / disabled</span><b className={inactiveCount ? 'cl-warn' : ''}>{inactiveCount}</b></div>
          <div className="ui-stat"><span>Industries</span><b>{industryCount}</b></div>
        </div>
        {clients.length > 0 && (
          <div className="cl-meter" aria-label={`${activeCount} of ${clients.length} clients on this page active`}>
            <span style={{ width: `${(activeCount / clients.length) * 100}%` }} />
          </div>
        )}
      </div>

      {activeTab === 'all' && (
        <section className="ui-card ui-card--flush cl-directory">
          <div className="cl-toolbar">
            <div className="ui-search">
              <Search size={16} />
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search by name, code or domain…"
                aria-label="Search clients"
              />
            </div>
            <div className="cl-toolbar-right">
              <SegmentedTabs
                size="sm"
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: 'table', label: 'Table', icon: Rows3 },
                  { value: 'grid', label: 'Cards', icon: LayoutGrid },
                ]}
              />
              <button
                type="button"
                className="ui-btn ui-btn--secondary ui-btn--icon"
                onClick={() => fetchClients({ page: currentPage, limit: pageSize, search: clientSearch })}
                disabled={isLoadingClients}
                title="Refresh"
                aria-label="Refresh clients"
              >
                <RefreshCw size={15} className={isLoadingClients ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {isLoadingClients ? (
            <div className="ui-empty">
              <Loader2 size={28} className="animate-spin" color="var(--orange-soft)" />
              <span>Loading clients…</span>
            </div>
          ) : clients.length === 0 ? (
            <div className="ui-empty">
              <span className="ui-empty-icon"><Building2 size={22} /></span>
              <b>{clientSearch ? 'No matching clients found' : 'No clients created yet'}</b>
              <span>{clientSearch ? 'Try a different search query' : 'Get started by creating your first client tenant workspace.'}</span>
              {!clientSearch && (
                <button type="button" className="ui-btn ui-btn--primary" style={{ marginTop: 12 }} onClick={() => handleTabChange('create')}>
                  <PlusCircle size={16} />
                  Create client
                </button>
              )}
            </div>
          ) : view === 'grid' ? (
            <div className="cl-grid">
              {clients.map((client) => (
                <article key={client.tenant_id} className="cl-card">
                  <div className="cl-card-top">
                    {renderLogo(client, 'lg')}
                    {renderStatus(client)}
                  </div>
                  <div className="cl-card-name">
                    <b>{client.company_name}</b>
                    <span className="cl-code">{client.company_code || '—'}</span>
                  </div>
                  <a className="cl-domain" href={`//${client.domain || `${client.tenant_slug}.localhost`}`} target="_blank" rel="noreferrer">
                    <Globe size={13} />
                    {client.domain || `${client.tenant_slug}.localhost`}
                  </a>
                  <dl className="cl-card-facts">
                    <div><dt>Industry</dt><dd>{client.industry || 'general'}</dd></div>
                    <div><dt>Created</dt><dd>{client.created_at ? new Date(client.created_at).toLocaleDateString() : 'Recent'}</dd></div>
                  </dl>
                  <div className="cl-card-foot">
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => handleOpenEdit(client)}>
                      <Edit size={14} />
                      Edit profile
                    </button>
                    <button
                      type="button"
                      className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm cl-danger"
                      onClick={() => setDeletingClient(client)}
                      aria-label={`Delete ${client.company_name}`}
                      title="Delete Client Tenant"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table cl-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Code</th>
                    <th>Industry</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {clients.map((client) => (
                    <tr key={client.tenant_id}>
                      <td>
                        <div className="ui-cell-main">
                          {renderLogo(client)}
                          <span className="ui-cell-text">
                            <b>{client.company_name}</b>
                            <small className="cl-domain-text">{client.domain || `${client.tenant_slug}.localhost`}</small>
                          </span>
                        </div>
                      </td>
                      <td><span className="cl-code">{client.company_code || '—'}</span></td>
                      <td className="cl-cap">{client.industry || 'general'}</td>
                      <td>{renderStatus(client)}</td>
                      <td className="ui-muted">{client.created_at ? new Date(client.created_at).toLocaleDateString() : 'Recent'}</td>
                      <td>{renderActions(client)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!isLoadingClients && clients.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalPages={pagination?.totalPages || 1}
              totalItems={pagination?.total ?? clients.length}
              limit={pageSize}
              onPageChange={(page) => setCurrentPage(page)}
              onLimitChange={(newLimit) => {
                setPageSize(newLimit);
                setCurrentPage(1);
              }}
            />
          )}
        </section>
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
              background: 'var(--pa-surface-1, #ffffff)',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '750px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
              padding: '32px',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', margin: '0 0 4px' }}>
                  Edit Client Profile
                </h2>
                <p style={{ fontSize: '13.5px', color: 'var(--pa-text-3, #64748b)', margin: 0 }}>
                  Update company details and workspace configuration.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                style={{ background: 'var(--pa-fill-2, #f1f5f9)', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
              >
                <X size={18} color="#64748b" />
              </button>
            </div>

            {updateError && (
              <div style={{ background: 'var(--pa-bad-bg, #fef2f2)', color: 'var(--pa-bad, #991b1b)', padding: '12px 16px', borderRadius: '10px', fontSize: '14px', marginBottom: '18px', border: '1px solid var(--pa-bad-line, #fca5a5)' }}>
                {updateError}
              </div>
            )}

            <div style={{ marginBottom: '20px', padding: '14px 16px', border: '1px solid var(--pa-line-2, #e2e8f0)', borderRadius: '12px', background: 'var(--pa-fill-1, #f8fafc)' }}>
              <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '10px' }}>Company Logo</div>
              <LogoPicker
                logoUrl={editingClient.logo_url}
                companyName={editingClient.company_name}
                onPick={handleEditLogoPick}
                onRemove={handleEditLogoRemove}
                busy={isLogoBusy}
              />
            </div>

            <form onSubmit={handleSaveEdit}>
              {/* Section Header */}
              <div style={{ marginBottom: '16px', borderBottom: '1px solid var(--pa-line-2, #e2e8f0)', pb: '8px', paddingBottom: '8px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-2, #334155)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Company Information
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 20px', marginBottom: '20px' }}>
                {/* Company Name */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Company Name *</label>
                  <input
                    type="text"
                    value={editFormData.company_name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_name: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Company Code */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Company Code *</label>
                  <input
                    type="text"
                    value={editFormData.company_code || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_code: e.target.value.toUpperCase() })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Industry */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Industry</label>
                  <select
                    value={editFormData.industry || 'general'}
                    onChange={(e) => setEditFormData({ ...editFormData, industry: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px', background: 'var(--pa-surface-1, #fff)' }}
                  >
                    {INDUSTRY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Company Email */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Company Email *</label>
                  <input
                    type="email"
                    value={editFormData.company_email || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_email: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Company Phone */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Company Phone *</label>
                  <input
                    type="tel"
                    value={editFormData.company_phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company_phone: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Website */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Website</label>
                  <input
                    type="text"
                    value={editFormData.website || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, website: e.target.value })}
                    placeholder="https://example.com"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Country */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Country *</label>
                  <input
                    type="text"
                    value={editFormData.country || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, country: e.target.value })}
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* State */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>State</label>
                  <input
                    type="text"
                    value={editFormData.state || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, state: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* City */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>City</label>
                  <input
                    type="text"
                    value={editFormData.city || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, city: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Postal Code */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Postal Code</label>
                  <input
                    type="text"
                    value={editFormData.postal_code || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, postal_code: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Timezone */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Timezone *</label>
                  <select
                    value={editFormData.timezone || 'Asia/Kolkata'}
                    onChange={(e) => setEditFormData({ ...editFormData, timezone: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px', background: 'var(--pa-surface-1, #fff)' }}
                  >
                    {TIMEZONE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* Currency */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Currency *</label>
                  <select
                    value={editFormData.currency || 'INR'}
                    onChange={(e) => setEditFormData({ ...editFormData, currency: e.target.value })}
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px', background: 'var(--pa-surface-1, #fff)' }}
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Full Width Domain */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Workspace Domain *</label>
                <input
                  type="text"
                  value={editFormData.domain || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, domain: e.target.value })}
                  required
                  style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                />
                <div style={{ background: 'var(--pa-warn-bg, #fffbeb)', border: '1px solid var(--pa-warn-line, #fef3c7)', borderRadius: '8px', padding: '10px 14px', marginTop: '6px', fontSize: '12.5px', color: 'var(--pa-warn, #b45309)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={15} color="#d97706" style={{ flexShrink: 0 }} />
                  <span>Changing the workspace domain will change the URL used to access this client workspace.</span>
                </div>
              </div>

              {/* Full Width Registered Address */}
              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Registered Address</label>
                <textarea
                  value={editFormData.address || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, address: e.target.value })}
                  rows={3}
                  placeholder="Enter full street address"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px', fontFamily: 'inherit', resize: 'vertical' }}
                />
              </div>

              {/* Initial Client Admin Section Header */}
              <div style={{ marginBottom: '16px', borderBottom: '1px solid var(--pa-line-2, #e2e8f0)', paddingBottom: '8px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-2, #334155)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Initial Client Admin
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 20px', marginBottom: '24px' }}>
                {/* Admin First Name */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>First Name *</label>
                  <input
                    type="text"
                    value={editFormData.admin_first_name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_first_name: e.target.value })}
                    placeholder="e.g. John"
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Admin Last Name */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Last Name</label>
                  <input
                    type="text"
                    value={editFormData.admin_last_name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_last_name: e.target.value })}
                    placeholder="e.g. Doe"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Admin Login Email */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '4px' }}>Admin Login Email *</label>
                  <span style={{ display: 'block', fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>Will be used by the Client Admin to log in</span>
                  <input
                    type="email"
                    value={editFormData.admin_email || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_email: e.target.value })}
                    placeholder="e.g. admin@company.com"
                    required
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Admin Contact Phone */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '4px' }}>Admin Contact Phone</label>
                  <span style={{ display: 'block', fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>Direct phone number</span>
                  <input
                    type="tel"
                    value={editFormData.admin_phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_phone: e.target.value })}
                    placeholder="e.g. +919876543210"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>

                {/* Reset Password (Optional) */}
                <div style={{ gridColumn: 'span 2' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '4px' }}>Initial Password / Reset Password</label>
                  <span style={{ display: 'block', fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', marginBottom: '6px' }}>Leave blank to keep existing password, or enter at least 8 characters to reset</span>
                  <input
                    type="password"
                    value={editFormData.admin_password || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, admin_password: e.target.value })}
                    placeholder="e.g. Temp@12345 (leave blank to keep current)"
                    style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px' }}
                  />
                </div>
              </div>

              {/* Workspace Status Section Header */}
              <div style={{ marginBottom: '16px', borderBottom: '1px solid var(--pa-line-2, #e2e8f0)', paddingBottom: '8px' }}>
                <h3 style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-2, #334155)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Workspace Status
                </h3>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>Tenant Status</label>
                <select
                  value={editFormData.tenant_status || 'ACTIVE'}
                  onChange={(e) => setEditFormData({ ...editFormData, tenant_status: e.target.value })}
                  style={{ width: '100%', height: '42px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', fontSize: '14px', background: 'var(--pa-surface-1, #fff)', fontWeight: '600' }}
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
                  style={{ padding: '10px 20px', borderRadius: '8px', background: 'var(--pa-fill-2, #f1f5f9)', border: '1px solid var(--pa-line-3, #cbd5e1)', color: 'var(--pa-text-2, #475569)', fontWeight: '700', cursor: 'pointer' }}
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
              background: 'var(--pa-surface-1, #ffffff)',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '480px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
              padding: '28px',
              border: '1px solid var(--pa-bad-line, #fca5a5)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
              <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'var(--pa-bad-bg, #fef2f2)', color: 'var(--pa-bad, #dc2626)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', margin: '0 0 4px' }}>
                  Delete Client Tenant?
                </h3>
                <p style={{ fontSize: '13.5px', color: 'var(--pa-text-3, #64748b)', margin: 0 }}>
                  This action cannot be undone.
                </p>
              </div>
            </div>

            <p style={{ fontSize: '14.5px', color: 'var(--pa-text-2, #334155)', lineHeight: 1.5, marginBottom: '24px' }}>
              Are you sure you want to delete <strong>{deletingClient.company_name}</strong> (<code style={{ background: 'var(--pa-fill-2, #f1f5f9)', padding: '2px 6px', borderRadius: '4px' }}>{deletingClient.company_code}</code>)? This will permanently drop the dedicated PostgreSQL database and remove all domain configurations.
            </p>

            {deleteError && (
              <div style={{ background: 'var(--pa-bad-bg, #fef2f2)', color: 'var(--pa-bad, #991b1b)', padding: '10px 14px', borderRadius: '8px', fontSize: '13.5px', marginBottom: '18px', border: '1px solid var(--pa-bad-line, #fca5a5)' }}>
                {deleteError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setDeletingClient(null)}
                disabled={isDeleting}
                style={{ padding: '10px 18px', borderRadius: '8px', background: 'var(--pa-fill-2, #f1f5f9)', border: '1px solid var(--pa-line-3, #cbd5e1)', color: 'var(--pa-text-2, #475569)', fontWeight: '700', cursor: 'pointer' }}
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
