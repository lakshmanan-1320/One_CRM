import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, MessageSquareText, Pencil, RotateCcw, Search, ShieldAlert, Star, ToggleLeft, ToggleRight } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusChip } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import './HealthcareFeedbackComplaintsPage.css';
import '../styles/healthcare-redesign.css';

const API = '/industry/healthcare/feedback-complaints';
const PAGE_SIZE = 10;
const unwrap = (res) => res.data?.data ?? res.data;
const today = new Date().toISOString().slice(0,10);
const feedbackCategories = ['Doctor consultation','Nursing services','Hospital cleanliness','Reception service','Waiting time','Pharmacy services','Laboratory services','Billing experience','Food and facilities','Overall hospital experience','Other'];
const complaintCategories = ['Doctor-related complaints','Staff behaviour','Nursing complaints','Billing disputes','Appointment issues','Long waiting time','Cleanliness issues','Pharmacy complaints','Insurance-related complaints','Facility and infrastructure issues','Other'];
const emptyForm = (recordType) => ({ recordType, patientId: '', appointmentId: '', departmentId: '', doctorId: '', recordDate: today, rating: '5', feedbackType: 'Doctor', feedbackCategory: feedbackCategories[0], consultationSatisfied: '', waitingAcceptable: '', staffHelpful: '', hospitalClean: '', recommendHospital: '', comments: '', complaintCategory: complaintCategories[0], complaintDescription: '', priority: 'medium', assignedTo: '', dueDate: '', status: 'new', resolutionNotes: '' });
const recordDate = (row) => row.record_date ? String(row.record_date).slice(0,10) : '';
const humanDate = (value) => value ? new Date(`${String(value).slice(0,10)}T00:00:00`).toLocaleDateString() : '—';

