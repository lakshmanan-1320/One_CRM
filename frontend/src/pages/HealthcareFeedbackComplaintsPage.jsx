import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Filter, MessageSquareText, Pencil, Plus, RotateCcw, Search, ShieldAlert, ToggleLeft, ToggleRight, UserRound, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import './HealthcareFeedbackComplaintsPage.css';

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
  return <main className="healthcare-feedback page-content">
    <header className="hf-header"><div><span className="hf-eyebrow">HEALTHCARE</span><h1>Feedback &amp; Complaints</h1><p>Collect patient feedback and track complaints through resolution.</p></div><div className="hf-header-actions"><button className="hf-feedback-button" onClick={()=>openCreate('feedback')}><MessageSquareText size={16}/> Add Feedback</button><button className="hf-complaint-button" onClick={()=>openCreate('complaint')}><ShieldAlert size={16}/> Add Complaint</button></div></header>
    <section className="hf-stats"><article><span>Total records</span><strong>{records.length}</strong></article><article><span>Feedback</span><strong>{records.filter((row)=>row.record_type==='feedback').length}</strong></article><article><span>Complaints</span><strong>{records.filter((row)=>row.record_type==='complaint').length}</strong></article><article><span>Open complaints</span><strong>{records.filter((row)=>row.record_type==='complaint'&&!['resolved','closed'].includes(row.status)&&row.is_active).length}</strong></article></section>
    <section className="hf-filter-panel"><div className="hf-filter-heading"><span><Filter size={16}/> Search and filter records</span><button type="button" onClick={resetFilters}><RotateCcw size={14}/> Reset filters</button></div><div className="hf-filter-grid"><label className="hf-search"><Search size={16}/><input value={search} onChange={(event)=>{setSearch(event.target.value);setPage(1);}} placeholder="Search patient, record ID, category, or comments"/></label><select aria-label="Filter by record type" value={typeFilter} onChange={(event)=>{setTypeFilter(event.target.value);setPage(1);}}><option value="all">All types</option><option value="feedback">Feedback</option><option value="complaint">Complaint</option></select><select aria-label="Filter by workflow status" value={statusFilter} onChange={(event)=>{setStatusFilter(event.target.value);setPage(1);}}><option value="all">All workflow statuses</option><option value="new">New</option><option value="reviewed">Reviewed</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select><select aria-label="Filter by category" value={categoryFilter} onChange={(event)=>{setCategoryFilter(event.target.value);setPage(1);}}><option value="all">All categories</option>{[...feedbackCategories,...complaintCategories].filter((category,index,array)=>array.indexOf(category)===index).map((category)=><option key={category} value={category}>{category}</option>)}</select><select aria-label="Filter by active status" value={activeFilter} onChange={(event)=>{setActiveFilter(event.target.value);setPage(1);}}><option value="all">Active and inactive</option><option value="true">Active</option><option value="false">Inactive</option></select><label className="hf-date">From<input type="date" value={dateFrom} onChange={(event)=>{setDateFrom(event.target.value);setPage(1);}}/></label><label className="hf-date">To<input type="date" value={dateTo} onChange={(event)=>{setDateTo(event.target.value);setPage(1);}}/></label></div></section>
    <section className="hf-table-card"><div className="hf-table-wrap"><table><thead><tr><th>Record ID</th><th>Type</th><th>Patient</th><th>Department / Doctor</th><th>Category</th><th>Date</th><th>Rating / Priority</th><th>Workflow</th><th>Actions</th></tr></thead><tbody>{loading?<tr><td colSpan="9" className="hf-empty">Loading records…</td></tr>:!visible.length?<tr><td colSpan="9" className="hf-empty">No feedback or complaints found.</td></tr>:visible.map((row)=>{const category=row.record_type==='feedback'?row.feedback_category:row.complaint_category;return <tr key={row.record_id}><td><strong>{row.record_code}</strong></td><td><span className={`hf-type ${row.record_type}`}>{row.record_type}</span></td><td><span className="hf-patient"><UserRound size={16}/><span><strong>{row.patient_name}</strong><small>{row.patient_code} · {row.mobile_number||'—'}</small></span></span></td><td><strong>{row.department_name||'—'}</strong><small>{row.doctor_name||'—'}</small></td><td>{category||'—'}</td><td>{humanDate(row.record_date)}</td><td>{row.record_type==='feedback'?<span className="hf-rating">{'★'.repeat(row.rating||0)}<small>{row.rating}/5</small></span>:<span className={`hf-priority ${row.priority}`}>{row.priority||'—'}</span>}</td><td><span className={`hf-workflow ${row.status}`}>{String(row.status||'new').replaceAll('_',' ')}</span></td><td><div className="hf-actions-cell"><button className={`hf-active-toggle ${row.is_active?'active':'inactive'}`} title={row.is_active?'Deactivate record':'Activate record'} onClick={()=>toggleActive(row)}>{row.is_active?<ToggleRight size={21}/>:<ToggleLeft size={21}/>}<span>{row.is_active?'Active':'Inactive'}</span></button><button className="hf-edit-action" aria-label="Edit record" title="Edit record" onClick={()=>openEdit(row)}><Pencil size={15}/></button></div></td></tr>;})}</tbody></table></div><footer className="hf-pagination"><span>Showing {filtered.length?(page-1)*PAGE_SIZE+1:0}–{Math.min(page*PAGE_SIZE,filtered.length)} of {filtered.length}</span><div><button disabled={page<=1} onClick={()=>setPage((value)=>value-1)} aria-label="Previous page"><ChevronLeft size={17}/></button><span>Page {page} of {pageCount}</span><button disabled={page>=pageCount} onClick={()=>setPage((value)=>value+1)} aria-label="Next page"><ChevronRight size={17}/></button></div></footer></section>
    {modalType&&createPortal(<div className="hf-backdrop" onMouseDown={(event)=>{if(event.target===event.currentTarget)closeModal();}}><section className="hf-modal" role="dialog" aria-modal="true" aria-labelledby="hf-modal-title"><header className="hf-modal-heading"><div><h2 id="hf-modal-title">{editingId?'Edit ': 'Add '}{modalType==='feedback'?'Patient Feedback':'Complaint'}</h2><p>Patient records are searched from the registered patient list.</p></div><button aria-label="Close" onClick={closeModal}><X size={19}/></button></header><form className="hf-form" onSubmit={save}>
      <label className="hf-wide">Patient search<div className="hf-patient-picker"><input required autoComplete="off" role="combobox" aria-expanded={patientPickerOpen} value={patientSearch} placeholder="Search by patient name, phone, or patient ID" onFocus={()=>setPatientPickerOpen(true)} onBlur={()=>setTimeout(()=>setPatientPickerOpen(false),100)} onChange={(event)=>{setPatientSearch(event.target.value);setPatientPickerOpen(true);update('patientId','');update('appointmentId','');}}/>{patientPickerOpen&&<div className="hf-patient-results" role="listbox">{matchesPatients.map((patient)=><button type="button" role="option" key={patient.patient_id} onMouseDown={(event)=>event.preventDefault()} onClick={()=>{setPatientSearch(`${patient.patient_name} · ${patient.mobile_number||patient.patient_code}`);update('patientId',patient.patient_id);update('appointmentId','');setPatientPickerOpen(false);}}><strong>{patient.patient_name}</strong><small>{patient.patient_code} · {patient.mobile_number||'No phone'}</small></button>)}{!matchesPatients.length&&<p>{options.patients.length?'No patients match that search.':'No patient records found.'}</p>}</div>}</div><small>{form.patientId?`Patient ID: ${form.patientId}`:'Select a registered patient.'}</small></label>
      <label>Department<select value={form.departmentId} onChange={(event)=>update('departmentId',event.target.value)}><option value="">Select department</option>{options.departments.map((item)=><option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}</select></label>
      <label>Doctor<select value={form.doctorId} onChange={(event)=>update('doctorId',event.target.value)}><option value="">Select doctor</option>{options.doctors.map((doctor)=><option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name}</option>)}</select></label>
      <label>{modalType==='feedback'?'Feedback date':'Complaint date'}<input type="date" required value={form.recordDate} onChange={(event)=>update('recordDate',event.target.value)}/></label>
      {modalType==='feedback'?<>
        <label>Rating<select required value={form.rating} onChange={(event)=>update('rating',event.target.value)}>{[1,2,3,4,5].map((rating)=><option key={rating} value={rating}>{rating} — {['Very Poor','Poor','Fair','Good','Excellent'][rating-1]}</option>)}</select></label>
        <label>Feedback type<select value={form.feedbackType} onChange={(event)=>update('feedbackType',event.target.value)}><option>Doctor</option><option>Staff</option><option>Facility</option></select></label>
        <label className="hf-wide">Feedback category<select value={form.feedbackCategory} onChange={(event)=>update('feedbackCategory',event.target.value)}>{feedbackCategories.map((category)=><option key={category}>{category}</option>)}</select></label>
        <div className="hf-survey hf-wide"><h3>Patient satisfaction survey</h3><label>Doctor consultation<select value={form.consultationSatisfied} onChange={(event)=>update('consultationSatisfied',event.target.value)}><option value="">Not answered</option>{[1,2,3,4,5].map((value)=><option key={value} value={value}>{value} / 5</option>)}</select></label>{[['waitingAcceptable','Was the waiting time acceptable?'],['staffHelpful','Was the staff helpful?'],['hospitalClean','Was the hospital clean?'],['recommendHospital','Would you recommend our hospital?']].map(([key,label])=><label key={key}>{label}<select value={form[key]} onChange={(event)=>update(key,event.target.value)}><option value="">Not answered</option><option value="true">Yes</option><option value="false">No</option></select></label>)}</div>
        <label className="hf-wide">Comments<textarea rows="3" value={form.comments} onChange={(event)=>update('comments',event.target.value)} placeholder="Patient comments"/></label>
      <label>Status<select value={form.status} onChange={(event)=>update('status',event.target.value)}><option value="new">New</option><option value="reviewed">Reviewed</option></select></label>
      </>:<>
        <label>Complaint category<select value={form.complaintCategory} onChange={(event)=>update('complaintCategory',event.target.value)}>{complaintCategories.map((category)=><option key={category}>{category}</option>)}</select></label>
        <label>Priority<select value={form.priority} onChange={(event)=>update('priority',event.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
        <label className="hf-wide">Complaint description<textarea required rows="3" value={form.complaintDescription} onChange={(event)=>update('complaintDescription',event.target.value)} placeholder="Describe the issue"/></label>
        <label>Assigned to<select value={form.assignedTo} onChange={(event)=>update('assignedTo',event.target.value)}><option value="">Unassigned</option>{options.users.map((user)=><option key={user.user_id} value={user.user_id}>{user.user_name}{user.role_name?` · ${user.role_name}`:''}</option>)}</select></label>
        <label>Due date<input type="date" min={form.recordDate} value={form.dueDate} onChange={(event)=>update('dueDate',event.target.value)}/></label>
        <label>Status<select value={form.status} onChange={(event)=>update('status',event.target.value)}><option value="new">New</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label>
        <label className="hf-wide">Resolution notes<textarea rows="2" value={form.resolutionNotes} onChange={(event)=>update('resolutionNotes',event.target.value)} placeholder="Resolution details"/></label>
      </>}
      <footer className="hf-form-actions"><button type="button" className="hf-cancel" onClick={closeModal}>Cancel</button><button className="hf-submit" disabled={saving}>{saving?'Saving…':editingId?'Save changes':modalType==='feedback'?'Add Feedback':'Add Complaint'}</button></footer>
    </form></section></div>,document.body)}
  </main>;
}
