/**
 * frontend/src/pages/platform/modules/ModuleAssignmentTab.jsx
 *
 * Tenant Module Assignment Interface:
 * - Search & select client tenant (Company name, code, slug, email)
 * - Tenant details banner (Industry, Package/Plan, Subscription status)
 * - BASE, COMMON, INDUSTRY hierarchical capability toggle tree
 * - BASE/core module lock ("Required" — Lead Management cannot be disabled)
 * - Industry filtering (respects tenant industry)
 * - Parent-child dependency enforcement (disabling parent disables children)
 * - Entitlement sources (PACKAGE, CUSTOM, ADDON, OVERRIDE)
 * - Confirmation dialog on disabling features with impact notice
 * - Transactional save action with audit logging
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  Building,
  Shield,
  Layers,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Save,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Lock,
  PackageCheck,
  Briefcase,
  HelpCircle,
} from 'lucide-react';
import {
  getClients,
  getTenantModules,
  saveTenantModules,
} from '../../../services/moduleService';

export default function ModuleAssignmentTab({ initialTenantId }) {
  const [clients, setClients] = useState([]);
  const [selectedTenantId, setSelectedTenantId] = useState(initialTenantId || '');
  const [tenantSearch, setTenantSearch] = useState('');

  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingTenantData, setLoadingTenantData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Tenant assignment state
  const [tenantData, setTenantData] = useState(null);
  const [assignmentState, setAssignmentState] = useState({}); // { [code]: { enabled, source, configuration } }
  const [originalState, setOriginalState] = useState({});
  const [expandedNodes, setExpandedNodes] = useState({
    lead_management: true,
    field_sales: true,
  });

  // Confirmation dialog for disabling features
  const [disableConfirmItem, setDisableConfirmItem] = useState(null);

  // Load clients list on mount
  useEffect(() => {
    async function fetchClients() {
      try {
        setLoadingClients(true);
        const res = await getClients();
        const clientList = Array.isArray(res) ? res : res?.clients || [];
        setClients(clientList);

        if (!selectedTenantId && clientList.length > 0) {
          // Select first active client by default if none specified
          setSelectedTenantId(clientList[0].tenant_id);
        }
      } catch (err) {
        setError(err.response?.data?.error?.message || 'Failed to load clients');
      } finally {
        setLoadingClients(false);
      }
    }
    fetchClients();
  }, []);

  // Load tenant modules when selectedTenantId changes
  useEffect(() => {
    if (!selectedTenantId) {
      setTenantData(null);
      setAssignmentState({});
      setOriginalState({});
      return;
    }

    async function fetchTenantEntitlements() {
      try {
        setLoadingTenantData(true);
        setError('');
        setSuccessMessage('');

        const res = await getTenantModules(selectedTenantId);
        setTenantData(res);

        // Flatten all modules (roots and children) to populate assignmentState
        const stateMap = {};
        const collectState = (item) => {
          stateMap[item.code] = {
            enabled: Boolean(item.enabled),
            source: item.source || 'CUSTOM',
            required: Boolean(item.required),
            isCore: Boolean(item.isCore),
            configuration: item.configuration || {},
          };
          if (Array.isArray(item.children)) {
            item.children.forEach(collectState);
          }
        };

        (res.modules || []).forEach(collectState);

        setAssignmentState(stateMap);
        setOriginalState(JSON.parse(JSON.stringify(stateMap)));
      } catch (err) {
        setError(err.response?.data?.error?.message || 'Failed to load tenant entitlements');
      } finally {
        setLoadingTenantData(false);
      }
    }

    fetchTenantEntitlements();
  }, [selectedTenantId]);

  // Compute number of unsaved changes
  const unsavedChangesCount = Object.keys(assignmentState).reduce((count, code) => {
    const current = assignmentState[code];
    const orig = originalState[code];
    if (!orig) return count;
    if (current.enabled !== orig.enabled) return count + 1;
    return count;
  }, 0);

  const toggleExpand = (code) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  // Toggle handler with dependency enforcement
  const handleToggle = (module, targetEnabled) => {
    const isCore = module.isCore || module.required || module.code === 'lead_management';
    if (isCore && !targetEnabled) {
      alert(`Required core module '${module.name}' cannot be disabled for a tenant workspace.`);
      return;
    }

    // If disabling a module that has active children, request confirmation with impact notice
    if (!targetEnabled && module.children && module.children.length > 0) {
      setDisableConfirmItem(module);
      return;
    }

    applyToggleChange(module.code, targetEnabled, module);
  };

  const applyToggleChange = (code, enabled, module) => {
    setAssignmentState((prev) => {
      const next = { ...prev };

      // Case 1: SMS Provider Child (e.g. comm_sms_msg91 or comm_sms_bulksms)
      // Only ONE active SMS provider is allowed per client workspace at a time.
      if (code.startsWith('comm_sms_')) {
        if (enabled) {
          // Enable this provider and mutually exclude all other SMS providers
          Object.keys(next).forEach((k) => {
            if (k.startsWith('comm_sms_')) {
              next[k] = { ...next[k], enabled: k === code };
            }
          });
          // Ensure parent comm_sms is enabled
          if (next['comm_sms']) {
            next['comm_sms'] = { ...next['comm_sms'], enabled: true };
          }
          // Ensure grandparent communication is enabled
          if (next['communication']) {
            next['communication'] = { ...next['communication'], enabled: true };
          }
        } else {
          // Turn off this provider
          next[code] = { ...next[code], enabled: false };
          // If no other SMS provider remains enabled, turn off parent comm_sms
          const hasOtherSms = Object.keys(next).some((k) => k.startsWith('comm_sms_') && k !== code && next[k]?.enabled);
          if (!hasOtherSms && next['comm_sms']) {
            next['comm_sms'] = { ...next['comm_sms'], enabled: false };
          }
        }
        return next;
      }

      // Case 2: Parent comm_sms toggled
      if (code === 'comm_sms') {
        next[code] = { ...next[code], enabled };
        if (enabled) {
          // For SMS, at most ONE provider child can be active at a time!
          const existingActive = module?.children?.find((c) => next[c.code]?.enabled);
          const targetCode = existingActive ? existingActive.code : (module?.children?.[0]?.code || 'comm_sms_msg91');
          if (module?.children) {
            module.children.forEach((child) => {
              if (next[child.code]) {
                next[child.code] = {
                  ...next[child.code],
                  enabled: child.code === targetCode,
                };
              }
            });
          }
          if (next['communication']) {
            next['communication'] = { ...next['communication'], enabled: true };
          }
        } else {
          // Disabling comm_sms disables all SMS provider children
          if (module?.children) {
            module.children.forEach((child) => {
              if (next[child.code]) {
                next[child.code] = {
                  ...next[child.code],
                  enabled: false,
                };
              }
            });
          }
        }
        return next;
      }

      // Default toggle logic for all other modules
      next[code] = {
        ...next[code],
        enabled,
      };

      // Disabling a module disables every nested entitlement below it.
      if (!enabled && module?.children && module.children.length > 0) {
        const disableDescendants = (children) => children.forEach((child) => {
          if (next[child.code]) {
            next[child.code] = {
              ...next[child.code],
              enabled: false,
            };
          }
          disableDescendants(child.children || []);
        });
        disableDescendants(module.children);
      }

      // Rule: If parent module is enabled, enable its children by default if they were previously all off
      if (enabled && module?.children && module.children.length > 0) {
        const anyChildOn = module.children.some((c) => next[c.code]?.enabled);
        if (!anyChildOn) {
          module.children.forEach((child) => {
            if (next[child.code]) {
              // For comm_sms, enable only ONE provider child
              if (child.code === 'comm_sms') {
                next[child.code] = { ...next[child.code], enabled: true };
                const smsChildren = child.children || [];
                const defaultSmsCode = smsChildren[0]?.code || 'comm_sms_msg91';
                smsChildren.forEach((sc) => {
                  if (next[sc.code]) {
                    next[sc.code] = { ...next[sc.code], enabled: sc.code === defaultSmsCode };
                  }
                });
              } else {
                next[child.code] = {
                  ...next[child.code],
                  enabled: true,
                };
              }
            }
          });
        }
      }

      return next;
    });
  };

  const handleApplyPlanDefaults = () => {
    if (!tenant?.plan?.moduleAccess || !Array.isArray(tenant.plan.moduleAccess)) {
      alert('No default module bundle defined for this plan.');
      return;
    }

    const planAccess = new Set(tenant.plan.moduleAccess);
    planAccess.add('lead_management');

    setAssignmentState((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((code) => {
        const item = next[code];
        if (item.isCore || item.required || code === 'lead_management') {
          next[code] = { ...item, enabled: true, source: 'PACKAGE' };
        } else {
          const inPlan = planAccess.has(code);
          next[code] = {
            ...item,
            enabled: inPlan,
            source: inPlan ? 'PACKAGE' : 'CUSTOM',
          };
        }
      });
      return next;
    });
  };

  const handleConfirmDisable = () => {
    if (!disableConfirmItem) return;
    applyToggleChange(disableConfirmItem.code, false, disableConfirmItem);
    setDisableConfirmItem(null);
  };


  // Save changes to backend
  const handleSave = async () => {
    if (!selectedTenantId || unsavedChangesCount === 0) return;

    try {
      setSaving(true);
      setError('');
      setSuccessMessage('');

      const modulesPayload = Object.keys(assignmentState).map((code) => ({
        code,
        enabled: assignmentState[code].enabled,
        source: assignmentState[code].source || 'CUSTOM',
        configuration: assignmentState[code].configuration || {},
      }));

      await saveTenantModules(selectedTenantId, modulesPayload);
      setSuccessMessage('Tenant capabilities successfully updated!');
      setOriginalState(JSON.parse(JSON.stringify(assignmentState)));

      // Reload fresh state
      const res = await getTenantModules(selectedTenantId);
      setTenantData(res);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save module assignments');
    } finally {
      setSaving(false);
    }
  };

  // Reset unsaved changes
  const handleReset = () => {
    setAssignmentState(JSON.parse(JSON.stringify(originalState)));
    setError('');
  };

  // Filter clients by search
  const filteredClients = clients.filter((c) => {
    const term = tenantSearch.toLowerCase();
    return (
      (c.tenant_name && c.tenant_name.toLowerCase().includes(term)) ||
      (c.company_code && c.company_code.toLowerCase().includes(term)) ||
      (c.tenant_slug && c.tenant_slug.toLowerCase().includes(term)) ||
      (c.company_email && c.company_email.toLowerCase().includes(term))
    );
  });

  const tenant = tenantData?.tenant;
  const categories = tenantData?.categories || { BASE: [], COMMON: [], INDUSTRY: [] };

  return (
    <div>
      {/* Top Description */}
      <div style={{ marginBottom: '20px' }}>
        <p style={{ margin: 0, color: '#475569', fontSize: '14.5px' }}>
          Assign existing platform capabilities to individual client tenants. Base modules are mandatory and
          locked, while common and industry capabilities can be tailored to the client's commercial tier and requirements.
        </p>
      </div>

      {/* Client Selector Card */}
      <div className="client-selector-card">
        <div className="client-selector-header">
          <h3>Select Client / Tenant Workspace</h3>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <div className="search-input-wrap" style={{ minWidth: '280px' }}>
              <Search size={16} />
              <input
                type="text"
                className="search-input"
                placeholder="Search by company, code, or email..."
                value={tenantSearch}
                onChange={(e) => setTenantSearch(e.target.value)}
              />
            </div>

            <select
              className="filter-select"
              value={selectedTenantId}
              disabled={loadingClients}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              style={{ minWidth: '220px' }}
            >
              {filteredClients.map((client) => (
                <option key={client.tenant_id} value={client.tenant_id}>
                  {client.tenant_name || client.company_name} ({client.company_code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Selected Tenant Summary Banner */}
        {tenant && (
          <div className="client-info-banner">
            <div className="client-banner-left">
              <div className="client-banner-name">
                <Building size={20} />
                <span>{tenant.name}</span>
                <code className="module-code">{tenant.companyCode}</code>
              </div>
              <div className="client-banner-meta">
                <span>Industry: <strong style={{ textTransform: 'capitalize' }}>{tenant.industry || 'General'}</strong></span>
                <span>
                  Plan: <strong>{tenant.plan?.name || 'Custom Package'}</strong>
                  {tenant.plan?.moduleAccess && Array.isArray(tenant.plan.moduleAccess) && tenant.plan.moduleAccess.length > 0 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: '11px', padding: '2px 8px', marginLeft: '8px', cursor: 'pointer' }}
                      onClick={handleApplyPlanDefaults}
                      title="Reset capabilities to standard package bundle"
                    >
                      <PackageCheck size={12} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
                      Apply Plan Defaults
                    </button>
                  )}
                </span>
                <span>Workspace Slug: <code>{tenant.slug}</code></span>
                <span>Status: <span className="status-badge active" style={{ fontSize: '11px', padding: '2px 8px' }}>{tenant.status}</span></span>
              </div>
            </div>

            <div className="client-banner-chips">
              <div className="client-stat-chip">
                <span>{categories.BASE.length}</span>
                Base Modules
              </div>
              <div className="client-stat-chip">
                <span>{categories.COMMON.length}</span>
                Common Modules
              </div>
              <div className="client-stat-chip">
                <span>{categories.INDUSTRY.length}</span>
                Industry Modules
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Notifications */}
      {error && (
        <div className="alert-box error">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="alert-box success">
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Disabling confirmation modal */}
      {disableConfirmItem && (
        <div className="modal-overlay" onClick={() => setDisableConfirmItem(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '18px', color: '#b91c1c', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={20} /> Disable Capability
              </h2>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: '14px', lineHeight: '1.5' }}>
                Disable <strong>{disableConfirmItem.name}</strong> for <strong>{tenant?.name}</strong>?
              </p>
              <p style={{ margin: '8px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                This will automatically make all its child sub-features unavailable for this tenant.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDisableConfirmItem(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-action deactivate"
                onClick={handleConfirmDisable}
              >
                Confirm Disable
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loading state */}
      {loadingTenantData ? (
        <div className="state-container">
          <div className="spinner" />
          <p>Loading tenant capability entitlements...</p>
        </div>
      ) : !tenant ? (
        <div className="state-container">
          <Building2 size={40} style={{ opacity: 0.4, marginBottom: '12px' }} />
          <h3>No Tenant Selected</h3>
          <p>Please select a client workspace above to manage capabilities.</p>
        </div>
      ) : (
        /* Hierarchical Category Tree */
        <div style={{ marginBottom: '60px' }}>
          {/* BASE CATEGORY */}
          <div className="category-group">
            <div className="category-group-header">
              <div className="category-group-title">
                <h2>BASE</h2>
                <span className="category-badge base">Mandatory Core CRM</span>
              </div>
              <span style={{ fontSize: '12.5px', color: '#64748b' }}>
                Mandatory for every active tenant
              </span>
            </div>
            <div className="modules-table-card">
              {categories.BASE.map((mod) => renderAssignmentRow(mod))}
            </div>
          </div>

          {/* COMMON CATEGORY */}
          <div className="category-group">
            <div className="category-group-header">
              <div className="category-group-title">
                <h2>COMMON</h2>
                <span className="category-badge common">Reusable Cross-Industry</span>
              </div>
              <span style={{ fontSize: '12.5px', color: '#64748b' }}>
                Available for selective activation
              </span>
            </div>
            <div className="modules-table-card">
              {categories.COMMON.map((mod) => renderAssignmentRow(mod))}
            </div>
          </div>

          {/* INDUSTRY CATEGORY */}
          <div className="category-group">
            <div className="category-group-header">
              <div className="category-group-title">
                <h2>INDUSTRY — {tenant.industry ? tenant.industry.toUpperCase() : 'GENERAL'}</h2>
                <span className="category-badge industry">Tailored Capabilities</span>
              </div>
              <span style={{ fontSize: '12.5px', color: '#64748b' }}>
                Matched to tenant's industry sector
              </span>
            </div>
            <div className="modules-table-card">
              {categories.INDUSTRY.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', fontSize: '13.5px' }}>
                  No industry-specific modules configured for this sector.
                </div>
              ) : (
                categories.INDUSTRY.map((mod) => renderAssignmentRow(mod))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Action Bar when there are unsaved changes */}
      {unsavedChangesCount > 0 && (
        <div className="sticky-save-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ background: '#f59e0b', color: '#0f172a', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', fontSize: '12px' }}>
              {unsavedChangesCount} Unsaved Change{unsavedChangesCount > 1 ? 's' : ''}
            </span>
            <span style={{ fontSize: '14px', color: '#cbd5e1' }}>
              Modifications will apply to <strong>{tenant?.name}</strong> upon saving.
            </span>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleReset}
              disabled={saving}
            >
              <RotateCcw size={14} style={{ verticalAlign: '-2px', marginRight: '6px' }} />
              Discard
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleSave}
              disabled={saving}
            >
              <Save size={14} style={{ verticalAlign: '-2px', marginRight: '6px' }} />
              {saving ? 'Saving Changes...' : 'Save Entitlements'}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  function renderAssignmentRow(mod, parentEnabled = true) {
    const isCore = mod.isCore || mod.required || mod.code === 'lead_management';
    const state = assignmentState[mod.code] || { enabled: false, source: 'CUSTOM' };
    const isEnabled = parentEnabled && (isCore ? true : state.enabled);
    const hasChildren = mod.children && mod.children.length > 0;
    const isExpanded = expandedNodes[mod.code] ?? false;

    return (
      <React.Fragment key={mod.id}>
        <div className={`assignment-item ${!isEnabled ? 'disabled-parent' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: 1 }}>
            {hasChildren ? (
              <button
                type="button"
                className="module-chevron-btn"
                onClick={() => toggleExpand(mod.code)}
                aria-label="Expand child features"
              >
                {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
              </button>
            ) : (
              <div style={{ width: '26px' }} />
            )}

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '15px', color: '#0f172a' }}>{mod.name}</strong>
                <code className="module-code">{mod.code}</code>
                {mod.code.startsWith('comm_sms_') && (
                  <span style={{ fontSize: '11px', color: '#0369a1', background: '#e0f2fe', padding: '1px 7px', borderRadius: '4px', fontWeight: 600 }}>
                    1 Active Provider
                  </span>
                )}

                {isCore ? (
                  <span className="badge-required">
                    <Lock size={11} /> Required Core Module
                  </span>
                ) : (
                  <span className={`badge-source ${state.source || 'CUSTOM'}`}>
                    {state.source || 'CUSTOM'}
                  </span>
                )}
              </div>
              <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b', maxWidth: '620px' }}>
                {mod.description}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexShrink: 0 }}>
            {isCore ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#059669', fontSize: '13px', fontWeight: 600 }}>
                <PackageCheck size={16} /> Always Enabled
              </div>
            ) : (
              <label className="switch" title={isEnabled ? 'Enabled for tenant' : 'Disabled for tenant'}>
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => handleToggle(mod, e.target.checked)}
                />
                <span className="slider" />
              </label>
            )}
          </div>
        </div>

        {/* Collapsible Child Features */}
        {hasChildren && isExpanded && (
          <div className="module-children-container">
            {mod.children.map((child) => renderAssignmentRow(child, isEnabled))}
          </div>
        )}
      </React.Fragment>
    );
  }
}
