import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Building2, ChevronLeft, ChevronRight, Pencil, Plus, Search, ToggleLeft, ToggleRight, Users, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import './HealthcarePatientsPage.css';

const emptyDepartment = { departmentCategoryId: '', departmentName: '', departmentHeadDoctorId: '', description: '', contactNumber: '', email: '', status: 'active' };
const unwrap = (response) => response.data?.data ?? response.data;
const PAGE_SIZE = 10;

function DepartmentCategoryPicker({ options, value, onChange, editingDepartmentId }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const rootRef = React.useRef(null);
  const selected = options.find((category) => category.category_id === value);
  const matches = options.filter((category) => `${category.category_name} ${category.category_code} ${category.description}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 50);
  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);
  return <div className="department-category-picker" ref={rootRef}>
    <input role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-label="Search department names" autoComplete="off" value={open ? query : selected ? `${selected.category_name} · ${selected.category_code}` : query} onFocus={() => { setQuery(''); setOpen(true); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); onChange(null); }} placeholder="Search and select a department name" required={!value}/>
    {open && <div className="department-category-options" role="listbox">{matches.map((category) => { const alreadyAdded = category.assigned_department_id && category.assigned_department_id !== editingDepartmentId; return <button type="button" role="option" aria-selected={category.category_id === value} aria-disabled={Boolean(alreadyAdded)} disabled={Boolean(alreadyAdded)} key={category.category_id} onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(category); setQuery(''); setOpen(false); }}><strong>{category.category_name}{alreadyAdded ? ' · Already added' : ''}</strong><small>{category.description}</small></button>; })}{!matches.length && <p>No matching department categories.</p>}</div>}
  </div>;
}

export default function HealthcareDepartmentsPage() {
  const [departments, setDepartments] = useState([]);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyDepartment);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const refresh = useCallback(async () => {
    try {
      const [response, doctorResponse, categoryResponse] = await Promise.all([
        axiosClient.get('/industry/healthcare/departments'),
        axiosClient.get('/industry/healthcare/departments/doctors'),
        axiosClient.get('/industry/healthcare/departments/categories'),
      ]);
      setDepartments(unwrap(response) || []);
      setDoctors(unwrap(doctorResponse) || []);
      setCategoryOptions(unwrap(categoryResponse) || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load departments.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return departments.filter((department) => {
      const matchesTerm = !term || [department.department_code, department.department_name, department.department_head, department.email, department.contact_number].some((value) => String(value || '').toLowerCase().includes(term));
      return matchesTerm && (statusFilter === 'all' || department.status === statusFilter);
    });
  }, [departments, search, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const pageDepartments = filtered.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);

  const openCreate = () => { setEditingId(null); setForm({ ...emptyDepartment }); setModalOpen(true); };
  const openEdit = (department) => {
    setEditingId(department.department_id);
    setForm({ departmentCategoryId: department.department_category_id || '', departmentName: department.department_name || '', departmentHeadDoctorId: department.department_head_doctor_id || '', description: department.description || '', contactNumber: department.contact_number || '', email: department.email || '', status: department.status || 'active' });
    setModalOpen(true);
  };
  const updateField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    if (!form.departmentCategoryId) { toast.error('Search and select a department category.'); return; }
    setSaving(true);
    try {
      const selectedCategory = categoryOptions.find((category) => category.category_id === form.departmentCategoryId);
      const existingDepartmentId = editingId || selectedCategory?.assigned_department_id;
      if (existingDepartmentId) await axiosClient.put(`/industry/healthcare/departments/${existingDepartmentId}`, form);
      else await axiosClient.post('/industry/healthcare/departments', form);
      toast.success(existingDepartmentId ? 'Department updated.' : 'Department created.');
      setModalOpen(false);
      await refresh();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save department.'); }
    finally { setSaving(false); }
  };
  const toggleStatus = async (department) => {
    const status = department.status === 'active' ? 'inactive' : 'active';
    try {
      await axiosClient.patch(`/industry/healthcare/departments/${department.department_id}/status`, { status });
      toast.success(`Department ${status === 'active' ? 'activated' : 'deactivated'}.`);
      await refresh();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update department status.'); }
  };

  return <main className="patients-page">
    <section className="patients-head"><div><span className="patients-eyebrow">HEALTHCARE</span><h1>Department Management</h1><p>Create departments and manage their contacts and status.</p></div><button className="patients-primary" type="button" onClick={openCreate}><Plus size={17}/> Add Department</button></section>
    <section className="patients-summary">
      <article><span className="patients-summary-icon"><Building2 size={19}/></span><div><small>Total Departments</small><strong>{departments.length}</strong></div></article>
      <article><span className="patients-summary-icon green"><Activity size={19}/></span><div><small>Active Departments</small><strong>{departments.filter((item) => item.status === 'active').length}</strong></div></article>
      <article><span className="patients-summary-icon blue"><Users size={19}/></span><div><small>Inactive Departments</small><strong>{departments.filter((item) => item.status !== 'active').length}</strong></div></article>
    </section>
    <section className="patients-card">
      <div className="patients-filter-panel"><div className="patients-filter-heading"><span><Search size={15}/> Search and filter departments</span>{(search || statusFilter !== 'all') && <button type="button" onClick={() => { setSearch(''); setStatusFilter('all'); setPage(1); }}>Reset filters</button>}</div><div className="patients-toolbar"><label className="patients-search"><Search size={17}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search department, ID, head, email..."/></label><select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div></div>
      <div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Department</th><th>Department ID</th><th>Department Head</th><th>Contact</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {loading ? <tr><td className="patients-empty" colSpan="7">Loading departments...</td></tr> : pageDepartments.length ? pageDepartments.map((department) => <tr key={department.department_id}><td><div className="patients-person"><span><Building2 size={16}/></span><div><strong>{department.department_name}</strong><small>{department.description || '—'}</small></div></div></td><td><span className="patients-code">{department.department_code}</span></td><td>{department.department_head || '—'}</td><td>{department.contact_number || '—'}</td><td>{department.email || '—'}</td><td><span className={`patients-status ${department.status === 'active' ? 'active' : 'inactive'}`}>{department.status === 'active' ? 'Active' : 'Inactive'}</span></td><td><div className="patients-actions"><button type="button" title="Edit department" onClick={() => openEdit(department)}><Pencil size={16}/></button><button type="button" title={department.status === 'active' ? 'Deactivate department' : 'Activate department'} className={department.status === 'active' ? 'is-active' : ''} onClick={() => toggleStatus(department)}>{department.status === 'active' ? <ToggleRight size={19}/> : <ToggleLeft size={19}/>}</button></div></td></tr>) : <tr><td className="patients-empty" colSpan="7">{search || statusFilter !== 'all' ? 'No departments match these filters.' : 'No departments yet. Add a department to get started.'}</td></tr>}
      </tbody></table></div>
      <footer className="patients-pagination"><span>Showing {filtered.length ? (activePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(activePage * PAGE_SIZE, filtered.length)} of {filtered.length}</span><div><button type="button" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)} aria-label="Previous page"><ChevronLeft size={17}/></button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage >= pageCount} onClick={() => setPage(activePage + 1)} aria-label="Next page"><ChevronRight size={17}/></button></div></footer>
    </section>
    {modalOpen && <div className="patients-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}><section className="patients-modal" role="dialog" aria-modal="true" aria-labelledby="department-modal-title"><header><div><span className="patients-eyebrow">HEALTHCARE DEPARTMENT</span><h2 id="department-modal-title">{editingId ? 'Edit Department' : 'Create Department'}</h2></div><button className="patients-close" type="button" onClick={() => setModalOpen(false)} aria-label="Close"><X size={19}/></button></header><form onSubmit={submit}>
      {editingId && <label>Department ID<input value={departments.find((item) => item.department_id === editingId)?.department_code || ''} readOnly/></label>}
      <div className="patients-form-row"><label>Department Name <b>*</b><DepartmentCategoryPicker options={categoryOptions} editingDepartmentId={editingId} value={form.departmentCategoryId} onChange={(category) => setForm((current) => ({ ...current, departmentCategoryId: category?.category_id || '', departmentName: category?.category_name || '', description: category?.description || (category ? current.description : '') }))}/></label><label>Department Head (Doctor)<select name="departmentHeadDoctorId" value={form.departmentHeadDoctorId || ''} onChange={updateField}><option value="">Select a doctor (optional)</option>{doctors.map((doctor) => <option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name} · {doctor.doctor_code}{doctor.status === 'inactive' ? ' (Inactive)' : ''}</option>)}</select>{!doctors.length && <small className="patients-help-text">Add doctors in Doctor Management first.</small>}</label></div>
      <label>Description<textarea name="description" value={form.description} onChange={updateField} rows="3" placeholder="Department details"/></label>
      <div className="patients-form-row"><label>Contact Number<input name="contactNumber" value={form.contactNumber} onChange={updateField} maxLength="30" placeholder="Department contact"/></label><label>Email<input type="email" name="email" value={form.email} onChange={updateField} maxLength="254" placeholder="department@hospital.com"/></label></div>
      <div className="patients-form-row"><label>Status<select name="status" value={form.status} onChange={updateField}><option value="active">Active</option><option value="inactive">Inactive</option></select></label></div>
      <footer><button type="button" className="patients-cancel" onClick={() => setModalOpen(false)}>Cancel</button><button className="patients-primary" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Department'}</button></footer>
    </form></section></div>}
  </main>;
}
