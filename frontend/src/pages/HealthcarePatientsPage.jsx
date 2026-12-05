import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, ChevronLeft, ChevronRight, Eye, Filter, HeartPulse, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import { Avatar } from '../components/ui/Avatar';
import './HealthcarePatientsPage.css';
import '../styles/healthcare-redesign.css';

const emptyPatient = { patientName: '', registrationSource: 'walk_in', linkedRecordType: '', linkedRecordId: '', linkedRecordName: '', age: '', gender: '', mobileNumber: '', alternateNumber: '', email: '', bloodGroup: '', address: '', city: '', state: '', emergencyContact: '', registrationDate: new Date().toISOString().slice(0, 10), aadhaarNumber: '', patientPhoto: '' };
const unwrap = (res) => res.data?.data ?? res.data;
const getAge = (dob) => {
  if (!dob) return '';
  const date = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  return today.getFullYear() - date.getFullYear() - (today.getMonth() < date.getMonth() || (today.getMonth() === date.getMonth() && today.getDate() < date.getDate()) ? 1 : 0);
};
const prettyDate = (value) => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : '—';
const PAGE_SIZE = 10;

function PatientPeoplePicker({ people, value, onChange }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const rootRef = React.useRef(null);
  const menuRef = React.useRef(null);
  const selected = people.find((person) => `${person.type}:${person.id}` === value);
  const matches = people.filter((person) => `${person.name} ${person.email || ''} ${person.phone || ''}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 50);
  const showMenu = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const placeAbove = below < 260 && above > below;
    setMenuStyle({ position: 'fixed', zIndex: 1201, left: rect.left, width: rect.width, ...(placeAbove ? { bottom: window.innerHeight - rect.top + 5, maxHeight: Math.max(100, above - 12) } : { top: rect.bottom + 5, maxHeight: Math.max(100, below - 12) }) });
  };
  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false); };
    const reposition = () => showMenu();
    document.addEventListener('mousedown', closeOutside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => { document.removeEventListener('mousedown', closeOutside); window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
  }, [open]);
  return <div className="patient-people-picker" ref={rootRef}>
    <input type="search" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label="Search and select a contact or lead" autoComplete="off" value={open ? query : selected ? `${selected.name} · ${selected.type === 'lead' ? 'Lead' : 'Contact'}` : query} onFocus={() => { setQuery(''); showMenu(); setOpen(true); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); onChange(null); }} placeholder="Search by name, email, or phone" />
    {open && createPortal(<div ref={menuRef} style={menuStyle} className="patient-people-menu" role="listbox">{matches.map((person) => <button type="button" role="option" aria-selected={`${person.type}:${person.id}` === value} key={`${person.type}:${person.id}`} onClick={() => { onChange(person); setQuery(''); setOpen(false); }}><span>{person.name} · {person.type === 'lead' ? 'Lead' : 'Contact'}</span>{(person.email || person.phone) && <small>{[person.email, person.phone].filter(Boolean).join(' · ')}</small>}</button>)}{!matches.length && <p>{people.length ? 'No matching contacts or leads.' : 'No contacts or leads available.'}</p>}</div>, document.body)}
  </div>;
}

export default function HealthcarePatientsPage() {
  const [patients, setPatients] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyPatient);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [bloodGroupFilter, setBloodGroupFilter] = useState('');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [page, setPage] = useState(1);
  const [viewingPatient, setViewingPatient] = useState(null);
  const [patientHistory, setPatientHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [result, peopleResult] = await Promise.all([
        axiosClient.get('/industry/healthcare/patients'),
        axiosClient.get('/industry/healthcare/patient-people'),
      ]);
      setPatients(unwrap(result) || []);
      setPeople(unwrap(peopleResult) || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load patients.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return patients.filter((patient) => {
      const registrationDate = String(patient.registration_date || '').slice(0, 10);
      const matchesTerm = !term || [patient.patient_code, patient.patient_name, patient.mobile_number, patient.alternate_number, patient.email, patient.city].some((value) => String(value || '').toLowerCase().includes(term));
      return matchesTerm
        && (statusFilter === 'all' || (statusFilter === 'active') === patient.is_active)
        && (!genderFilter || patient.gender === genderFilter)
        && (!typeFilter || patient.patient_type === typeFilter)
        && (!bloodGroupFilter || patient.blood_group === bloodGroupFilter)
        && (!registeredFrom || registrationDate >= registeredFrom)
        && (!registeredTo || registrationDate <= registeredTo);
    });
  }, [patients, search, statusFilter, genderFilter, typeFilter, bloodGroupFilter, registeredFrom, registeredTo]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const openAdd = () => { setEditingId(null); setForm({ ...emptyPatient, registrationDate: new Date().toISOString().slice(0, 10) }); setModalOpen(true); };
  const openEdit = (patient) => {
    setEditingId(patient.patient_id);
    setForm({ patientName: patient.patient_name || '', registrationSource: patient.registration_source || (patient.linked_record_type || 'walk_in'), linkedRecordType: patient.linked_record_type || '', linkedRecordId: patient.linked_record_id || '', linkedRecordName: patient.linked_record_name || '', age: patient.age ?? '', gender: patient.gender || '', mobileNumber: patient.mobile_number || '', alternateNumber: patient.alternate_number || '', email: patient.email || '', bloodGroup: patient.blood_group || '', address: patient.address || '', city: patient.city || '', state: patient.state || '', emergencyContact: patient.emergency_contact || '', registrationDate: String(patient.registration_date || '').slice(0, 10), aadhaarNumber: patient.aadhaar_number || '', patientPhoto: patient.patient_photo || '' });
    setModalOpen(true);
  };
  const updateField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const choosePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Choose an image file.'); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error('Patient photos must be 2 MB or smaller.'); return; }
    const reader = new FileReader();
    reader.onload = () => setForm((current) => ({ ...current, patientPhoto: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!form.patientName.trim() || (form.registrationSource !== 'walk_in' && !form.linkedRecordId) || form.age === '' || !form.gender || !form.mobileNumber.trim()) { toast.error('Enter patient name, age, gender, and mobile number; select a linked record when applicable.'); return; }
    setSaving(true);
    const payload = { ...form, age: Number(form.age) };
    try {
      if (editingId) await axiosClient.put(`/industry/healthcare/patients/${editingId}`, payload);
      else await axiosClient.post('/industry/healthcare/patients', payload);
      toast.success(editingId ? 'Patient updated.' : 'Patient registered.');
      setModalOpen(false);
      await refresh();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save patient.'); }
    finally { setSaving(false); }
  };
  const toggleStatus = async (patient) => {
    try {
      await axiosClient.patch(`/industry/healthcare/patients/${patient.patient_id}/status`, { isActive: !patient.is_active });
      toast.success(`Patient ${patient.is_active ? 'deactivated' : 'activated'}.`);
      await refresh();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update patient status.'); }
  };
  const viewPatient = async (patient) => {
    setViewingPatient(patient);
    setPatientHistory(null);
    setHistoryLoading(true);
    try {
      const response = await axiosClient.get(`/industry/healthcare/patients/${patient.patient_id}/timeline`);
      setPatientHistory(unwrap(response));
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load patient history.');
    } finally { setHistoryLoading(false); }
  };
  const clearFilters = () => {
    setSearch(''); setStatusFilter('all'); setGenderFilter(''); setTypeFilter('');
    setBloodGroupFilter(''); setRegisteredFrom(''); setRegisteredTo(''); setPage(1);
  };
  const hasFilters = Boolean(search || statusFilter !== 'all' || genderFilter || typeFilter || bloodGroupFilter || registeredFrom || registeredTo);

  const thisMonth = new Date().toISOString().slice(0, 7);
  const activeCount = patients.filter((item) => item.is_active).length;
  const monthCount = patients.filter((item) => String(item.registration_date || '').slice(0, 7) === thisMonth).length;

  return <main className="ui-page hc-page hp-page">
    <PageHeader variant="split" crumbs={['Healthcare', 'Patients']} title="Patient Management" subtitle="Register patients and manage their contact details." icon={HeartPulse}
      actions={<button type="button" className="ui-btn ui-btn--primary" onClick={openAdd}><Plus size={15}/> Add Patient</button>}
      context={<dl className="hc-context"><div><dt>Total Patients</dt><dd>{patients.length}</dd></div><div><dt>Active Patients</dt><dd>{activeCount}</dd></div><div><dt>Registered This Month</dt><dd>{monthCount}</dd></div></dl>} />
    <div className="hp-layout">
      <aside className="ui-card hp-rail" aria-label="Filter patients">
        <header><span><Filter size={15}/> Filter patients</span>{hasFilters && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={clearFilters}><RotateCcw size={14}/> Clear</button>}</header>
        <label className="ui-search hc-search"><Search size={15}/><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search name, patient ID, phone, email..."/></label>
        <div className="hp-rail-group"><small>Status</small><SegmentedTabs size="sm" label="Filter by status" value={statusFilter} onChange={(value) => { setStatusFilter(value); setPage(1); }} options={[{ value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></div>
        <label className="ui-field"><span>Gender</span><select className="ui-select" aria-label="Filter by gender" value={genderFilter} onChange={(e) => { setGenderFilter(e.target.value); setPage(1); }}><option value="">All genders</option><option>Male</option><option>Female</option><option>Other</option></select></label>
        <label className="ui-field"><span>Patient type</span><select className="ui-select" aria-label="Filter by patient type" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}><option value="">All patient types</option><option>New</option><option>Existing</option></select></label>
        <div className="hp-rail-group"><small>Blood group</small><div className="hp-blood">{['', 'A+','A-','B+','B-','AB+','AB-','O+','O-'].map((group) => <button key={group || 'all'} type="button" aria-pressed={bloodGroupFilter === group} className={bloodGroupFilter === group ? 'is-on' : ''} onClick={() => { setBloodGroupFilter(group); setPage(1); }}>{group || 'All'}</button>)}</div></div>
        <label className="ui-field"><span>Registered from</span><input className="ui-input" aria-label="Registered from" type="date" value={registeredFrom} max={registeredTo || undefined} onChange={(e) => { setRegisteredFrom(e.target.value); setPage(1); }}/></label>
        <label className="ui-field"><span>Registered to</span><input className="ui-input" aria-label="Registered to" type="date" value={registeredTo} min={registeredFrom || undefined} onChange={(e) => { setRegisteredTo(e.target.value); setPage(1); }}/></label>
      </aside>
      <section className="ui-card ui-card--flush hp-list" aria-label="Patients">
        <header className="hc-list-head"><b>{filtered.length} patient{filtered.length === 1 ? '' : 's'}</b><small>Sorted by registration</small></header>
        {loading ? <p className="hc-empty">Loading patients...</p> : visible.length ? <ul>{visible.map((patient) => <li key={patient.patient_id} className={patient.is_active ? '' : 'is-inactive'}>
          <span className="hp-photo">{patient.patient_photo ? <img src={patient.patient_photo} alt=""/> : <Avatar name={patient.patient_name} />}</span>
          <div className="hp-who"><b>{patient.patient_name}</b><small><code>{patient.patient_code}</code> · {patient.email || patient.city || '—'}</small></div>
          <div className="hp-contact"><span>{patient.mobile_number}</span>{patient.alternate_number && <small>Alt: {patient.alternate_number}</small>}</div>
          <div className="hp-vitals"><span>{patient.age ?? getAge(String(patient.date_of_birth || '').slice(0, 10))} yrs · {patient.gender}</span>{patient.blood_group && <em>{patient.blood_group}</em>}</div>
          <div className="hp-date"><small>Registered</small><span>{prettyDate(patient.registration_date)}</span></div>
          <StatusChip tone={patient.is_active ? 'ok' : 'muted'} label={patient.is_active ? 'Active' : 'Inactive'} dot />
          <div className="hc-actions"><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" title="View patient history" onClick={() => viewPatient(patient)}><Eye size={14}/> History</button><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit patient" aria-label="Edit patient" onClick={() => openEdit(patient)}><Pencil size={15}/></button><button type="button" title={patient.is_active ? 'Deactivate patient' : 'Activate patient'} aria-label={patient.is_active ? 'Deactivate patient' : 'Activate patient'} className={`ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm hc-toggle ${patient.is_active ? 'is-active' : ''}`} onClick={() => toggleStatus(patient)}>{patient.is_active ? <ToggleRight size={18}/> : <ToggleLeft size={18}/>}</button></div>
        </li>)}</ul> : <p className="hc-empty">{hasFilters ? 'No patients match these filters.' : 'No patients registered yet. Add your first patient to get started.'}</p>}
        <footer className="hc-pager"><span>Showing {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><ChevronLeft size={16}/></button><span>Page {currentPage} of {pages}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><ChevronRight size={16}/></button></div></footer>
      </section>
    </div>

    <Modal open={Boolean(viewingPatient)} drawer size="lg" onClose={() => setViewingPatient(null)} title={patientHistory?.patient?.patient_name || viewingPatient?.patient_name} subtitle={`Patient history · ${patientHistory?.patient?.patient_code || viewingPatient?.patient_code || ''}${viewingPatient ? ` · ${[viewingPatient.age != null ? `${viewingPatient.age} years` : null, viewingPatient.gender, viewingPatient.mobile_number].filter(Boolean).join(' · ')}` : ''}`}>
      <div className="patient-history-body">{historyLoading ? <p className="hc-empty">Loading patient history...</p> : patientHistory?.timeline?.length ? <ol className="hp-timeline">{patientHistory.timeline.map((event) => <li key={event.eventId}><span className="hp-tl-dot" aria-hidden="true"/><div className="hp-tl-card"><div className="hp-tl-head"><div><small>{String(event.specialtyKey || 'healthcare').replaceAll('_', ' ')}</small><h3>{event.title}</h3></div><time>{prettyDate(event.occurredAt)}</time></div>{event.summary && <p>{event.summary}</p>}<div className="hp-tl-meta"><span>{String(event.eventType || 'record').replaceAll('_', ' ')}</span>{event.status && <StatusChip tone={['active','completed','resolved'].includes(event.status) ? 'ok' : 'muted'} label={String(event.status).replaceAll('_', ' ')} />}</div>{event.metadata?.details && <dl>{Object.entries(event.metadata.details).filter(([, value]) => value != null && value !== '').map(([key, value]) => <div key={key}><dt>{key.replaceAll(/([A-Z])/g, ' $1').replaceAll('_', ' ')}</dt><dd>{Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></div>)}</dl>}</div></li>)}</ol> : <div className="hc-empty-state"><Activity size={24}/><strong>No patient history yet</strong><span>Appointments and enabled specialty records for this patient will appear here.</span></div>}</div>
    </Modal>

    <Modal open={modalOpen} size="lg" onClose={() => setModalOpen(false)} title={editingId ? 'Edit Patient' : 'Register Patient'} subtitle="Patient record" footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="hp-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Register Patient'}</button></>}>
      <form id="hp-form" className="hc-form" onSubmit={submit}>
      {editingId && <label>Patient ID<input value={patients.find((p) => p.patient_id === editingId)?.patient_code || ''} readOnly/></label>}
      <div className="patients-form-row"><label>Registration Source <b>*</b><select value={form.registrationSource} onChange={(event) => setForm((current) => ({ ...current, registrationSource: event.target.value, linkedRecordType: '', linkedRecordId: '', linkedRecordName: '' }))}><option value="walk_in">Walk-in / Direct</option><option value="lead">Lead</option>{editingId && form.registrationSource === 'contact' && <option value="contact">Contact (existing record)</option>}</select></label><label>Age <b>*</b><select name="age" value={form.age} onChange={updateField} required><option value="">Select age</option>{Array.from({ length: 121 }, (_, age) => <option key={age} value={age}>{age} years</option>)}</select></label></div>
      <div className="patients-form-row"><label>Patient Name <b>*</b>{form.registrationSource === 'walk_in' ? <input name="patientName" value={form.patientName} onChange={updateField} required maxLength="200" placeholder="Enter patient name"/> : <PatientPeoplePicker people={people.filter((person) => person.type === form.registrationSource)} value={form.linkedRecordType && form.linkedRecordId ? `${form.linkedRecordType}:${form.linkedRecordId}` : ''} onChange={(person) => setForm((current) => ({ ...current, patientName: person?.name || '', linkedRecordType: person?.type || '', linkedRecordId: person?.id || '', linkedRecordName: person?.name || '', email: person?.email || current.email, mobileNumber: person?.phone || current.mobileNumber }))}/>}</label><label>Gender <b>*</b><select name="gender" value={form.gender} onChange={updateField} required><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option></select></label></div>
      <div className="patients-form-row"><label>Mobile Number <b>*</b><input name="mobileNumber" value={form.mobileNumber} onChange={updateField} required maxLength="30"/></label><label>Alternate Number<input name="alternateNumber" value={form.alternateNumber} onChange={updateField} maxLength="30"/></label></div>
      <div className="patients-form-row"><label>Email<input type="email" name="email" value={form.email} onChange={updateField} maxLength="254"/></label><label>Blood Group<select name="bloodGroup" value={form.bloodGroup} onChange={updateField}><option value="">Select blood group</option>{['A+','A-','B+','B-','AB+','AB-','O+','O-'].map((group) => <option key={group}>{group}</option>)}</select></label></div>
      <div className="patients-form-row"><label>Emergency Contact<input name="emergencyContact" value={form.emergencyContact} onChange={updateField}/></label><label>Registration Date<input type="date" name="registrationDate" value={form.registrationDate} onChange={updateField} required/></label></div>
      <label className="hc-wide">Address<textarea name="address" value={form.address} onChange={updateField} rows="2"/></label>
      <div className="patients-form-row"><label>City<input name="city" value={form.city} onChange={updateField}/></label><label>State<input name="state" value={form.state} onChange={updateField}/></label></div>
      <div className="patients-form-row"><label>Aadhaar Number<input inputMode="numeric" name="aadhaarNumber" value={form.aadhaarNumber} onChange={(e) => setForm((prev) => ({ ...prev, aadhaarNumber: e.target.value.replace(/\D/g, '').slice(0, 12) }))} maxLength="12" placeholder="12 digit number"/></label></div>
      <label className="hc-wide">Patient Photo<input type="file" accept="image/*" onChange={choosePhoto}/>{form.patientPhoto && <span className="hc-photo-preview"><img src={form.patientPhoto} alt="Patient preview"/><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setForm((prev) => ({ ...prev, patientPhoto: '' }))}>Remove photo</button></span>}</label>
    </form></Modal>
  </main>;
}