export default function HealthcareFeedbackComplaintsPage() {
  const [records, setRecords] = useState([]);
  const [options, setOptions] = useState({ patients: [], departments: [], users: [], doctors: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalType, setModalType] = useState('');
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(emptyForm('feedback'));
  const [patientSearch, setPatientSearch] = useState('');
  const [patientPickerOpen, setPatientPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, optionList] = await Promise.all([axiosClient.get(API), axiosClient.get(`${API}/options`)]);
      setRecords(unwrap(list) || []);
      setOptions(unwrap(optionList) || { patients: [], departments: [], users: [], doctors: [] });
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load feedback and complaints.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const matchesPatients = options.patients.filter((patient) => `${patient.patient_name || ''} ${patient.mobile_number || ''} ${patient.patient_code || ''}`.toLowerCase().includes(patientSearch.trim().toLowerCase())).slice(0,10);
  const categories = modalType === 'complaint' ? complaintCategories : feedbackCategories;

  const openCreate = (type) => { setEditingId(''); setForm(emptyForm(type)); setPatientSearch(''); setPatientPickerOpen(false); setModalType(type); };
  const closeModal = () => { setModalType(''); setEditingId(''); setPatientPickerOpen(false); };
  const openEdit = (row) => {
    const type = row.record_type;
    setEditingId(row.record_id);
    setModalType(type);
    setPatientSearch(`${row.patient_name || ''} · ${row.mobile_number || row.patient_code || ''}`.trim());
    setForm({ ...emptyForm(type), patientId: row.patient_id, appointmentId: row.appointment_id || '', departmentId: row.department_id || '', doctorId: row.doctor_id || '', recordDate: recordDate(row), rating: String(row.rating || 5), feedbackType: row.feedback_type || 'Doctor', feedbackCategory: row.feedback_category || feedbackCategories[0], consultationSatisfied: row.consultation_satisfied == null ? '' : String(row.consultation_satisfied), waitingAcceptable: row.waiting_acceptable == null ? '' : String(row.waiting_acceptable), staffHelpful: row.staff_helpful == null ? '' : String(row.staff_helpful), hospitalClean: row.hospital_clean == null ? '' : String(row.hospital_clean), recommendHospital: row.recommend_hospital == null ? '' : String(row.recommend_hospital), comments: row.comments || '', complaintCategory: row.complaint_category || complaintCategories[0], complaintDescription: row.complaint_description || '', priority: row.priority || 'medium', assignedTo: row.assigned_to || '', dueDate: row.due_date ? String(row.due_date).slice(0,10) : '', status: type === 'feedback' && row.status === 'closed' ? 'reviewed' : row.status || 'new', resolutionNotes: row.resolution_notes || '' });
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.patientId) { toast.error('Search for and select a registered patient.'); return; }
    const payload = { ...form, recordType: modalType, rating: modalType === 'feedback' ? Number(form.rating) : null, consultationSatisfied: form.consultationSatisfied ? Number(form.consultationSatisfied) : null, waitingAcceptable: form.waitingAcceptable === '' ? null : form.waitingAcceptable === 'true', staffHelpful: form.staffHelpful === '' ? null : form.staffHelpful === 'true', hospitalClean: form.hospitalClean === '' ? null : form.hospitalClean === 'true', recommendHospital: form.recommendHospital === '' ? null : form.recommendHospital === 'true' };
    setSaving(true);
    try {
      if (editingId) await axiosClient.put(`${API}/${editingId}`, payload);
      else await axiosClient.post(API, payload);
      toast.success(`${modalType === 'feedback' ? 'Feedback' : 'Complaint'} ${editingId ? 'updated' : 'saved'}.`);
      closeModal(); await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save this record.'); }
    finally { setSaving(false); }
  };

  const filtered = useMemo(() => records.filter((row) => {
    const query = search.trim().toLowerCase();
    const category = row.record_type === 'feedback' ? row.feedback_category : row.complaint_category;
    const textMatch = !query || [row.record_code,row.patient_name,row.patient_code,row.mobile_number,row.department_name,row.doctor_name,category,row.comments,row.complaint_description].some((value) => String(value || '').toLowerCase().includes(query));
    const date = recordDate(row);
    return textMatch && (typeFilter === 'all' || row.record_type === typeFilter) && (statusFilter === 'all' || row.status === statusFilter) && (categoryFilter === 'all' || category === categoryFilter) && (activeFilter === 'all' || String(row.is_active) === activeFilter) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [records,search,typeFilter,statusFilter,categoryFilter,activeFilter,dateFrom,dateTo]);
  const pageCount = Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  const visible = filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
  const resetFilters = () => { setSearch(''); setTypeFilter('all'); setStatusFilter('all'); setCategoryFilter('all'); setActiveFilter('all'); setDateFrom(''); setDateTo(''); setPage(1); };
  const toggleActive = async (row) => {
    try { await axiosClient.patch(`${API}/${row.record_id}/status`,{isActive:!row.is_active}); setRecords((current)=>current.map((item)=>item.record_id===row.record_id?{...item,is_active:!row.is_active}:item)); toast.success(`Record ${row.is_active?'deactivated':'activated'}.`); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update record status.'); }
  };
  const WORKFLOW_TONES = { new: 'info', reviewed: 'violet', in_progress: 'warn', resolved: 'ok', closed: 'muted' };
  const PRIORITY_TONES = { low: 'info', medium: 'warn', high: 'bad', critical: 'bad' };
  const openComplaints = records.filter((row) => row.record_type === 'complaint' && !['resolved', 'closed'].includes(row.status) && row.is_active).length;
  const lanes = [
    { value: 'all', label: 'Total records', count: records.length, icon: Inbox },
    { value: 'feedback', label: 'Feedback', count: records.filter((row) => row.record_type === 'feedback').length, icon: MessageSquareText },
    { value: 'complaint', label: 'Complaints', count: records.filter((row) => row.record_type === 'complaint').length, icon: ShieldAlert },
  ];

  return <main className="ui-page hc-page hf-page">
    <PageHeader crumbs={['Healthcare', 'Feedback & Complaints']} title="Feedback & Complaints" subtitle="Collect patient feedback and track complaints through resolution." icon={MessageSquareText}
      actions={<><button type="button" className="ui-btn ui-btn--secondary" onClick={() => openCreate('feedback')}><MessageSquareText size={15}/> Add Feedback</button><button type="button" className="ui-btn ui-btn--primary" onClick={() => openCreate('complaint')}><ShieldAlert size={15}/> Add Complaint</button></>} />
    <div className="hf-lanes" role="group" aria-label="Filter by record type">
      {lanes.map((lane) => { const Icon = lane.icon; return <button key={lane.value} type="button" aria-pressed={typeFilter === lane.value} className={`hf-lane is-${lane.value} ${typeFilter === lane.value ? 'is-on' : ''}`} onClick={() => { setTypeFilter(lane.value); setPage(1); }}><span className="hc-tile"><Icon size={16}/></span><span><small>{lane.label}</small><b>{lane.count}</b></span></button>; })}
      <div className="hf-lane is-alert"><span className="hc-tile"><AlertTriangle size={16}/></span><span><small>Open complaints</small><b>{openComplaints}</b></span></div>
    </div>
    <section className="ui-card hc-filters" aria-label="Search and filter records">
      <label className="ui-search hc-search"><Search size={15}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search patient, record ID, category, or comments"/></label>
      <select className="ui-select" aria-label="Filter by record type" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }}><option value="all">All types</option><option value="feedback">Feedback</option><option value="complaint">Complaint</option></select>
      <select className="ui-select" aria-label="Filter by workflow status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All workflow statuses</option><option value="new">New</option><option value="reviewed">Reviewed</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select>
      <select className="ui-select" aria-label="Filter by category" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }}><option value="all">All categories</option>{[...feedbackCategories, ...complaintCategories].filter((category, index, array) => array.indexOf(category) === index).map((category) => <option key={category} value={category}>{category}</option>)}</select>
      <select className="ui-select" aria-label="Filter by active status" value={activeFilter} onChange={(event) => { setActiveFilter(event.target.value); setPage(1); }}><option value="all">Active and inactive</option><option value="true">Active</option><option value="false">Inactive</option></select>
      <label className="hc-date">From<input className="ui-input" type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }}/></label>
      <label className="hc-date">To<input className="ui-input" type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }}/></label>
      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={resetFilters}><RotateCcw size={14}/> Reset filters</button>
    </section>
    <section className="ui-card ui-card--flush hf-inbox" aria-label="Feedback and complaints">
      {loading ? <p className="hc-empty">Loading records…</p> : !visible.length ? <p className="hc-empty">No feedback or complaints found.</p> : <ul>{visible.map((row) => { const category = row.record_type === 'feedback' ? row.feedback_category : row.complaint_category; const text = row.record_type === 'feedback' ? row.comments : row.complaint_description; return <li key={row.record_id} className={`hf-item is-${row.record_type} ${row.is_active ? '' : 'is-inactive'}`}>
        <span className="hc-tile">{row.record_type === 'feedback' ? <MessageSquareText size={16}/> : <ShieldAlert size={16}/>}</span>
        <div className="hf-main">
          <div className="hf-top"><code>{row.record_code}</code><span className="hf-cat">{category || '—'}</span><time>{humanDate(row.record_date)}</time></div>
          <b>{row.patient_name}<small> · {row.patient_code} · {row.mobile_number || '—'}</small></b>
          {text && <p>{text}</p>}
          <small className="hf-where">{row.department_name || '—'} · {row.doctor_name || '—'}</small>
        </div>
        <div className="hf-side">
          {row.record_type === 'feedback' ? <span className="hf-stars" aria-label={`${row.rating} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} className={n <= (row.rating || 0) ? 'is-on' : ''}/>)}<small>{row.rating}/5</small></span> : <StatusChip tone={PRIORITY_TONES[row.priority] || 'muted'} label={`${row.priority || '—'} priority`} />}
          <StatusChip tone={WORKFLOW_TONES[row.status] || 'muted'} label={String(row.status || 'new').replaceAll('_', ' ')} dot />
        </div>
        <div className="hc-actions"><button type="button" className={`ui-btn ui-btn--ghost ui-btn--sm hc-toggle ${row.is_active ? 'is-active' : ''}`} title={row.is_active ? 'Deactivate record' : 'Activate record'} onClick={() => toggleActive(row)}>{row.is_active ? <ToggleRight size={18}/> : <ToggleLeft size={18}/>}<span>{row.is_active ? 'Active' : 'Inactive'}</span></button><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label="Edit record" title="Edit record" onClick={() => openEdit(row)}><Pencil size={15}/></button></div>
      </li>; })}</ul>}
      <footer className="hc-pager"><span>Showing {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} aria-label="Previous page"><ChevronLeft size={16}/></button><span>Page {page} of {pageCount}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} aria-label="Next page"><ChevronRight size={16}/></button></div></footer>
    </section>
    <Modal open={Boolean(modalType)} size="lg" onClose={closeModal} title={`${editingId ? 'Edit ' : 'Add '}${modalType === 'feedback' ? 'Patient Feedback' : 'Complaint'}`} subtitle="Patient records are searched from the registered patient list." footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={closeModal}>Cancel</button><button type="submit" form="hf-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : modalType === 'feedback' ? 'Add Feedback' : 'Add Complaint'}</button></>}>
      <form id="hf-form" className="hc-form" onSubmit={save}>
      <label className="hc-wide">Patient search<div className="hf-patient-picker"><input required autoComplete="off" role="combobox" aria-expanded={patientPickerOpen} value={patientSearch} placeholder="Search by patient name, phone, or patient ID" onFocus={() => setPatientPickerOpen(true)} onBlur={() => setTimeout(() => setPatientPickerOpen(false), 100)} onChange={(event) => { setPatientSearch(event.target.value); setPatientPickerOpen(true); update('patientId', ''); update('appointmentId', ''); }}/>{patientPickerOpen && <div className="hf-patient-results hc-results" role="listbox">{matchesPatients.map((patient) => <button type="button" role="option" key={patient.patient_id} onMouseDown={(event) => event.preventDefault()} onClick={() => { setPatientSearch(`${patient.patient_name} · ${patient.mobile_number || patient.patient_code}`); update('patientId', patient.patient_id); update('appointmentId', ''); setPatientPickerOpen(false); }}><strong>{patient.patient_name}</strong><small>{patient.patient_code} · {patient.mobile_number || 'No phone'}</small></button>)}{!matchesPatients.length && <p>{options.patients.length ? 'No patients match that search.' : 'No patient records found.'}</p>}</div>}</div><small>{form.patientId ? `Patient ID: ${form.patientId}` : 'Select a registered patient.'}</small></label>
      <label>Department<select value={form.departmentId} onChange={(event) => update('departmentId', event.target.value)}><option value="">Select department</option>{options.departments.map((item) => <option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}</select></label>
      <label>Doctor<select value={form.doctorId} onChange={(event) => update('doctorId', event.target.value)}><option value="">Select doctor</option>{options.doctors.map((doctor) => <option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name}</option>)}</select></label>
      <label>{modalType === 'feedback' ? 'Feedback date' : 'Complaint date'}<input type="date" required value={form.recordDate} onChange={(event) => update('recordDate', event.target.value)}/></label>
      {modalType === 'feedback' ? <>
        <label>Rating<select required value={form.rating} onChange={(event) => update('rating', event.target.value)}>{[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating} — {['Very Poor', 'Poor', 'Fair', 'Good', 'Excellent'][rating - 1]}</option>)}</select></label>
        <label>Feedback type<select value={form.feedbackType} onChange={(event) => update('feedbackType', event.target.value)}><option>Doctor</option><option>Staff</option><option>Facility</option></select></label>
        <label>Feedback category<select value={form.feedbackCategory} onChange={(event) => update('feedbackCategory', event.target.value)}>{feedbackCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
        <fieldset className="hc-wide hc-fieldset"><legend>Patient satisfaction survey</legend><label>Doctor consultation<select value={form.consultationSatisfied} onChange={(event) => update('consultationSatisfied', event.target.value)}><option value="">Not answered</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select></label>{[['waitingAcceptable', 'Was the waiting time acceptable?'], ['staffHelpful', 'Was the staff helpful?'], ['hospitalClean', 'Was the hospital clean?'], ['recommendHospital', 'Would you recommend our hospital?']].map(([key, label]) => <label key={key}>{label}<select value={form[key]} onChange={(event) => update(key, event.target.value)}><option value="">Not answered</option><option value="true">Yes</option><option value="false">No</option></select></label>)}</fieldset>
        <label className="hc-wide">Comments<textarea rows="3" value={form.comments} onChange={(event) => update('comments', event.target.value)} placeholder="Patient comments"/></label>
        <label>Status<select value={form.status} onChange={(event) => update('status', event.target.value)}><option value="new">New</option><option value="reviewed">Reviewed</option></select></label>
      </> : <>
        <label>Complaint category<select value={form.complaintCategory} onChange={(event) => update('complaintCategory', event.target.value)}>{complaintCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label>Priority<select value={form.priority} onChange={(event) => update('priority', event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
        <label className="hc-wide">Complaint description<textarea required rows="3" value={form.complaintDescription} onChange={(event) => update('complaintDescription', event.target.value)} placeholder="Describe the issue"/></label>
        <label>Assigned to<select value={form.assignedTo} onChange={(event) => update('assignedTo', event.target.value)}><option value="">Unassigned</option>{options.users.map((user) => <option key={user.user_id} value={user.user_id}>{user.user_name}{user.role_name ? ` · ${user.role_name}` : ''}</option>)}</select></label>
        <label>Due date<input type="date" min={form.recordDate} value={form.dueDate} onChange={(event) => update('dueDate', event.target.value)}/></label>
        <label>Status<select value={form.status} onChange={(event) => update('status', event.target.value)}><option value="new">New</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label>
        <label className="hc-wide">Resolution notes<textarea rows="2" value={form.resolutionNotes} onChange={(event) => update('resolutionNotes', event.target.value)} placeholder="Resolution details"/></label>
      </>}
    </form></Modal>
  </main>;
}
