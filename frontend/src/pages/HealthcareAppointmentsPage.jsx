import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Filter, Pencil, Plus, RotateCcw, Search, Trash2, UserRound, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import './HealthcareAppointmentsPage.css';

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

  return <main className="healthcare-appointments page-content">
    <header className="ha-header"><div><span className="ha-eyebrow">HEALTHCARE</span><h1>Appointments</h1><p>Book consultations against patient records and live doctor availability.</p></div><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="ha-quiet" type="button" onClick={openWaSettings}>WhatsApp reminder settings</button><button className="ha-primary" onClick={() => setOpen(true)}><Plus size={17}/> Book Appointment</button></div></header>
    {waSettingsOpen&&<section className="ha-filter-panel" style={{marginBottom:16}}><div className="ha-filter-heading"><div><span>WhatsApp appointment messages</span><small>Select client-approved templates, map template variables, and choose when reminders go out.</small></div><button type="button" onClick={()=>setWaSettingsOpen(false)}>Close</button></div><form onSubmit={saveWaSettings} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:12}}>
      {['confirmation','reminder'].map((key)=>{const setup=waDraft[key],tokens=getWaTokens(setup);return <div key={key} style={{display:'grid',gap:9,padding:12,border:'1px solid #e4e7ec',borderRadius:9}}><strong>{key==='confirmation'?'Appointment confirmation':'Appointment reminders'}</strong><label>Approved template<select required value={setup.templateKey} onChange={(event)=>setWaDraft((old)=>({...old,[key]:{...old[key],templateKey:event.target.value,variableMapping:{}}}))}><option value="">Select approved template</option>{waTemplates.map((template)=><option key={`${template.name}::${template.language}`} value={`${template.name}::${template.language}`}>{template.name} · {template.language}</option>)}</select></label>{key==='reminder'&&<label>Reminder offsets (hours before appointment)<input required value={setup.reminderHours} onChange={(event)=>setWaDraft((old)=>({...old,reminder:{...old.reminder,reminderHours:event.target.value}}))} placeholder="24, 2"/></label>}{tokens.map((token)=><label key={token}>{`{{${token}}}`} maps to<select required value={setup.variableMapping[String(token)]||''} onChange={(event)=>setWaDraft((old)=>({...old,[key]:{...old[key],variableMapping:{...old[key].variableMapping,[String(token)]:event.target.value}}}))}><option value="">Select appointment field</option>{[['patient_name','Patient name'],['appointment_code','Appointment ID'],['appointment_date','Appointment date'],['appointment_time','Appointment time'],['doctor_name','Doctor'],['department_name','Department'],['appointment_type','Appointment type']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>)}{setup.templateKey&&!tokens.length&&<small>Select a template with numbered or named body variables.</small>}</div>;})}
      <div style={{display:'flex',alignItems:'end'}}><button className="ha-primary" disabled={waSettingsSaving||!getWaTokens(waDraft.confirmation).length||!getWaTokens(waDraft.reminder).length}>{waSettingsSaving?'Saving…':'Save WhatsApp setup'}</button>{(waConfig.confirmation||waConfig.reminder)&&<small style={{marginLeft:8}}>Current client setup is saved.</small>}</div>
    </form></section>}
    <section className="ha-stats"><article><span>Total appointments</span><strong>{appointments.length}</strong></article><article><span>Scheduled</span><strong>{appointments.filter((item) => item.status === 'scheduled').length}</strong></article><article><span>Today</span><strong>{appointments.filter((item) => String(item.starts_at).slice(0, 10) === today && item.status === 'scheduled').length}</strong></article><article><span>Emergency priority</span><strong>{appointments.filter((item) => item.priority === 'emergency' && item.status === 'scheduled').length}</strong></article></section>
    {open && createPortal(<div className="ha-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) reset(); }}><section className="ha-booking ha-modal card" role="dialog" aria-modal="true" aria-labelledby="ha-booking-title"><div className="ha-section-heading"><div><h2 id="ha-booking-title">{editingId ? 'Edit appointment' : 'Book an appointment'}</h2><p>Slots follow the doctor's weekly roster and date-specific availability.</p></div><button className="ha-modal-close" aria-label="Close booking form" onClick={reset}><X size={20}/></button></div>
      <form onSubmit={save} className="ha-form">
        <label className="ha-wide">Patient search<div className="ha-patient-picker"><input type="search" required autoComplete="off" role="combobox" aria-expanded={patientPickerOpen} aria-controls="ha-patient-results" placeholder="Search patient by name, phone, or patient ID" value={patientSearch} onFocus={() => setPatientPickerOpen(true)} onBlur={() => setTimeout(() => setPatientPickerOpen(false), 100)} onChange={(event) => { const value = event.target.value; setPatientSearch(value); setPatientPickerOpen(true); update('patientId', ''); }}/>{patientPickerOpen && <div className="ha-patient-results" id="ha-patient-results" role="listbox">{matchingPatients.map((patient) => <button type="button" role="option" aria-selected={form.patientId === patient.patient_id} key={patient.patient_id} onMouseDown={(event) => event.preventDefault()} onClick={() => { setPatientSearch(`${patient.patient_name} · ${patient.mobile_number || patient.patient_code}`); update('patientId', patient.patient_id); setPatientPickerOpen(false); }}><strong>{patient.patient_name}</strong><small>{[patient.patient_code, patient.mobile_number].filter(Boolean).join(' · ') || 'Patient record'}</small></button>)}{!matchingPatients.length && <p>{options.patients.length ? 'No patients match that search.' : 'No active patient records found.'}</p>}</div>}</div><small>{form.patientId ? `Patient ID: ${form.patientId}` : 'Select a patient record from the list.'}</small></label>
        <label>Department<select required value={form.departmentId} onChange={(event) => setForm((current) => ({ ...current, departmentId: event.target.value, doctorId: '', date: '', time: '' }))}><option value="">Select department</option>{options.departments.map((item) => <option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}</select></label>
        <label>Doctor<select required disabled={!form.departmentId} value={form.doctorId} onChange={(event) => setForm((current) => ({ ...current, doctorId: event.target.value, date: '', time: '' }))}><option value="">{form.departmentId ? 'Select doctor' : 'Choose department first'}</option>{departmentDoctors.map((item) => <option key={item.doctor_id} value={item.doctor_id}>{item.doctor_name} · {item.doctor_code}</option>)}</select></label>
        <label>Appointment date<input required type="date" min={today} disabled={!form.doctorId} value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, time: '' }))}/></label>
        <label>Available time slot<select required disabled={!form.date || !slots.length} value={form.time} onChange={(event) => update('time', event.target.value)}><option value="">{!form.date ? 'Choose a date first' : slots.length ? 'Select available slot' : 'No slots available'}</option>{slots.map((slot) => <option key={slot.time} value={slot.time}>{slot.time}{slot.emergencyOnly ? ' · Emergency' : ''}</option>)}</select>{form.date && !slots.length && <small>No slots on this date. Try the next available date.</small>}</label>
        <label>Appointment type<select value={form.appointmentType} onChange={(event) => update('appointmentType', event.target.value)}><option value="new_patient">New Patient</option><option value="returning_patient">Returning Patient</option><option value="regular_patient">Regular Patient</option><option value="emergency_patient">Emergency Patient</option><option value="vip_patient">VIP Patient</option></select></label>
        <label>Priority<select value={form.priority} onChange={(event) => update('priority', event.target.value)}><option value="normal">Normal</option><option value="emergency">Emergency</option></select></label>
        <label className="ha-wide ha-whatsapp-consent"><input type="checkbox" checked={form.whatsappConsentConfirmed} onChange={(event) => update('whatsappConsentConfirmed', event.target.checked)}/><span>Patient has agreed to receive appointment confirmation and reminders on WhatsApp.</span></label><small className="ha-wide">Requires WhatsApp to be connected and confirmation/reminder templates to be selected in Appointment → WhatsApp reminder settings.</small>
        <label className="ha-wide">Remarks<textarea rows="2" value={form.remarks} onChange={(event) => update('remarks', event.target.value)} placeholder="Optional notes for this appointment"/></label>
        <div className="ha-form-actions"><button type="button" className="ha-quiet" onClick={reset}>Cancel</button><button className="ha-primary" disabled={saving}>{saving ? (editingId ? 'Saving…' : 'Booking…') : editingId ? 'Save changes' : 'Confirm booking'}</button></div>
    </form>
    </section></div>, document.body)}
    <section className="ha-filter-panel"><div className="ha-filter-heading"><span><Filter size={16}/> Search and filter appointments</span><button type="button" onClick={resetFilters}><RotateCcw size={14}/> Reset filters</button></div><div className="ha-filter-grid"><label className="ha-filter-search"><Search size={16}/><input placeholder="Search patient, phone, doctor, or appointment ID" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}/></label><select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option><option value="reschedule_required">Reschedule required</option></select><select aria-label="Filter by type" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }}><option value="all">All appointment types</option><option value="new_patient">New patient</option><option value="returning_patient">Returning patient</option><option value="regular_patient">Regular patient</option><option value="emergency_patient">Emergency patient</option><option value="vip_patient">VIP patient</option></select><select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => { setPriorityFilter(event.target.value); setPage(1); }}><option value="all">All priorities</option><option value="normal">Normal</option><option value="emergency">Emergency</option></select><select aria-label="Filter by department" value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setPage(1); }}><option value="all">All departments</option>{options.departments.map((item) => <option key={item.department_id} value={item.department_id}>{item.department_name}</option>)}</select><select aria-label="Filter by doctor" value={doctorFilter} onChange={(event) => { setDoctorFilter(event.target.value); setPage(1); }}><option value="all">All doctors</option>{options.doctors.map((item) => <option key={item.doctor_id} value={item.doctor_id}>{item.doctor_name}</option>)}</select><label className="ha-date-filter">From<input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }}/></label><label className="ha-date-filter">To<input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }}/></label></div></section>
    <section className="ha-table-card card"><div className="ha-table-wrap"><table><thead><tr><th>Appointment ID</th><th>Patient</th><th>Department / Doctor</th><th>Date &amp; time</th><th>Type / Priority</th><th>Status</th><th>WhatsApp</th><th>Remarks</th><th>Actions</th></tr></thead><tbody>{loading ? <tr><td colSpan="9" className="ha-empty">Loading appointments…</td></tr> : !rows.length ? <tr><td colSpan="9" className="ha-empty">No appointments found.</td></tr> : rows.map((row) => <tr key={row.appointment_id}><td><strong>{row.appointment_code || row.appointment_id.slice(0, 8)}</strong><small>{row.patient_code || '—'}</small></td><td><span className="ha-person"><UserRound size={16}/><span><strong>{row.patient_name || 'Patient unavailable'}</strong><small>{row.mobile_number || '—'}</small></span></span></td><td><strong>{row.department_name || '—'}</strong><small>{row.doctor_name}</small></td><td><span className="ha-date"><CalendarDays size={15}/>{dateLabel(row.starts_at)}</span></td><td><strong>{String(row.appointment_type || '').replaceAll('_',' ')}</strong><small className={row.priority === 'emergency' ? 'ha-emergency' : ''}>{row.priority} priority</small></td><td><span className={`ha-status ${row.status}`}>{String(row.status).replaceAll('_',' ')}</span></td><td>{!row.appointment_whatsapp_opt_in ? <small>Not opted in</small> : row.whatsapp_notifications?.length ? <div className="ha-whatsapp-status">{row.whatsapp_notifications.map((item) => <small className={item.status === 'failed' ? 'failed' : ''} key={item.type} title={item.lastError || item.type}>{item.type.replace('reminder_', '')}: {item.status}</small>)}</div> : <small>Queued</small>}</td><td>{row.remarks || '—'}</td><td><div className="ha-row-actions"><select className="ha-outcome-select" aria-label={`Update outcome for ${row.appointment_code || 'appointment'}`} title="Record appointment outcome" value={row.status} disabled={updatingStatusId === row.appointment_id} onChange={(event) => updateAppointmentStatus(row, event.target.value)}><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option><option value="reschedule_required">Reschedule needed</option></select><button type="button" title="Edit appointment details" aria-label={`Edit appointment ${row.appointment_code || ''}`} onClick={() => editAppointment(row)}><Pencil size={16}/></button><button type="button" className="ha-delete-action" title="Delete appointment" aria-label={`Delete appointment ${row.appointment_code || ''}`} onClick={() => deleteAppointment(row)}><Trash2 size={16}/></button></div></td></tr>)}</tbody></table></div><footer className="ha-pagination"><span>Showing {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span><div><button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={17}/></button><span>Page {page} of {pageCount}</span><button aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}><ChevronRight size={17}/></button></div></footer></section>
  </main>;
}
