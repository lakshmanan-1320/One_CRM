import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, MessageCircle, Pencil, Plus, RotateCcw, Search, Stethoscope, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusChip } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import { Avatar } from '../components/ui/Avatar';
import './HealthcareAppointmentsPage.css';
import '../styles/healthcare-redesign.css';

const unwrap = (res) => res.data?.data ?? res.data;
const PAGE_SIZE = 10;
const initialForm = { patientId: '', departmentId: '', doctorId: '', date: '', time: '', appointmentType: 'new_patient', priority: 'normal', status: 'scheduled', remarks: '', whatsappConsentConfirmed: false };
const dateLabel = (value) => value ? new Date(value).toLocaleString() : '—';

export default function HealthcareAppointmentsPage() {
  const [appointments, setAppointments] = useState([]);
  const [options, setOptions] = useState({ patients: [], departments: [], doctors: [] });
  const [slots, setSlots] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [search, setSearch] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const [patientPickerOpen, setPatientPickerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState('');
  const [waConfig,setWaConfig]=useState({confirmation:null,reminder:null});
  const [waTemplates,setWaTemplates]=useState([]);
  const [waSettingsOpen,setWaSettingsOpen]=useState(false);
  const [waSettingsSaving,setWaSettingsSaving]=useState(false);
  const [waDraft,setWaDraft]=useState({confirmation:{templateKey:'',variableMapping:{}},reminder:{templateKey:'',variableMapping:{},reminderHours:'24, 2'}});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, optionResult] = await Promise.all([axiosClient.get('/industry/healthcare/appointments'), axiosClient.get('/industry/healthcare/appointments/options')]);
      setAppointments(unwrap(list) || []);
      setOptions(unwrap(optionResult) || { patients: [], departments: [], doctors: [] });
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load appointments.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(()=>{axiosClient.get('/industry/healthcare/appointments/whatsapp-reminder-config').then((response)=>{const data=unwrap(response)||{confirmation:null,reminder:null};setWaConfig(data);setWaDraft({confirmation:data.confirmation?{templateKey:`${data.confirmation.template_name}::${data.confirmation.template_language}`,variableMapping:data.confirmation.variable_mapping||{}}:{templateKey:'',variableMapping:{}},reminder:data.reminder?{templateKey:`${data.reminder.template_name}::${data.reminder.template_language}`,variableMapping:data.reminder.variable_mapping||{},reminderHours:(data.reminder.reminder_hours||[]).join(', ')}:{templateKey:'',variableMapping:{},reminderHours:'24, 2'}});}).catch((error)=>toast.error(error.response?.data?.error?.message||'Could not load appointment WhatsApp settings.'));},[]);

  useEffect(() => {
    if (!form.doctorId || !form.date) { setSlots([]); return; }
    let alive = true;
    axiosClient.get('/industry/healthcare/appointments/slots', { params: { doctorId: form.doctorId, date: form.date } })
      .then((res) => { if (alive) setSlots(unwrap(res) || []); })
      .catch((error) => { if (alive) { setSlots([]); toast.error(error.response?.data?.error?.message || 'Could not load available slots.'); } });
    return () => { alive = false; };
  }, [form.doctorId, form.date]);

  const departmentDoctors = options.doctors.filter((doctor) => (doctor.departments || []).some((item) => item.department_id === form.departmentId));
  const matchingPatients = options.patients.filter((patient) => `${patient.patient_name || ''} ${patient.mobile_number || ''} ${patient.patient_code || ''}`.toLowerCase().includes(patientSearch.trim().toLowerCase())).slice(0, 10);
  const filtered = useMemo(() => appointments.filter((item) => {
    const query = search.trim().toLowerCase();
    const matches = !query || [item.appointment_code, item.patient_name, item.patient_code, item.mobile_number, item.doctor_name, item.department_name].some((value) => String(value || '').toLowerCase().includes(query));
    const date = String(item.starts_at || '').slice(0, 10);
    return matches && (statusFilter === 'all' || item.status === statusFilter)
      && (typeFilter === 'all' || item.appointment_type === typeFilter)
      && (priorityFilter === 'all' || item.priority === priorityFilter)
      && (departmentFilter === 'all' || item.department_id === departmentFilter)
      && (doctorFilter === 'all' || item.doctor_id === doctorFilter)
      && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [appointments, search, statusFilter, typeFilter, priorityFilter, departmentFilter, doctorFilter, dateFrom, dateTo]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const today = new Date().toISOString().slice(0, 10);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const reset = () => { setForm(initialForm); setPatientSearch(''); setPatientPickerOpen(false); setSlots([]); setEditingId(''); setOpen(false); };
  const editAppointment = (item) => {
    setEditingId(item.appointment_id);
    setPatientSearch(`${item.patient_name || ''} · ${item.mobile_number || item.patient_code || ''}`.trim());
    setPatientPickerOpen(false);
    setForm({ patientId: item.patient_id || '', departmentId: item.department_id || '', doctorId: item.doctor_id || '', date: String(item.starts_at || '').slice(0, 10), time: String(item.starts_at || '').slice(11, 16), appointmentType: item.appointment_type || 'new_patient', priority: item.priority || 'normal', status: item.status || 'scheduled', remarks: item.remarks || '', whatsappConsentConfirmed: item.appointment_whatsapp_opt_in === true });
    setOpen(true);
  };
  const resetFilters = () => { setSearch(''); setStatusFilter('all'); setTypeFilter('all'); setPriorityFilter('all'); setDepartmentFilter('all'); setDoctorFilter('all'); setDateFrom(''); setDateTo(''); setPage(1); };

  const openWaSettings=async()=>{setWaSettingsOpen(true);if(waTemplates.length)return;try{setWaTemplates(unwrap(await axiosClient.get('/tenant/integrations/whatsapp/templates'))||[]);}catch(error){toast.error(error.response?.data?.error?.message||'Connect WhatsApp and load approved templates first.');}};
  const getWaTemplate=(setup)=>waTemplates.find((item)=>`${item.name}::${item.language}`===setup.templateKey);
  const getWaTokens=(setup)=>{const body=getWaTemplate(setup)?.components?.find((item)=>item.type==='BODY')?.text||'';const tokens=[...new Set([...body.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((match)=>match[1]))];if(tokens.every((value)=>/^\d+$/.test(value)))tokens.sort((a,b)=>Number(a)-Number(b));return tokens;};
  const saveWaSettings=async(event)=>{event.preventDefault();setWaSettingsSaving(true);try{const confirmation=getWaTemplate(waDraft.confirmation),reminder=getWaTemplate(waDraft.reminder);if(!confirmation||!reminder)throw new Error('Choose an approved template for both confirmation and reminders.');const response=await axiosClient.put('/industry/healthcare/appointments/whatsapp-reminder-config',{confirmation:{templateName:confirmation.name,language:confirmation.language,variableMapping:waDraft.confirmation.variableMapping},reminder:{templateName:reminder.name,language:reminder.language,variableMapping:waDraft.reminder.variableMapping,reminderHours:waDraft.reminder.reminderHours.split(',').map((value)=>Number(value.trim())).filter(Boolean)}});toast.success(`WhatsApp setup saved; ${unwrap(response)?.appointmentsRescheduled||0} existing appointments updated.`);const latest=unwrap(await axiosClient.get('/industry/healthcare/appointments/whatsapp-reminder-config'));setWaConfig(latest);setWaSettingsOpen(false);await load();}catch(error){toast.error(error.response?.data?.error?.message||error.message||'Could not save WhatsApp settings.');}finally{setWaSettingsSaving(false);}};

  const save = async (event) => {
    event.preventDefault();
    if (!form.patientId || !form.departmentId || !form.doctorId || !form.date || !form.time) { toast.error('Complete the patient, department, doctor, date, and time fields.'); return; }
    setSaving(true);
    try {
      const payload = { patientId: form.patientId, departmentId: form.departmentId, doctorId: form.doctorId, startsAt: `${form.date}T${form.time}:00`, appointmentType: form.appointmentType, priority: form.priority, status: form.status, remarks: form.remarks, whatsappConsentConfirmed: form.whatsappConsentConfirmed };
      const response = editingId ? await axiosClient.put(`/industry/healthcare/appointments/${editingId}`, payload) : await axiosClient.post('/industry/healthcare/appointments', payload);
      const saved = unwrap(response);
      if (!editingId && form.whatsappConsentConfirmed) {
        if (saved?.whatsappQueueError) toast.warning(`Appointment booked, but WhatsApp notifications could not be queued: ${saved.whatsappQueueError}`);
        else toast.success(`Appointment booked. ${saved?.whatsappNotificationsQueued || 0} WhatsApp confirmation/reminder(s) queued.`);
      } else toast.success(editingId ? 'Appointment updated.' : 'Appointment booked.');
      reset(); await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not book appointment.'); }
    finally { setSaving(false); }
  };
  const deleteAppointment = async (item) => {
    if (!window.confirm(`Delete appointment ${item.appointment_code || ''} for ${item.patient_name || 'this patient'}?`)) return;
    try { await axiosClient.delete(`/industry/healthcare/appointments/${item.appointment_id}`); toast.success('Appointment deleted.'); await load(); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not delete appointment.'); }
  };
  const updateAppointmentStatus = async (item, status) => {
    if (status === item.status) return;
    setUpdatingStatusId(item.appointment_id);
    try {
      await axiosClient.patch(`/industry/healthcare/appointments/${item.appointment_id}/status`, { status });
      setAppointments((current) => current.map((appointment) => appointment.appointment_id === item.appointment_id ? { ...appointment, status } : appointment));
      toast.success(`Appointment marked ${status.replaceAll('_', ' ')}.`);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update appointment outcome.'); }
    finally { setUpdatingStatusId(''); }
  };

  const STATUS_TONES = { scheduled: 'info', completed: 'ok', cancelled: 'muted', no_show: 'bad', reschedule_required: 'warn' };
  const dayGroups = rows.reduce((groups, row) => { const key = String(row.starts_at || '').slice(0, 10); const group = groups.find((item) => item.key === key); if (group) group.rows.push(row); else groups.push({ key, rows: [row] }); return groups; }, []);
  const dayTitle = (key) => { if (!key) return 'No date'; const date = new Date(`${key}T00:00:00`); return key === today ? 'Today' : date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }); };
  const scheduledCount = appointments.filter((item) => item.status === 'scheduled').length;
  const todayCount = appointments.filter((item) => String(item.starts_at).slice(0, 10) === today && item.status === 'scheduled').length;
  const emergencyCount = appointments.filter((item) => item.priority === 'emergency' && item.status === 'scheduled').length;

  return <main className="ui-page hc-page ha-page">
    <PageHeader crumbs={['Healthcare', 'Appointments']} title="Appointments" subtitle="Book consultations against patient records and live doctor availability." icon={CalendarClock}
      actions={<><button className="ui-btn ui-btn--secondary" type="button" onClick={openWaSettings}><MessageCircle size={15}/> WhatsApp reminder settings</button><button className="ui-btn ui-btn--primary" type="button" onClick={() => setOpen(true)}><Plus size={15}/> Book Appointment</button></>} />
    {waSettingsOpen && <section className="ui-card hc-wa"><header className="hc-card-head"><div><h2>WhatsApp appointment messages</h2><p>Select client-approved templates, map template variables, and choose when reminders go out.</p></div><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setWaSettingsOpen(false)}>Close</button></header><form onSubmit={saveWaSettings} className="hc-wa-grid">
      {['confirmation','reminder'].map((key) => { const setup = waDraft[key], tokens = getWaTokens(setup); return <div key={key} className="hc-wa-box hc-form"><strong className="hc-wide">{key === 'confirmation' ? 'Appointment confirmation' : 'Appointment reminders'}</strong><label className="hc-wide">Approved template<select required value={setup.templateKey} onChange={(event) => setWaDraft((old) => ({ ...old, [key]: { ...old[key], templateKey: event.target.value, variableMapping: {} } }))}><option value="">Select approved template</option>{waTemplates.map((template) => <option key={`${template.name}::${template.language}`} value={`${template.name}::${template.language}`}>{template.name} · {template.language}</option>)}</select></label>{key === 'reminder' && <label className="hc-wide">Reminder offsets (hours before appointment)<input required value={setup.reminderHours} onChange={(event) => setWaDraft((old) => ({ ...old, reminder: { ...old.reminder, reminderHours: event.target.value } }))} placeholder="24, 2"/></label>}{tokens.map((token) => <label className="hc-wide" key={token}>{`{{${token}}}`} maps to<select required value={setup.variableMapping[String(token)] || ''} onChange={(event) => setWaDraft((old) => ({ ...old, [key]: { ...old[key], variableMapping: { ...old[key].variableMapping, [String(token)]: event.target.value } } }))}><option value="">Select appointment field</option>{[['patient_name','Patient name'],['appointment_code','Appointment ID'],['appointment_date','Appointment date'],['appointment_time','Appointment time'],['doctor_name','Doctor'],['department_name','Department'],['appointment_type','Appointment type']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>)}{setup.templateKey && !tokens.length && <small className="hc-wide">Select a template with numbered or named body variables.</small>}</div>; })}
      <div className="hc-wa-save"><button className="ui-btn ui-btn--primary" disabled={waSettingsSaving || !getWaTokens(waDraft.confirmation).length || !getWaTokens(waDraft.reminder).length}>{waSettingsSaving ? 'Saving…' : 'Save WhatsApp setup'}</button>{(waConfig.confirmation || waConfig.reminder) && <small>Current client setup is saved.</small>}</div>
    </form></section>}
    <section className="ha-strip" aria-label="Appointment summary">
      <div><small>Total appointments</small><b>{appointments.length}</b></div>
      <div><small>Scheduled</small><b>{scheduledCount}</b></div>
      <div className="is-today"><small>Today</small><b>{todayCount}</b><em>scheduled for {new Date().toLocaleDateString(undefined, { weekday: 'long' })}</em></div>
      <div className={emergencyCount ? 'is-alert' : ''}><small>Emergency priority</small><b>{emergencyCount}</b></div>
    </section>
    <section className="ui-card hc-filters" aria-label="Search and filter appointments">
      <label className="ui-search hc-search"><Search size={15}/><input placeholder="Search patient, phone, doctor, or appointment ID" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}/></label>
      <select className="ui-select" aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option><option value="reschedule_required">Reschedule required</option></select>
      <select className="ui-select" aria-label="Filter by type" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }}><option value="all">All appointment types</option><option value="new_patient">New patient</option><option value="returning_patient">Returning patient</option><option value="regular_patient">Regular patient</option><option value="emergency_patient">Emergency patient</option><option value="vip_patient">VIP patient</option></select>
      <select className="ui-select" aria-label="Filter by priority" value={priorityFilter} onChange={(event) => { setPriorityFilter(event.target.value); setPage(1); }}><option value="all">All priorities</option><option value="normal">Normal</option><option value="emergency">Emergency</option></select>
      <select className="ui-select" aria-label="Filter by department" value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setPage(1); }}><option value="all">All departments</option>{options.departments.map((item) => <option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}</select>
      <select className="ui-select" aria-label="Filter by doctor" value={doctorFilter} onChange={(event) => { setDoctorFilter(event.target.value); setPage(1); }}><option value="all">All doctors</option>{options.doctors.map((item) => <option key={item.doctor_id} value={item.doctor_id}>{item.doctor_name}</option>)}</select>
      <label className="hc-date">From<input className="ui-input" type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }}/></label>
      <label className="hc-date">To<input className="ui-input" type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }}/></label>
      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={resetFilters}><RotateCcw size={14}/> Reset filters</button>
    </section>
    <section className="ha-agenda" aria-label="Appointments">
      {loading ? <div className="ui-card"><p className="hc-empty">Loading appointments…</p></div> : !rows.length ? <div className="ui-card"><p className="hc-empty">No appointments found.</p></div> : dayGroups.map((group) => <div className="ha-day" key={group.key || 'none'}>
        <header><h3>{dayTitle(group.key)}</h3><span>{group.rows.length} appointment{group.rows.length === 1 ? '' : 's'}</span></header>
        <ol>{group.rows.map((row) => <li key={row.appointment_id} className={`ha-slot is-${row.status} ${row.priority === 'emergency' ? 'is-emergency' : ''}`}>
          <time className="ha-time" dateTime={row.starts_at}><b>{String(row.starts_at || '').slice(11, 16) || '—'}</b><small>{row.appointment_code || row.appointment_id.slice(0, 8)}</small></time>
          <div className="ui-card ha-card">
            <div className="ha-patient"><Avatar name={row.patient_name} /><span><b>{row.patient_name || 'Patient unavailable'}</b><small>{row.patient_code || '—'} · {row.mobile_number || '—'}</small></span></div>
            <div className="ha-doctor"><Stethoscope size={14}/><span><b>{row.doctor_name || '—'}</b><small>{row.department_name || '—'}</small></span></div>
            <div className="ha-tags"><span className="ha-type">{String(row.appointment_type || '').replaceAll('_', ' ')}</span>{row.priority === 'emergency' ? <StatusChip tone="bad" label="Emergency" dot /> : <span className="ha-normal">{row.priority} priority</span>}</div>
            <div className="ha-wa"><MessageCircle size={13}/>{!row.appointment_whatsapp_opt_in ? <small>Not opted in</small> : row.whatsapp_notifications?.length ? row.whatsapp_notifications.map((item) => <small className={item.status === 'failed' ? 'failed' : ''} key={item.type} title={item.lastError || item.type}>{item.type.replace('reminder_', '')}: {item.status}</small>) : <small>Queued</small>}</div>
            {row.remarks && <p className="ha-remarks">{row.remarks}</p>}
            <div className="ha-actions"><StatusChip tone={STATUS_TONES[row.status] || 'muted'} label={String(row.status).replaceAll('_', ' ')} dot /><select className="ui-select ha-outcome" aria-label={`Update outcome for ${row.appointment_code || 'appointment'}`} title="Record appointment outcome" value={row.status} disabled={updatingStatusId === row.appointment_id} onChange={(event) => updateAppointmentStatus(row, event.target.value)}><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option><option value="reschedule_required">Reschedule needed</option></select><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit appointment details" aria-label={`Edit appointment ${row.appointment_code || ''}`} onClick={() => editAppointment(row)}><Pencil size={15}/></button><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm hc-danger" title="Delete appointment" aria-label={`Delete appointment ${row.appointment_code || ''}`} onClick={() => deleteAppointment(row)}><Trash2 size={15}/></button></div>
          </div>
        </li>)}</ol>
      </div>)}
      <footer className="ui-card hc-pager"><span>Showing {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={16}/></button><span>Page {page} of {pageCount}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16}/></button></div></footer>
    </section>

    <Modal open={open} size="lg" onClose={reset} title={editingId ? 'Edit appointment' : 'Book an appointment'} subtitle="Slots follow the doctor's weekly roster and date-specific availability." footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={reset}>Cancel</button><button type="submit" form="ha-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? (editingId ? 'Saving…' : 'Booking…') : editingId ? 'Save changes' : 'Confirm booking'}</button></>}>
      <form id="ha-form" onSubmit={save} className="hc-form">
        <label className="hc-wide">Patient search<div className="ha-patient-picker"><input type="search" required autoComplete="off" role="combobox" aria-expanded={patientPickerOpen} aria-controls="ha-patient-results" placeholder="Search patient by name, phone, or patient ID" value={patientSearch} onFocus={() => setPatientPickerOpen(true)} onBlur={() => setTimeout(() => setPatientPickerOpen(false), 100)} onChange={(event) => { const value = event.target.value; setPatientSearch(value); setPatientPickerOpen(true); update('patientId', ''); }}/>{patientPickerOpen && <div className="ha-patient-results hc-results" id="ha-patient-results" role="listbox">{matchingPatients.map((patient) => <button type="button" role="option" aria-selected={form.patientId === patient.patient_id} key={patient.patient_id} onMouseDown={(event) => event.preventDefault()} onClick={() => { setPatientSearch(`${patient.patient_name} · ${patient.mobile_number || patient.patient_code}`); update('patientId', patient.patient_id); setPatientPickerOpen(false); }}><strong>{patient.patient_name}</strong><small>{[patient.patient_code, patient.mobile_number].filter(Boolean).join(' · ') || 'Patient record'}</small></button>)}{!matchingPatients.length && <p>{options.patients.length ? 'No patients match that search.' : 'No active patient records found.'}</p>}</div>}</div><small>{form.patientId ? `Patient ID: ${form.patientId}` : 'Select a patient record from the list.'}</small></label>
        <label>Department<select required value={form.departmentId} onChange={(event) => setForm((current) => ({ ...current, departmentId: event.target.value, doctorId: '', date: '', time: '' }))}><option value="">Select department</option>{options.departments.map((item) => <option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}</select></label>
        <label>Doctor<select required disabled={!form.departmentId} value={form.doctorId} onChange={(event) => setForm((current) => ({ ...current, doctorId: event.target.value, date: '', time: '' }))}><option value="">{form.departmentId ? 'Select doctor' : 'Choose department first'}</option>{departmentDoctors.map((item) => <option key={item.doctor_id} value={item.doctor_id}>{item.doctor_name} · {item.doctor_code}</option>)}</select></label>
        <label>Appointment date<input required type="date" min={today} disabled={!form.doctorId} value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, time: '' }))}/></label>
        <label>Available time slot<select required disabled={!form.date || !slots.length} value={form.time} onChange={(event) => update('time', event.target.value)}><option value="">{!form.date ? 'Choose a date first' : slots.length ? 'Select available slot' : 'No slots available'}</option>{slots.map((slot) => <option key={slot.time} value={slot.time}>{slot.time}{slot.emergencyOnly ? ' · Emergency' : ''}</option>)}</select>{form.date && !slots.length && <small>No slots on this date. Try the next available date.</small>}</label>
        <label>Appointment type<select value={form.appointmentType} onChange={(event) => update('appointmentType', event.target.value)}><option value="new_patient">New Patient</option><option value="returning_patient">Returning Patient</option><option value="regular_patient">Regular Patient</option><option value="emergency_patient">Emergency Patient</option><option value="vip_patient">VIP Patient</option></select></label>
        <label>Priority<select value={form.priority} onChange={(event) => update('priority', event.target.value)}><option value="normal">Normal</option><option value="emergency">Emergency</option></select></label>
        <label className="hc-wide hc-check"><input type="checkbox" checked={form.whatsappConsentConfirmed} onChange={(event) => update('whatsappConsentConfirmed', event.target.checked)}/><span>Patient has agreed to receive appointment confirmation and reminders on WhatsApp.</span></label><small className="hc-wide hc-hint">Requires WhatsApp to be connected and confirmation/reminder templates to be selected in Appointment → WhatsApp reminder settings.</small>
        <label className="hc-wide">Remarks<textarea rows="2" value={form.remarks} onChange={(event) => update('remarks', event.target.value)} placeholder="Optional notes for this appointment"/></label>
      </form>
    </Modal>
  </main>;
}
