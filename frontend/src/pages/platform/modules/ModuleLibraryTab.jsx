/**
 * frontend/src/pages/platform/modules/ModuleLibraryTab.jsx
 *
 * Master Module Library Catalogue:
 * - Summary metric cards (Total, Base, Common, Industry, Active, Inactive)
 * - Category tabs (All, BASE, COMMON, INDUSTRY) & Industry filters
 * - Search & Core status filters
 * - Clean hierarchical module tree view with collapsible child features
 * - Activation/deactivation & module details modal integration
 */

import React, { useState, useEffect } from 'react';
import {
  Layers,
  Search,
  CheckCircle2,
  XCircle,
  Shield,
  ChevronDown,
  ChevronRight,
  Info,
  Power,
  Users,
  Building2,
  Boxes,
  Activity,
  FolderTree,
  AlertTriangle,
} from 'lucide-react';
import { getModules, activateModule, deactivateModule } from '../../../services/moduleService';
import ModuleDetailsModal from './ModuleDetailsModal';

export default function ModuleLibraryTab() {
  const [data, setData] = useState({
    metrics: {
      totalModules: 0,
      baseModules: 0,
      commonModules: 0,
      industryModules: 0,
      activeModules: 0,
      inactiveModules: 0,
    },
    modules: [],
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedIndustry, setSelectedIndustry] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedCore, setSelectedCore] = useState('ALL');

  const [expandedParents, setExpandedParents] = useState({
    lead_management: true,
    field_sales: true,
  });

  const [selectedModule, setSelectedModule] = useState(null);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [deactivateConfirmTarget, setDeactivateConfirmTarget] = useState(null);

  const loadModules = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (selectedCategory !== 'ALL') params.category = selectedCategory;
      if (selectedIndustry !== 'ALL') params.industry = selectedIndustry;
      if (selectedStatus !== 'ALL') params.status = selectedStatus;
      if (selectedCore !== 'ALL') params.isCore = selectedCore;
      if (search.trim()) params.search = search.trim();

      const result = await getModules(params);
      setData(result || { metrics: {}, modules: [] });
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load module catalog');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModules();
  }, [selectedCategory, selectedIndustry, selectedStatus, selectedCore]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      loadModules();
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const toggleExpand = (modCode) => {
    setExpandedParents((prev) => ({
      ...prev,
      [modCode]: !prev[modCode],
    }));
  };

  const handleToggleStatus = async (module) => {
    const isCore = Boolean(module.is_core) || module.category_code === 'BASE';
    if (isCore) {
      alert(`Required module '${module.name}' cannot be deactivated.`);
      return;
    }

    if (module.active) {
      setDeactivateConfirmTarget(module);
      return;
    }

    try {
      setActionLoadingId(module.id);
      await activateModule(module.id);
      await loadModules();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Failed to activate module');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivateConfirmTarget) return;
    try {
      setActionLoadingId(deactivateConfirmTarget.id);
      await deactivateModule(deactivateConfirmTarget.id);
      setDeactivateConfirmTarget(null);
      await loadModules();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Failed to deactivate module');
    } finally {
      setActionLoadingId(null);
    }
  };

  const metrics = data.metrics || {};
  const rootModules = data.modules || [];

  // Group root modules by category for structured layout
  const baseGroup = rootModules.filter((m) => m.category_code === 'BASE');
  const commonGroup = rootModules.filter((m) => m.category_code === 'COMMON');

  /*
   * Industry modules — original code kept commented out:
   * const industryGroup = rootModules.filter((m) => m.category_code === 'INDUSTRY');
   */
  // Filter out BFSI and Software / IT Business from UI display:
  const industryGroup = rootModules.filter(
    (m) =>
      m.category_code === 'INDUSTRY' &&
      m.code !== 'software_it_business' &&
      m.code !== 'bfsi'
  );

  return (
    <div>
      {/* Top Description */}
      <div style={{ marginBottom: '20px' }}>
        <p style={{ margin: 0, color: '#475569', fontSize: '14.5px' }}>
          Manage the platform's available CRM modules and features. The catalogue defines all capabilities
          available in ONE CRM across Base, Common, and Industry offerings.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="summary-cards-grid">
        <div className="summary-card">
          <div className="summary-card-icon blue">
            <Boxes size={22} />
          </div>
          <div className="summary-card-content">
            {/* Original: <span className="summary-card-value">{metrics.totalModules || 0}</span> */}
            <span className="summary-card-value">{baseGroup.length + commonGroup.length + industryGroup.length}</span>
            <span className="summary-card-label">Total Modules</span>
          </div>
        </div>

        <div className="summary-card">
          <div className="summary-card-icon purple">
            <Shield size={22} />
          </div>
          <div className="summary-card-content">
            <span className="summary-card-value">{metrics.baseModules || 0}</span>
            <span className="summary-card-label">Base Modules</span>
          </div>
        </div>

        <div className="summary-card">
          <div className="summary-card-icon amber">
            <Layers size={22} />
          </div>
          <div className="summary-card-content">
            <span className="summary-card-value">{metrics.commonModules || 0}</span>
            <span className="summary-card-label">Common Modules</span>
          </div>
        </div>

        <div className="summary-card">
          <div className="summary-card-icon emerald">
            <Building2 size={22} />
          </div>
          <div className="summary-card-content">
            {/* Original: <span className="summary-card-value">{metrics.industryModules || 0}</span> */}
            <span className="summary-card-value">{industryGroup.length}</span>
            <span className="summary-card-label">Industry Modules</span>
          </div>
        </div>

        <div className="summary-card">
          <div className="summary-card-icon slate">
            <CheckCircle2 size={22} />
          </div>
          <div className="summary-card-content">
            {/* Original: <span className="summary-card-value">{metrics.activeModules || 0}</span> */}
            <span className="summary-card-value">{[...baseGroup, ...commonGroup, ...industryGroup].filter((m) => m.active).length}</span>
            <span className="summary-card-label">Active Modules</span>
          </div>
        </div>

        <div className="summary-card">
          <div className="summary-card-icon rose">
            <XCircle size={22} />
          </div>
          <div className="summary-card-content">
            {/* Original: <span className="summary-card-value">{metrics.inactiveModules || 0}</span> */}
            <span className="summary-card-value">{[...baseGroup, ...commonGroup, ...industryGroup].filter((m) => !m.active).length}</span>
            <span className="summary-card-label">Inactive Modules</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="filter-bar">
        <div className="filter-row-top">
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              type="text"
              className="search-input"
              placeholder="Search modules by name, code, or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="filter-select"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
          >
            <option value="ALL">Status: All</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          <select
            className="filter-select"
            value={selectedCore}
            onChange={(e) => setSelectedCore(e.target.value)}
          >
            <option value="ALL">Type: All</option>
            <option value="true">Core Only</option>
            <option value="false">Non-Core</option>
          </select>

          {(selectedCategory === 'ALL' || selectedCategory === 'INDUSTRY') && (
            <select
              className="filter-select"
              value={selectedIndustry}
              onChange={(e) => setSelectedIndustry(e.target.value)}
            >
              <option value="ALL">Industry: All Sectors</option>
              <option value="sales_operations">Sales Operations</option>
              <option value="field_sales">Field Force Management</option>
              <option value="education">Education Management</option>
              {/* Commented out per requirement:
              <option value="software">Software / IT Business</option>
              */}
              <option value="healthcare">Healthcare CRM</option>
              <option value="banking">Banking</option>
              {/* Commented out per requirement:
              <option value="bfsi">BFSI</option>
              */}
            </select>
          )}
        </div>

        {/* Category Navigation Pills & Tree Expand Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div className="category-pills">
            {['ALL', 'BASE', 'COMMON', 'INDUSTRY'].map((cat) => (
              <button
                key={cat}
                type="button"
                className={`category-pill ${selectedCategory === cat ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat === 'ALL' ? 'All Categories' : cat}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: '12px', padding: '4px 10px', cursor: 'pointer' }}
              onClick={() => {
                const allExpanded = {};
                rootModules.forEach((m) => { allExpanded[m.code] = true; });
                setExpandedParents(allExpanded);
              }}
            >
              Expand All
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: '12px', padding: '4px 10px', cursor: 'pointer' }}
              onClick={() => setExpandedParents({})}
            >
              Collapse All
            </button>
          </div>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="alert-box error">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Deactivate confirmation modal */}
      {deactivateConfirmTarget && (
        <div className="modal-overlay" onClick={() => setDeactivateConfirmTarget(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h2 style={{ fontSize: '18px', color: '#b91c1c', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={20} /> Deactivate Platform Module
              </h2>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: '14px', lineHeight: '1.5' }}>
                Disable <strong>{deactivateConfirmTarget.name}</strong> globally across ONE CRM?
              </p>
              <p style={{ margin: '8px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                This may make related child features or tenant assignments unavailable until re-activated.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeactivateConfirmTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-action deactivate"
                onClick={handleConfirmDeactivate}
                disabled={actionLoadingId === deactivateConfirmTarget.id}
              >
                {actionLoadingId === deactivateConfirmTarget.id ? 'Deactivating...' : 'Confirm Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loading state */}
      {loading ? (
        <div className="state-container">
          <div className="spinner" />
          <p>Loading master module catalogue...</p>
        </div>
      ) : (baseGroup.length === 0 && commonGroup.length === 0 && industryGroup.length === 0) ? (
        <div className="state-container">
          <Boxes size={40} style={{ opacity: 0.4, marginBottom: '12px' }} />
          <h3>No Modules Found</h3>
          <p>No platform modules matched the search or filter criteria.</p>
        </div>
      ) : (
        /* Hierarchical Categorized Sections */
        <div>
          {/* BASE CATEGORY */}
          {(selectedCategory === 'ALL' || selectedCategory === 'BASE') && baseGroup.length > 0 && (
            <section className="category-group">
              <div className="category-group-header">
                <div className="category-group-title">
                  <h2>BASE</h2>
                  <span className="category-badge base">Mandatory Core CRM</span>
                </div>
                <span style={{ fontSize: '13px', color: '#64748b' }}>
                  {baseGroup.length} module{baseGroup.length > 1 ? 's' : ''}
                </span>
              </div>
              <div className="modules-table-card">
                {baseGroup.map((mod) => renderModuleCard(mod))}
              </div>
            </section>
          )}

          {/* COMMON CATEGORY */}
          {(selectedCategory === 'ALL' || selectedCategory === 'COMMON') && commonGroup.length > 0 && (
            <section className="category-group">
              <div className="category-group-header">
                <div className="category-group-title">
                  <h2>COMMON</h2>
                  <span className="category-badge common">Cross-Industry Reusable</span>
                </div>
                <span style={{ fontSize: '13px', color: '#64748b' }}>
                  {commonGroup.length} modules
                </span>
              </div>
              <div className="modules-table-card">
                {commonGroup.map((mod) => renderModuleCard(mod))}
              </div>
            </section>
          )}

          {/* INDUSTRY CATEGORY */}
          {(selectedCategory === 'ALL' || selectedCategory === 'INDUSTRY') && industryGroup.length > 0 && (
            <section className="category-group">
              <div className="category-group-header">
                <div className="category-group-title">
                  <h2>INDUSTRY</h2>
                  <span className="category-badge industry">Industry-Specific Capabilities</span>
                </div>
                <span style={{ fontSize: '13px', color: '#64748b' }}>
                  {industryGroup.length} modules
                </span>
              </div>
              <div className="modules-table-card">
                {/* Note: BFSI and Software / IT Business are commented out from UI in industryGroup definition */}
                {industryGroup.map((mod) => renderModuleCard(mod))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Module Details Modal Drawer */}
      {selectedModule && (
        <ModuleDetailsModal
          module={selectedModule}
          onClose={() => setSelectedModule(null)}
          onModuleUpdated={() => {
            setSelectedModule(null);
            loadModules();
          }}
        />
      )}
    </div>
  );

  function renderModuleCard(mod) {
    const isCore = Boolean(mod.is_core) || mod.category_code === 'BASE';
    const hasChildren = mod.children && mod.children.length > 0;
    const isExpanded = expandedParents[mod.code] ?? false;
    const industries = mod.configuration?.industries || [];

    return (
      <React.Fragment key={mod.id}>
        <div className="module-row">
          <div className="module-row-main">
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

            <div className="module-info">
              <div className="module-name-wrap">
                <h3 className="module-name">{mod.name}</h3>
                <code className="module-code">{mod.code}</code>
                {isCore && (
                  <span className="badge-core">
                    <Shield size={11} /> Required Core
                  </span>
                )}
                {industries.length > 0 && (
                  <span className="badge-industry">
                    {industries.join(', ')}
                  </span>
                )}
              </div>
              <p className="module-desc">{mod.description || 'No description provided.'}</p>
              <div className="module-meta-chips">
                <span>
                  <Users size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                  {mod.tenant_count || 0} active tenant{mod.tenant_count === 1 ? '' : 's'}
                </span>
                {hasChildren && (
                  <span>
                    <FolderTree size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                    {mod.children.length} child feature{mod.children.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="module-row-actions">
            {mod.active ? (
              <span className="status-badge active">
                <CheckCircle2 size={12} /> Active
              </span>
            ) : (
              <span className="status-badge inactive">
                <XCircle size={12} /> Inactive
              </span>
            )}

            <button
              type="button"
              className="btn-action"
              onClick={() => setSelectedModule(mod)}
            >
              <Info size={14} /> Details
            </button>

            {isCore ? (
              <button
                type="button"
                className="btn-action"
                disabled
                title="Required module — cannot be disabled"
              >
                <Shield size={13} /> Locked
              </button>
            ) : (
              <button
                type="button"
                className={`btn-action ${mod.active ? 'deactivate' : 'activate'}`}
                onClick={() => handleToggleStatus(mod)}
                disabled={actionLoadingId === mod.id}
              >
                <Power size={13} />
                {actionLoadingId === mod.id
                  ? 'Saving...'
                  : mod.active
                  ? 'Deactivate'
                  : 'Activate'}
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Child Features */}
        {hasChildren && isExpanded && (
          <div className="module-children-container">
            {mod.children.map((child) => renderModuleCard(child))}
          </div>
        )}
      </React.Fragment>
    );
  }
}
