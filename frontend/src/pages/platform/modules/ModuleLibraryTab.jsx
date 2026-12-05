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
  Lock,
  LayoutDashboard,
  Contact,
  UserCog,
  Target,
  Handshake,
  ListChecks,
  MessagesSquare,
  BarChart3,
  Package,
  CalendarDays,
  GraduationCap,
  Stethoscope,
  MapPinned,
  TrendingUp,
  Landmark,
} from 'lucide-react';
import { getModules, activateModule, deactivateModule } from '../../../services/moduleService';
import ModuleDetailsModal from './ModuleDetailsModal';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import UiEmpty from '../../../components/ui/UiEmpty';
import Modal from '../../../components/ui/Modal';

const MODULE_ICONS = {
  dashboard: LayoutDashboard,
  contacts: Contact,
  users_roles: UserCog,
  lead_management: Target,
  deals: Handshake,
  tasks: ListChecks,
  communication: MessagesSquare,
  reports: BarChart3,
  catalog: Package,
  meetings: CalendarDays,
  education: GraduationCap,
  healthcare: Stethoscope,
  field_sales: MapPinned,
  sales_operations: TrendingUp,
  banking: Landmark,
};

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

  const allVisible = [...baseGroup, ...commonGroup, ...industryGroup];
  const activeCount = allVisible.filter((m) => m.active).length;
  const totalCount = allVisible.length;
  const groups = [
    { key: 'BASE', title: 'Base', tag: 'Mandatory core CRM', items: baseGroup, tone: 'violet', icon: Shield },
    { key: 'COMMON', title: 'Common', tag: 'Cross-industry reusable', items: commonGroup, tone: 'orange', icon: Layers },
    { key: 'INDUSTRY', title: 'Industry', tag: 'Industry-specific capabilities', items: industryGroup, tone: 'ok', icon: Building2 },
  ];
  const categoryCounts = {
    ALL: (metrics.baseModules || 0) + (metrics.commonModules || 0) + (metrics.industryModules || 0),
    BASE: metrics.baseModules || 0,
    COMMON: metrics.commonModules || 0,
    INDUSTRY: metrics.industryModules || 0,
  };

  return (
    <div className="ml-lib">
      {/* Catalogue overview */}
      <section className="ml-overview">
        <div className="ml-overview-main">
          <span className="ml-eyebrow">Catalogue</span>
          <div className="ml-overview-figure">
            <strong>{totalCount}</strong>
            <span>modules in view · <b>{activeCount}</b> active · <b>{totalCount - activeCount}</b> inactive</span>
          </div>
          <div className="ml-mix" aria-hidden="true">
            {groups.map((g) => (
              <i key={g.key} className={`ml-tone--${g.tone}`} style={{ flexGrow: g.items.length || 0.0001 }} />
            ))}
          </div>
          <ul className="ml-mix-legend">
            {groups.map((g) => (
              <li key={g.key}>
                <i className={`ml-tone--${g.tone}`} />
                {g.title}
                <b>{g.items.length}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className="ml-overview-side">
          <div><CheckCircle2 size={16} /><b>{activeCount}</b><span>Active</span></div>
          <div><XCircle size={16} /><b>{totalCount - activeCount}</b><span>Inactive</span></div>
          <div><Shield size={16} /><b>{baseGroup.length}</b><span>Locked core</span></div>
        </div>
      </section>

      {/* Filters */}
      <section className="ml-filters">
        <div className="ml-filters-row">
          <div className="ui-search ml-search">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search modules by name, code, or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search modules"
            />
          </div>
          <select className="ui-select" value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)} aria-label="Status">
            <option value="ALL">Status: All</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
          <select className="ui-select" value={selectedCore} onChange={(e) => setSelectedCore(e.target.value)} aria-label="Type">
            <option value="ALL">Type: All</option>
            <option value="true">Core only</option>
            <option value="false">Non-core</option>
          </select>
          {(selectedCategory === 'ALL' || selectedCategory === 'INDUSTRY') && (
            <select className="ui-select" value={selectedIndustry} onChange={(e) => setSelectedIndustry(e.target.value)} aria-label="Industry">
              <option value="ALL">Industry: All sectors</option>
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
        <div className="ml-filters-row ml-filters-row--split">
          <SegmentedTabs
            size="sm"
            label="Category"
            value={selectedCategory}
            onChange={setSelectedCategory}
            options={['ALL', 'BASE', 'COMMON', 'INDUSTRY'].map((cat) => ({
              value: cat,
              label: cat === 'ALL' ? 'All categories' : cat.charAt(0) + cat.slice(1).toLowerCase(),
              count: categoryCounts[cat],
            }))}
          />
          <div className="ml-expand">
            <button
              type="button"
              className="ui-btn ui-btn--ghost ui-btn--sm"
              onClick={() => {
                const allExpanded = {};
                rootModules.forEach((m) => { allExpanded[m.code] = true; });
                setExpandedParents(allExpanded);
              }}
            >
              <ChevronDown size={14} /> Expand all
            </button>
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setExpandedParents({})}>
              <ChevronRight size={14} /> Collapse all
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="ml-alert" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="ml-skeleton" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} />)}
        </div>
      ) : totalCount === 0 ? (
        <div className="ui-card">
          <UiEmpty icon={Boxes} title="No modules found" text="No platform modules matched the search or filter criteria." />
        </div>
      ) : (
        groups
          .filter((g) => (selectedCategory === 'ALL' || selectedCategory === g.key) && g.items.length > 0)
          .map((g) => (
            <section key={g.key} className={`ml-group ml-tone--${g.tone}`}>
              <header className="ml-group-head">
                <span className="ml-group-icon"><g.icon size={16} /></span>
                <h2>{g.title}</h2>
                <span className="ml-group-tag">{g.tag}</span>
                <small>{g.items.length} module{g.items.length === 1 ? '' : 's'}</small>
              </header>
              <div className="ml-tiles">
                {/* Note: BFSI and Software / IT Business are filtered out of industryGroup */}
                {g.items.map((mod) => renderModuleTile(mod))}
              </div>
            </section>
          ))
      )}

      {/* Deactivate confirmation */}
      <Modal
        open={Boolean(deactivateConfirmTarget)}
        onClose={() => setDeactivateConfirmTarget(null)}
        title="Deactivate platform module"
        footer={(
          <>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setDeactivateConfirmTarget(null)}>Cancel</button>
            <button
              type="button"
              className="ui-btn ui-btn--danger"
              onClick={handleConfirmDeactivate}
              disabled={actionLoadingId === deactivateConfirmTarget?.id}
            >
              <Power size={14} />
              {actionLoadingId === deactivateConfirmTarget?.id ? 'Deactivating...' : 'Confirm deactivate'}
            </button>
          </>
        )}
      >
        {deactivateConfirmTarget && (
          <div className="ml-confirm">
            <span className="ml-confirm-icon"><AlertTriangle size={20} /></span>
            <div>
              <p>Disable <strong>{deactivateConfirmTarget.name}</strong> globally across ONE CRM?</p>
              <small>This may make related child features or tenant assignments unavailable until re-activated.</small>
            </div>
          </div>
        )}
      </Modal>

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

  function renderStatusControl(mod, compact = false) {
    const isCore = Boolean(mod.is_core) || mod.category_code === 'BASE';
    if (isCore) {
      return (
        <span className="ml-locked" title="Required module — cannot be disabled">
          <Lock size={12} /> {compact ? '' : 'Locked'}
        </span>
      );
    }
    return (
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(mod.active)}
        aria-label={`${mod.active ? 'Deactivate' : 'Activate'} ${mod.name}`}
        className={`ml-switch ${mod.active ? 'is-on' : ''}`}
        onClick={() => handleToggleStatus(mod)}
        disabled={actionLoadingId === mod.id}
      >
        <i />
      </button>
    );
  }

  function renderChildList(children, nested = false) {
    return (
      <ul className={`ml-children ${nested ? 'is-nested' : ''}`}>
        {children.map((child) => (
          <li key={child.id} className={child.active ? '' : 'is-off'}>
            <div className="ml-child-row">
              <div>
                <b>{child.name}</b>
                <small>{child.code} · {child.tenant_count || 0} tenants</small>
              </div>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => setSelectedModule(child)} aria-label={`Details for ${child.name}`}>
                <Info size={14} />
              </button>
              {renderStatusControl(child, true)}
            </div>
            {child.children && child.children.length > 0 && renderChildList(child.children, true)}
          </li>
        ))}
      </ul>
    );
  }

  function renderModuleTile(mod) {
    const isCore = Boolean(mod.is_core) || mod.category_code === 'BASE';
    const hasChildren = mod.children && mod.children.length > 0;
    const isExpanded = expandedParents[mod.code] ?? false;
    const industries = mod.configuration?.industries || [];
    const Icon = MODULE_ICONS[mod.code] || Boxes;

    return (
      <article key={mod.id} className={`ml-tile ${mod.active ? '' : 'is-off'}`}>
        <header className="ml-tile-head">
          <span className="ml-tile-icon"><Icon size={20} /></span>
          <div className="ml-tile-status">
            <span className={`ml-dot ${mod.active ? 'is-on' : ''}`}>{actionLoadingId === mod.id ? 'Saving…' : mod.active ? 'Active' : 'Inactive'}</span>
            {renderStatusControl(mod)}
          </div>
        </header>

        <div className="ml-tile-body">
          <h3>{mod.name}</h3>
          <code>{mod.code}</code>
          <p>{mod.description || 'No description provided.'}</p>
          <div className="ml-tile-tags">
            {isCore && <span className="ml-tag ml-tag--core"><Shield size={11} /> Required core</span>}
            {industries.map((ind) => <span key={ind} className="ml-tag">{ind.replace(/_/g, ' ')}</span>)}
          </div>
        </div>

        <footer className="ml-tile-foot">
          <span><Users size={13} /> {mod.tenant_count || 0} tenant{mod.tenant_count === 1 ? '' : 's'}</span>
          {hasChildren && (
            <button type="button" className="ml-children-btn" onClick={() => toggleExpand(mod.code)} aria-expanded={isExpanded}>
              <FolderTree size={13} /> {mod.children.length} feature{mod.children.length === 1 ? '' : 's'}
              {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          )}
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm ml-details" onClick={() => setSelectedModule(mod)}>
            <Info size={14} /> Details
          </button>
        </footer>

        {hasChildren && isExpanded && renderChildList(mod.children)}
      </article>
    );
  }
}
