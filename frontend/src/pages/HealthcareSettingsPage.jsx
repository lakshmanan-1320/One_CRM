import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, ChevronLeft, ChevronRight, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, Users, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import './MasterDataPage.css';
import './HealthcarePatientsPage.css';

const BASE = '/industry/healthcare/master-data';
const unwrap = (response) => response.data?.data ?? response.data;
const PAGE_SIZE = 10;

export default function HealthcareSettingsPage() {
  const [categories, setCategories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [categorySearch, setCategorySearch] = useState('');
  const [departmentDescription, setDepartmentDescription] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [categoryResult, departmentResult] = await Promise.all([
        axiosClient.get(`${BASE}/department-categories`),
        axiosClient.get(`${BASE}/departments`),
      ]);
      setCategories(unwrap(categoryResult) || []);
      setDepartments(unwrap(departmentResult) || []);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load Healthcare Master Data.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const filteredDepartments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return departments.filter((department) => {
      const matchesTerm = !term || [department.department_code, department.department_name, department.category_code, department.description, department.department_head].some((value) => String(value || '').toLowerCase().includes(term));
      return matchesTerm
        && (statusFilter === 'all' || department.status === statusFilter)
        && (!categoryFilter || department.department_category_id === categoryFilter);
    });
  }, [departments, search, statusFilter, categoryFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredDepartments.length / PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const visibleDepartments = filteredDepartments.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);
  const matchingCategories = categories.filter((category) => `${category.category_name} ${category.description} ${category.category_code}`.toLowerCase().includes(categorySearch.trim().toLowerCase()));

  const openAdd = () => { setEditing(null); setSelectedCategory(null); setCategorySearch(''); setDepartmentDescription(''); setModalOpen(true); };
  const openEdit = (department) => { setEditing(department); setSelectedCategory(null); setCategorySearch(''); setDepartmentDescription(department.description || ''); setModalOpen(true); };
  const save = async (event) => {
    event.preventDefault();
    if (!editing && !selectedCategory) { toast.error('Search and select a department category.'); return; }
    setSaving(true);
    try {
      if (editing) {
        await axiosClient.put(`${BASE}/departments/${editing.department_id}`, {
          categoryId: editing.department_category_id,
          description: departmentDescription,
        });
        toast.success('Department updated.');
      } else {
        await axiosClient.post(`${BASE}/departments`, {
          categoryId: selectedCategory.category_id,
          description: departmentDescription,
        });
        toast.success(`${selectedCategory.category_name} added to departments.`);
      }
      setModalOpen(false);
      await refresh();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save department.'); }
    finally { setSaving(false); }
  };
  const toggleStatus = async (department) => {
    const status = department.status === 'active' ? 'inactive' : 'active';
    try {
      await axiosClient.patch(`${BASE}/departments/${department.department_id}/status`, { status });
      toast.success(`Department marked ${status}.`);
      await refresh();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update department status.'); }
  };
  const clearFilters = () => { setSearch(''); setStatusFilter('all'); setCategoryFilter(''); setPage(1); };
  const hasFilters = Boolean(search || statusFilter !== 'all' || categoryFilter);

  return <main className="master-data-page healthcare-master-data">
    <section className="page-head master-data-heading"><div><span className="eyebrow">HEALTHCARE SETTINGS</span><h1>Master Data</h1><p>Choose the department categories used by this hospital.</p></div></section>
    <div className="master-data-tabbar"><button type="button" className="master-data-tab-scroll" aria-label="Scroll tabs left" disabled><ChevronLeft size={17}/></button><nav className="master-data-tabs" aria-label="Healthcare master data sections"><button type="button" role="tab" aria-selected="true" className="active"><Building2 size={16}/><span>Department Category</span></button></nav><button type="button" className="master-data-tab-scroll" aria-label="Scroll tabs right" disabled><ChevronRight size={17}/></button></div>

    <section className="master-data-section" role="tabpanel" aria-label="Department Category">
      <header className="master-data-section-head"><div><h2><Building2 size={19}/> Department Category</h2><p>Search the department catalogue and add the departments this hospital provides.</p></div><button type="button" className="primary master-data-add" onClick={openAdd}><Plus size={16}/> Add Department</button></header>
      <section className="patients-summary healthcare-master-cards"><article><span className="patients-summary-icon"><Building2 size={19}/></span><div><small>Departments Added</small><strong>{departments.length}</strong></div></article><article><span className="patients-summary-icon green"><Users size={19}/></span><div><small>Active Departments</small><strong>{departments.filter((item) => item.status === 'active').length}</strong></div></article><article><span className="patients-summary-icon blue"><RotateCcw size={19}/></span><div><small>Categories Available</small><strong>{categories.length}</strong></div></article></section>
      <section className="patients-card healthcare-master-card">
        <div className="patients-filter-panel"><div className="patients-filter-heading"><span><Search size={15}/> Search and filter added departments</span>{hasFilters && <button type="button" onClick={clearFilters}><RotateCcw size={14}/> Reset filters</button>}</div><div className="patients-toolbar"><label className="patients-search"><Search size={17}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search department, ID, description..."/></label><select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select><select aria-label="Filter by department category" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }}><option value="">All department categories</option>{[...new Map(departments.map((item) => [item.department_category_id, item])).values()].filter((item) => item.department_category_id).sort((a, b) => a.department_name.localeCompare(b.department_name)).map((item) => <option key={item.department_category_id} value={item.department_category_id}>{item.department_name}</option>)}</select></div></div>
        <div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Department ID</th><th>Department</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {loading ? <tr><td colSpan="5" className="patients-empty">Loading department master data...</td></tr> : visibleDepartments.length ? visibleDepartments.map((department) => <tr key={department.department_id}><td><span className="patients-code">{department.department_code}</span></td><td><strong>{department.department_name}</strong><small className="patients-subline">{department.category_code || 'Custom Department'}</small></td><td className="healthcare-master-description">{department.description || '—'}</td><td><span className={`patients-status ${department.status === 'active' ? 'active' : 'inactive'}`}>{department.status === 'active' ? 'Active' : 'Inactive'}</span></td><td><div className="patients-actions"><button type="button" title="Edit department" onClick={() => openEdit(department)}><Pencil size={16}/></button><button type="button" title={department.status === 'active' ? 'Deactivate department' : 'Activate department'} className={department.status === 'active' ? 'is-active' : ''} onClick={() => toggleStatus(department)}>{department.status === 'active' ? <ToggleRight size={19}/> : <ToggleLeft size={19}/>}</button></div></td></tr>) : <tr><td colSpan="5" className="patients-empty">{hasFilters ? 'No departments match these filters.' : 'No departments added yet. Use Add Department to choose from the catalogue.'}</td></tr>}
        </tbody></table></div>
        <footer className="patients-pagination"><span>Showing {filteredDepartments.length ? (activePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(activePage * PAGE_SIZE, filteredDepartments.length)} of {filteredDepartments.length}</span><div><button type="button" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)} aria-label="Previous page"><ChevronLeft size={17}/></button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage >= pageCount} onClick={() => setPage(activePage + 1)} aria-label="Next page"><ChevronRight size={17}/></button></div></footer>
      </section>
    </section>

    {modalOpen && <div className="patients-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}><section className="patients-modal healthcare-category-modal" role="dialog" aria-modal="true" aria-labelledby="healthcare-category-title"><header><div><span className="patients-eyebrow">MASTER DATA · DEPARTMENT CATEGORY</span><h2 id="healthcare-category-title">{editing ? 'Edit Department' : 'Add Department'}</h2></div><button className="patients-close" type="button" onClick={() => setModalOpen(false)} aria-label="Close"><X size={19}/></button></header><form onSubmit={save}>
      {editing ? <><label>Department ID<input value={editing.department_code} readOnly/></label><label>Department Category<input value={`${editing.department_name} · ${editing.category_code || 'Custom'}`} readOnly/></label></> : <><label>Search Department Category<input value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)} placeholder="Search cardiology, neurology..." autoFocus/></label><div className="healthcare-category-results" role="listbox" aria-label="Available department categories">{matchingCategories.map((category) => <button type="button" role="option" aria-selected={selectedCategory?.category_id === category.category_id} key={category.category_id} className={selectedCategory?.category_id === category.category_id ? 'selected' : ''} onClick={() => { setSelectedCategory(category); setDepartmentDescription(category.description); }}><strong>{category.category_name}</strong><small>{category.description}</small></button>)}{!matchingCategories.length && <p>{categories.length ? 'No department categories match your search.' : 'All department categories have been added.'}</p>}</div></>}
      <label>Description<textarea value={departmentDescription} onChange={(event) => setDepartmentDescription(event.target.value)} rows="3" maxLength="1000" placeholder="Department description"/></label>
      <footer><button type="button" className="patients-cancel" onClick={() => setModalOpen(false)}>Cancel</button><button className="patients-primary" disabled={saving || (!editing && !selectedCategory)}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Department'}</button></footer>
    </form></section></div>}
  </main>;
}
