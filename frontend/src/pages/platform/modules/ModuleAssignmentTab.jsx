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
import Modal from '../../../components/ui/Modal';
import UiEmpty from '../../../components/ui/UiEmpty';
import StatusChip from '../../../components/ui/StatusChip';
import Avatar from '../../../components/ui/Avatar';
import './module-assignment.css';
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

  // Enabled / total per category, children included (BASE is always on).
  const countTree = (mods, parentOn = true) => mods.reduce((acc, m) => {
    const on = Boolean(assignmentState[m.code]?.enabled) && parentOn;
    const sub = countTree(m.children || [], on);
    return { on: acc.on + (on ? 1 : 0) + sub.on, total: acc.total + 1 + sub.total };
  }, { on: 0, total: 0 });

  const categoryBlocks = [
    { key: 'BASE', title: 'Base', tag: 'Mandatory core CRM', note: 'Mandatory for every active tenant', tone: 'violet', icon: Shield },
    { key: 'COMMON', title: 'Common', tag: 'Reusable cross-industry', note: 'Available for selective activation', tone: 'orange', icon: Layers },
    { key: 'INDUSTRY', title: 'Industry capabilities & packs', tag: 'Tailored capabilities', note: 'Assign tailored industry packs (Education, BFSI, Banking, Healthcare, Field Sales) to this client', tone: 'ok', icon: Briefcase },
  ];

  return (
    <div className="ma-root">
      <p className="ma-intro">
        Assign the exact platform modules each client can use. Base, common, and industry modules follow the same tenant-specific enablement rules; only modules explicitly marked as required by the platform are locked.
      </p>

      <div className="ma-layout">
        {/* Tenant rail */}
        <div className="ma-rail" role="region" aria-label="Client workspaces">
          <div className="ma-rail-head">
            <b>Client workspaces</b>
            <small>{filteredClients.length} of {clients.length}</small>
          </div>
          <div className="ui-search">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search by company, code, or email..."
              value={tenantSearch}
              onChange={(e) => setTenantSearch(e.target.value)}
              aria-label="Search clients"
            />
          </div>
          <div className="ma-rail-list" role="listbox" aria-label="Select client">
            {loadingClients ? (
              <p className="ma-rail-empty">Loading clients…</p>
            ) : filteredClients.length === 0 ? (
              <p className="ma-rail-empty">No clients match.</p>
            ) : (
              filteredClients.map((client) => {
                const name = client.tenant_name || client.company_name;
                const selected = client.tenant_id === selectedTenantId;
                return (
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    key={client.tenant_id}
                    className={`ma-client ${selected ? 'is-on' : ''}`}
                    onClick={() => setSelectedTenantId(client.tenant_id)}
                  >
                    <Avatar name={name} />
                    <span>
                      <b>{name}</b>
                      <small>{client.company_code}{client.industry ? ` · ${client.industry}` : ''}</small>
                    </span>
                    {selected && <Check size={15} className="ma-client-check" />}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="ma-main">
          {tenant && (
            <section className="ma-tenant">
              <div className="ma-tenant-id">
                <span className="ma-tenant-logo"><Building size={20} /></span>
                <div>
                  <h2>{tenant.name} <code>{tenant.companyCode}</code></h2>
                  <div className="ma-tenant-meta">
                    <span>Industry <b>{tenant.industry || 'General'}</b></span>
                    <span>Plan <b>{tenant.plan?.name || 'Custom Package'}</b></span>
                    <span>Slug <code>{tenant.slug}</code></span>
                    <StatusChip status={tenant.status} />
                  </div>
                </div>
                {tenant.plan?.moduleAccess && Array.isArray(tenant.plan.moduleAccess) && tenant.plan.moduleAccess.length > 0 && (
                  <button
                    type="button"
                    className="ui-btn ui-btn--secondary ui-btn--sm ma-plan-btn"
                    onClick={handleApplyPlanDefaults}
                    title="Reset capabilities to standard package bundle"
                  >
                    <PackageCheck size={14} /> Apply plan defaults
                  </button>
                )}
              </div>

              <div className="ma-meters">
                {categoryBlocks.map((block) => {
                  const c = countTree(categories[block.key] || []);
                  return (
                    <div key={block.key} className={`ma-meter ma-tone--${block.tone}`}>
                      <span><block.icon size={14} /> {block.key === 'INDUSTRY' ? 'Industry' : block.title}</span>
                      <b>{c.on}<small>/{c.total}</small></b>
                      <div className="ma-meter-bar"><i style={{ width: `${c.total ? (c.on / c.total) * 100 : 0}%` }} /></div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {tenant && (
            <div className="ma-controls">
              {/* Lead form controls */}
              <section className="ma-panel">
                <header>
                  <span className="ma-panel-icon"><Sliders size={16} /></span>
                  <div>
                    <h3>Lead form platform controls</h3>
                    <p>Administer client permission to customize manual lead form fields, or edit the default platform template copied during new tenant provisioning.</p>
                  </div>
                </header>
                <div className="ma-panel-row">
                  <span className="ma-perm">
                    Tenant customization
                    <b className={canCustomizeLeadForm ? 'is-ok' : 'is-bad'}>{canCustomizeLeadForm ? 'Allowed' : 'Restricted'}</b>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={canCustomizeLeadForm}
                    disabled={updatingFormPermission}
                    onClick={handleToggleFormCustomization}
                    className={`ml-switch ${canCustomizeLeadForm ? 'is-on' : ''}`}
                    title="Toggle tenant lead form customization permission"
                    aria-label="Tenant lead form customization"
                  >
                    <i />
                  </button>
                  <button type="button" onClick={handleOpenTemplateModal} className="ui-btn ui-btn--secondary ui-btn--sm ma-push">
                    <Edit size={14} /> Edit platform template
                  </button>
                </div>
              </section>

              {/* Lead providers */}
              <section className="ma-panel">
                <header>
                  <span className="ma-panel-icon"><Shield size={16} /></span>
                  <div>
                    <h3>Lead providers & ingestion governance</h3>
                    <p>Manage platform-wide provider enablement, per-tenant override rules, and monitor ingestion health without exposing secrets or raw payloads.</p>
                  </div>
                  <button type="button" onClick={() => setProviderModalOpen(true)} className="ui-btn ui-btn--ghost ui-btn--sm ma-push">
                    <Sliders size={14} /> Manage all providers
                  </button>
                </header>
                <div className="ma-providers">
                  {leadProviders.map((p) => {
                    const isOverridden = providerOverrides[p.provider_code] !== undefined;
                    const effectiveEnabled = isOverridden ? providerOverrides[p.provider_code] : p.default_enabled;
                    const healthStat = (tenantIntegrationHealth || []).find((h) => h.provider_code === p.provider_code);
                    return (
                      <div key={p.provider_code} className={`ma-provider ${effectiveEnabled ? '' : 'is-off'}`}>
                        <div className="ma-provider-top">
                          <div>
                            <b>{p.name}</b>
                            <small>Release {p.release} · {isOverridden ? 'Tenant override' : 'Global default'}</small>
                          </div>
                          <button
                            type="button"
                            disabled={updatingProvider}
                            onClick={() => handleToggleTenantOverride(p.provider_code, effectiveEnabled)}
                            className={`ma-pill ${effectiveEnabled ? 'is-on' : ''}`}
                          >
                            {effectiveEnabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </div>
                        <div className="ma-provider-foot">
                          <span>Integrations <b>{healthStat?.total_integrations || 0}</b> ({healthStat?.active_count || 0} active)</span>
                          {healthStat?.error_count > 0 ? (
                            <span className="is-bad" title={healthStat.latest_error}>
                              <AlertTriangle size={11} /> {healthStat.error_count} error(s)
                            </span>
                          ) : (
                            <span className="is-ok">Healthy</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {error && (
            <div className="ml-alert" role="alert">
              <AlertTriangle size={18} />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="ma-success" role="status">
              <CheckCircle2 size={18} />
              <span>{successMessage}</span>
            </div>
          )}

          {loadingTenantData ? (
            <div className="ml-skeleton" aria-busy="true">
              {[0, 1, 2].map((i) => <span key={i} />)}
            </div>
          ) : !tenant ? (
            <div className="ui-card">
              <UiEmpty icon={Building2} title="No tenant selected" text="Please select a client workspace to manage capabilities." />
            </div>
          ) : (
            <div className="ma-tree">
              {categoryBlocks.map((block) => (
                <section key={block.key} className={`ma-cat ma-tone--${block.tone}`}>
                  <header className="ma-cat-head">
                    <span className="ml-group-icon"><block.icon size={16} /></span>
                    <h2>{block.title}</h2>
                    <span className="ml-group-tag">{block.tag}</span>
                    <small>{block.note}</small>
                  </header>
                  <div className="ma-cat-body">
                    {block.key === 'INDUSTRY' && categories.INDUSTRY.length === 0 ? (
                      <p className="ma-none">No industry-specific modules configured.</p>
                    ) : (
                      (categories[block.key] || []).map((mod) => renderAssignmentRow(mod))
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Disabling confirmation */}
      <Modal
        open={Boolean(disableConfirmItem)}
        onClose={() => setDisableConfirmItem(null)}
        title="Disable capability"
        footer={(
          <>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setDisableConfirmItem(null)}>Cancel</button>
            <button type="button" className="ui-btn ui-btn--danger" onClick={handleConfirmDisable}>Confirm disable</button>
          </>
        )}
      >
        {disableConfirmItem && (
          <div className="ml-confirm">
            <span className="ml-confirm-icon"><AlertTriangle size={20} /></span>
            <div>
              <p>Disable <strong>{disableConfirmItem.name}</strong> for <strong>{tenant?.name}</strong>?</p>
              <small>This will automatically make all its child sub-features unavailable for this tenant.</small>
            </div>
          </div>
        )}
      </Modal>

      {/* Sticky save bar when there are unsaved changes */}
      {unsavedChangesCount > 0 && (
        <div className="ma-savebar" role="region" aria-label="Unsaved changes">
          <div className="ma-savebar-text">
            <span className="ma-savebar-count">{unsavedChangesCount}</span>
            <span>
              Unsaved change{unsavedChangesCount > 1 ? 's' : ''} · applies to <strong>{tenant?.name}</strong> on save
            </span>
          </div>
          <div className="ma-savebar-actions">
            <button type="button" className="ui-btn ui-btn--ghost" onClick={handleReset} disabled={saving}>
              <RotateCcw size={14} /> Discard
            </button>
            <button type="button" className="ui-btn ui-btn--primary" onClick={handleSave} disabled={saving}>
              <Save size={14} /> {saving ? 'Saving changes...' : 'Save entitlements'}
            </button>
          </div>
        </div>
      )}

      {/* Super Admin lead providers platform catalogue */}
      <Modal
        open={providerModalOpen}
        onClose={() => setProviderModalOpen(false)}
        size="lg"
        title="Platform lead providers catalogue"
        subtitle="Globally enable or disable lead intake providers for the entire platform. Overrides at the tenant level take precedence."
        footer={<button type="button" className="ui-btn ui-btn--secondary" onClick={() => setProviderModalOpen(false)}>Close</button>}
      >
        <div className="ma-provider-list">
          {leadProviders.map((p) => (
            <div key={p.provider_code} className="ma-provider-line">
              <div>
                <b>{p.name} <code>{p.provider_code}</code></b>
                {p.description && <small>{p.description}</small>}
                <em>Target: Release {p.release}</em>
              </div>
              <span className="ma-provider-global">Global</span>
              <button
                type="button"
                disabled={updatingProvider}
                onClick={() => handleToggleGlobalProvider(p.provider_code, p.default_enabled)}
                className={`ma-pill ${p.default_enabled ? 'is-on' : ''}`}
              >
                {p.default_enabled ? 'Active' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </Modal>

      {/* Super Admin lead form default template */}
      <Modal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        size="lg"
        title="Platform default lead form template"
        footer={(
          <>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setTemplateModalOpen(false)}>Close</button>
            <button type="button" disabled={savingTemplate} onClick={handleSaveTemplate} className="ui-btn ui-btn--primary">
              {savingTemplate ? 'Saving...' : 'Save template'}
            </button>
          </>
        )}
      >
        <div className="ma-modal">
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
      </Modal>
    </div>
  );

  function renderAssignmentRow(mod, parentEnabled = true) {
    const state = assignmentState[mod.code] || { enabled: false, source: 'CUSTOM' };
    const isEnabled = state.enabled && parentEnabled;
    const isCore = mod.isCore || mod.required;
    const isExpanded = expandedNodes[mod.code];
    const hasChildren = mod.children && mod.children.length > 0;
    const childOn = hasChildren ? mod.children.filter((c) => assignmentState[c.code]?.enabled && isEnabled).length : 0;

    return (
      <div key={mod.id} className={`ma-row ${isEnabled ? 'is-on' : 'is-off'} ${parentEnabled ? '' : 'is-blocked'}`}>
        <div className="ma-row-main">
          {hasChildren ? (
            <button
              type="button"
              className="ma-chev"
              onClick={() => toggleExpand(mod.code)}
              aria-label={isExpanded ? 'Collapse child features' : 'Expand child features'}
              aria-expanded={Boolean(isExpanded)}
            >
              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
          ) : (
            <span className="ma-chev-space" />
          )}

          <div className="ma-row-text">
            <div className="ma-row-title">
              <b>{mod.name}</b>
              <code>{mod.code}</code>
              {mod.code.startsWith('comm_sms_') && <span className="ma-badge ma-badge--info">1 active provider</span>}
              {isCore ? (
                <span className="ma-badge ma-badge--core"><Lock size={11} /> Required core module</span>
              ) : (
                <span className={`ma-badge ma-badge--src ma-src--${state.source || 'CUSTOM'}`}>{state.source || 'CUSTOM'}</span>
              )}
              {hasChildren && <span className="ma-sub-count">{childOn}/{mod.children.length} features on</span>}
            </div>
            {mod.description && <p>{mod.description}</p>}
          </div>

          <div className="ma-row-ctrl">
            {isCore ? (
              <span className="ma-always"><PackageCheck size={15} /> Always enabled</span>
            ) : (
              <button
                type="button"
                role="switch"
                aria-checked={isEnabled}
                aria-label={`${mod.name} for this tenant`}
                title={isEnabled ? 'Enabled for tenant' : 'Disabled for tenant'}
                className={`ml-switch ${isEnabled ? 'is-on' : ''}`}
                onClick={() => handleToggle(mod, !isEnabled)}
              >
                <i />
              </button>
            )}
          </div>
        </div>

        {/* Collapsible child features */}
        {hasChildren && isExpanded && (
          <div className="ma-children">
            {mod.children.map((child) => renderAssignmentRow(child, isEnabled))}
          </div>
        )}
      </div>
    );
  }
}
