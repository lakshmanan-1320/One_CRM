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

  return (
    <div className="space-y-6">
      {/* Header and Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Layers className="w-6 h-6 text-indigo-600" />
            Lead Integrations Matrix
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Super Admin control: configure client-wide master switches and per-provider overrides across all workspaces.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedTenants.size > 0 && (
            <button
              onClick={() => setBulkModalOpen(true)}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm flex items-center gap-1.5"
            >
              <Users className="w-4 h-4" />
              Bulk Action ({selectedTenants.size})
            </button>
          )}
          <button
            onClick={loadData}
            className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-700"
            title="Refresh matrix"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex items-center justify-between gap-4 bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by client name, slug, code..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-2 text-sm">
          <Filter className="w-4 h-4 text-gray-400" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          >
            <option value="all">All Clients</option>
            <option value="enabled">Master Switch ON</option>
            <option value="disabled">Master Switch OFF</option>
          </select>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-500 dark:text-gray-400">
            <thead className="bg-gray-50 dark:bg-gray-850 text-xs uppercase text-gray-700 dark:text-gray-300 border-b border-gray-200 dark:border-gray-700">
              <tr>
                <th className="p-4 w-4">
                  <input
                    type="checkbox"
                    checked={filteredTenants.length > 0 && selectedTenants.size === filteredTenants.length}
                    onChange={handleSelectAll}
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300"
                  />
                </th>
                <th className="px-6 py-4 font-semibold">Client Workspace</th>
                <th className="px-6 py-4 font-semibold text-center">Master Switch</th>
                {(matrixData.providers || []).map((prov) => (
                  <th key={prov.provider_code} className="px-4 py-4 font-semibold text-center whitespace-nowrap">
                    {prov.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={(matrixData.providers?.length || 0) + 3} className="text-center py-12">
                    Loading clients matrix...
                  </td>
                </tr>
              ) : filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={(matrixData.providers?.length || 0) + 3} className="text-center py-12 text-gray-400">
                    No clients found matching filter.
                  </td>
                </tr>
              ) : (
                filteredTenants.map((tenant) => (
                  <tr key={tenant.tenant_id} className="hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors">
                    <td className="p-4 w-4">
                      <input
                        type="checkbox"
                        checked={selectedTenants.has(tenant.tenant_id)}
                        onChange={() => handleToggleTenantSelect(tenant.tenant_id)}
                        className="w-4 h-4 text-indigo-600 rounded border-gray-300"
                      />
                    </td>
                    <td className="px-6 py-4 font-medium text-gray-900 dark:text-white">
                      <div>{tenant.tenant_name || tenant.tenant_slug}</div>
                      <div className="text-xs text-gray-400">
                        {tenant.tenant_slug} ({tenant.company_code || 'No Code'})
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <button
                        onClick={() => handleToggleMasterSwitch(tenant.tenant_id, tenant.master_switch_enabled)}
                        className={`px-3 py-1 text-xs font-semibold rounded-full border transition-colors ${
                          tenant.master_switch_enabled
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300'
                        }`}
                      >
                        {tenant.master_switch_enabled ? 'ON' : 'OFF'}
                      </button>
                    </td>

                    {/* Per Provider Cells */}
                    {(tenant.providers || []).map((prov) => {
                      const isAvailable = prov.available;
                      const reasonDesc = getReasonLabel(prov.reason);
                      return (
                        <td key={prov.provider_code} className="px-4 py-4 text-center">
                          <div className="inline-flex items-center gap-1 group relative cursor-help">
                            {isAvailable ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Available
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300">
                                <XCircle className="w-3.5 h-3.5 text-red-500" />
                                {prov.reason === 'MASTER_SWITCH_OFF' ? 'Switch Off' : 'Unavailable'}
                              </span>
                            )}

                            {/* Tooltip */}
                            <div className="hidden group-hover:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-2 bg-gray-900 text-white text-xs rounded shadow-lg z-50 text-center pointer-events-none">
                              <p className="font-semibold text-[11px] mb-0.5">{prov.name}</p>
                              <p className="text-gray-300 text-[10px]">{reasonDesc}</p>
                              <div className="text-[9px] text-gray-400 mt-1 border-t border-gray-700 pt-0.5">
                                State: {prov.override_state || 'inherit'}
                              </div>
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Action Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-md w-full p-6 border border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
              Bulk Update Provider State
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              Apply a new override state to <strong>{selectedTenants.size}</strong> selected client workspaces.
            </p>

            <form onSubmit={handleBulkSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Target Provider
                </label>
                <select
                  value={bulkProviderCode}
                  onChange={(e) => setBulkProviderCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  {(matrixData.providers || []).map((p) => (
                    <option key={p.provider_code} value={p.provider_code}>
                      {p.name} ({p.provider_code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Override State
                </label>
                <select
                  value={bulkState}
                  onChange={(e) => setBulkState(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  <option value="inherit">Inherit (Use platform default)</option>
                  <option value="enabled">Enabled (Force enable for clients)</option>
                  <option value="disabled">Disabled (Force disable for clients)</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  disabled={bulkSubmitting}
                  className="px-4 py-2 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkSubmitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50"
                >
                  {bulkSubmitting ? 'Applying...' : `Apply to ${selectedTenants.size} Clients`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
