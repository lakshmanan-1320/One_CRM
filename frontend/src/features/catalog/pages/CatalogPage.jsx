/**
 * frontend/src/features/catalog/pages/CatalogPage.jsx
 *
 * Products & Services: browse like an enterprise CRM product list.
 *  - Left panel: product types and the category tree, each with counts.
 *  - Summary cards: products per type.
 *  - Table: standard columns; a type's own fields only via "Columns"
 *    (remembered per type in this browser).
 *  - Click a row to open the product page.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Package, Plus, Search, Upload, Download, Settings as SettingsIcon, Edit2, Trash2, ChevronLeft, ChevronRight, RotateCcw, LayoutGrid, Rows3, FolderTree,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import useCatalogStore from '../store/useCatalogStore';
import CatalogItemModal from '../components/CatalogItemModal';
import CatalogImportModal from '../components/CatalogImportModal';
import CatalogSidePanel from '../components/CatalogSidePanel';
import ColumnChooser from '../components/ColumnChooser';
import CatalogFilters from '../components/CatalogFilters';
import {
  canDo, categoriesForType, fieldDisplay, fieldsForType, filterableFields, formatMoney, loadColumnChoice, optionLabel, saveColumnChoice,
} from '../catalogHelpers';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { StatusChip } from '../../../components/ui/StatusChip';
import '../catalog.css';
import '../catalog-pages.css';

export default function CatalogPage() {
  const navigate = useNavigate();
  const {
    items, total, categories, settings, filters, isLoading,
    fetchItems, fetchSettings, setFilters, toggleItemStatus, deleteItem, exportItems, updateStatus,
    lookupOptions, fetchLookupOptions,
  } = useCatalogStore();

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [view, setView] = useState(() => { try { return window.localStorage.getItem('catalog.view') || 'grid'; } catch { return 'grid'; } });
  useEffect(() => { try { window.localStorage.setItem('catalog.view', view); } catch { /* ignore */ } }, [view]);

  // ?category=<id> (from Categories) opens the list filtered to that category.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    fetchSettings();
    const category = searchParams.get('category');
    if (category) {
      fetchItems({ category_id: category, type_id: '', status: 'ALL', offset: 0 });
      setSearchParams({}, { replace: true });
    } else {
      fetchItems();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setSearchInput(filters.search || '');
  }, [filters.search]);

  const types = useMemo(() => settings.types || [], [settings.types]);
  const currentType = types.find((t) => t.type_id === filters.type_id) || null;

  // What this person may do (Client Admins: everything).
  const canCreate = canDo(settings, 'products', 'create');
  const canEdit = canDo(settings, 'products', 'edit');
  const canDelete = canDo(settings, 'products', 'delete');
  const canSettings = canDo(settings, 'settings', 'view');

  // Filters from fields marked "Use as filter".
  const filterFields = useMemo(() => filterableFields(settings, currentType), [settings, currentType]);
  useEffect(() => {
    filterFields.filter((f) => f.type === 'lookup' && f.source).forEach((f) => fetchLookupOptions(f.source));
  }, [filterFields, fetchLookupOptions]);
  const isArchived = filters.status === 'archived';

  // Extra columns: a type's fields (shared fields always available).
  const choosableFields = useMemo(
    () => (currentType ? fieldsForType(settings, currentType) : settings.field_definitions || []),
    [settings, currentType]
  );
  const columnScope = currentType ? currentType.type_key : 'all';
  const [columnKeys, setColumnKeys] = useState([]);
  useEffect(() => {
    // Default: the fields marked "Show in list"; afterwards, the person's own choice.
    const saved = loadColumnChoice(columnScope);
    setColumnKeys(saved || choosableFields.filter((f) => f.show_in_table).map((f) => f.key));
  }, [columnScope, choosableFields]);
  const extraColumns = choosableFields.filter((f) => columnKeys.includes(f.key));
  const changeColumns = (keys) => {
    setColumnKeys(keys);
    saveColumnChoice(columnScope, keys);
  };

  useEffect(() => {
    extraColumns.filter((f) => f.type === 'lookup' && f.source).forEach((f) => fetchLookupOptions(f.source));
  }, [extraColumns, fetchLookupOptions]);
  const lookupLabels = useMemo(() => {
    const map = {};
    Object.entries(lookupOptions || {}).forEach(([source, opts]) => {
      map[source] = Object.fromEntries((opts || []).map((o) => [String(o.value), o.label]));
    });
    return map;
  }, [lookupOptions]);

  const showType = !currentType && types.length > 1;
  const title = currentType ? currentType.name : 'Products & Services';
  const addLabel = currentType ? `Add ${currentType.name.toLowerCase()}` : 'Add product';
  const isFiltered = Boolean(filters.search || filters.category_id)
    || Object.entries(filters).some(([k, v]) => k.startsWith('cf_') && v !== '' && v !== undefined && v !== null);
  const summaryTypes = types.filter((t) => t.is_active || t.item_count > 0);

  const limit = Number(filters.limit) || 20;
  const offset = Number(filters.offset) || 0;
  const from = total ? offset + 1 : 0;
  const to = Math.min(offset + limit, total);

  const chooseType = (typeId) => {
    const keepCategory = !filters.category_id || categoriesForType(categories, typeId).some((c) => c.category_id === filters.category_id);
    const clearFieldFilters = Object.fromEntries(Object.keys(filters).filter((k) => k.startsWith('cf_')).map((k) => [k, '']));
    setFilters({ ...clearFieldFilters, type_id: typeId || '', category_id: keepCategory ? filters.category_id : '' });
  };

  const openProduct = (item) => navigate(`/module/catalog/products/${item.item_id}`);

  const handleEdit = (e, item) => {
    e.stopPropagation();
    setEditingItem(item);
    setItemModalOpen(true);
  };

  const handleDelete = async (e, item) => {
    e.stopPropagation();
    if (!window.confirm(`Archive "${item.name}"? It will no longer appear in your lists.`)) return;
    try {
      await deleteItem(item.item_id);
      toast.success(`'${item.name}' archived.`);
    } catch (err) {
      toast.error(err.message || 'Could not archive it.');
    }
  };

  const handleToggle = async (e, item) => {
    e.stopPropagation();
    try {
      await toggleItemStatus(item.item_id, item.status);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRestore = async (e, item) => {
    e.stopPropagation();
    try {
      await updateStatus(item.item_id, 'active');
      toast.success(`'${item.name}' restored.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleExport = async () => {
    try {
      setIsExporting(true);
      await exportItems();
    } catch (err) {
      toast.error(err.message || 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const totalAll = summaryTypes.reduce((sum, t) => sum + (Number(t.item_count) || 0), 0);
  const statusTone = (status) => (status === 'active' ? 'ok' : status === 'archived' ? 'muted' : 'warn');
  const statusLabel = (status) => (status === 'active' ? 'Active' : status === 'archived' ? 'Archived' : 'Inactive');
  const newProduct = () => { setEditingItem(null); setItemModalOpen(true); };

  const renderStatus = (item) => (item.status === 'archived' || !canEdit
    ? <StatusChip tone={statusTone(item.status)} label={statusLabel(item.status)} dot />
    : <button type="button" className={`cg-status ${item.status === 'active' ? 'is-on' : ''}`} onClick={(e) => handleToggle(e, item)} title="Click to switch" aria-label={`Mark ${item.name} ${item.status === 'active' ? 'inactive' : 'active'}`}><i />{statusLabel(item.status)}</button>);

  const renderActions = (item) => (item.status === 'archived'
    ? canEdit && <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={(e) => handleRestore(e, item)}><RotateCcw size={13} /> Restore</button>
    : <>
      {canEdit && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit" aria-label={`Edit ${item.name}`} onClick={(e) => handleEdit(e, item)}><Edit2 size={15} /></button>}
      {canDelete && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm cg-danger" title="Archive" aria-label={`Archive ${item.name}`} onClick={(e) => handleDelete(e, item)}><Trash2 size={15} /></button>}
    </>);

  return (
    <div className="ui-page catalog-container cg-page">
      <PageHeader
        crumbs={['Catalogue', currentType ? currentType.name : 'Products & Services']}
        title={title}
        subtitle="Everything you sell, ready to use on leads, quotations and reports."
        icon={Package}
        actions={<>
          {canCreate && <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setImportModalOpen(true)}><Upload size={15} /> Import</button>}
          <button type="button" className="ui-btn ui-btn--secondary" onClick={handleExport} disabled={isExporting}><Download size={15} /> {isExporting ? 'Exporting…' : 'Export'}</button>
          {canSettings && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon" title="Catalogue settings" aria-label="Catalogue settings" onClick={() => navigate('/module/catalog/settings')}><SettingsIcon size={16} /></button>}
          {canCreate && <button type="button" className="ui-btn ui-btn--primary" onClick={newProduct}><Plus size={15} /> {addLabel}</button>}
        </>}
      />

      {summaryTypes.length > 0 && (
        <div className="cg-types" role="group" aria-label="Product types">
          {summaryTypes.map((t, index) => {
            const share = totalAll ? Math.round(((Number(t.item_count) || 0) / totalAll) * 100) : 0;
            return <button key={t.type_id} type="button" aria-pressed={filters.type_id === t.type_id} className={`cg-type ${filters.type_id === t.type_id ? 'is-on' : ''}`} onClick={() => chooseType(filters.type_id === t.type_id ? '' : t.type_id)}>
              <span className={`cg-type-icon t${index % 4}`}><Package size={17} /></span>
              <span className="cg-type-text"><b>{t.name}</b><small>{share}% of catalogue</small></span>
              <em>{t.item_count ?? 0}</em>
              <span className="cg-type-bar"><i style={{ width: `${share}%` }} /></span>
            </button>;
          })}
        </div>
      )}

      <div className="catalog-browse cg-browse">
        <CatalogSidePanel
          types={types}
          categories={categories}
          typeId={filters.type_id || ''}
          categoryId={filters.category_id || ''}
          onTypeChange={chooseType}
          onCategoryChange={(id) => setFilters({ category_id: id || '' })}
        />

        <div className="catalog-browse-main">
          <div className="ui-card cg-toolbar">
            <form onSubmit={(e) => { e.preventDefault(); setFilters({ search: searchInput.trim() }); }} className="ui-search cg-search">
              <Search size={15} />
              <input type="text" placeholder="Search by name, code or details…" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} aria-label="Search products" />
            </form>
            <SegmentedTabs size="sm" label="Status" value={filters.status} onChange={(value) => setFilters({ status: value })}
              options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'ALL', label: 'All' }, { value: 'archived', label: 'Archived' }]} />
            <div className="cg-view" role="group" aria-label="Layout">
              <button type="button" className={view === 'grid' ? 'is-on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')} title="Card grid"><LayoutGrid size={15} /></button>
              <button type="button" className={view === 'table' ? 'is-on' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')} title="Table"><Rows3 size={15} /></button>
            </div>
            {view === 'table' && <ColumnChooser fields={choosableFields} selected={columnKeys} onChange={changeColumns} />}
            <CatalogFilters fields={filterFields} filters={filters} onChange={(patch) => setFilters(patch)} lookupOptions={lookupOptions} />
          </div>

          {isLoading ? (
            <div className="ui-card cg-state"><div className="spinner" /><p>Loading…</p></div>
          ) : items.length === 0 ? (
            <div className="ui-card cg-state">
              <span className="cg-state-icon"><Package size={26} /></span>
              <h3>{isArchived ? 'No archived products' : isFiltered ? 'Nothing matches these filters' : `No ${title.toLowerCase()} yet`}</h3>
              <p>{isArchived ? 'Products you archive appear here and can be restored.' : isFiltered ? 'Try clearing the search or filters.' : 'Add your first one, or import a list from Excel.'}</p>
              {canCreate && !isArchived && <div className="cg-state-actions">
                <button type="button" className="ui-btn ui-btn--primary" onClick={newProduct}><Plus size={15} /> {addLabel}</button>
                <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setImportModalOpen(true)}><Upload size={15} /> Import from Excel</button>
              </div>}
            </div>
          ) : view === 'grid' ? (
            <div className="cg-grid">
              {items.map((item) => (
                <article key={item.item_id} className={`ui-card cg-product ${item.status !== 'active' ? 'is-dim' : ''}`} onClick={() => openProduct(item)} tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') openProduct(item); }} aria-label={`Open ${item.name}`}>
                  <header>
                    <span className="cg-product-mark" aria-hidden="true">{(item.name || '?').slice(0, 2)}</span>
                    {showType && <span className="cg-chip">{item.type_name || '—'}</span>}
                  </header>
                  <h3>{item.name}</h3>
                  <p className="cg-product-meta">{item.code && <code>{item.code}</code>}<span><FolderTree size={12} /> {item.category_name || 'No category'}</span></p>
                  <div className="cg-price"><b>{formatMoney(item.base_price, item.currency || settings.currency)}</b>{item.billing_type && <small>{optionLabel(settings.billing_types, item.billing_type)}</small>}</div>
                  {extraColumns.length > 0 && <dl className="cg-fields">{extraColumns.slice(0, 3).map((col) => <div key={col.key}><dt>{col.label}</dt><dd>{fieldDisplay(col, item.custom_fields?.[col.key], lookupLabels)}</dd></div>)}</dl>}
                  <footer onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    {renderStatus(item)}
                    <div className="cg-actions">{renderActions(item)}</div>
                  </footer>
                </article>
              ))}
            </div>
          ) : (
            <div className="ui-card ui-card--flush cg-table-card">
              <div className="ui-table-wrap">
                <table className="ui-table cg-table">
                  <thead>
                    <tr>
                      <th>Name & code</th>
                      {showType && <th>Type</th>}
                      <th>Category</th>
                      <th>Price</th>
                      {extraColumns.map((col) => <th key={col.key}>{col.label}</th>)}
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.item_id} onClick={() => openProduct(item)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') openProduct(item); }} title="Open product">
                        <td><div className="cg-name"><b>{item.name}</b>{item.code && <code>{item.code}</code>}</div></td>
                        {showType && <td><b className="cg-chip">{item.type_name || '—'}</b></td>}
                        <td><b className="cg-cell">{item.category_name || 'No category'}</b></td>
                        <td><div className="cg-name"><b>{formatMoney(item.base_price, item.currency || settings.currency)}</b>{item.billing_type && <small>{optionLabel(settings.billing_types, item.billing_type)}</small>}</div></td>
                        {extraColumns.map((col) => <td key={col.key}><b className="cg-cell">{fieldDisplay(col, item.custom_fields?.[col.key], lookupLabels)}</b></td>)}
                        <td onClick={(e) => e.stopPropagation()}>{renderStatus(item)}</td>
                        <td onClick={(e) => e.stopPropagation()}><div className="cg-actions is-end">{renderActions(item)}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!isLoading && items.length > 0 && <div className="cg-pages">
            <span>{from}–{to} of {total}</span>
            {total > limit && <div>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={offset === 0} onClick={() => setFilters({ offset: Math.max(0, offset - limit) })}><ChevronLeft size={14} /> Previous</button>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={to >= total} onClick={() => setFilters({ offset: offset + limit })}>Next <ChevronRight size={14} /></button>
            </div>}
          </div>}
        </div>
      </div>

      <CatalogItemModal isOpen={itemModalOpen} onClose={() => setItemModalOpen(false)} item={editingItem} defaultTypeId={filters.type_id || null} />
      <CatalogImportModal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} />
    </div>
  );
}
