import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Layers, CheckCircle2, XCircle, AlertTriangle, Shield, Filter, RefreshCw,
  Search, Sliders, Settings2, Info, Users
} from 'lucide-react';
import { toast } from 'react-toastify';
import {
  getTenantIntegrationsMatrix,
  updateTenantMasterSwitch,
  bulkOverrideTenantProviders,
  getIntegrationsPolicy,
  updateIntegrationsPolicy
} from '../../../services/moduleService';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import Modal from '../../../components/ui/Modal';
import './integrations-matrix.css';

export default function IntegrationsMatrixTab() {
  const [matrixData, setMatrixData] = useState({ tenants: [], providers: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, enabled, disabled

  // Bulk Action State
  const [selectedTenants, setSelectedTenants] = useState(new Set());
  const [bulkProviderCode, setBulkProviderCode] = useState('');
  const [bulkState, setBulkState] = useState('inherit'); // inherit, enabled, disabled
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // Platform Policy State
  const [policy, setPolicy] = useState({ enabled_by_default: false, allow_client_self_service: false });
  const [savingPolicy, setSavingPolicy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [matRes, polRes] = await Promise.all([
        getTenantIntegrationsMatrix({ status: statusFilter === 'all' ? undefined : statusFilter }),
        getIntegrationsPolicy().catch(() => ({ enabled_by_default: false, allow_client_self_service: false }))
      ]);
      setMatrixData(matRes || { tenants: [], providers: [] });
      setPolicy(polRes || { enabled_by_default: false, allow_client_self_service: false });
      if (matRes?.providers?.length > 0 && !bulkProviderCode) {
        setBulkProviderCode(matRes.providers[0].provider_code);
      }
    } catch (err) {
      toast.error('Failed to load integrations matrix');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleMasterSwitch = async (tenantId, currentEnabled) => {
    try {
      await updateTenantMasterSwitch(tenantId, !currentEnabled);
      toast.success(`Client integration master switch turned ${!currentEnabled ? 'ON' : 'OFF'}`);
      loadData();
    } catch (err) {
      toast.error('Failed to update client master switch');
    }
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedTenants(new Set(filteredTenants.map((t) => t.tenant_id)));
    } else {
      setSelectedTenants(new Set());
    }
  };

  const handleToggleTenantSelect = (tenantId) => {
    const next = new Set(selectedTenants);
    if (next.has(tenantId)) next.delete(tenantId);
    else next.add(tenantId);
    setSelectedTenants(next);
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    if (selectedTenants.size === 0) {
      toast.error('No clients selected');
      return;
    }
    setBulkSubmitting(true);
    try {
      await bulkOverrideTenantProviders({
        tenantIds: Array.from(selectedTenants),
        providerCode: bulkProviderCode,
        overrideState: bulkState
      });
      toast.success(`Updated ${selectedTenants.size} clients for provider ${bulkProviderCode}`);
      setBulkModalOpen(false);
      setSelectedTenants(new Set());
      loadData();
    } catch (err) {
      toast.error('Bulk override failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await updateIntegrationsPolicy(policy);
      toast.success('Platform integration policy saved');
    } catch (err) {
      toast.error('Failed to save policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const filteredTenants = useMemo(() => {
    return (matrixData.tenants || []).filter((t) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        t.tenant_name?.toLowerCase().includes(q) ||
        t.tenant_slug?.toLowerCase().includes(q) ||
        t.company_code?.toLowerCase().includes(q)
      );
    });
  }, [matrixData.tenants, search]);

  const getReasonLabel = (reason) => {
    switch (reason) {
      case 'AVAILABLE': return 'Available to client';
      case 'MASTER_SWITCH_OFF': return 'Client Integrations Master Switch is OFF';
      case 'ADAPTER_NOT_BUILT': return 'Adapter code is not built or deployed';
      case 'TENANT_SCHEMA_NOT_UPGRADED': return 'Tenant DB schema upgrade required (run migrations)';
      case 'DISABLED_FOR_CLIENT': return 'Explicitly disabled for this client';
      case 'PLATFORM_CREDENTIALS_MISSING': return 'Platform API credentials not configured in environment';
      case 'DISABLED_PLATFORM_WIDE': return 'Disabled globally by Super Admin default policy';
      default: return reason || 'Disabled';
    }
  };

  const providers = matrixData.providers || [];
  const allTenants = matrixData.tenants || [];
  const switchOn = allTenants.filter((t) => t.master_switch_enabled).length;
  const cellTotal = allTenants.reduce((n, t) => n + (t.providers || []).length, 0);
  const cellOn = allTenants.reduce((n, t) => n + (t.providers || []).filter((p) => p.available).length, 0);
  const providerReach = (code) => allTenants.filter((t) => (t.providers || []).some((p) => p.provider_code === code && p.available)).length;

  return (
    <div className="im-root">
      <section className="im-summary">
        <div className="im-summary-lead">
          <span className="im-summary-icon"><Layers size={20} /></span>
          <div>
            <h2>Lead integrations matrix</h2>
            <p>Super Admin control: configure client-wide master switches and per-provider overrides across all workspaces.</p>
          </div>
        </div>
        <dl className="im-stats">
          <div><dt>Clients</dt><dd>{allTenants.length}</dd></div>
          <div><dt>Master switch on</dt><dd className="is-ok">{switchOn}</dd></div>
          <div><dt>Providers</dt><dd>{providers.length}</dd></div>
          <div>
            <dt>Coverage</dt>
            <dd>{cellTotal ? Math.round((cellOn / cellTotal) * 100) : 0}%</dd>
          </div>
        </dl>
      </section>

      <div className="im-toolbar">
        <div className="ui-search im-search">
          <Search size={15} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by client name, slug, code..."
            aria-label="Search clients"
          />
        </div>
        <SegmentedTabs
          size="sm"
          label="Master switch filter"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'All clients' },
            { value: 'enabled', label: 'Switch on' },
            { value: 'disabled', label: 'Switch off' },
          ]}
        />
        <div className="im-toolbar-end">
          {selectedTenants.size > 0 && (
            <button type="button" onClick={() => setBulkModalOpen(true)} className="ui-btn ui-btn--primary ui-btn--sm">
              <Users size={14} /> Bulk action ({selectedTenants.size})
            </button>
          )}
          <button type="button" onClick={loadData} className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" title="Refresh matrix" aria-label="Refresh matrix">
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      <section className="ui-card ui-card--flush im-card">
        <div className="im-scroll">
          <table className="im-table">
            <thead>
              <tr>
                <th className="im-sticky im-check">
                  <input
                    type="checkbox"
                    checked={filteredTenants.length > 0 && selectedTenants.size === filteredTenants.length}
                    onChange={handleSelectAll}
                    aria-label="Select all clients"
                  />
                </th>
                <th className="im-sticky im-client">Client workspace</th>
                <th className="im-center">Master switch</th>
                {providers.map((prov) => (
                  <th key={prov.provider_code} className="im-center im-prov-head">
                    <b>{prov.name}</b>
                    <small>{providerReach(prov.provider_code)}/{allTenants.length} clients</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={providers.length + 3} className="im-state">Loading clients matrix...</td>
                </tr>
              ) : filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={providers.length + 3} className="im-state">No clients found matching filter.</td>
                </tr>
              ) : (
                filteredTenants.map((tenant) => (
                  <tr key={tenant.tenant_id} className={selectedTenants.has(tenant.tenant_id) ? 'is-selected' : ''}>
                    <td className="im-sticky im-check">
                      <input
                        type="checkbox"
                        checked={selectedTenants.has(tenant.tenant_id)}
                        onChange={() => handleToggleTenantSelect(tenant.tenant_id)}
                        aria-label={`Select ${tenant.tenant_name || tenant.tenant_slug}`}
                      />
                    </td>
                    <td className="im-sticky im-client">
                      <b>{tenant.tenant_name || tenant.tenant_slug}</b>
                      <small>{tenant.tenant_slug} ({tenant.company_code || 'No Code'})</small>
                    </td>
                    <td className="im-center">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(tenant.master_switch_enabled)}
                        aria-label={`Master switch for ${tenant.tenant_name || tenant.tenant_slug}`}
                        onClick={() => handleToggleMasterSwitch(tenant.tenant_id, tenant.master_switch_enabled)}
                        className={`ml-switch ${tenant.master_switch_enabled ? 'is-on' : ''}`}
                      >
                        <i />
                      </button>
                    </td>

                    {(tenant.providers || []).map((prov) => {
                      const isAvailable = prov.available;
                      const reasonDesc = getReasonLabel(prov.reason);
                      const off = prov.reason === 'MASTER_SWITCH_OFF';
                      return (
                        <td key={prov.provider_code} className="im-center">
                          <span
                            className={`im-cell ${isAvailable ? 'is-on' : off ? 'is-switch' : 'is-off'}`}
                            title={`${prov.name}: ${reasonDesc} · State: ${prov.override_state || 'inherit'}`}
                          >
                            {isAvailable ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                            {isAvailable ? 'Available' : off ? 'Switch off' : 'Unavailable'}
                            {prov.override_state && prov.override_state !== 'inherit' && <i className="im-override" aria-label="Override" />}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <footer className="im-legend">
          <span><i className="im-cell is-on" /> Available to client</span>
          <span><i className="im-cell is-switch" /> Master switch off</span>
          <span><i className="im-cell is-off" /> Unavailable (hover for reason)</span>
          <span><i className="im-override" /> Client override</span>
        </footer>
      </section>

      <Modal
        open={bulkModalOpen}
        onClose={() => !bulkSubmitting && setBulkModalOpen(false)}
        title="Bulk update provider state"
        subtitle={`Apply a new override state to ${selectedTenants.size} selected client workspaces.`}
        footer={(
          <>
            <button type="button" onClick={() => setBulkModalOpen(false)} disabled={bulkSubmitting} className="ui-btn ui-btn--secondary">Cancel</button>
            <button type="submit" form="im-bulk-form" disabled={bulkSubmitting} className="ui-btn ui-btn--primary">
              {bulkSubmitting ? 'Applying...' : `Apply to ${selectedTenants.size} clients`}
            </button>
          </>
        )}
      >
        <form id="im-bulk-form" onSubmit={handleBulkSubmit} className="im-bulk">
          <label className="ui-field">
            <span>Target provider</span>
            <select className="ui-select" value={bulkProviderCode} onChange={(e) => setBulkProviderCode(e.target.value)}>
              {providers.map((p) => (
                <option key={p.provider_code} value={p.provider_code}>
                  {p.name} ({p.provider_code})
                </option>
              ))}
            </select>
          </label>
          <fieldset className="im-states">
            <legend>Override state</legend>
            {[
              ['inherit', 'Inherit', 'Use platform default'],
              ['enabled', 'Enabled', 'Force enable for clients'],
              ['disabled', 'Disabled', 'Force disable for clients'],
            ].map(([value, label, hint]) => (
              <label key={value} className={`im-state-opt ${bulkState === value ? 'is-on' : ''}`}>
                <input type="radio" name="im-bulk-state" value={value} checked={bulkState === value} onChange={() => setBulkState(value)} />
                <b>{label}</b>
                <small>{hint}</small>
              </label>
            ))}
          </fieldset>
        </form>
      </Modal>
    </div>
  );
}
