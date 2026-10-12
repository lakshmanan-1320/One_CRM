import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Database, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import './MasterDataPage.css';

const ENDPOINT = '/crm/master-data/task-categories';
const emptyForm = { name: '', description: '', isActive: true };
const unwrap = (response) => response.data?.data ?? response.data;
const MASTER_DATA_TABS = [{ id: 'task-categories', label: 'Task Category' }];
const PAGE_SIZE = 10;

function MasterDataPagination({ page, pageCount, onPageChange }) {
  return <div className="master-data-pagination" aria-label="Master data pages">
    <span>Page {page} of {pageCount} · 10 per page</span>
    <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
    {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
      <button key={number} type="button" className={page === number ? 'active' : ''}
        aria-current={page === number ? 'page' : undefined} onClick={() => onPageChange(number)}>{number}</button>
    ))}
    <button type="button" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>Next</button>
  </div>;
}

export default function MasterDataPage() {
  const [activeTab, setActiveTab] = useState(MASTER_DATA_TABS[0].id);
  const tabScrollerRef = useRef(null);
  const [tabScroll, setTabScroll] = useState({ canScrollLeft: false, canScrollRight: false });
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const loadCategories = useCallback(async () => {
    try {
      const response = await axiosClient.get(ENDPOINT);
      setCategories(unwrap(response) || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load task categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  const updateTabScroll = useCallback(() => {
    const scroller = tabScrollerRef.current;
    if (!scroller) return;
    setTabScroll({
      canScrollLeft: scroller.scrollLeft > 2,
      canScrollRight: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2,
    });
  }, []);

  useEffect(() => {
    updateTabScroll();
    window.addEventListener('resize', updateTabScroll);
    return () => window.removeEventListener('resize', updateTabScroll);
  }, [updateTabScroll]);

  const scrollTabs = (direction) => tabScrollerRef.current?.scrollBy({ left: direction * 220, behavior: 'smooth' });

  const visibleCategories = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categories.filter((category) => !query || [category.name, category.description]
      .some((value) => String(value || '').toLowerCase().includes(query)));
  }, [categories, search]);
  const pageCount = Math.max(1, Math.ceil(visibleCategories.length / PAGE_SIZE));
  const activePage = Math.min(currentPage, pageCount);
  const paginatedCategories = visibleCategories.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);

  useEffect(() => { setCurrentPage(1); }, [search, activeTab]);
  useEffect(() => { setCurrentPage((page) => Math.min(page, pageCount)); }, [pageCount]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (category) => {
    setEditingId(category.id || category.task_category_id);
    setForm({ name: category.name || '', description: category.description || '', isActive: category.is_active !== false });
    setModalOpen(true);
  };

  const updateForm = (event) => {
    const { name, value, checked, type } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const saveCategory = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, description: form.description.trim() || null };
      if (editingId) await axiosClient.patch(`${ENDPOINT}/${editingId}`, payload);
      else await axiosClient.post(ENDPOINT, payload);
      await loadCategories();
      setModalOpen(false);
      toast.success(editingId ? 'Task category updated.' : 'Task category added.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save task category.');
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (category) => {
    if (!window.confirm(`Delete task category “${category.name}”?`)) return;
    try {
      await axiosClient.delete(`${ENDPOINT}/${category.id || category.task_category_id}`);
      setCategories((current) => current.filter((item) => (item.id || item.task_category_id) !== (category.id || category.task_category_id)));
      toast.success('Task category deleted.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to delete task category.');
    }
  };

  const toggleCategoryStatus = async (category) => {
    const id = category.id || category.task_category_id;
    const isActive = !category.is_active;
    try {
      await axiosClient.patch(`${ENDPOINT}/${id}`, {
        name: category.name,
        description: category.description || null,
        isActive,
      });
      setCategories((current) => current.map((item) =>
        (item.id || item.task_category_id) === id ? { ...item, is_active: isActive } : item
      ));
      toast.success(`Task category marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update category status.');
    }
  };

  return (
    <main className="master-data-page">
      <section className="page-head master-data-heading">
        <div><span className="eyebrow">SETTINGS</span><h1>Master Data</h1><p>Manage reusable data and lists for your workspace.</p></div>
      </section>

      <div className="master-data-tabbar">
        <button type="button" className="master-data-tab-scroll" aria-label="Scroll tabs left" disabled={!tabScroll.canScrollLeft} onClick={() => scrollTabs(-1)}><ChevronLeft size={17} /></button>
        <nav ref={tabScrollerRef} className="master-data-tabs" aria-label="Master data sections" onScroll={updateTabScroll}>
          {MASTER_DATA_TABS.map((tab) => (
            <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id}
              className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>
              <Database size={16} /><span>{tab.label}</span>
            </button>
          ))}
        </nav>
        <button type="button" className="master-data-tab-scroll" aria-label="Scroll tabs right" disabled={!tabScroll.canScrollRight} onClick={() => scrollTabs(1)}><ChevronRight size={17} /></button>
      </div>

      {activeTab === 'task-categories' && <section className="master-data-section" role="tabpanel" aria-label="Task Category">
        <header className="master-data-section-head">
          <div><h2><Database size={19} /> Task Category</h2><p>Create and manage categories used to organize tasks.</p></div>
          <button type="button" className="primary master-data-add" onClick={openCreate}><Plus size={16} /> Add Category</button>
        </header>
        <div className="master-data-toolbar">
          <label className="master-data-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search task categories" aria-label="Search task categories" /></label>
        </div>
        <div className="card table-card master-data-table-wrap"><table className="master-data-table">
          <thead><tr><th>Category Name</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan="4" className="empty">Loading categories…</td></tr>
              : visibleCategories.length === 0 ? <tr><td colSpan="4" className="empty">{categories.length ? 'No categories match your search.' : 'No task categories yet. Add one to get started.'}</td></tr>
                : paginatedCategories.map((category) => <tr key={category.id || category.task_category_id}>
                  <td><strong>{category.name}</strong></td><td>{category.description || '—'}</td>
                  <td><button type="button" className={`master-data-status ${category.is_active ? 'active' : 'inactive'}`} title={`Click to mark ${category.is_active ? 'inactive' : 'active'}`} aria-label={`Mark ${category.name} ${category.is_active ? 'inactive' : 'active'}`} onClick={() => toggleCategoryStatus(category)}>{category.is_active ? 'Active' : 'Inactive'}</button></td>
                  <td><div className="master-data-actions">
                    <button type="button" title="Edit category" aria-label={`Edit ${category.name}`} onClick={() => openEdit(category)}><Pencil size={16} /></button>
                    <button type="button" title="Delete category" aria-label={`Delete ${category.name}`} onClick={() => deleteCategory(category)}><Trash2 size={16} /></button>
                  </div></td>
                </tr>)}
          </tbody>
        </table>
          {!loading && visibleCategories.length > 0 && <MasterDataPagination page={activePage} pageCount={pageCount} onPageChange={setCurrentPage} />}
        </div>
      </section>}

      {modalOpen && <div className="master-data-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
        <section className="master-data-modal" role="dialog" aria-modal="true" aria-labelledby="master-data-modal-title">
          <header><div><span className="eyebrow">TASK CATEGORY</span><h2 id="master-data-modal-title">{editingId ? 'Edit Category' : 'Add Category'}</h2></div><button type="button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button></header>
          <form onSubmit={saveCategory}>
            <label>Category Name<input name="name" value={form.name} onChange={updateForm} required maxLength="120" autoFocus placeholder="e.g. Follow-up" /></label>
            <label>Description<textarea name="description" value={form.description} onChange={updateForm} maxLength="1000" rows="3" placeholder="Optional description" /></label>
            <label className="master-data-active-field"><input type="checkbox" name="isActive" checked={form.isActive} onChange={updateForm} /> Active</label>
            <footer><button type="button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Category'}</button></footer>
          </form>
        </section>
      </div>}
    </main>
  );
}
