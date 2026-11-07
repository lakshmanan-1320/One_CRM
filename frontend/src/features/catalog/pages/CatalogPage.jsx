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
  Package, Plus, Search, Upload, Download, Settings as SettingsIcon, Edit2, Trash2, ChevronLeft, ChevronRight, RotateCcw,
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
import '../catalog.css';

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

  return (
    <div className="catalog-container">
      <div className="catalog-header">
        <div className="catalog-title-wrap">
          <span className="catalog-eyebrow">Catalogue</span>
          <h1>{title}</h1>
          <p>Everything you sell, ready to use on leads, quotations and reports.</p>
        </div>
        <div className="catalog-actions-bar">
          {canCreate && <button type="button" className="btn-catalog-secondary" onClick={() => setImportModalOpen(true)}><Upload size={14} /> Import</button>}
          <button type="button" className="btn-catalog-secondary" onClick={handleExport} disabled={isExporting}><Download size={14} /> {isExporting ? 'Exporting…' : 'Export'}</button>
          {canSettings && <button type="button" className="btn-catalog-secondary" onClick={() => navigate('/module/catalog/settings')}><SettingsIcon size={14} /> Settings</button>}
          {canCreate && <button type="button" className="btn-catalog-primary" onClick={() => { setEditingItem(null); setItemModalOpen(true); }}><Plus size={16} /> {addLabel}</button>}
        </div>
      </div>

      {summaryTypes.length > 0 && (
        <div className="catalog-type-summary">
          {summaryTypes.map((t) => (
            <button key={t.type_id} type="button" className={`catalog-type-summary-card ${filters.type_id === t.type_id ? 'active' : ''}`} onClick={() => chooseType(filters.type_id === t.type_id ? '' : t.type_id)}>
              <span className="catalog-type-summary-value">{t.item_count ?? 0}</span>
              <span className="catalog-type-summary-label">{t.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="catalog-browse">
        <CatalogSidePanel
          types={types}
          categories={categories}
          typeId={filters.type_id || ''}
          categoryId={filters.category_id || ''}
          onTypeChange={chooseType}
          onCategoryChange={(id) => setFilters({ category_id: id || '' })}
        />

        <div className="catalog-browse-main">
          <div className="catalog-toolbar-card">
            <div className="catalog-toolbar-row">
              <form onSubmit={(e) => { e.preventDefault(); setFilters({ search: searchInput.trim() }); }} className="catalog-search-wrap">
                <Search size={16} />
                <input type="text" className="catalog-search-input" placeholder="Search by name, code or details…" value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)} aria-label="Search products" />
              </form>
              <div className="catalog-filter-group">
                <div className="catalog-pill-tabs">
                  {[['active', 'Active'], ['inactive', 'Inactive'], ['ALL', 'All'], ['archived', 'Archived']].map(([value, label]) => (
                    <button key={value} type="button" className={`catalog-pill-tab ${filters.status === value ? 'active' : ''}`} onClick={() => setFilters({ status: value })}>{label}</button>
                  ))}
                </div>
                <ColumnChooser fields={choosableFields} selected={columnKeys} onChange={changeColumns} />
              </div>
            </div>
            <CatalogFilters fields={filterFields} filters={filters} onChange={(patch) => setFilters(patch)} lookupOptions={lookupOptions} />
          </div>

          <div className="catalog-table-card">
            {isLoading ? (
              <div className="catalog-state-wrap"><div className="spinner" /><p>Loading…</p></div>
            ) : items.length === 0 ? (
              <div className="catalog-state-wrap">
                <Package size={38} />
                <h3>{isArchived ? 'No archived products' : isFiltered ? 'Nothing matches these filters' : `No ${title.toLowerCase()} yet`}</h3>
                <p>{isArchived ? 'Products you archive appear here and can be restored.' : isFiltered ? 'Try clearing the search or filters.' : 'Add your first one, or import a list from Excel.'}</p>
                {canCreate && !isArchived && (
                  <div style={{ marginTop: '10px', display: 'flex', gap: '8px' }}>
                    <button type="button" className="btn-catalog-primary" onClick={() => { setEditingItem(null); setItemModalOpen(true); }}><Plus size={15} /> {addLabel}</button>
                    <button type="button" className="btn-catalog-secondary" onClick={() => setImportModalOpen(true)}><Upload size={14} /> Import from Excel</button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="catalog-table-wrapper">
                  <table className="catalog-table catalog-table-clickable">
                    <thead>
                      <tr>
                        <th>Name & code</th>
                        {showType && <th>Type</th>}
                        <th>Category</th>
                        <th>Price</th>
                        {extraColumns.map((col) => <th key={col.key}>{col.label}</th>)}
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.item_id} onClick={() => openProduct(item)} tabIndex={0}
                          onKeyDown={(e) => { if (e.key === 'Enter') openProduct(item); }} title="Open product">
                          <td>
                            <div className="catalog-item-name">{item.name}</div>
                            {item.code && <span className="catalog-item-code">{item.code}</span>}
                          </td>
                          {showType && <td><span className="catalog-type-chip">{item.type_name || '—'}</span></td>}
                          <td><span className="catalog-cat-badge">{item.category_name || 'No category'}</span></td>
                          <td>
                            <span className="catalog-price-val">{formatMoney(item.base_price, item.currency || settings.currency)}</span>
                            {item.billing_type && <div className="catalog-muted" style={{ fontSize: '11.5px' }}>{optionLabel(settings.billing_types, item.billing_type)}</div>}
                          </td>
                          {extraColumns.map((col) => (
                            <td key={col.key} style={{ fontSize: '13px', color: '#334155' }}>{fieldDisplay(col, item.custom_fields?.[col.key], lookupLabels)}</td>
                          ))}
                          <td>
                            {item.status === 'archived' ? (
                              <span className="catalog-status-btn inactive">Archived</span>
                            ) : canEdit ? (
                              <button type="button" className={`catalog-status-btn ${item.status === 'active' ? 'active' : 'inactive'}`} onClick={(e) => handleToggle(e, item)} title="Click to switch">
                                {item.status === 'active' ? 'Active' : 'Inactive'}
                              </button>
                            ) : (
                              <span className={`catalog-status-btn ${item.status === 'active' ? 'active' : 'inactive'}`}>{item.status === 'active' ? 'Active' : 'Inactive'}</span>
                            )}
                          </td>
                          <td>
                            <div className="catalog-row-actions is-end">
                              {item.status === 'archived' ? (
                                canEdit && <button type="button" className="btn-catalog-secondary catalog-restore-btn" onClick={(e) => handleRestore(e, item)}><RotateCcw size={13} /> Restore</button>
                              ) : (
                                <>
                                  {canEdit && <button type="button" className="btn-icon-action" title="Edit" onClick={(e) => handleEdit(e, item)}><Edit2 size={15} /></button>}
                                  {canDelete && <button type="button" className="btn-icon-action danger" title="Archive" onClick={(e) => handleDelete(e, item)}><Trash2 size={15} /></button>}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="catalog-pagination">
                  <span className="catalog-muted">{from}–{to} of {total}</span>
                  {total > limit && (
                    <div className="catalog-row-actions">
                      <button type="button" className="btn-catalog-secondary" disabled={offset === 0} onClick={() => setFilters({ offset: Math.max(0, offset - limit) })}><ChevronLeft size={14} /> Previous</button>
                      <button type="button" className="btn-catalog-secondary" disabled={to >= total} onClick={() => setFilters({ offset: offset + limit })}>Next <ChevronRight size={14} /></button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <CatalogItemModal isOpen={itemModalOpen} onClose={() => setItemModalOpen(false)} item={editingItem} defaultTypeId={filters.type_id || null} />
      <CatalogImportModal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} />
    </div>
  );
}
