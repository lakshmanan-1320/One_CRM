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
 * - Platform Lead Provider Governance & Tenant Ingestion Health View
 * - Default Lead Form Template Editor (Add/Edit, Select Options, Reordering)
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
  Sliders,
  Edit,
  X,
  Plus,
  Trash2,
  Briefcase,
  HelpCircle,
  ArrowUp,
  ArrowDown,
  Activity,
  Check,
} from 'lucide-react';
import {
  getClients,
  getTenantModules,
  saveTenantModules,
  getTenantLeadFormPermission,
  updateTenantLeadFormPermission,
  getLeadFormTemplate,
  updateLeadFormTemplate,
  getPlatformLeadProviders,
  updateGlobalLeadProvider,
  getTenantLeadProviderOverrides,
  updateTenantLeadProviderOverride,
  getTenantLeadIntegrationHealth,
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
    user_management: true,
    workspace_settings: true,
    tenant_ticket_management: true,
  });

  // Confirmation dialog for disabling features
  const [disableConfirmItem, setDisableConfirmItem] = useState(null);

  // Platform Lead Providers & Governance state
  const [leadProviders, setLeadProviders] = useState([]);
  const [providerOverrides, setProviderOverrides] = useState({});
  const [tenantIntegrationHealth, setTenantIntegrationHealth] = useState(null);
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [updatingProvider, setUpdatingProvider] = useState(false);

  // Lead Form Customization Permission & Template state
  const [canCustomizeLeadForm, setCanCustomizeLeadForm] = useState(true);
  const [updatingFormPermission, setUpdatingFormPermission] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateFields, setTemplateFields] = useState([]);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [editingTemplateIndex, setEditingTemplateIndex] = useState(null);

  const [newTemplateField, setNewTemplateField] = useState({
    label: '',
    field_key: '',
    field_type: 'text',
    required: false,
    placeholder: '',
    help_text: '',
    options: [],
  });
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [newOptionValue, setNewOptionValue] = useState('');

  useEffect(() => {
    async function loadLeadProviders() {
      try {
        const provs = await getPlatformLeadProviders();
        setLeadProviders(Array.isArray(provs) ? provs : []);
      } catch (e) {
        console.warn('Failed to load platform lead providers:', e.message);
      }
    }
    loadLeadProviders();
  }, []);

  useEffect(() => {
    if (!selectedTenantId) {
      setProviderOverrides({});
      setTenantIntegrationHealth(null);
      return;
    }
    async function loadTenantProviderData() {
      try {
        const [overrides, health] = await Promise.all([
          getTenantLeadProviderOverrides(selectedTenantId).catch(() => []),
          getTenantLeadIntegrationHealth(selectedTenantId).catch(() => null),
        ]);
        const map = {};
        (overrides || []).forEach(o => { map[o.provider_code] = o.enabled; });
        setProviderOverrides(map);
        setTenantIntegrationHealth(health?.health || null);
      } catch (e) {
        console.warn('Failed to load tenant provider data:', e.message);
      }
    }
    loadTenantProviderData();
  }, [selectedTenantId]);

  const handleToggleGlobalProvider = async (providerCode, currentStatus) => {
    try {
      setUpdatingProvider(true);
      const nextStatus = !currentStatus;
      await updateGlobalLeadProvider(providerCode, nextStatus);
      setLeadProviders(prev => prev.map(p => p.provider_code === providerCode ? { ...p, default_enabled: nextStatus } : p));
      setSuccessMessage(`Global provider '${providerCode}' is now ${nextStatus ? 'Active' : 'Disabled'}`);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update global provider status');
    } finally {
      setUpdatingProvider(false);
    }
  };

  const handleToggleTenantOverride = async (providerCode, currentEffective) => {
    if (!selectedTenantId) return;
    try {
      setUpdatingProvider(true);
      const nextEnabled = !currentEffective;
      await updateTenantLeadProviderOverride(selectedTenantId, providerCode, nextEnabled);
      setProviderOverrides(prev => ({
        ...prev,
        [providerCode]: nextEnabled
      }));
      setSuccessMessage(`Tenant override for '${providerCode}' set to: ${nextEnabled ? 'Enabled' : 'Disabled'}`);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update tenant provider override');
    } finally {
      setUpdatingProvider(false);
    }
  };

  // Fetch all clients on mount
  useEffect(() => {
    async function loadClients() {
      try {
        setLoadingClients(true);
        const data = await getClients();
        setClients(data);
        if (!selectedTenantId && data.length > 0) {
          setSelectedTenantId(data[0].tenant_id);
        }
      } catch (err) {
        setError('Failed to load tenant clients');
      } finally {
        setLoadingClients(false);
      }
    }
    loadClients();
  }, []);

  // Fetch tenant modules and lead form settings whenever selected tenant changes
  useEffect(() => {
    if (!selectedTenantId) return;

    async function loadTenantData() {
      try {
        setLoadingTenantData(true);
        setError('');
        setSuccessMessage('');

        const [res, formPermRes] = await Promise.all([
          getTenantModules(selectedTenantId),
          getTenantLeadFormPermission(selectedTenantId).catch(() => ({ can_customize_lead_form: true })),
        ]);

        setTenantData(res);
        setCanCustomizeLeadForm(Boolean(formPermRes.can_customize_lead_form));

        // Flatten current state from nested categories for fast manipulation
        const stateMap = {};
        const extractState = (modules) => {
          modules.forEach((mod) => {
            stateMap[mod.code] = {
              enabled: mod.enabled,
              source: mod.source || 'CUSTOM',
              configuration: mod.configuration || {},
              isCore: mod.isCore,
              required: mod.required,
            };
            if (mod.children && mod.children.length > 0) {
              extractState(mod.children);
            }
          });
        };

        if (res.categories) {
          Object.values(res.categories).forEach((catModules) => extractState(catModules));
        }

        setAssignmentState(stateMap);
        setOriginalState(JSON.parse(JSON.stringify(stateMap)));
      } catch (err) {
        setError(err.response?.data?.error?.message || 'Failed to load tenant modules');
      } finally {
        setLoadingTenantData(false);
      }
    }

    loadTenantData();
  }, [selectedTenantId]);

  const handleToggleFormCustomization = async () => {
    if (!selectedTenantId) return;
    try {
      setUpdatingFormPermission(true);
      const nextVal = !canCustomizeLeadForm;
      await updateTenantLeadFormPermission(selectedTenantId, nextVal);
      setCanCustomizeLeadForm(nextVal);
      setSuccessMessage(`Tenant Lead Form customization permission updated to: ${nextVal ? 'ALLOWED' : 'RESTRICTED'}`);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to update tenant lead form permission');
    } finally {
      setUpdatingFormPermission(false);
    }
  };

  const handleOpenTemplateModal = async () => {
    setTemplateModalOpen(true);
    setLoadingTemplate(true);
    setEditingTemplateIndex(null);
    try {
      const res = await getLeadFormTemplate();
      setTemplateFields(Array.isArray(res?.fields) ? res.fields : []);
    } catch (err) {
      setError('Failed to load lead form template');
    } finally {
      setLoadingTemplate(false);
    }
  };

  const handleEditTemplateField = (f, idx) => {
    setEditingTemplateIndex(idx);
    setNewTemplateField({
      label: f.label || '',
      field_key: f.field_key || '',
      field_type: f.field_type || 'text',
      required: Boolean(f.required),
      placeholder: f.placeholder || '',
      help_text: f.help_text || '',
      options: Array.isArray(f.options) ? f.options : [],
    });
  };

  const handleAddOrUpdateTemplateField = () => {
    if (!newTemplateField.label.trim()) return;
    const key = (newTemplateField.field_key.trim() || newTemplateField.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''));
    const fieldObj = {
      ...newTemplateField,
      field_key: key,
      active: true,
    };

    if (editingTemplateIndex !== null) {
      setTemplateFields(prev => prev.map((f, i) => i === editingTemplateIndex ? { ...f, ...fieldObj } : f));
      setEditingTemplateIndex(null);
    } else {
      setTemplateFields(prev => [
        ...prev,
        {
          ...fieldObj,
          display_order: prev.length + 1,
        }
      ]);
    }

    setNewTemplateField({
      label: '',
      field_key: '',
      field_type: 'text',
      required: false,
      placeholder: '',
      help_text: '',
      options: [],
    });
    setNewOptionLabel('');
    setNewOptionValue('');
  };

  const handleMoveTemplateField = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= templateFields.length) return;
    const next = [...templateFields];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setTemplateFields(next);
  };

  const handleRemoveTemplateField = (index) => {
    setTemplateFields(prev => prev.filter((_, idx) => idx !== index));
    if (editingTemplateIndex === index) {
      setEditingTemplateIndex(null);
      setNewTemplateField({
        label: '',
        field_key: '',
        field_type: 'text',
        required: false,
        placeholder: '',
        help_text: '',
        options: [],
      });
    }
  };

  const handleAddTemplateOption = () => {
    const val = (newOptionValue.trim() || newOptionLabel.trim()).replace(/\s+/g, '_').toLowerCase();
    const lbl = newOptionLabel.trim() || newOptionValue.trim();
    if (!val || !lbl) return;
    setNewTemplateField(prev => ({
      ...prev,
      options: [...(prev.options || []), { label: lbl, value: val }]
    }));
    setNewOptionLabel('');
    setNewOptionValue('');
  };

  const handleRemoveTemplateOption = (optIdx) => {
    setNewTemplateField(prev => ({
      ...prev,
      options: (prev.options || []).filter((_, idx) => idx !== optIdx)
    }));
  };

  const handleSaveTemplate = async () => {
    setSavingTemplate(true);
    try {
      await updateLeadFormTemplate(templateFields);
      setSuccessMessage('Platform default lead form template successfully saved!');
      setTemplateModalOpen(false);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save lead form template');
    } finally {
      setSavingTemplate(false);
    }
  };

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
    const isCore = module.isCore || module.required;
    if (isCore && !targetEnabled) {
      alert(`Required core module '${module.name}' cannot be disabled for a tenant workspace.`);
      return;
    }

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

      // Enabling a nested healthcare page also enables its management group
      // and the Healthcare CRM pack, so the saved child entitlement is usable.
      if (enabled) {
        let parentCode = module?.parent_code;
        while (parentCode && next[parentCode]) {
          next[parentCode] = { ...next[parentCode], enabled: true };
          const parentModule = Object.values(tenantData?.categories || {})
            .flat().flatMap(function flatten(items) {
              return items.flatMap((item) => [item, ...(item.children ? flatten(item.children) : [])]);
            }).find((item) => item.code === parentCode);
          parentCode = parentModule?.parent_code;
        }
      }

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
    setAssignmentState((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((code) => {
        const item = next[code];
        if (item.isCore || item.required) {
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

      const res = await getTenantModules(selectedTenantId);
      setTenantData(res);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to save module assignments');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setAssignmentState(JSON.parse(JSON.stringify(originalState)));
    setError('');
  };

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
      <div className="mb-5">
        <p className="m-0 text-slate-600 text-[14.5px]">
          Assign the exact platform modules each client can use. Base, common, and industry modules follow the same tenant-specific enablement rules; only modules explicitly marked as required by the platform are locked.
        </p>
      </div>

      {/* Client Selector Card */}
      <div className="client-selector-card">
        <div className="client-selector-header">
          <h3>Select Client / Tenant Workspace</h3>
          <div className="flex gap-3 items-center">
            <div className="search-input-wrap min-w-[280px]">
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
              className="filter-select min-w-[220px]"
              value={selectedTenantId}
              disabled={loadingClients}
              onChange={(e) => setSelectedTenantId(e.target.value)}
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
                <span>Industry: <strong className="capitalize">{tenant.industry || 'General'}</strong></span>
                <span>
                  Plan: <strong>{tenant.plan?.name || 'Custom Package'}</strong>
                  {tenant.plan?.moduleAccess && Array.isArray(tenant.plan.moduleAccess) && tenant.plan.moduleAccess.length > 0 && (
                    <button
                      type="button"
                      className="btn-secondary text-[11px] py-0.5 px-2 ml-2 cursor-pointer"
                      onClick={handleApplyPlanDefaults}
                      title="Reset capabilities to standard package bundle"
                    >
                      <PackageCheck size={12} className="mr-1 inline align-[-1px]" />
                      Apply Plan Defaults
                    </button>
                  )}
                </span>
                <span>Workspace Slug: <code>{tenant.slug}</code></span>
                <span>Status: <span className="status-badge active text-[11px] py-0.5 px-2">{tenant.status}</span></span>
              </div>
            </div>
          </div>
        )}

        {/* Platform Lead Form Configuration Card */}
        {tenant && (
          <div className="mt-4 p-4 bg-white rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div>
              <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm">
                <Sliders size={18} className="text-blue-600" />
                <span>Lead Form Platform Controls</span>
              </div>
              <p className="mt-1 m-0 text-xs text-slate-500">
                Administer client permission to customize manual lead form fields, or edit the default platform template copied during new tenant provisioning.
              </p>
            </div>

            <div className="flex items-center gap-3.5 flex-wrap">
              {/* Per-Tenant Customization Toggle */}
              <div className="flex items-center gap-2.5 px-3 py-1.5 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-xs font-medium text-slate-600">
                  Tenant Customization: <strong className={canCustomizeLeadForm ? 'text-emerald-600' : 'text-rose-600'}>{canCustomizeLeadForm ? 'ALLOWED' : 'RESTRICTED'}</strong>
                </span>
                <button
                  type="button"
                  disabled={updatingFormPermission}
                  onClick={handleToggleFormCustomization}
                  className={`w-9 h-5 rounded-full border-none flex items-center p-0.5 transition-all ${updatingFormPermission ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${canCustomizeLeadForm ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'}`}
                  title="Toggle tenant lead form customization permission"
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                </button>
              </div>

              {/* Default Template Edit Button */}
              <button
                type="button"
                onClick={handleOpenTemplateModal}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 text-slate-700 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-200 transition"
              >
                <Edit size={14} />
                Edit Platform Template
              </button>
            </div>
          </div>
        )}

        {/* Platform Lead Provider Governance & Ingestion Health Card */}
        {tenant && (
          <div className="mt-4 p-4 bg-white rounded-xl border border-slate-200 flex flex-col gap-3 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm">
                  <Shield size={18} className="text-blue-600" />
                  <span>Lead Providers & Ingestion Governance</span>
                </div>
                <p className="mt-1 m-0 text-xs text-slate-500">
                  Manage platform-wide provider enablement, per-tenant override rules, and monitor ingestion health without exposing secrets or raw payloads.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setProviderModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 text-slate-700 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-200 transition"
              >
                <Sliders size={14} />
                Manage All Providers
              </button>
            </div>

            {/* Providers and Live Health View */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-1.5">
              {leadProviders.map((p) => {
                const isOverridden = providerOverrides[p.provider_code] !== undefined;
                const effectiveEnabled = isOverridden ? providerOverrides[p.provider_code] : p.default_enabled;
                const healthStat = (tenantIntegrationHealth || []).find(h => h.provider_code === p.provider_code);

                return (
                  <div key={p.provider_code} className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-col justify-between gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-800">{p.name}</div>
                        <div className="text-[11px] text-slate-500">
                          Release {p.release} · {isOverridden ? 'Tenant Override' : 'Global Default'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={updatingProvider}
                        onClick={() => handleToggleTenantOverride(p.provider_code, effectiveEnabled)}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded transition ${effectiveEnabled ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' : 'bg-rose-100 text-rose-800 hover:bg-rose-200'}`}
                      >
                        {effectiveEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>

                    {/* Ingestion Health Summary */}
                    <div className="pt-2 border-t border-slate-200/60 text-[11px] text-slate-600 flex items-center justify-between">
                      <span>Integrations: <strong>{healthStat?.total_integrations || 0}</strong> ({healthStat?.active_count || 0} active)</span>
                      {healthStat?.error_count > 0 ? (
                        <span className="text-rose-600 font-semibold flex items-center gap-1" title={healthStat.latest_error}>
                          <AlertTriangle size={11} /> {healthStat.error_count} error(s)
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-medium">Healthy</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Notifications */}
      {error && (
        <div className="alert-box error mt-4">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="alert-box success mt-4">
          <CheckCircle2 size={18} />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Disabling confirmation modal */}
      {disableConfirmItem && (
        <div className="modal-overlay" onClick={() => setDisableConfirmItem(null)}>
          <div className="modal-dialog max-w-[480px]" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="text-lg text-rose-700 flex items-center gap-2 font-bold">
                <AlertTriangle size={20} /> Disable Capability
              </h2>
            </div>
            <div className="modal-body space-y-2">
              <p className="m-0 text-sm leading-relaxed text-slate-800">
                Disable <strong>{disableConfirmItem.name}</strong> for <strong>{tenant?.name}</strong>?
              </p>
              <p className="mt-2 text-xs text-slate-500">
                This will automatically make all its child sub-features unavailable for this tenant.
              </p>
            </div>
            <div className="modal-footer flex justify-end gap-2.5">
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
          <Building2 size={40} className="opacity-40 mb-3" />
          <h3>No Tenant Selected</h3>
          <p>Please select a client workspace above to manage capabilities.</p>
        </div>
      ) : (
        /* Hierarchical Category Tree */
        <div className="mb-16">
          {/* BASE CATEGORY */}
          <div className="category-group">
            <div className="category-group-header">
              <div className="category-group-title">
                <h2>BASE</h2>
                <span className="category-badge base">Mandatory Core CRM</span>
              </div>
              <span className="text-xs text-slate-500">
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
              <span className="text-xs text-slate-500">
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
                <h2>INDUSTRY CAPABILITIES & PACKS</h2>
                <span className="category-badge industry">Tailored Capabilities</span>
              </div>
              <span style={{ fontSize: '12.5px', color: '#64748b' }}>
                Assign tailored industry packs (Education, BFSI, Banking, Healthcare, Field Sales) to this client
              </span>
            </div>
            <div className="modules-table-card">
              {categories.INDUSTRY.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', fontSize: '13.5px' }}>
                  No industry-specific modules configured.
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
          <div className="flex items-center gap-2.5">
            <span className="bg-amber-500 text-slate-900 font-bold px-2 py-0.5 rounded text-xs">
              {unsavedChangesCount} Unsaved Change{unsavedChangesCount > 1 ? 's' : ''}
            </span>
            <span className="text-sm text-slate-300">
              Modifications will apply to <strong>{tenant?.name}</strong> upon saving.
            </span>
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              className="btn-secondary flex items-center"
              onClick={handleReset}
              disabled={saving}
            >
              <RotateCcw size={14} className="align-[-2px] mr-1.5 inline" />
              Discard
            </button>
            <button
              type="button"
              className="btn-primary flex items-center"
              onClick={handleSave}
              disabled={saving}
            >
              <Save size={14} className="align-[-2px] mr-1.5 inline" />
              {saving ? 'Saving Changes...' : 'Save Entitlements'}
            </button>
          </div>
        </div>
      )}

      {/* Super Admin Lead Providers Platform Catalog Modal */}
      {providerModalOpen && (
        <div className="modal-overlay" onClick={() => setProviderModalOpen(false)}>
          <div className="modal-dialog max-w-[680px] max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="text-lg flex items-center gap-2 font-bold">
                <Shield size={20} className="text-blue-600" /> Platform Lead Providers Catalog
              </h2>
              <button type="button" onClick={() => setProviderModalOpen(false)} className="bg-transparent border-none cursor-pointer text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body flex flex-col gap-3.5">
              <p className="m-0 text-xs text-slate-500">
                Globally enable or disable lead intake providers for the entire platform. Overrides at the tenant level take precedence.
              </p>

              <div className="flex flex-col gap-2">
                {leadProviders.map((p) => (
                  <div key={p.provider_code} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3 bg-white">
                    <div>
                      <div className="font-semibold text-xs text-slate-900">
                        {p.name} <span className="text-[11px] text-slate-500 font-normal">({p.provider_code})</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{p.description}</div>
                      <div className="text-[11px] text-blue-600 mt-1">Target: Release {p.release}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-500">Global:</span>
                      <button
                        type="button"
                        disabled={updatingProvider}
                        onClick={() => handleToggleGlobalProvider(p.provider_code, p.default_enabled)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded transition ${p.default_enabled ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' : 'bg-rose-100 text-rose-800 hover:bg-rose-200'}`}
                      >
                        {p.default_enabled ? 'Active' : 'Disabled'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="modal-footer flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setProviderModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Super Admin Lead Form Default Template Modal */}
      {templateModalOpen && (
        <div className="modal-overlay" onClick={() => setTemplateModalOpen(false)}>
          <div className="modal-dialog max-w-[640px] max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="text-lg flex items-center gap-2 font-bold">
                <Sliders size={20} className="text-blue-600" /> Platform Default Lead Form Template
              </h2>
              <button type="button" onClick={() => setTemplateModalOpen(false)} className="bg-transparent border-none cursor-pointer text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body flex flex-col gap-3.5">
              <p className="m-0 text-xs text-slate-500">
                These template fields are automatically copied into every newly provisioned tenant workspace's <code>field_definitions</code> table during client onboarding.
              </p>

              {loadingTemplate ? (
                <p className="text-xs text-slate-500">Loading template fields...</p>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="font-semibold text-xs text-slate-700">
                    Template Fields ({templateFields.length})
                  </div>

                  {templateFields.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      No custom template fields configured yet. Core system fields (Name, Email, Phone) are always seeded by migration.
                    </p>
                  ) : (
                    templateFields.map((f, fIdx) => (
                      <div key={fIdx} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs">
                        <div className="flex items-center gap-2">
                          {/* Reorder arrows */}
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={fIdx === 0}
                              onClick={() => handleMoveTemplateField(fIdx, -1)}
                              className="text-slate-400 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Move Up"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={fIdx === templateFields.length - 1}
                              onClick={() => handleMoveTemplateField(fIdx, 1)}
                              className="text-slate-400 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Move Down"
                            >
                              <ArrowDown size={11} />
                            </button>
                          </div>

                          <div>
                            <strong>{f.label}</strong> <code className="text-[11px] text-slate-500">({f.field_key})</code>
                            <span className="ml-2 text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded capitalize">
                              {f.field_type}
                            </span>
                            {f.required && <span className="ml-1.5 text-[10px] text-rose-600 font-semibold">*required</span>}
                            {Array.isArray(f.options) && f.options.length > 0 && (
                              <span className="ml-1.5 text-[10px] text-slate-400">
                                ({f.options.length} options)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditTemplateField(f, fIdx)}
                            className="p-1 text-slate-400 hover:text-blue-600 transition"
                            title="Edit template field"
                          >
                            <Edit size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveTemplateField(fIdx)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition"
                            title="Remove from template"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}

                  {/* Add / Edit Template Field Form */}
                  <div className="mt-3 p-3 bg-slate-100 rounded-lg flex flex-col gap-2.5 border border-slate-200">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-slate-700">
                        {editingTemplateIndex !== null ? `Edit Field: ${newTemplateField.label}` : 'Add Field to Default Template'}
                      </div>
                      {editingTemplateIndex !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplateIndex(null);
                            setNewTemplateField({
                              label: '',
                              field_key: '',
                              field_type: 'text',
                              required: false,
                              placeholder: '',
                              help_text: '',
                              options: [],
                            });
                          }}
                          className="text-[11px] text-slate-500 hover:text-slate-700"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Field Label (e.g. Budget Range)"
                        value={newTemplateField.label}
                        onChange={(e) => setNewTemplateField(p => ({ ...p, label: e.target.value }))}
                        className="p-1.5 text-xs rounded border border-slate-300 bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Field Key (e.g. budget_range)"
                        value={newTemplateField.field_key}
                        onChange={(e) => setNewTemplateField(p => ({ ...p, field_key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                        className="p-1.5 text-xs rounded border border-slate-300 font-mono bg-white"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 items-center">
                      <select
                        value={newTemplateField.field_type}
                        onChange={(e) => setNewTemplateField(p => ({ ...p, field_type: e.target.value }))}
                        className="p-1.5 text-xs rounded border border-slate-300 bg-white"
                      >
                        <option value="text">Text</option>
                        <option value="textarea">Textarea</option>
                        <option value="number">Number</option>
                        <option value="currency">Currency</option>
                        <option value="date">Date</option>
                        <option value="select">Select</option>
                        <option value="multi-select">Multi-Select</option>
                        <option value="boolean">Boolean</option>
                        <option value="url">URL</option>
                      </select>

                      <label className="flex items-center gap-1.5 text-xs cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={newTemplateField.required}
                          onChange={(e) => setNewTemplateField(p => ({ ...p, required: e.target.checked }))}
                          className="rounded text-blue-600"
                        />
                        Required
                      </label>

                      <button
                        type="button"
                        onClick={handleAddOrUpdateTemplateField}
                        className="px-3.5 py-1.5 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700 transition"
                      >
                        {editingTemplateIndex !== null ? 'Update Field' : 'Add Field'}
                      </button>
                    </div>

                    {/* Options Editor for select / multi-select */}
                    {(newTemplateField.field_type === 'select' || newTemplateField.field_type === 'multi-select') && (
                      <div className="p-2 bg-white rounded border border-slate-200 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-700">Dropdown Options</div>
                        <div className="flex flex-wrap gap-1">
                          {(newTemplateField.options || []).map((opt, oIdx) => (
                            <span key={oIdx} className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px] border border-slate-200">
                              {typeof opt === 'object' && opt !== null ? opt.label : opt}
                              <button
                                type="button"
                                onClick={() => handleRemoveTemplateOption(oIdx)}
                                className="text-rose-500 hover:text-rose-700 font-bold ml-1"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="flex gap-1.5 pt-1">
                          <input
                            type="text"
                            placeholder="Option Label"
                            value={newOptionLabel}
                            onChange={(e) => setNewOptionLabel(e.target.value)}
                            className="flex-1 p-1 text-xs border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            placeholder="Value"
                            value={newOptionValue}
                            onChange={(e) => setNewOptionValue(e.target.value)}
                            className="w-24 p-1 text-xs border border-slate-300 rounded font-mono"
                          />
                          <button
                            type="button"
                            onClick={handleAddTemplateOption}
                            className="px-2 py-1 bg-slate-700 text-white rounded text-xs hover:bg-slate-800"
                          >
                            Add Option
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer flex justify-end gap-2.5">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setTemplateModalOpen(false)}
              >
                Close
              </button>
              <button
                type="button"
                disabled={savingTemplate}
                onClick={handleSaveTemplate}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition"
              >
                {savingTemplate ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function renderAssignmentRow(mod, parentEnabled = true) {
    const state = assignmentState[mod.code] || { enabled: false, source: 'CUSTOM' };
    const isEnabled = state.enabled && parentEnabled;
    const isCore = mod.isCore || mod.required;
    const isExpanded = expandedNodes[mod.code];
    const hasChildren = mod.children && mod.children.length > 0;

    return (
      <React.Fragment key={mod.id}>
        <div className={`assignment-item ${!isEnabled ? 'disabled-parent' : ''}`}>
          <div className="flex items-start gap-3 flex-1">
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
              <div className="w-[26px]" />
            )}

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-[15px] text-slate-900">{mod.name}</strong>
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
              <p className="mt-1 mb-0 text-[13px] text-slate-500 max-w-[620px]">
                {mod.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 shrink-0">
            {isCore ? (
              <div className="flex items-center gap-1.5 text-emerald-600 text-[13px] font-semibold">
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
