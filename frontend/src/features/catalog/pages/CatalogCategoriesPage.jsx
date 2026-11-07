/**
 * frontend/src/features/catalog/pages/CatalogCategoriesPage.jsx
 *
 * Categories and sub-categories for the catalogue: add, edit, move under
 * another category, reorder, switch off. A category that still has items or
 * sub-categories can't be deleted.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, CornerDownRight, Folder, FolderPlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import useCatalogStore from '../store/useCatalogStore';
import CategoryTreeSelect from '../components/CategoryTreeSelect';
import { canDo, categoriesForType, categoryTotals, descendantIds, flattenCategoryTree } from '../catalogHelpers';
import '../catalog.css';

const EMPTY_FORM = { name: '', description: '', parent_id: '', is_active: true, type_ids: [] };

export default function CatalogCategoriesPage() {
  const navigate = useNavigate();
  const {
    settings, categories, fetchSettings, fetchCategories, createCategory, updateCategory, deleteCategory, reorderCategories, isSaving,
  } = useCatalogStore();

  const [search, setSearch] = useState('');
  // Product type tab: '' = all categories.
  const [typeFilter, setTypeFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    fetchSettings();
    fetchCategories();
  }, [fetchSettings, fetchCategories]);

  const plural = 'products';
  const canCreate = canDo(settings, 'categories', 'create');
  const canEdit = canDo(settings, 'categories', 'edit');
  const canDelete = canDo(settings, 'categories', 'delete');
  const types = settings.types || [];
  const typeName = useMemo(() => new Map((settings.types || []).map((t) => [t.type_id, t.name])), [settings.types]);
  const scoped = useMemo(() => categoriesForType(categories, typeFilter), [categories, typeFilter]);
  const tree = useMemo(() => flattenCategoryTree(scoped), [scoped]);
  // Products in each category including its sub-categories.
  const totals = useMemo(() => categoryTotals(categories), [categories]);
  const byId = useMemo(() => new Map(categories.map((c) => [c.category_id, c])), [categories]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tree;
    return tree.filter((c) => [c.name, c.description].some((v) => v?.toLowerCase().includes(q)));
  }, [tree, search]);

  const siblingsOf = (cat) => tree.filter((c) => (c.parent_id || null) === (cat.parent_id || null));

  const openAdd = (parentId = '') => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, parent_id: parentId });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setForm({
      name: cat.name || '',
      description: cat.description || '',
      parent_id: cat.parent_id || '',
      is_active: cat.is_active ?? true,
      type_ids: cat.type_ids || [],
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setFormError('');
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      parent_id: form.parent_id || null,
      is_active: form.is_active,
      type_ids: form.type_ids,
    };
    try {
      if (editing) {
        await updateCategory(editing.category_id, payload);
        toast.success(`'${payload.name}' saved.`);
      } else {
        await createCategory(payload);
        toast.success(`'${payload.name}' added.`);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err.message);
    }
  };

  const handleToggle = async (cat) => {
    try {
      await updateCategory(cat.category_id, { is_active: !cat.is_active });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleMove = async (cat, direction) => {
    const siblings = siblingsOf(cat);
    const index = siblings.findIndex((c) => c.category_id === cat.category_id);
    const target = index + direction;
    if (target < 0 || target >= siblings.length) return;
    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    try {
      await reorderCategories(reordered.map((c, i) => ({ category_id: c.category_id, sort_order: i + 1 })));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (cat) => {
    if (!window.confirm(`Delete the category '${cat.name}'?`)) return;
    try {
      await deleteCategory(cat.category_id);
      toast.success(`'${cat.name}' deleted.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const excluded = editing ? descendantIds(categories, editing.category_id) : null;

  return (
    <div className="catalog-container">
      <div className="catalog-header">
        <div>
          <button type="button" className="btn-catalog-secondary" style={{ marginBottom: '10px' }} onClick={() => navigate('/module/catalog')}>
            <ArrowLeft size={14} /> Back to products
          </button>
          <div className="catalog-title-wrap">
            <span className="catalog-eyebrow">Catalogue</span>
            <h1>Categories</h1>
            <p>Group your {plural} into categories and sub-categories.</p>
          </div>
        </div>
        {canCreate && (
          <button type="button" className="btn-catalog-primary" onClick={() => openAdd()}>
            <Plus size={16} /> Add category
          </button>
        )}
      </div>

      {types.length > 1 && (
        <div className="catalog-pill-tabs catalog-type-tabs" role="tablist" aria-label="Product types">
          <button type="button" role="tab" aria-selected={!typeFilter} className={`catalog-pill-tab ${!typeFilter ? 'active' : ''}`} onClick={() => setTypeFilter('')}>
            All <span className="catalog-tab-count">{categories.length}</span>
          </button>
          {types.map((t) => (
            <button key={t.type_id} type="button" role="tab" aria-selected={typeFilter === t.type_id}
              className={`catalog-pill-tab ${typeFilter === t.type_id ? 'active' : ''}`} onClick={() => setTypeFilter(t.type_id)}>
              {t.name} <span className="catalog-tab-count">{categoriesForType(categories, t.type_id).length}</span>
            </button>
          ))}
        </div>
      )}

      <div className="catalog-toolbar-card">
        <div className="catalog-toolbar-row">
          <div className="catalog-search-wrap">
            <Search size={15} />
            <input
              type="text"
              className="catalog-search-input"
              placeholder="Search categories…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search categories"
            />
          </div>
          <span className="catalog-muted">
            {search ? `${rows.length} of ${categories.length}` : categories.length} categor{categories.length === 1 ? 'y' : 'ies'}
          </span>
        </div>
      </div>

      <div className="catalog-table-card">
        <div className="catalog-table-wrapper">
          <table className="catalog-table">
            <thead>
              <tr>
                <th>Category</th>
                {types.length > 1 && <th>Used for</th>}
                <th style={{ textAlign: 'right' }}>Products</th>
                <th>Status</th>
                <th style={{ width: '210px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={types.length > 1 ? 5 : 4} className="catalog-empty-cell">
                    <Folder size={30} />
                    <strong>{search ? 'No categories match your search' : 'No categories yet'}</strong>
                    {!search && canCreate && (
                      <button type="button" className="btn-catalog-primary" onClick={() => openAdd()}>
                        <Plus size={15} /> Add category
                      </button>
                    )}
                  </td>
                </tr>
              ) : rows.map((cat) => {
                const siblings = siblingsOf(cat);
                const index = siblings.findIndex((c) => c.category_id === cat.category_id);
                const parent = cat.parent_id ? byId.get(cat.parent_id) : null;
                return (
                  <tr key={cat.category_id} className={cat.is_active ? '' : 'is-muted'}>
                    <td>
                      <div className="catalog-tree-cell" style={{ paddingLeft: search ? 0 : `${cat.depth * 22}px` }}>
                        {cat.depth > 0 && !search ? <CornerDownRight size={14} className="catalog-tree-branch" /> : <Folder size={16} className="catalog-tree-icon" />}
                        <div>
                          <strong className="catalog-strong">{cat.name}</strong>
                          {search && parent && <div className="catalog-muted">in {parent.name}</div>}
                          {cat.description && <div className="catalog-muted catalog-ellipsis">{cat.description}</div>}
                        </div>
                      </div>
                    </td>
                    {types.length > 1 && (
                      <td className="catalog-options-cell">
                        {cat.type_ids?.length
                          ? cat.type_ids.map((id) => <span key={id} className="catalog-type-chip">{typeName.get(id) || '—'}</span>)
                          : <span className="catalog-muted">All types</span>}
                      </td>
                    )}
                    <td style={{ textAlign: 'right' }}>
                      {totals.get(cat.category_id) ? (
                        <button
                          type="button"
                          className="catalog-count is-link"
                          title={`Show the ${plural} in ${cat.name}${cat.child_count ? ' and its sub-categories' : ''}`}
                          onClick={() => navigate(`/module/catalog?category=${cat.category_id}`)}
                        >
                          {totals.get(cat.category_id)}
                        </button>
                      ) : (
                        <span className="catalog-count">0</span>
                      )}
                    </td>
                    <td>
                      <button type="button" className={`catalog-status-btn ${cat.is_active ? 'active' : 'inactive'}`} onClick={() => handleToggle(cat)} title="Click to switch on / off" disabled={!canEdit}>
                        {cat.is_active ? 'Active' : 'Off'}
                      </button>
                    </td>
                    <td>
                      <div className="catalog-row-actions is-end">
                      {!search && canEdit && (
                        <>
                          <button type="button" className="btn-icon-action" title="Move up" disabled={index <= 0} onClick={() => handleMove(cat, -1)}><ArrowUp size={13} /></button>
                          <button type="button" className="btn-icon-action" title="Move down" disabled={index === siblings.length - 1} onClick={() => handleMove(cat, 1)}><ArrowDown size={13} /></button>
                        </>
                      )}
                      {canCreate && <button type="button" className="btn-icon-action" title="Add sub-category" onClick={() => openAdd(cat.category_id)}><FolderPlus size={14} /></button>}
                      {canEdit && <button type="button" className="btn-icon-action" title="Edit" onClick={() => openEdit(cat)}><Pencil size={14} /></button>}
                      {canDelete && <button
                        type="button"
                        className="btn-icon-action danger"
                        title={cat.item_count || cat.child_count ? 'Move its items and sub-categories first' : 'Delete'}
                        disabled={Boolean(cat.item_count || cat.child_count)}
                        onClick={() => handleDelete(cat)}
                      >
                        <Trash2 size={14} />
                      </button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="catalog-modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="catalog-modal" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="catalog-modal-header">
              <h2>{editing ? 'Edit category' : form.parent_id ? 'Add sub-category' : 'Add category'}</h2>
              <button type="button" className="btn-icon-action" onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="catalog-modal-body">
                {formError && <div className="catalog-alert error">{formError}</div>}
                <div className="catalog-form-group">
                  <label htmlFor="cat-name">Name <span className="required">*</span></label>
                  <input id="cat-name" type="text" className="catalog-form-input" value={form.name} maxLength={160}
                    onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
                </div>
                <div className="catalog-form-group">
                  <label htmlFor="cat-parent">Inside</label>
                  <CategoryTreeSelect id="cat-parent" categories={categories} value={form.parent_id} excludeIds={excluded}
                    emptyLabel="Top level (no parent)" onChange={(v) => setForm({ ...form, parent_id: v || '' })} />
                </div>
                                <div className="catalog-form-group">
                  <label htmlFor="cat-desc">Description (optional)</label>
                  <textarea id="cat-desc" className="catalog-form-textarea" style={{ minHeight: '70px' }} value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                {types.length > 1 && (
                  <div className="catalog-form-group">
                    <label>Used for</label>
                    <div className="catalog-check-list">
                      {types.map((t) => {
                        const on = form.type_ids.includes(t.type_id);
                        return (
                          <label key={t.type_id} className={on ? 'is-on' : ''}>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => setForm({
                                ...form,
                                type_ids: on ? form.type_ids.filter((id) => id !== t.type_id) : [...form.type_ids, t.type_id],
                              })}
                            />
                            {t.name}
                          </label>
                        );
                      })}
                    </div>
                    <small className="catalog-muted">Leave all unticked to use it for every product type.</small>
                  </div>
                )}
                <label className="catalog-switch-label">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                  Active (shown when adding {plural})
                </label>
              </div>
              <div className="catalog-modal-footer">
                <button type="button" className="btn-catalog-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-catalog-primary" disabled={isSaving}>{editing ? 'Save' : 'Add'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
