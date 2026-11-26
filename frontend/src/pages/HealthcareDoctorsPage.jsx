import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, Clock3, Download, FileBarChart, Pencil, Plus, RotateCcw, Search, Stethoscope, ToggleLeft, ToggleRight, Users, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import './HealthcarePatientsPage.css';
import './MasterDataPage.css';
import './HealthcareDoctorsPage.css';

const API = '/industry/healthcare/doctors';
const PAGE_SIZE = 10;
const unwrap = (response) => response.data?.data ?? response.data;
const isoDate = (value) => value ? String(value).slice(0, 10) : '';
const dateInputToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const emptyDoctor = { doctorName: '', specialty: '', phone: '', email: '', gender: '', dateOfBirth: '', qualification: '', certificationsText: '', departmentIds: [], experienceYears: '', registrationNumber: '', consultationFee: '', employmentType: '', joiningDate: '', profilePhoto: '', status: 'active' };
const TABS = [
  { key: 'directory', label: 'Doctor Directory', icon: Stethoscope },
  { key: 'roster', label: 'Roster', icon: CalendarDays },
  { key: 'availability', label: 'Availability', icon: Clock3 },
  { key: 'performance', label: 'Performance', icon: ChartNoAxesColumn },
  { key: 'reports', label: 'Reports', icon: FileBarChart },
];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_OPTIONS = Array.from({ length: 96 }, (_, index) => {
  const hours = Math.floor(index / 4).toString().padStart(2, '0');
  const minutes = ((index % 4) * 15).toString().padStart(2, '0');
  return `${hours}:${minutes}`;
});
const defaultRoster = () => DAYS.map((_, dayOfWeek) => ({ dayOfWeek, isWorkingDay: dayOfWeek !== 0, startTime: dayOfWeek === 0 ? '' : [3, 5].includes(dayOfWeek) ? '14:00' : dayOfWeek === 6 ? '09:00' : '09:00', endTime: dayOfWeek === 0 ? '' : [3, 5].includes(dayOfWeek) ? '18:00' : dayOfWeek === 6 ? '12:00' : '13:00', slotDuration: 30, dailyCapacity: 20, emergencyAvailable: false }));
const humanDate = (value) => value ? new Date(value).toLocaleDateString() : 'â€”';
const humanDateTime = (value) => value ? new Date(value).toLocaleString() : 'â€”';

function DoctorSelect({ doctors, value, onChange, label = 'Choose doctor' }) {
  return <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{label}</option>{doctors.map((doctor) => <option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name} Â· {doctor.doctor_code}</option>)}</select>;
}

function EmptyRow({ colSpan, children }) { return <tr><td colSpan={colSpan} className="patients-empty">{children}</td></tr>; }

