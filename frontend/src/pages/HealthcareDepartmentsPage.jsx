import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, ChevronLeft, ChevronRight, Mail, Pencil, Phone, Plus, Search, Stethoscope, ToggleLeft, ToggleRight } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import { Avatar } from '../components/ui/Avatar';
import './HealthcarePatientsPage.css';
import '../styles/healthcare-redesign.css';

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

  const activeCount = departments.filter((item) => item.status === 'active').length;
  const doctorCount = (department) => doctors.filter((doctor) => (doctor.departmentIds || (doctor.departments || []).map((item) => item.department_id)).includes(department.department_id)).length;

  return <main className="ui-page hc-page hd-page">
    <PageHeader crumbs={['Healthcare', 'Departments']} title="Department Management" subtitle="Create departments and manage their contacts and status." icon={Building2}
      actions={<button className="ui-btn ui-btn--primary" type="button" onClick={openCreate}><Plus size={15}/> Add Department</button>} />
    <section className="ui-card hd-toolbar" aria-label="Search and filter departments">
      <div className="hd-counts"><span><b>{departments.length}</b> Total Departments</span><span><i className="ok"/><b>{activeCount}</b> Active Departments</span><span><i/><b>{departments.length - activeCount}</b> Inactive Departments</span></div>
      <label className="ui-search hc-search"><Search size={15}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search department, ID, head, email..."/></label>
      <SegmentedTabs size="sm" label="Filter by status" value={statusFilter} onChange={(value) => { setStatusFilter(value); setPage(1); }} options={[{ value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
      {(search || statusFilter !== 'all') && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => { setSearch(''); setStatusFilter('all'); setPage(1); }}>Reset filters</button>}
    </section>
    {loading ? <div className="ui-card"><p className="hc-empty">Loading departments...</p></div> : pageDepartments.length ? <section className="hd-grid" aria-label="Departments">{pageDepartments.map((department) => <article key={department.department_id} className={`ui-card hd-unit ${department.status === 'active' ? '' : 'is-inactive'}`}>
      <header><span className="hd-mark"><Building2 size={18}/></span><div><h3>{department.department_name}</h3><code>{department.department_code}</code></div><StatusChip tone={department.status === 'active' ? 'ok' : 'muted'} label={department.status === 'active' ? 'Active' : 'Inactive'} dot /></header>
      <p>{department.description || '—'}</p>
      <div className="hd-head"><small>Department Head</small>{department.department_head ? <span><Avatar name={department.department_head} /><b>{department.department_head}</b></span> : <span className="hc-muted">Not assigned</span>}</div>
      <dl><div><dt><Phone size={13}/> Contact</dt><dd>{department.contact_number || '—'}</dd></div><div><dt><Mail size={13}/> Email</dt><dd>{department.email || '—'}</dd></div><div><dt><Stethoscope size={13}/> Doctors</dt><dd>{doctorCount(department)}</dd></div></dl>
      <footer><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" title="Edit department" onClick={() => openEdit(department)}><Pencil size={14}/> Edit</button><button type="button" title={department.status === 'active' ? 'Deactivate department' : 'Activate department'} aria-label={department.status === 'active' ? 'Deactivate department' : 'Activate department'} className={`ui-btn ui-btn--ghost ui-btn--sm hc-toggle ${department.status === 'active' ? 'is-active' : ''}`} onClick={() => toggleStatus(department)}>{department.status === 'active' ? <ToggleRight size={18}/> : <ToggleLeft size={18}/>}{department.status === 'active' ? 'Active' : 'Inactive'}</button></footer>
    </article>)}</section> : <div className="ui-card"><p className="hc-empty">{search || statusFilter !== 'all' ? 'No departments match these filters.' : 'No departments yet. Add a department to get started.'}</p></div>}
    <footer className="ui-card hc-pager"><span>Showing {filtered.length ? (activePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(activePage * PAGE_SIZE, filtered.length)} of {filtered.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)} aria-label="Previous page"><ChevronLeft size={16}/></button><span>Page {activePage} of {pageCount}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={activePage >= pageCount} onClick={() => setPage(activePage + 1)} aria-label="Next page"><ChevronRight size={16}/></button></div></footer>
    <Modal open={modalOpen} size="lg" onClose={() => setModalOpen(false)} title={editingId ? 'Edit Department' : 'Create Department'} subtitle="Healthcare department" footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="hd-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Department'}</button></>}>
      <form id="hd-form" className="hc-form" onSubmit={submit}>
      {editingId && <label>Department ID<input value={departments.find((item) => item.department_id === editingId)?.department_code || ''} readOnly/></label>}
      <div className="patients-form-row"><label>Department Name <b>*</b><DepartmentCategoryPicker options={categoryOptions} editingDepartmentId={editingId} value={form.departmentCategoryId} onChange={(category) => setForm((current) => ({ ...current, departmentCategoryId: category?.category_id || '', departmentName: category?.category_name || '', description: category?.description || (category ? current.description : '') }))}/></label><label>Department Head (Doctor)<select name="departmentHeadDoctorId" value={form.departmentHeadDoctorId || ''} onChange={updateField}><option value="">Select a doctor (optional)</option>{doctors.map((doctor) => <option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name} · {doctor.doctor_code}{doctor.status === 'inactive' ? ' (Inactive)' : ''}</option>)}</select>{!doctors.length && <small className="hc-hint">Add doctors in Doctor Management first.</small>}</label></div>
      <label className="hc-wide">Description<textarea name="description" value={form.description} onChange={updateField} rows="3" placeholder="Department details"/></label>
      <div className="patients-form-row"><label>Contact Number<input name="contactNumber" value={form.contactNumber} onChange={updateField} maxLength="30" placeholder="Department contact"/></label><label>Email<input type="email" name="email" value={form.email} onChange={updateField} maxLength="254" placeholder="department@hospital.com"/></label></div>
      <div className="patients-form-row"><label>Status<select name="status" value={form.status} onChange={updateField}><option value="active">Active</option><option value="inactive">Inactive</option></select></label></div>
    </form></Modal>
  </main>;
}