function DoctorProfileAnalytics({ doctorId, patients = [] }) {
  const [patientId, setPatientId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [analytics, setAnalytics] = useState({ summary: {}, daily: [], appointments: [], hasMore: false });
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!doctorId) return undefined;
    let active = true;
    setLoading(true);
    setAnalytics({ summary: {}, daily: [], appointments: [], hasMore: false });
    axiosClient.get(`${API}/${doctorId}/appointment-analytics`, { params: { patientId: patientId || undefined, from: from || undefined, to: to || undefined } })
      .then((response) => { if (active) setAnalytics(unwrap(response) || { summary: {}, daily: [], appointments: [], hasMore: false }); })
      .catch((error) => { if (active) toast.error(error.response?.data?.error?.message || 'Could not load doctor appointment analytics.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [doctorId, patientId, from, to]);
  const summary = analytics.summary || {};
  const daily = analytics.daily || [];
  const appointments = analytics.appointments || [];
  const clearFilters = () => { setPatientId(''); setFrom(''); setTo(''); };
  const hasFilters = Boolean(patientId || from || to);

  return <section className="patients-card doctor-analytics-card">
    <div className="doctor-analytics-heading"><div><h3 className="doctor-section-title">Doctor performance & appointment analytics</h3><p>Filter this doctor’s activity by patient and date to review daily performance and appointment details.</p></div></div>
    <div className="doctor-analytics-filters">
      <label>Patient<select value={patientId} onChange={(event) => setPatientId(event.target.value)}><option value="">All patients</option>{patients.map((patient) => <option key={patient.patient_id} value={patient.patient_id}>{patient.patient_name || 'Patient'}{patient.patient_code ? ` · ${patient.patient_code}` : ''}</option>)}</select></label>
      <label>From date<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)}/></label>
      <label>To date<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)}/></label>
      {hasFilters && <button className="doctor-analytics-reset" type="button" onClick={clearFilters}><RotateCcw size={14}/> Reset filters</button>}
    </div>
    <div className="patients-summary doctor-performance-cards doctor-profile-analytics-metrics">
      {[
        ['Appointments', summary.total_appointments || 0],
        ['Completed', summary.completed_appointments || 0],
        ['Follow-ups', summary.follow_up_appointments || 0],
        ['No-shows', summary.no_show_appointments || 0],
        ['Revenue', `₹${Number(summary.revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ].map(([label, value]) => <article key={label}><div><small>{label}</small><strong>{value}</strong></div></article>)}
    </div>
    <section className="doctor-analytics-subsection"><h4>Day-by-day performance</h4><div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Date</th><th>Appointments</th><th>Completed</th><th>Follow-ups</th><th>No-shows</th><th>Revenue</th></tr></thead><tbody>{loading ? <EmptyRow colSpan={6}>Loading daily performance...</EmptyRow> : daily.length ? daily.map((day) => <tr key={String(day.appointment_date).slice(0, 10)}><td>{humanDate(day.appointment_date)}</td><td>{day.visits}</td><td>{day.completed}</td><td>{day.follow_ups}</td><td>{day.no_shows}</td><td>₹{Number(day.revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>) : <EmptyRow colSpan={6}>No appointments match these filters.</EmptyRow>}</tbody></table></div></section>
    <section className="doctor-analytics-subsection"><h4>Detailed appointment history <small>{summary.total_appointments || 0} records{analytics.hasMore ? ' · showing latest 500; narrow the date range to view fewer records' : ''}</small></h4><div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Appointment</th><th>Patient</th><th>Date & time</th><th>Department</th><th>Visit</th><th>Status</th><th>Priority</th><th>Reason / note</th><th>Fee</th></tr></thead><tbody>{loading ? <EmptyRow colSpan={9}>Loading appointment details...</EmptyRow> : appointments.length ? appointments.map((appointment) => <tr key={appointment.appointment_id}><td>{appointment.appointment_code || '—'}</td><td>{appointment.patient_name || '—'}{appointment.patient_code && <small className="patients-subline">{appointment.patient_code}</small>}</td><td>{humanDateTime(appointment.starts_at)}</td><td>{appointment.department_name || '—'}</td><td>{appointment.visit_type === 'follow_up' ? 'Follow-up' : 'New'}</td><td>{appointment.status?.replaceAll('_', ' ')}</td><td>{appointment.priority || 'Normal'}</td><td>{appointment.remarks || '—'}</td><td>₹{Number(appointment.consultation_fee || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>) : <EmptyRow colSpan={9}>No appointments match these filters.</EmptyRow>}</tbody></table></div></section>
  </section>;
}

export default function HealthcareDoctorsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { doctorId: routeDoctorId } = useParams();
  const { panel } = useAuth();
  const canManageDoctorAccount = panel === 'client_admin';
  const sectionByPath = { registration: 'directory', roster: 'roster', availability: 'availability', performance: 'performance', reports: 'reports' };
  const pathSection = location.pathname.split('/').filter(Boolean).at(-1);
  const activeTab = routeDoctorId || pathSection === 'profile' ? 'profile' : sectionByPath[pathSection] || 'directory';
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [doctorForm, setDoctorForm] = useState(emptyDoctor);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [profile, setProfile] = useState(null);
  const [appointmentOptions, setAppointmentOptions] = useState({ patients: [], departments: [] });
  const [appointmentForm, setAppointmentForm] = useState({ patientId: '', departmentId: '', startsAt: '', status: 'scheduled', visitType: 'new', consultationFee: '' });
  const [roster, setRoster] = useState(defaultRoster);
  const [availability, setAvailability] = useState([]);
  const [availabilityForm, setAvailabilityForm] = useState({ doctorId: '', startDate: '', endDate: '', startTime: '', endTime: '', availabilityType: 'unavailable', reason: '', capacity: '' });
  const [performance, setPerformance] = useState({ summary: {}, departments: [] });
  const [reportType, setReportType] = useState('directory');
  const [reportRows, setReportRows] = useState([]);
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [performanceDate, setPerformanceDate] = useState(dateInputToday);
  const [performancePeriod, setPerformancePeriod] = useState('weekly');
  const [performanceDoctorId, setPerformanceDoctorId] = useState('');
  const [reportSearch, setReportSearch] = useState('');
  const [reportStatus, setReportStatus] = useState('all');
  const [reportLoading, setReportLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [accountOptions, setAccountOptions] = useState([]);
  const [accountSearch, setAccountSearch] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [accountLinkOpen, setAccountLinkOpen] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountCreateOpen, setAccountCreateOpen] = useState(false);
  const [accountRoles, setAccountRoles] = useState([]);
  const [accountForm, setAccountForm] = useState({ name: '', email: '', mobile: '', password: '', roleId: '' });

  const loadDoctors = useCallback(async () => {
    try {
      const [doctorResponse, departmentResponse] = await Promise.all([
        axiosClient.get(API),
        axiosClient.get(`${API}/departments`),
      ]);
      const nextDoctors = unwrap(doctorResponse) || [];
      setDoctors(nextDoctors);
      setDepartments(unwrap(departmentResponse) || []);
      setSelectedDoctorId((current) => nextDoctors.some((doctor) => doctor.doctor_id === current) ? current : nextDoctors[0]?.doctor_id || '');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to load doctor data.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { loadDoctors(); }, [loadDoctors]);

  const selectedDoctor = doctors.find((doctor) => doctor.doctor_id === selectedDoctorId);
  const filteredDoctors = useMemo(() => {
    const term = search.trim().toLowerCase();
    return doctors.filter((doctor) => {
      const names = (doctor.departments || []).map((department) => department.department_name).join(' ');
      const matchesTerm = !term || [doctor.doctor_code,doctor.doctor_name,doctor.specialty,doctor.qualification,doctor.phone,doctor.email,names].some((value) => String(value || '').toLowerCase().includes(term));
      return matchesTerm && (statusFilter === 'all' || doctor.status === statusFilter);
    });
  }, [doctors, search, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredDoctors.length / PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const visibleDoctors = filteredDoctors.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);

  const changeTab = (key) => navigate(`/module/healthcare/doctors/${key === 'directory' ? 'registration' : key}`);
  useEffect(() => {
    if (routeDoctorId && doctors.some((doctor) => doctor.doctor_id === routeDoctorId)) {
      setSelectedDoctorId(routeDoctorId);
    }
  }, [routeDoctorId, doctors]);
  const openCreate = () => { setEditingId(''); setDoctorForm({ ...emptyDoctor }); setModalOpen(true); };
  const openEdit = (doctor) => {
    setEditingId(doctor.doctor_id);
    setDoctorForm({ doctorName: doctor.doctor_name || '', specialty: doctor.specialty || '', phone: doctor.phone || '', email: doctor.email || '', gender: doctor.gender || '', dateOfBirth: isoDate(doctor.date_of_birth), qualification: doctor.qualification || '', certificationsText: Array.isArray(doctor.certifications) ? doctor.certifications.join('\n') : '', departmentIds: (doctor.departments || []).map((item) => item.department_id), experienceYears: doctor.experience_years ?? '', registrationNumber: doctor.registration_number || '', consultationFee: doctor.consultation_fee ?? '', employmentType: doctor.employment_type || '', joiningDate: isoDate(doctor.joining_date), profilePhoto: doctor.profile_photo || '', status: doctor.status || 'active' });
    setModalOpen(true);
  };
  const updateDoctorField = (event) => setDoctorForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const choosePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) { toast.error('Choose an image up to 2 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => setDoctorForm((current) => ({ ...current, profilePhoto: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };
  const saveDoctor = async (event) => {
    event.preventDefault();
    if (!doctorForm.doctorName.trim()) { toast.error('Doctor name is required.'); return; }
    setSaving(true);
    const payload = { ...doctorForm, certifications: doctorForm.certificationsText.split('\n').map((value) => value.trim()).filter(Boolean), experienceYears: doctorForm.experienceYears === '' ? null : Number(doctorForm.experienceYears), consultationFee: doctorForm.consultationFee === '' ? null : Number(doctorForm.consultationFee) };
    delete payload.certificationsText;
    try {
      const response = editingId ? await axiosClient.put(`${API}/${editingId}`, payload) : await axiosClient.post(API, payload);
      const saved = unwrap(response);
      toast.success(editingId ? 'Doctor profile updated.' : 'Doctor registered.');
      setModalOpen(false);
      await loadDoctors();
      if (saved?.doctor_id) setSelectedDoctorId(saved.doctor_id);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save doctor profile.'); }
    finally { setSaving(false); }
  };
  const toggleDoctorStatus = async (doctor) => {
    const status = doctor.status === 'active' ? 'inactive' : 'active';
    try { await axiosClient.patch(`${API}/${doctor.doctor_id}/status`, { status }); await loadDoctors(); toast.success(`Doctor marked ${status}.`); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update doctor status.'); }
  };

  useEffect(() => {
    if (activeTab !== 'profile' || !selectedDoctorId) { if (activeTab !== 'profile') setProfile(null); return; }
    let active = true;
    Promise.all([axiosClient.get(`${API}/${selectedDoctorId}/profile`),axiosClient.get(`${API}/appointment-options`)]).then(([response,optionsResponse]) => {
      if (!active) return;
      setProfile(unwrap(response));
      setAppointmentOptions(unwrap(optionsResponse) || { patients: [], departments: [] });
    }).catch((error) => toast.error(error.response?.data?.error?.message || 'Could not load doctor profile.'));
    return () => { active = false; };
  }, [activeTab, selectedDoctorId]);

  useEffect(() => {
    if (activeTab !== 'roster' || !selectedDoctorId) return;
    let active = true;
    axiosClient.get(`${API}/${selectedDoctorId}/roster`).then((response) => {
      if (!active) return;
      const rows = unwrap(response) || [];
      setRoster(rows.length ? defaultRoster().map((day) => {
        const saved = rows.find((item) => Number(item.day_of_week) === day.dayOfWeek);
        return saved ? { dayOfWeek: Number(saved.day_of_week), isWorkingDay: saved.is_working_day, startTime: String(saved.start_time || '').slice(0,5), endTime: String(saved.end_time || '').slice(0,5), slotDuration: saved.slot_duration, dailyCapacity: saved.daily_capacity || '', emergencyAvailable: saved.emergency_available } : day;
      }) : defaultRoster());
    }).catch((error) => toast.error(error.response?.data?.error?.message || 'Could not load roster.'));
    return () => { active = false; };
  }, [activeTab, selectedDoctorId]);

  const loadAvailability = useCallback(async () => { try { setAvailability(unwrap(await axiosClient.get(`${API}/availability`)) || []); } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load availability.'); } }, []);
  useEffect(() => { if (activeTab === 'availability') loadAvailability(); }, [activeTab, loadAvailability]);
  const performanceRange = useMemo(() => {
    const [year, month, day] = performanceDate.split('-').map(Number);
    const selected = new Date(year, month - 1, day);
    let start; let end;
    if (performancePeriod === 'monthly') {
      start = new Date(year, month - 1, 1);
      end = new Date(year, month, 0);
    } else {
      const offset = (selected.getDay() + 6) % 7;
      start = new Date(year, month - 1, day - offset);
      end = new Date(year, month - 1, day - offset + 6);
    }
    return { from: dateKey(start), to: dateKey(end) };
  }, [performanceDate, performancePeriod]);
  const loadPerformance = useCallback(async () => {
    try { const response = await axiosClient.get(`${API}/performance`, { params: { doctorId: performanceDoctorId || undefined, from: performanceRange.from, to: performanceRange.to } }); setPerformance(unwrap(response) || { summary: {}, departments: [] }); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load performance.'); }
  }, [performanceDoctorId, performanceRange]);
  useEffect(() => { if (activeTab === 'performance') loadPerformance(); }, [activeTab, loadPerformance]);
  const loadReport = useCallback(async () => {
    setReportLoading(true);
    try { setReportRows(unwrap(await axiosClient.get(`${API}/reports`, { params: { type: reportType, from: reportFrom || undefined, to: reportTo || undefined } }))?.rows || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load report.'); }
    finally { setReportLoading(false); }
  }, [reportType, reportFrom, reportTo]);
  useEffect(() => { if (activeTab === 'reports') loadReport(); }, [activeTab, loadReport]);

  const saveRoster = async () => {
    if (!selectedDoctorId) { toast.error('Choose a doctor.'); return; }
    setSaving(true);
    try { await axiosClient.put(`${API}/${selectedDoctorId}/roster`, { roster }); toast.success('Weekly doctor roster saved.'); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save roster.'); }
    finally { setSaving(false); }
  };
  const updateRoster = (index, field, value) => setRoster((current) => current.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const createAvailability = async (event) => {
    event.preventDefault();
    if (!availabilityForm.startDate || !availabilityForm.endDate || availabilityForm.endDate < availabilityForm.startDate) {
      toast.error('Choose a valid start and end date.');
      return;
    }
    if (!availabilityForm.startTime || !availabilityForm.endTime || availabilityForm.endTime <= availabilityForm.startTime) {
      toast.error('Choose an end time later than the start time.');
      return;
    }
    setSaving(true);
    try {
      const { startDate, endDate, startTime, endTime, ...details } = availabilityForm;
      await axiosClient.post(`${API}/availability`, {
        ...details,
        startDate,
        endDate,
        startTime,
        endTime,
        capacity: availabilityForm.capacity || null,
      });
      setAvailabilityForm((current) => ({ ...current, startDate: '', endDate: '', startTime: '', endTime: '', reason: '', capacity: '' }));
      await loadAvailability();
      toast.success('Availability updated.');
    }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save availability.'); }
    finally { setSaving(false); }
  };
  const removeAvailability = async (id) => { try { await axiosClient.delete(`${API}/availability/${id}`); await loadAvailability(); toast.success('Availability entry removed.'); } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not remove entry.'); } };
  const createAppointment = async (event) => {
    event.preventDefault();
    if (!selectedDoctorId || !appointmentForm.startsAt) { toast.error('Appointment date/time is required.'); return; }
    setSaving(true);
    try {
      await axiosClient.post(`${API}/appointments`, { ...appointmentForm, doctorId: selectedDoctorId, consultationFee: appointmentForm.consultationFee || null });
      setAppointmentForm((form) => ({ ...form, startsAt: '' }));
      setProfile(unwrap(await axiosClient.get(`${API}/${selectedDoctorId}/profile`)));
      toast.success('Appointment added to the doctor history.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not add appointment.'); }
    finally { setSaving(false); }
  };

  const exportReport = () => {
    if (!visibleReportRows.length) return;
    const columns = Object.keys(visibleReportRows[0]);
    const escape = (value) => `"${String(value ?? '').replaceAll('"','""')}"`;
    const csv = [columns.map(escape).join(','), ...visibleReportRows.map((row) => columns.map((column) => escape(row[column])).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `doctor-${reportType}-report.csv`; anchor.click(); URL.revokeObjectURL(url);
  };

  const visibleReportRows = useMemo(() => reportRows.filter((row) => {
    const matchesText = !reportSearch || Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(reportSearch.toLowerCase()));
    const status = String(row.Status || '').toLowerCase();
    return matchesText && (reportStatus === 'all' || status === reportStatus);
  }), [reportRows, reportSearch, reportStatus]);
  const downloadReportPdf = async () => {
    if (!visibleReportRows.length) return;
    setPdfLoading(true);
    try {
      const { default: html2pdf } = await import('html2pdf.js');
      const escapeHtml = (value) => String(value ?? '—').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
      const columns = Object.keys(visibleReportRows[0]);
      const printable = document.createElement('div');
      printable.innerHTML = `<header style="font-family:Arial;color:#173b62;border-bottom:2px solid #2563a6;padding:0 0 14px;margin-bottom:18px"><div style="font-size:11px;letter-spacing:1px;color:#64748b">HEALTHCARE MANAGEMENT</div><h1 style="font-size:24px;margin:7px 0">Doctor ${escapeHtml(reportType)} report</h1><div style="font-size:12px;color:#64748b">Period: ${escapeHtml(reportFrom || 'All time')} to ${escapeHtml(reportTo || 'Present')} · ${visibleReportRows.length} records · Generated ${escapeHtml(new Date().toLocaleString())}</div></header><table style="width:100%;border-collapse:collapse;font:10px Arial;color:#243247"><thead><tr>${columns.map((column) => `<th style="background:#edf4fb;text-align:left;padding:8px;border:1px solid #d7e0e9">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${visibleReportRows.map((row) => `<tr>${columns.map((column) => `<td style="padding:7px;border:1px solid #d7e0e9">${escapeHtml(row[column])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      await html2pdf().set({ margin: 12, filename: `doctor-${reportType}-report.pdf`, image: { type: 'jpeg', quality: .96 }, html2canvas: { scale: 2, backgroundColor: '#fff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] } }).from(printable).save();
      toast.success('Filtered report PDF downloaded.');
    } catch (error) { toast.error(error.message || 'Could not create report PDF.'); }
    finally { setPdfLoading(false); }
  };

  const openAccountLink = async () => {
    if (!routeDoctorId) return;
    setAccountLoading(true);
    setAccountLinkOpen(true);
    setAccountSearch('');
    setSelectedAccountId('');
    try {
      setAccountOptions(unwrap(await axiosClient.get(`${API}/${routeDoctorId}/account-options`)) || []);
    } catch (error) {
      setAccountLinkOpen(false);
      toast.error(error.response?.data?.error?.message || 'Could not load unlinked user accounts.');
    } finally { setAccountLoading(false); }
  };

  const openAccountCreate = async () => {
    if (!profileDoctor) return;
    setAccountSaving(true);
    try {
      const response = await axiosClient.get('/users/roles');
      const roles = unwrap(response) || [];
      setAccountRoles(roles.filter((role) => Number(role.hierarchy_level) > 0));
      setAccountForm({ name: profileDoctor.doctor_name || '', email: profileDoctor.email || '', mobile: profileDoctor.phone || '', password: '', roleId: '' });
      setAccountCreateOpen(true);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not load user roles.');
    } finally { setAccountSaving(false); }
  };

  const createAndLinkDoctorAccount = async (event) => {
    event.preventDefault();
    if (!routeDoctorId || !accountForm.roleId) return;
    setAccountSaving(true);
    try {
      const response = await axiosClient.post('/users', {
        ...accountForm,
        email: accountForm.email.trim().toLowerCase(),
      });
      const userId = unwrap(response)?.id;
      if (!userId) throw new Error('User account was created without an ID.');
      await axiosClient.put(`${API}/${routeDoctorId}/account`, { userId });
      setProfile(unwrap(await axiosClient.get(`${API}/${routeDoctorId}/profile`)));
      setAccountCreateOpen(false);
      toast.success('User account created and linked to this doctor.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || error.message || 'Could not create and link the user account.');
    } finally { setAccountSaving(false); }
  };

  const saveDoctorAccountLink = async (userId) => {
    if (!routeDoctorId) return;
    setAccountSaving(true);
    try {
      await axiosClient.put(`${API}/${routeDoctorId}/account`, { userId });
      setProfile(unwrap(await axiosClient.get(`${API}/${routeDoctorId}/profile`)));
      setAccountLinkOpen(false);
      toast.success(userId ? 'User account linked to doctor.' : 'User account unlinked from doctor.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not update the doctor account link.'); }
    finally { setAccountSaving(false); }
  };

  const profileDoctor = profile?.doctor;
  const metrics = performance.summary || {};
  const reportsNeedDates = ['appointments','performance'].includes(reportType);
  const matchingAccountOptions = accountOptions.filter((account) => `${account.name} ${account.email} ${account.mobile || ''}`.toLowerCase().includes(accountSearch.trim().toLowerCase()));

  return <main className="master-data-page doctor-workspace">
    <section className="page-head master-data-heading"><div><span className="eyebrow">HEALTHCARE Â· DOCTOR MANAGEMENT</span><h1>{routeDoctorId ? 'Doctor Profile' : TABS.find((tab) => tab.key === activeTab)?.label || 'Doctor Directory'}</h1><p>{activeTab === 'directory' ? 'Search the doctor directory, register doctors and open their profiles.' : activeTab === 'profile' ? 'View the selected doctorâ€™s professional details and activity.' : 'Manage doctor schedules and clinical activity.'}</p></div>{activeTab === 'directory' ? <button className="patients-primary" type="button" onClick={openCreate}><Plus size={17}/> Register Doctor</button> : routeDoctorId ? <button className="patients-cancel" type="button" onClick={() => navigate('/module/healthcare/doctors/registration')}>Back to Doctor Directory</button> : null}</section>

    {activeTab === 'directory' && <>
      <section className="patients-summary"><article><span className="patients-summary-icon"><Stethoscope size={19}/></span><div><small>Total Doctors</small><strong>{doctors.length}</strong></div></article><article><span className="patients-summary-icon green"><Activity size={19}/></span><div><small>Active Doctors</small><strong>{doctors.filter((doctor) => doctor.status === 'active').length}</strong></div></article><article><span className="patients-summary-icon blue"><Users size={19}/></span><div><small>Inactive Doctors</small><strong>{doctors.filter((doctor) => doctor.status !== 'active').length}</strong></div></article></section>
      <section className="patients-card"><div className="patients-filter-panel"><div className="patients-filter-heading"><span><Search size={15}/> Search and filter doctors</span>{(search || statusFilter !== 'all') && <button type="button" onClick={() => { setSearch(''); setStatusFilter('all'); setPage(1); }}>Reset filters</button>}</div><div className="patients-toolbar"><label className="patients-search"><Search size={17}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search doctor, ID, specialty, department..."/></label><select aria-label="Filter doctors by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div></div>
        <div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Doctor</th><th>Doctor ID</th><th>Specialization</th><th>Departments</th><th>Contact</th><th>Status</th><th>Profile</th><th>Actions</th></tr></thead><tbody>{loading ? <EmptyRow colSpan={8}>Loading doctors...</EmptyRow> : visibleDoctors.length ? visibleDoctors.map((doctor) => <tr key={doctor.doctor_id}><td><div className="patients-person">{doctor.profile_photo ? <img src={doctor.profile_photo} alt=""/> : <span><Stethoscope size={16}/></span>}<div><strong>{doctor.doctor_name}</strong><small>{doctor.qualification || 'Qualification not added'}</small></div></div></td><td><span className="patients-code">{doctor.doctor_code}</span></td><td>{doctor.specialty || 'â€”'}</td><td>{(doctor.departments || []).map((department) => department.department_name).join(', ') || 'â€”'}</td><td>{doctor.phone || 'â€”'}{doctor.email && <small className="patients-subline">{doctor.email}</small>}</td><td><span className={`patients-status ${doctor.status === 'active' ? 'active' : 'inactive'}`}>{doctor.status}</span></td><td><button className="patients-cancel" type="button" onClick={() => { setSelectedDoctorId(doctor.doctor_id); navigate(`/module/healthcare/doctors/profile/${doctor.doctor_id}`); }}>View</button></td><td><div className="patients-actions"><button type="button" title="Edit doctor" onClick={() => openEdit(doctor)}><Pencil size={16}/></button><button type="button" className={doctor.status === 'active' ? 'is-active' : ''} title={doctor.status === 'active' ? 'Deactivate doctor' : 'Activate doctor'} onClick={() => toggleDoctorStatus(doctor)}>{doctor.status === 'active' ? <ToggleRight size={19}/> : <ToggleLeft size={19}/>}</button></div></td></tr>) : <EmptyRow colSpan={8}>{doctors.length ? 'No doctors match these filters.' : 'No doctors registered. Select Register Doctor to add one.'}</EmptyRow>}</tbody></table></div>
        <footer className="patients-pagination"><span>Showing {filteredDoctors.length ? (activePage - 1) * PAGE_SIZE + 1 : 0}â€“{Math.min(activePage * PAGE_SIZE, filteredDoctors.length)} of {filteredDoctors.length}</span><div><button type="button" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)}><ChevronLeft size={17}/></button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage >= pageCount} onClick={() => setPage(activePage + 1)}><ChevronRight size={17}/></button></div></footer>
      </section>
    </>}

    {activeTab === 'profile' && <section className="doctor-tab-panel"><div className="doctor-toolbar"><h2>Doctor Profile</h2></div>{profileDoctor ? <><section className="doctor-profile-card"><div className="doctor-profile-identity">{profileDoctor.profile_photo ? <img src={profileDoctor.profile_photo} alt=""/> : <span><Stethoscope size={25}/></span>}<div><h3>{profileDoctor.doctor_name}</h3><p>{profileDoctor.doctor_code} Â· {profileDoctor.specialty || 'Specialization not set'}</p><small>{profileDoctor.status}</small></div><button className="patients-cancel" type="button" onClick={() => { const doctor = doctors.find((item) => item.doctor_id === selectedDoctorId); if (doctor) openEdit(doctor); }}>Edit Profile</button></div><div className="doctor-profile-grid"><div><small>Gender / Date of Birth</small><strong>{profileDoctor.gender || 'â€”'} Â· {humanDate(profileDoctor.date_of_birth)}</strong></div><div><small>Qualification</small><strong>{profileDoctor.qualification || 'â€”'}</strong></div><div><small>Registration Number</small><strong>{profileDoctor.registration_number || 'â€”'}</strong></div><div><small>Experience</small><strong>{profileDoctor.experience_years ?? 'â€”'} years</strong></div><div><small>Employment</small><strong>{profileDoctor.employment_type?.replace('_',' ') || 'â€”'}</strong></div><div><small>Consultation Fee</small><strong>{profileDoctor.consultation_fee ? `â‚¹${profileDoctor.consultation_fee}` : 'â€”'}</strong></div><div><small>Mobile / Email</small><strong>{profileDoctor.phone || 'â€”'} Â· {profileDoctor.email || 'â€”'}</strong></div><div><small>Assigned Departments</small><strong>{(profileDoctor.departments || []).map((department) => department.department_name).join(', ') || 'â€”'}</strong></div><div><small>Certifications</small><strong>{(profileDoctor.certifications || []).join(', ') || 'â€”'}</strong></div><div><small>Joining Date</small><strong>{humanDate(profileDoctor.joining_date)}</strong></div></div></section>{canManageDoctorAccount && <section className="patients-card doctor-account-card"><div className="doctor-toolbar"><div><h3>CRM Account</h3><p>Optional login access for this doctor. Account permissions come from the assigned role.</p></div><span className={`patients-status ${profileDoctor.linked_user_name ? 'active' : 'inactive'}`}>{profileDoctor.linked_user_name ? 'Linked' : 'Not linked'}</span></div>{profileDoctor.linked_user_name ? <div className="doctor-linked-account"><div><strong>{profileDoctor.linked_user_name}</strong><small>{profileDoctor.linked_user_email} Â· {profileDoctor.linked_user_role} Â· {profileDoctor.linked_user_status}</small></div><button className="patients-cancel" type="button" disabled={accountSaving} onClick={() => saveDoctorAccountLink(null)}>Unlink Account</button></div> : <div className="doctor-account-actions"><button className="patients-cancel" type="button" onClick={openAccountLink}>Link Existing Account</button><button className="patients-primary" type="button" disabled={accountSaving} onClick={openAccountCreate}>Create and Link User Account</button></div>}</section>}<div className="patients-summary doctor-profile-metrics">{[['Consultations',profile.performance?.total_consultations],['Completed',profile.performance?.completed_appointments],['New / Follow-up',`${profile.performance?.new_patients || 0} / ${profile.performance?.follow_up_patients || 0}`],['Revenue',`â‚¹${profile.performance?.revenue || 0}`]].map(([label,value]) => <article key={label}><div><small>{label}</small><strong>{value ?? 0}</strong></div></article>)}</div><section className="patients-card"><h3 className="doctor-section-title">Weekly timings</h3><div className="doctor-roster-chips">{(profile.roster || []).map((row) => <span key={row.roster_id}>{DAYS[row.day_of_week]}: {row.is_working_day ? `${String(row.start_time).slice(0,5)}â€“${String(row.end_time).slice(0,5)}` : 'Holiday'}</span>)}{!profile.roster?.length && <p>No weekly roster saved.</p>}</div></section><section className="patients-card"><h3 className="doctor-section-title">Log appointment</h3><form className="doctor-inline-form" onSubmit={createAppointment}><label>Patient<select value={appointmentForm.patientId} onChange={(event) => setAppointmentForm((form) => ({ ...form, patientId: event.target.value }))}><option value="">Select patient (optional)</option>{appointmentOptions.patients.map((patient) => <option key={patient.patient_id} value={patient.patient_id}>{patient.patient_name} Â· {patient.patient_code}</option>)}</select></label><label>Department<select value={appointmentForm.departmentId} onChange={(event) => setAppointmentForm((form) => ({ ...form, departmentId: event.target.value }))}><option value="">Select department (optional)</option>{appointmentOptions.departments.map((department) => <option key={department.department_id} value={department.department_id}>{department.department_name}</option>)}</select></label><label>Date and time<input required type="datetime-local" value={appointmentForm.startsAt} onChange={(event) => setAppointmentForm((form) => ({ ...form, startsAt: event.target.value }))}/></label><label>Visit type<select value={appointmentForm.visitType} onChange={(event) => setAppointmentForm((form) => ({ ...form, visitType: event.target.value }))}><option value="new">New patient</option><option value="follow_up">Follow-up</option></select></label><label>Status<select value={appointmentForm.status} onChange={(event) => setAppointmentForm((form) => ({ ...form, status: event.target.value }))}><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No-show</option></select></label><label>Consultation fee<input type="number" min="0" step="0.01" value={appointmentForm.consultationFee} onChange={(event) => setAppointmentForm((form) => ({ ...form, consultationFee: event.target.value }))} placeholder={profileDoctor.consultation_fee || 'Use doctor default'}/></label><button className="patients-primary" disabled={saving}><Plus size={16}/> Log Appointment</button></form></section><section className="patients-card"><h3 className="doctor-section-title">Recent appointment history</h3><div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Patient</th><th>Department</th><th>Date</th><th>Type</th><th>Status</th><th>Fee</th></tr></thead><tbody>{profile.appointments?.length ? profile.appointments.map((appointment) => <tr key={appointment.appointment_id}><td>{appointment.patient_name || 'â€”'}</td><td>{appointment.department_name || 'â€”'}</td><td>{humanDateTime(appointment.starts_at)}</td><td>{appointment.visit_type}</td><td>{appointment.status}</td><td>â‚¹{appointment.consultation_fee}</td></tr>) : <EmptyRow colSpan={6}>No appointments recorded yet.</EmptyRow>}</tbody></table></div></section><DoctorProfileAnalytics key={selectedDoctorId} doctorId={selectedDoctorId} patients={appointmentOptions.patients} /></> : <div className="patients-card doctor-empty-profile">{doctors.length ? 'The doctor profile could not be loaded. Return to the directory and try again.' : 'Register a doctor to create a profile.'}</div>}</section>}

    {activeTab === 'roster' && <section className="patients-card doctor-tab-panel"><div className="doctor-toolbar"><div><h2>Roster</h2><p>Set clinic hours, consultation slots, capacity, and emergency days.</p></div><DoctorSelect doctors={doctors} value={selectedDoctorId} onChange={setSelectedDoctorId} /></div>{selectedDoctorId ? <><div className="doctor-roster-grid"><div className="doctor-roster-header"><span>Day</span><span>Working</span><span>Start</span><span>End</span><span>Slot</span><span>Capacity</span><span>Emergency</span></div>{roster.map((row,index) => <div className="doctor-roster-row" key={row.dayOfWeek}><strong>{DAYS[row.dayOfWeek]}</strong><input type="checkbox" checked={row.isWorkingDay} onChange={(event) => updateRoster(index,'isWorkingDay',event.target.checked)} aria-label={`${DAYS[row.dayOfWeek]} working day`}/><input type="time" disabled={!row.isWorkingDay} value={row.startTime} onChange={(event) => updateRoster(index,'startTime',event.target.value)}/><input type="time" disabled={!row.isWorkingDay} value={row.endTime} onChange={(event) => updateRoster(index,'endTime',event.target.value)}/><select disabled={!row.isWorkingDay} value={row.slotDuration} onChange={(event) => updateRoster(index,'slotDuration',Number(event.target.value))}><option value="15">15 min</option><option value="20">20 min</option><option value="30">30 min</option></select><input type="number" min="1" disabled={!row.isWorkingDay} value={row.dailyCapacity} onChange={(event) => updateRoster(index,'dailyCapacity',event.target.value)} placeholder="No limit"/><input type="checkbox" disabled={!row.isWorkingDay} checked={row.emergencyAvailable} onChange={(event) => updateRoster(index,'emergencyAvailable',event.target.checked)} aria-label={`${DAYS[row.dayOfWeek]} emergency availability`}/></div>)}</div><button type="button" className="patients-primary doctor-save-button" disabled={saving} onClick={saveRoster}>{saving ? 'Saving...' : 'Save Roster'}</button></> : <p className="doctor-empty-profile">Register a doctor before setting a roster.</p>}</section>}

    {activeTab === 'availability' && <section className="doctor-tab-panel"><section className="patients-card"><h2 className="doctor-section-title">Availability</h2><p className="doctor-help">Set a date range and one daily time range. The change will be applied to each date in the range.</p><form className="doctor-inline-form" onSubmit={createAvailability}><label>Doctor<DoctorSelect doctors={doctors.filter((doctor) => doctor.status === 'active')} value={availabilityForm.doctorId} onChange={(doctorId) => setAvailabilityForm((form) => ({ ...form, doctorId }))} label="Select doctor"/></label><label>Change type<select value={availabilityForm.availabilityType} onChange={(event) => setAvailabilityForm((form) => ({ ...form, availabilityType: event.target.value }))}><option value="unavailable">Unavailable</option><option value="temporary">Temporary schedule</option><option value="emergency">Emergency availability</option></select></label><label>Start date<input required type="date" value={availabilityForm.startDate} onChange={(event) => setAvailabilityForm((form) => ({ ...form, startDate: event.target.value }))}/></label><label>End date<input required type="date" min={availabilityForm.startDate || undefined} value={availabilityForm.endDate} onChange={(event) => setAvailabilityForm((form) => ({ ...form, endDate: event.target.value }))}/></label><label>Start time<select required value={availabilityForm.startTime} onChange={(event) => setAvailabilityForm((form) => ({ ...form, startTime: event.target.value }))}><option value="">Select start time</option>{TIME_OPTIONS.map((time) => <option key={time} value={time}>{time}</option>)}</select></label><label>End time<select required value={availabilityForm.endTime} onChange={(event) => setAvailabilityForm((form) => ({ ...form, endTime: event.target.value }))}><option value="">Select end time</option>{TIME_OPTIONS.map((time) => <option key={time} value={time}>{time}</option>)}</select></label><label>Capacity<input type="number" min="1" value={availabilityForm.capacity} onChange={(event) => setAvailabilityForm((form) => ({ ...form, capacity: event.target.value }))} placeholder="Optional"/></label><label className="doctor-form-wide">Reason / note<input value={availabilityForm.reason} onChange={(event) => setAvailabilityForm((form) => ({ ...form, reason: event.target.value }))}/></label><button className="patients-primary" disabled={saving}><Plus size={16}/> Add Availability</button></form></section><section className="patients-card"><div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Doctor</th><th>Type</th><th>From</th><th>To</th><th>Capacity</th><th>Reason</th><th>Action</th></tr></thead><tbody>{availability.length ? availability.map((item) => <tr key={item.availability_id}><td>{item.doctor_name} Â· {item.doctor_code}</td><td>{item.availability_type}</td><td>{humanDateTime(item.starts_at)}</td><td>{humanDateTime(item.ends_at)}</td><td>{item.capacity || 'â€”'}</td><td>{item.reason || 'â€”'}</td><td><button type="button" className="patients-cancel" onClick={() => removeAvailability(item.availability_id)}>Remove</button></td></tr>) : <EmptyRow colSpan={7}>No availability overrides recorded.</EmptyRow>}</tbody></table></div></section></section>}


    {activeTab === 'performance' && <section className="doctor-tab-panel"><section className="patients-card doctor-performance-header"><div className="doctor-toolbar"><div><span className="doctor-overline">CLINICAL OPERATIONS · ANALYTICS</span><h2>Doctor Performance</h2><p>Compare appointment activity, patient mix, completion, and collected consultation revenue.</p></div><DoctorSelect doctors={doctors} value={performanceDoctorId} onChange={setPerformanceDoctorId} label="All doctors"/></div><div className="doctor-date-filter"><label>Choose date<input type="date" value={performanceDate} onChange={(event) => setPerformanceDate(event.target.value)}/></label><label>View period<select aria-label="Performance period" value={performancePeriod} onChange={(event) => setPerformancePeriod(event.target.value)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label><div className="doctor-period-range"><small>{performancePeriod === 'weekly' ? 'Week' : 'Month'} range</small><strong>{performanceRange.from} to {performanceRange.to}</strong></div><button className="patients-primary" type="button" onClick={loadPerformance}>Refresh</button></div></section><section className="patients-summary doctor-performance-cards doctor-kpi-grid">{[['Total appointments',metrics.total_consultations],['Completed',metrics.completed_appointments],['Completion rate',`${metrics.total_consultations ? Math.round(metrics.completed_appointments / metrics.total_consultations * 100) : 0}%`],['New patients',metrics.new_patients],['Follow-ups',metrics.follow_up_patients],['Cancelled',metrics.cancelled_appointments],['No-shows',metrics.no_show_appointments],['Consultation revenue',`₹${Number(metrics.revenue || 0).toLocaleString()}`]].map(([label,value], index) => <article key={label} className={`doctor-kpi doctor-kpi-${index % 4}`}><small>{label}</small><strong>{value ?? 0}</strong><span>{performanceDoctorId ? 'Selected doctor' : 'All doctors'} · selected period</span></article>)}</section><div className="doctor-performance-grid"><section className="patients-card doctor-department-card"><div className="doctor-card-heading"><div><h3>Department contribution</h3><p>Consultation volume and completed care by department</p></div></div>{performance.departments?.length ? <div className="doctor-department-bars">{performance.departments.map((row) => { const max = Math.max(...performance.departments.map((item) => Number(item.consultations || 0)), 1); return <div className="doctor-department-row" key={row.department_name}><div><strong>{row.department_name}</strong><span>{row.consultations} visits · {row.completed} completed</span></div><div className="doctor-bar-track"><i style={{ width: `${Math.max(3, Number(row.consultations || 0) / max * 100)}%` }}/></div><b>₹{Number(row.revenue || 0).toLocaleString()}</b></div>; })}</div> : <div className="doctor-analytics-empty">Appointment activity will appear here once recorded.</div>}</section><section className="patients-card doctor-insight-card"><div className="doctor-card-heading"><div><h3>Performance snapshot</h3><p>Quick view of service activity</p></div></div><div className="doctor-insight-list"><div><span>Patient mix</span><strong>{metrics.new_patients || 0} new <i>·</i> {metrics.follow_up_patients || 0} follow-up</strong></div><div><span>Appointment outcomes</span><strong>{metrics.completed_appointments || 0} completed <i>·</i> {metrics.no_show_appointments || 0} no-shows</strong></div><div><span>Average revenue / completed visit</span><strong>₹{metrics.completed_appointments ? (Number(metrics.revenue || 0) / metrics.completed_appointments).toLocaleString(undefined,{maximumFractionDigits:0}) : 0}</strong></div><div><span>Reporting period</span><strong>{performanceRange.from} — {performanceRange.to}</strong></div></div></section></div><section className="patients-card"><div className="doctor-card-heading"><div><h3>Department performance details</h3><p>Appointment volume, completed consultations, and consultation revenue</p></div></div><div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>Department</th><th>Appointments</th><th>Completed</th><th>Completion rate</th><th>Revenue</th></tr></thead><tbody>{performance.departments?.length ? performance.departments.map((row) => <tr key={row.department_name}><td>{row.department_name}</td><td>{row.consultations}</td><td>{row.completed}</td><td>{row.consultations ? Math.round(row.completed / row.consultations * 100) : 0}%</td><td>₹{Number(row.revenue || 0).toLocaleString()}</td></tr>) : <EmptyRow colSpan={5}>No appointment performance data for this period.</EmptyRow>}</tbody></table></div></section></section>}

    {activeTab === 'reports' && <section className="doctor-tab-panel doctor-reports-panel"><section className="patients-card doctor-reports-hero"><div><span className="doctor-overline">HEALTHCARE · REPORTING CENTER</span><h2>Doctor Reports & Analytics</h2><p>Build a report, refine the results, and download exactly the filtered data as a polished PDF or CSV.</p></div><div className="doctor-report-actions"><button type="button" className="patients-cancel" onClick={exportReport} disabled={!visibleReportRows.length}><Download size={15}/> Export CSV</button><button type="button" className="patients-primary" onClick={downloadReportPdf} disabled={!visibleReportRows.length || pdfLoading}><Download size={15}/>{pdfLoading ? 'Creating PDF…' : 'Download PDF'}</button></div></section><section className="patients-card"><div className="doctor-report-filters"><label>Report type<select value={reportType} onChange={(event) => setReportType(event.target.value)}><option value="directory">Doctor Directory</option><option value="specialty">Specialty-wise Doctors</option><option value="status">Active / Inactive Doctors</option><option value="availability">Doctor Availability</option><option value="leave">Doctor Leave</option><option value="appointments">Doctor Appointments</option><option value="performance">Consultation Performance</option></select></label>{reportsNeedDates && <><label>From date<input type="date" max={reportTo || undefined} value={reportFrom} onChange={(event) => setReportFrom(event.target.value)}/></label><label>To date<input type="date" min={reportFrom || undefined} value={reportTo} onChange={(event) => setReportTo(event.target.value)}/></label></>}<button type="button" className="patients-primary" onClick={loadReport} disabled={reportLoading}><FileBarChart size={15}/>{reportLoading ? 'Generating…' : 'Generate report'}</button></div><div className="doctor-report-summary"><article><small>Rows in report</small><strong>{reportRows.length}</strong></article><article><small>After filters</small><strong>{visibleReportRows.length}</strong></article><article><small>Report type</small><strong>{reportType.replaceAll('_',' ')}</strong></article><article><small>Date range</small><strong>{reportsNeedDates ? `${reportFrom || 'All time'} – ${reportTo || 'Today'}` : 'Current records'}</strong></article></div></section><section className="patients-card doctor-report-results"><div className="doctor-report-result-heading"><div><h3>Report preview</h3><p>Search within results and filter status before exporting.</p></div><div className="doctor-report-refine"><label className="patients-search"><Search size={16}/><input aria-label="Search report rows" value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} placeholder="Search report results…"/></label>{reportRows.some((row) => row.Status) && <select aria-label="Filter report status" value={reportStatus} onChange={(event) => setReportStatus(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>}</div></div><div className="patients-table-wrap"><table className="patients-table"><thead><tr>{visibleReportRows[0] ? Object.keys(visibleReportRows[0]).map((key) => <th key={key}>{key}</th>) : reportRows[0] ? Object.keys(reportRows[0]).map((key) => <th key={key}>{key}</th>) : <th>Report</th>}</tr></thead><tbody>{reportLoading ? <EmptyRow colSpan={1}>Preparing report preview…</EmptyRow> : visibleReportRows.length ? visibleReportRows.map((row,index) => <tr key={index}>{Object.values(row).map((value,i) => <td key={i}>{value == null ? '—' : String(value)}</td>)}</tr>) : <EmptyRow colSpan={1}>{reportRows.length ? 'No records match your search and status filters.' : 'Generate a report to see its data here.'}</EmptyRow>}</tbody></table></div></section></section>}

    {accountCreateOpen && <div className="patients-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !accountSaving) setAccountCreateOpen(false); }}><form className="patients-modal doctor-account-modal doctor-account-create-form" role="dialog" aria-modal="true" aria-labelledby="doctor-account-create-title" onSubmit={createAndLinkDoctorAccount}><header><div><span className="patients-eyebrow">DOCTOR PROFILE · CRM ACCESS</span><h2 id="doctor-account-create-title">Create User Account</h2><p>Profile details are filled in. Set login credentials and choose an assigned role.</p></div><button className="patients-close" type="button" onClick={() => setAccountCreateOpen(false)} aria-label="Close"><X size={19}/></button></header><label>Name<input required minLength={2} value={accountForm.name} onChange={(event) => setAccountForm((form) => ({ ...form, name: event.target.value }))}/></label><label>Email<input required type="email" value={accountForm.email} onChange={(event) => setAccountForm((form) => ({ ...form, email: event.target.value }))}/></label><label>Phone number<input type="tel" value={accountForm.mobile} onChange={(event) => setAccountForm((form) => ({ ...form, mobile: event.target.value }))}/></label><label>Password<input required type="password" minLength={8} autoComplete="new-password" value={accountForm.password} onChange={(event) => setAccountForm((form) => ({ ...form, password: event.target.value }))}/></label><label>Role<select required value={accountForm.roleId} onChange={(event) => setAccountForm((form) => ({ ...form, roleId: event.target.value }))}><option value="">Select a role</option>{accountRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>{!accountRoles.length && <p className="doctor-account-role-help">No roles are available in the role hierarchy. Add roles in User Management first.</p>}<footer><button type="button" className="patients-cancel" disabled={accountSaving} onClick={() => setAccountCreateOpen(false)}>Cancel</button><button type="submit" className="patients-primary" disabled={accountSaving || !accountRoles.length}>{accountSaving ? 'Creating...' : 'Create and Link Account'}</button></footer></form></div>}
    {accountLinkOpen && <div className="patients-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setAccountLinkOpen(false); }}><section className="patients-modal doctor-account-modal" role="dialog" aria-modal="true" aria-labelledby="doctor-account-title"><header><div><span className="patients-eyebrow">DOCTOR PROFILE Â· CRM ACCESS</span><h2 id="doctor-account-title">Link User Account</h2><p>Choose an unlinked account. Any assigned role can be linked.</p></div><button className="patients-close" type="button" onClick={() => setAccountLinkOpen(false)} aria-label="Close"><X size={19}/></button></header><label className="doctor-account-search">Search accounts<input value={accountSearch} onChange={(event) => setAccountSearch(event.target.value)} placeholder="Search name, email, or mobile" autoFocus/></label><div className="doctor-account-options" role="listbox" aria-label="Available user accounts">{accountLoading ? <p>Loading accounts...</p> : matchingAccountOptions.length ? matchingAccountOptions.map((account) => <button type="button" role="option" aria-selected={selectedAccountId === account.id} className={selectedAccountId === account.id ? 'selected' : ''} key={account.id} onClick={() => setSelectedAccountId(account.id)}><strong>{account.name}</strong><small>{account.email} Â· {account.mobile || 'No mobile'} Â· {account.status}</small></button>) : <p>{accountOptions.length ? 'No accounts match your search.' : 'No unlinked active or invited user accounts are available.'}</p>}</div><footer><button type="button" className="patients-cancel" onClick={() => setAccountLinkOpen(false)}>Cancel</button><button type="button" className="patients-primary" disabled={!selectedAccountId || accountSaving || accountLoading} onClick={() => saveDoctorAccountLink(selectedAccountId)}>{accountSaving ? 'Linking...' : 'Link Account'}</button></footer></section></div>}
    {modalOpen && <div className="patients-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}><section className="patients-modal doctor-registration-modal" role="dialog" aria-modal="true" aria-labelledby="doctor-registration-title"><header><div><span className="patients-eyebrow">HEALTHCARE DOCTOR PROFILE</span><h2 id="doctor-registration-title">{editingId ? 'Edit Doctor Profile' : 'Register Doctor'}</h2></div><button className="patients-close" type="button" onClick={() => setModalOpen(false)} aria-label="Close"><X size={19}/></button></header><form onSubmit={saveDoctor}>
      {editingId && <label>Doctor ID<input value={doctors.find((item) => item.doctor_id === editingId)?.doctor_code || ''} readOnly/></label>}
      <div className="patients-form-row"><label>Doctor Name <b>*</b><input name="doctorName" value={doctorForm.doctorName} onChange={updateDoctorField} required maxLength="180"/></label><label>Gender<select name="gender" value={doctorForm.gender} onChange={updateDoctorField}><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option></select></label></div>
      <div className="patients-form-row"><label>Date of Birth<input type="date" name="dateOfBirth" value={doctorForm.dateOfBirth} onChange={updateDoctorField}/></label><label>Mobile Number<input name="phone" value={doctorForm.phone} onChange={updateDoctorField} maxLength="30"/></label></div>
      <div className="patients-form-row"><label>Email<input type="email" name="email" value={doctorForm.email} onChange={updateDoctorField} maxLength="254"/></label><label>Qualification<input name="qualification" value={doctorForm.qualification} onChange={updateDoctorField} placeholder="MBBS, MD, MS"/></label></div>
      <div className="patients-form-row"><label>Specialization<input name="specialty" value={doctorForm.specialty} onChange={updateDoctorField} placeholder="Cardiology, Neurology..."/></label><label>Assigned Departments<select multiple size="3" value={doctorForm.departmentIds} onChange={(event) => setDoctorForm((current) => ({ ...current, departmentIds: Array.from(event.target.selectedOptions, (option) => option.value) }))}>{departments.map((department) => <option key={department.department_id} value={department.department_id}>{department.department_name}</option>)}</select><small className="patients-help-text">Use Ctrl / Cmd to select more than one.</small></label></div>
      <div className="patients-form-row"><label>Experience (Years)<input type="number" min="0" max="80" name="experienceYears" value={doctorForm.experienceYears} onChange={updateDoctorField}/></label><label>Medical Registration Number<input name="registrationNumber" value={doctorForm.registrationNumber} onChange={updateDoctorField}/></label></div>
      <div className="patients-form-row"><label>Consultation Fee<input type="number" min="0" step="0.01" name="consultationFee" value={doctorForm.consultationFee} onChange={updateDoctorField}/></label><label>Employment Type<select name="employmentType" value={doctorForm.employmentType} onChange={updateDoctorField}><option value="">Select type</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="visiting">Visiting</option></select></label></div>
      <div className="patients-form-row"><label>Joining Date<input type="date" name="joiningDate" value={doctorForm.joiningDate} onChange={updateDoctorField}/></label><label>Status<select name="status" value={doctorForm.status} onChange={updateDoctorField}><option value="active">Active</option><option value="inactive">Inactive</option></select></label></div>
      <label>Medical Certifications<textarea rows="2" value={doctorForm.certificationsText} onChange={(event) => setDoctorForm((current) => ({ ...current, certificationsText: event.target.value }))} placeholder="Enter one certification per line"/></label>
      <label>Profile Photo<input type="file" accept="image/*" onChange={choosePhoto}/>{doctorForm.profilePhoto && <span className="patients-photo-preview"><img src={doctorForm.profilePhoto} alt="Doctor profile preview"/><button type="button" onClick={() => setDoctorForm((current) => ({ ...current, profilePhoto: '' }))}>Remove photo</button></span>}</label>
      <footer><button type="button" className="patients-cancel" onClick={() => setModalOpen(false)}>Cancel</button><button className="patients-primary" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Doctor Profile' : 'Register Doctor'}</button></footer>
    </form></section></div>}
  </main>;
}
