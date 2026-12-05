import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, ArrowLeft, CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, Clock3, Download, FileBarChart, Link2, Mail, Pencil, Phone, Plus, RefreshCw, RotateCcw, Search, Stethoscope, ToggleLeft, ToggleRight, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import './HealthcarePatientsPage.css';
import './MasterDataPage.css';
import './HealthcareDoctorsPage.css';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Modal } from '../components/ui/Modal';
import { Avatar } from '../components/ui/Avatar';
import '../styles/healthcare-redesign.css';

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
const humanDate = (value) => value ? new Date(value).toLocaleDateString() : '—';
const humanDateTime = (value) => value ? new Date(value).toLocaleString() : '—';

function DoctorSelect({ doctors, value, onChange, label = 'Choose doctor' }) {
  return <select className="ui-select dr-doctor-select" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{label}</option>{doctors.map((doctor) => <option key={doctor.doctor_id} value={doctor.doctor_id}>{doctor.doctor_name} · {doctor.doctor_code}</option>)}</select>;
}

function EmptyRow({ colSpan, children }) { return <tr><td colSpan={colSpan} className="hc-empty">{children}</td></tr>; }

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

  return <section className="ui-card dr-analytics">
    <div className="hc-card-head"><div><h2>Performance & appointment analytics</h2><p>Filter this doctor’s activity by patient and date to review daily performance and appointment details.</p></div></div>
    <div className="dr-analytics-filters">
      <label className="hc-date">Patient<select className="ui-select" value={patientId} onChange={(event) => setPatientId(event.target.value)}><option value="">All patients</option>{patients.map((patient) => <option key={patient.patient_id} value={patient.patient_id}>{patient.patient_name || 'Patient'}{patient.patient_code ? ` · ${patient.patient_code}` : ''}</option>)}</select></label>
      <label className="hc-date">From<input className="ui-input" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)}/></label>
      <label className="hc-date">To<input className="ui-input" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)}/></label>
      {hasFilters && <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={clearFilters}><RotateCcw size={14}/> Reset filters</button>}
    </div>
    <dl className="dr-analytics-metrics">
      {[
        ['Appointments', summary.total_appointments || 0],
        ['Completed', summary.completed_appointments || 0],
        ['Follow-ups', summary.follow_up_appointments || 0],
        ['No-shows', summary.no_show_appointments || 0],
        ['Revenue', `₹${Number(summary.revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <section className="dr-analytics-sub"><h4>Day-by-day performance</h4><div className="ui-table-wrap"><table className="ui-table"><thead><tr><th>Date</th><th>Appointments</th><th>Completed</th><th>Follow-ups</th><th>No-shows</th><th>Revenue</th></tr></thead><tbody>{loading ? <EmptyRow colSpan={6}>Loading daily performance...</EmptyRow> : daily.length ? daily.map((day) => <tr key={String(day.appointment_date).slice(0, 10)}><td>{humanDate(day.appointment_date)}</td><td>{day.visits}</td><td>{day.completed}</td><td>{day.follow_ups}</td><td>{day.no_shows}</td><td>₹{Number(day.revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>) : <EmptyRow colSpan={6}>No appointments match these filters.</EmptyRow>}</tbody></table></div></section>
    <section className="dr-analytics-sub"><h4>Detailed appointment history <small>{summary.total_appointments || 0} records{analytics.hasMore ? ' · showing latest 500; narrow the date range to view fewer records' : ''}</small></h4><div className="ui-table-wrap"><table className="ui-table"><thead><tr><th>Appointment</th><th>Patient</th><th>Date & time</th><th>Department</th><th>Visit</th><th>Status</th><th>Priority</th><th>Reason / note</th><th>Fee</th></tr></thead><tbody>{loading ? <EmptyRow colSpan={9}>Loading appointment details...</EmptyRow> : appointments.length ? appointments.map((appointment) => <tr key={appointment.appointment_id}><td>{appointment.appointment_code || '—'}</td><td>{appointment.patient_name || '—'}{appointment.patient_code && <small className="dr-subline">{appointment.patient_code}</small>}</td><td>{humanDateTime(appointment.starts_at)}</td><td>{appointment.department_name || '—'}</td><td>{appointment.visit_type === 'follow_up' ? 'Follow-up' : 'New'}</td><td>{appointment.status ? <StatusChip status={appointment.status} /> : '—'}</td><td>{appointment.priority || 'Normal'}</td><td>{appointment.remarks || '—'}</td><td>₹{Number(appointment.consultation_fee || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>) : <EmptyRow colSpan={9}>No appointments match these filters.</EmptyRow>}</tbody></table></div></section>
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
      await html2pdf().set({ margin: 12, filename: `doctor-${reportType}-report.pdf`, image: { type: 'jpeg', quality: .96 }, html2canvas: { scale: 2, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] } }).from(printable).save();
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

  const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;
  const toMinutes = (value) => { const [h, m] = String(value || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
  const spanStyle = (start, end) => { const s = toMinutes(start); const e = toMinutes(end); if (s == null || e == null || e <= s) return null; const lo = 6 * 60; const range = 16 * 60; return { left: `${Math.max(0, (s - lo) / range * 100)}%`, width: `${Math.max(2, Math.min(100, (e - s) / range * 100))}%` }; };
  const departmentNames = (doctor) => (doctor?.departments || []).map((department) => department.department_name).filter(Boolean);
  const AVAIL_META = { unavailable: { label: 'Unavailable', tone: 'bad' }, temporary: { label: 'Temporary schedule', tone: 'warn' }, emergency: { label: 'Emergency cover', tone: 'info' } };
  const REPORT_TYPES = [
    { value: 'directory', label: 'Doctor Directory', hint: 'Every registered doctor', icon: Users },
    { value: 'specialty', label: 'Specialty-wise Doctors', hint: 'Grouped by specialization', icon: Stethoscope },
    { value: 'status', label: 'Active / Inactive Doctors', hint: 'Roster status', icon: ToggleRight },
    { value: 'availability', label: 'Doctor Availability', hint: 'Schedule overrides', icon: Clock3 },
    { value: 'leave', label: 'Doctor Leave', hint: 'Unavailable periods', icon: CalendarDays },
    { value: 'appointments', label: 'Doctor Appointments', hint: 'Needs a date range', icon: Activity },
    { value: 'performance', label: 'Consultation Performance', hint: 'Needs a date range', icon: ChartNoAxesColumn },
  ];
  const completionRate = metrics.total_consultations ? Math.round((metrics.completed_appointments || 0) / metrics.total_consultations * 100) : 0;
  const headerTitle = routeDoctorId ? 'Doctor Profile' : TABS.find((tab) => tab.key === activeTab)?.label || 'Doctor Directory';
  const headerSubtitle = activeTab === 'directory' ? 'Search the doctor directory, register doctors and open their profiles.' : activeTab === 'profile' ? 'View the selected doctor’s professional details and activity.' : 'Manage doctor schedules and clinical activity.';
  const rosterByDay = (rows) => DAYS.map((_, day) => (rows || []).find((row) => Number(row.day_of_week) === day));
  const statusTabs = [{ value: 'all', label: 'All', count: doctors.length }, { value: 'active', label: 'Active', count: doctors.filter((doctor) => doctor.status === 'active').length }, { value: 'inactive', label: 'Inactive', count: doctors.filter((doctor) => doctor.status !== 'active').length }];

  return <main className="ui-page hc-page dr-page">
    <PageHeader crumbs={['Healthcare', 'Doctors', ...(routeDoctorId ? ['Profile'] : [])]} title={headerTitle} subtitle={headerSubtitle} icon={Stethoscope}
      actions={activeTab === 'directory' ? <button className="ui-btn ui-btn--primary" type="button" onClick={openCreate}><Plus size={15}/> Register Doctor</button> : routeDoctorId ? <button className="ui-btn ui-btn--secondary" type="button" onClick={() => navigate('/module/healthcare/doctors/registration')}><ArrowLeft size={15}/> Back to Doctor Directory</button> : null} />
    <nav className="dr-nav" aria-label="Doctor management sections"><SegmentedTabs label="Doctor management sections" value={activeTab === 'profile' ? 'directory' : activeTab} onChange={changeTab} options={TABS.map((tab) => ({ value: tab.key, label: tab.label, icon: tab.icon }))} /></nav>

    {activeTab === 'directory' && <>
      <section className="ui-card dr-toolbar" aria-label="Search and filter doctors">
        <label className="ui-search hc-search"><Search size={15}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search doctor, ID, specialty, department..."/></label>
        <SegmentedTabs size="sm" label="Filter doctors by status" value={statusFilter} onChange={(value) => { setStatusFilter(value); setPage(1); }} options={statusTabs} />
        {(search || statusFilter !== 'all') && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => { setSearch(''); setStatusFilter('all'); setPage(1); }}><RotateCcw size={14}/> Reset filters</button>}
      </section>
      {loading ? <div className="ui-card"><p className="hc-empty">Loading doctors...</p></div> : visibleDoctors.length ? <section className="dr-grid" aria-label="Doctors">{visibleDoctors.map((doctor) => <article key={doctor.doctor_id} className={`ui-card dr-card ${doctor.status === 'active' ? '' : 'is-inactive'}`}>
        <div className="dr-id">
          {doctor.profile_photo ? <img src={doctor.profile_photo} alt=""/> : <span className="dr-mono">{(doctor.doctor_name || '?').replace(/^Dr\.?\s*/i, '').split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span>}
          <code>{doctor.doctor_code}</code>
          <StatusChip status={doctor.status} />
        </div>
        <div className="dr-body">
          <header><div><h3>{doctor.doctor_name}</h3><small>{doctor.qualification || 'Qualification not added'}</small></div>{doctor.consultation_fee ? <span className="dr-fee"><small>Fee</small>{inr(doctor.consultation_fee)}</span> : null}</header>
          <p className="dr-spec"><Stethoscope size={13}/> {doctor.specialty || 'Specialization not set'}{doctor.experience_years != null && doctor.experience_years !== '' ? <span> · {doctor.experience_years} yrs experience</span> : null}</p>
          <div className="dr-deps">{departmentNames(doctor).length ? departmentNames(doctor).map((name) => <span key={name}>{name}</span>) : <span className="is-empty">No department</span>}</div>
          <dl><div><dt><Phone size={12}/> Mobile</dt><dd>{doctor.phone || '—'}</dd></div><div><dt><Mail size={12}/> Email</dt><dd>{doctor.email || '—'}</dd></div></dl>
          <footer>
            <button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={() => { setSelectedDoctorId(doctor.doctor_id); navigate(`/module/healthcare/doctors/profile/${doctor.doctor_id}`); }}>View profile</button>
            <div className="hc-actions"><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit doctor" aria-label="Edit doctor" onClick={() => openEdit(doctor)}><Pencil size={15}/></button><button type="button" className={`ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm hc-toggle ${doctor.status === 'active' ? 'is-active' : ''}`} title={doctor.status === 'active' ? 'Deactivate doctor' : 'Activate doctor'} aria-label={doctor.status === 'active' ? 'Deactivate doctor' : 'Activate doctor'} onClick={() => toggleDoctorStatus(doctor)}>{doctor.status === 'active' ? <ToggleRight size={18}/> : <ToggleLeft size={18}/>}</button></div>
          </footer>
        </div>
      </article>)}</section> : <div className="ui-card"><p className="hc-empty">{doctors.length ? 'No doctors match these filters.' : 'No doctors registered. Select Register Doctor to add one.'}</p></div>}
      <footer className="ui-card hc-pager"><span>Showing {filteredDoctors.length ? (activePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(activePage * PAGE_SIZE, filteredDoctors.length)} of {filteredDoctors.length}</span><div><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)} aria-label="Previous page"><ChevronLeft size={16}/></button><span>Page {activePage} of {pageCount}</span><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" disabled={activePage >= pageCount} onClick={() => setPage(activePage + 1)} aria-label="Next page"><ChevronRight size={16}/></button></div></footer>
    </>}

    {activeTab === 'profile' && (profileDoctor ? <>
      <section className="ui-card dr-hero">
        <div className="dr-hero-id">
          {profileDoctor.profile_photo ? <img src={profileDoctor.profile_photo} alt=""/> : <span className="dr-mono dr-mono--lg">{(profileDoctor.doctor_name || '?').replace(/^Dr\.?\s*/i, '').split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span>}
          <div>
            <code>{profileDoctor.doctor_code}</code>
            <h2>{profileDoctor.doctor_name}</h2>
            <p>{profileDoctor.specialty || 'Specialization not set'}{profileDoctor.qualification ? ` · ${profileDoctor.qualification}` : ''}</p>
            <div className="dr-hero-tags"><StatusChip status={profileDoctor.status} />{departmentNames(profileDoctor).map((name) => <span key={name}>{name}</span>)}</div>
          </div>
          <button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={() => { const doctor = doctors.find((item) => item.doctor_id === selectedDoctorId); if (doctor) openEdit(doctor); }}><Pencil size={14}/> Edit Profile</button>
        </div>
        <dl className="dr-hero-stats">
          <div><dt>Consultations</dt><dd>{profile.performance?.total_consultations ?? 0}</dd></div>
          <div><dt>Completed</dt><dd>{profile.performance?.completed_appointments ?? 0}</dd></div>
          <div><dt>New / Follow-up</dt><dd>{profile.performance?.new_patients || 0} / {profile.performance?.follow_up_patients || 0}</dd></div>
          <div><dt>Revenue</dt><dd>{inr(profile.performance?.revenue)}</dd></div>
        </dl>
      </section>
      <div className="dr-profile">
        <div className="dr-profile-main">
          <section className="ui-card dr-facts-card"><h3 className="dr-title">Professional details</h3><dl className="dr-facts">
            <div><dt>Gender / Date of birth</dt><dd>{profileDoctor.gender || '—'} · {humanDate(profileDoctor.date_of_birth)}</dd></div>
            <div><dt>Registration number</dt><dd>{profileDoctor.registration_number || '—'}</dd></div>
            <div><dt>Experience</dt><dd>{profileDoctor.experience_years ?? '—'} years</dd></div>
            <div><dt>Employment</dt><dd className="is-cap">{profileDoctor.employment_type?.replace('_', ' ') || '—'}</dd></div>
            <div><dt>Consultation fee</dt><dd>{profileDoctor.consultation_fee ? inr(profileDoctor.consultation_fee) : '—'}</dd></div>
            <div><dt>Joining date</dt><dd>{humanDate(profileDoctor.joining_date)}</dd></div>
            <div><dt><Phone size={12}/> Mobile</dt><dd>{profileDoctor.phone || '—'}</dd></div>
            <div><dt><Mail size={12}/> Email</dt><dd>{profileDoctor.email || '—'}</dd></div>
            <div className="is-wide"><dt>Certifications</dt><dd>{(profileDoctor.certifications || []).length ? (profileDoctor.certifications || []).map((item) => <span className="dr-cert" key={item}>{item}</span>) : '—'}</dd></div>
          </dl></section>
          <section className="ui-card"><h3 className="dr-title">Weekly timings</h3>{profile.roster?.length ? <ol className="dr-week">{rosterByDay(profile.roster).map((row, day) => <li key={DAYS[day]} className={row?.is_working_day ? 'is-on' : ''}><small>{DAYS[day].slice(0, 3)}</small>{row?.is_working_day ? <><b>{String(row.start_time).slice(0, 5)}</b><span>{String(row.end_time).slice(0, 5)}</span></> : <em>Off</em>}</li>)}</ol> : <p className="hc-empty">No weekly roster saved.</p>}</section>
          {canManageDoctorAccount && <section className="ui-card dr-account"><div className="hc-card-head"><div><h2>CRM account</h2><p>Optional login access for this doctor. Account permissions come from the assigned role.</p></div><StatusChip tone={profileDoctor.linked_user_name ? 'ok' : 'muted'} label={profileDoctor.linked_user_name ? 'Linked' : 'Not linked'} /></div>{profileDoctor.linked_user_name ? <div className="dr-linked"><Avatar name={profileDoctor.linked_user_name} /><div><b>{profileDoctor.linked_user_name}</b><small>{profileDoctor.linked_user_email} · {profileDoctor.linked_user_role} · {profileDoctor.linked_user_status}</small></div><button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" disabled={accountSaving} onClick={() => saveDoctorAccountLink(null)}>Unlink Account</button></div> : <div className="dr-account-actions"><button className="ui-btn ui-btn--secondary" type="button" onClick={openAccountLink}><Link2 size={15}/> Link Existing Account</button><button className="ui-btn ui-btn--primary" type="button" disabled={accountSaving} onClick={openAccountCreate}><UserPlus size={15}/> Create and Link User Account</button></div>}</section>}
        </div>
        <aside className="ui-card dr-log"><h3 className="dr-title">Log appointment</h3><p className="dr-help">Adds a visit to this doctor’s history.</p><form className="hc-form dr-log-form" onSubmit={createAppointment}>
          <label className="hc-wide">Patient<select value={appointmentForm.patientId} onChange={(event) => setAppointmentForm((form) => ({ ...form, patientId: event.target.value }))}><option value="">Select patient (optional)</option>{appointmentOptions.patients.map((patient) => <option key={patient.patient_id} value={patient.patient_id}>{patient.patient_name} · {patient.patient_code}</option>)}</select></label>
          <label className="hc-wide">Department<select value={appointmentForm.departmentId} onChange={(event) => setAppointmentForm((form) => ({ ...form, departmentId: event.target.value }))}><option value="">Select department (optional)</option>{appointmentOptions.departments.map((department) => <option key={department.department_id} value={department.department_id}>{department.department_name}</option>)}</select></label>
          <label className="hc-wide">Date and time<input required type="datetime-local" value={appointmentForm.startsAt} onChange={(event) => setAppointmentForm((form) => ({ ...form, startsAt: event.target.value }))}/></label>
          <label>Visit type<select value={appointmentForm.visitType} onChange={(event) => setAppointmentForm((form) => ({ ...form, visitType: event.target.value }))}><option value="new">New patient</option><option value="follow_up">Follow-up</option></select></label>
          <label>Status<select value={appointmentForm.status} onChange={(event) => setAppointmentForm((form) => ({ ...form, status: event.target.value }))}><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No-show</option></select></label>
          <label className="hc-wide">Consultation fee<input type="number" min="0" step="0.01" value={appointmentForm.consultationFee} onChange={(event) => setAppointmentForm((form) => ({ ...form, consultationFee: event.target.value }))} placeholder={profileDoctor.consultation_fee || 'Use doctor default'}/></label>
          <button className="ui-btn ui-btn--primary hc-wide" disabled={saving}><Plus size={15}/> Log Appointment</button>
        </form></aside>
      </div>
      <section className="ui-card ui-card--flush"><div className="hc-list-head"><b>Recent appointment history</b><small>{profile.appointments?.length || 0} visits</small></div><div className="ui-table-wrap"><table className="ui-table"><thead><tr><th>Patient</th><th>Department</th><th>Date</th><th>Type</th><th>Status</th><th>Fee</th></tr></thead><tbody>{profile.appointments?.length ? profile.appointments.map((appointment) => <tr key={appointment.appointment_id}><td>{appointment.patient_name || '—'}</td><td>{appointment.department_name || '—'}</td><td>{humanDateTime(appointment.starts_at)}</td><td>{appointment.visit_type === 'follow_up' ? 'Follow-up' : 'New'}</td><td><StatusChip status={appointment.status} /></td><td>{inr(appointment.consultation_fee)}</td></tr>) : <EmptyRow colSpan={6}>No appointments recorded yet.</EmptyRow>}</tbody></table></div></section>
      <DoctorProfileAnalytics key={selectedDoctorId} doctorId={selectedDoctorId} patients={appointmentOptions.patients} />
    </> : <div className="ui-card"><p className="hc-empty">{doctors.length ? 'The doctor profile could not be loaded. Return to the directory and try again.' : 'Register a doctor to create a profile.'}</p></div>)}

    {activeTab === 'roster' && <section className="ui-card dr-roster">
      <div className="hc-card-head"><div><h2>Weekly roster</h2><p>Set clinic hours, consultation slots, capacity, and emergency days.</p></div><DoctorSelect doctors={doctors} value={selectedDoctorId} onChange={setSelectedDoctorId} /></div>
      {selectedDoctorId ? <div className="dr-roster-layout">
        <div className="dr-roster-table" role="table" aria-label="Weekly roster">
          <div className="dr-roster-row is-head" role="row"><span role="columnheader">Day</span><span role="columnheader">Working</span><span role="columnheader">Start</span><span role="columnheader">End</span><span role="columnheader">Slot</span><span role="columnheader">Capacity</span><span role="columnheader">Emergency</span></div>
          {roster.map((row, index) => <div className={`dr-roster-row ${row.isWorkingDay ? '' : 'is-off'}`} role="row" key={row.dayOfWeek}>
            <strong role="cell">{DAYS[row.dayOfWeek]}</strong>
            <label className="dr-switch" role="cell"><input type="checkbox" checked={row.isWorkingDay} onChange={(event) => updateRoster(index, 'isWorkingDay', event.target.checked)} aria-label={`${DAYS[row.dayOfWeek]} working day`}/><i aria-hidden="true"/></label>
            <input role="cell" className="ui-input" type="time" disabled={!row.isWorkingDay} value={row.startTime} onChange={(event) => updateRoster(index, 'startTime', event.target.value)} aria-label={`${DAYS[row.dayOfWeek]} start time`}/>
            <input role="cell" className="ui-input" type="time" disabled={!row.isWorkingDay} value={row.endTime} onChange={(event) => updateRoster(index, 'endTime', event.target.value)} aria-label={`${DAYS[row.dayOfWeek]} end time`}/>
            <select role="cell" className="ui-select" disabled={!row.isWorkingDay} value={row.slotDuration} onChange={(event) => updateRoster(index, 'slotDuration', Number(event.target.value))} aria-label={`${DAYS[row.dayOfWeek]} slot duration`}><option value="15">15 min</option><option value="20">20 min</option><option value="30">30 min</option></select>
            <input role="cell" className="ui-input" type="number" min="1" disabled={!row.isWorkingDay} value={row.dailyCapacity} onChange={(event) => updateRoster(index, 'dailyCapacity', event.target.value)} placeholder="No limit" aria-label={`${DAYS[row.dayOfWeek]} daily capacity`}/>
            <label className="dr-switch dr-switch--alert" role="cell"><input type="checkbox" disabled={!row.isWorkingDay} checked={row.emergencyAvailable} onChange={(event) => updateRoster(index, 'emergencyAvailable', event.target.checked)} aria-label={`${DAYS[row.dayOfWeek]} emergency availability`}/><i aria-hidden="true"/></label>
          </div>)}
        </div>
        <aside className="dr-span" aria-label="Roster preview">
          <h3>Week at a glance</h3>
          <div className="dr-span-axis" aria-hidden="true"><span>6a</span><span>10a</span><span>2p</span><span>6p</span><span>10p</span></div>
          {roster.map((row) => { const style = row.isWorkingDay ? spanStyle(row.startTime, row.endTime) : null; return <div className="dr-span-row" key={row.dayOfWeek}><small>{DAYS[row.dayOfWeek].slice(0, 3)}</small><div className="dr-span-track">{style ? <i className={row.emergencyAvailable ? 'is-alert' : ''} style={style} title={`${row.startTime}–${row.endTime}`}/> : <em>{row.isWorkingDay ? 'Set hours' : 'Off'}</em>}</div></div>; })}
          <p className="dr-span-legend"><span><i/> Clinic hours</span><span><i className="is-alert"/> Emergency on</span></p>
          <button type="button" className="ui-btn ui-btn--primary" disabled={saving} onClick={saveRoster}>{saving ? 'Saving...' : 'Save Roster'}</button>
        </aside>
      </div> : <p className="hc-empty">Register a doctor before setting a roster.</p>}
    </section>}

    {activeTab === 'availability' && <div className="dr-avail">
      <section className="ui-card dr-avail-form"><div className="hc-card-head"><div><h2>Add schedule change</h2><p>Set a date range and one daily time range. The change will be applied to each date in the range.</p></div></div><form className="hc-form" onSubmit={createAvailability}>
        <label className="hc-wide">Doctor<DoctorSelect doctors={doctors.filter((doctor) => doctor.status === 'active')} value={availabilityForm.doctorId} onChange={(doctorId) => setAvailabilityForm((form) => ({ ...form, doctorId }))} label="Select doctor"/></label>
        <fieldset className="dr-type hc-wide"><legend>Change type</legend>{Object.entries(AVAIL_META).map(([value, meta]) => <label key={value} className={availabilityForm.availabilityType === value ? 'is-on' : ''}><input type="radio" name="availabilityType" value={value} checked={availabilityForm.availabilityType === value} onChange={(event) => setAvailabilityForm((form) => ({ ...form, availabilityType: event.target.value }))}/>{meta.label}</label>)}</fieldset>
        <label>Start date<input required type="date" value={availabilityForm.startDate} onChange={(event) => setAvailabilityForm((form) => ({ ...form, startDate: event.target.value }))}/></label>
        <label>End date<input required type="date" min={availabilityForm.startDate || undefined} value={availabilityForm.endDate} onChange={(event) => setAvailabilityForm((form) => ({ ...form, endDate: event.target.value }))}/></label>
        <label>Start time<select required value={availabilityForm.startTime} onChange={(event) => setAvailabilityForm((form) => ({ ...form, startTime: event.target.value }))}><option value="">Select start time</option>{TIME_OPTIONS.map((time) => <option key={time} value={time}>{time}</option>)}</select></label>
        <label>End time<select required value={availabilityForm.endTime} onChange={(event) => setAvailabilityForm((form) => ({ ...form, endTime: event.target.value }))}><option value="">Select end time</option>{TIME_OPTIONS.map((time) => <option key={time} value={time}>{time}</option>)}</select></label>
        <label>Capacity<input type="number" min="1" value={availabilityForm.capacity} onChange={(event) => setAvailabilityForm((form) => ({ ...form, capacity: event.target.value }))} placeholder="Optional"/></label>
        <label>Reason / note<input value={availabilityForm.reason} onChange={(event) => setAvailabilityForm((form) => ({ ...form, reason: event.target.value }))}/></label>
        <button className="ui-btn ui-btn--primary hc-wide" disabled={saving}><Plus size={15}/> Add Availability</button>
      </form></section>
      <section className="ui-card ui-card--flush dr-overrides"><div className="hc-list-head"><b>Schedule overrides</b><small>{availability.length} entries</small></div>{availability.length ? <ul>{availability.map((item) => { const meta = AVAIL_META[item.availability_type] || { label: item.availability_type, tone: 'muted' }; return <li key={item.availability_id} className={`is-${meta.tone}`}>
        <span className="hc-tile"><Clock3 size={16}/></span>
        <div className="dr-ov-main"><div><b>{item.doctor_name}</b><code>{item.doctor_code}</code></div><span>{humanDateTime(item.starts_at)} → {humanDateTime(item.ends_at)}</span>{item.reason && <p>{item.reason}</p>}</div>
        <div className="dr-ov-side"><StatusChip tone={meta.tone} label={meta.label} /><small>{item.capacity ? `Capacity ${item.capacity}` : 'No capacity limit'}</small></div>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm hc-danger" title="Remove entry" aria-label={`Remove ${meta.label} entry for ${item.doctor_name}`} onClick={() => removeAvailability(item.availability_id)}><Trash2 size={15}/></button>
      </li>; })}</ul> : <p className="hc-empty">No availability overrides recorded.</p>}</section>
    </div>}

    {activeTab === 'performance' && <>
      <section className="ui-card dr-perf-bar" aria-label="Performance filters">
        <DoctorSelect doctors={doctors} value={performanceDoctorId} onChange={setPerformanceDoctorId} label="All doctors"/>
        <label className="hc-date">Choose date<input className="ui-input" type="date" value={performanceDate} onChange={(event) => setPerformanceDate(event.target.value)}/></label>
        <SegmentedTabs size="sm" label="Performance period" value={performancePeriod} onChange={setPerformancePeriod} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} />
        <span className="dr-range"><small>{performancePeriod === 'weekly' ? 'Week' : 'Month'} range</small><b>{performanceRange.from} → {performanceRange.to}</b></span>
        <button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={loadPerformance}><RefreshCw size={14}/> Refresh</button>
      </section>
      <section className="dr-kpis" aria-label="Performance summary">
        <div className="ui-card dr-kpi-hero">
          <div className="dr-ring" style={{ '--p': completionRate }} role="img" aria-label={`Completion rate ${completionRate}%`}><b>{completionRate}%</b><small>completed</small></div>
          <div><small>Consultation revenue</small><strong>{inr(metrics.revenue)}</strong><span>{performanceDoctorId ? 'Selected doctor' : 'All doctors'} · selected period</span></div>
        </div>
        <dl className="ui-card dr-kpi-grid">
          {[['Total appointments', metrics.total_consultations], ['Completed', metrics.completed_appointments], ['New patients', metrics.new_patients], ['Follow-ups', metrics.follow_up_patients], ['Cancelled', metrics.cancelled_appointments], ['No-shows', metrics.no_show_appointments]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 0}</dd></div>)}
        </dl>
      </section>
      <div className="dr-perf-grid">
        <section className="ui-card"><div className="hc-card-head"><div><h2>Department contribution</h2><p>Consultation volume and completed care by department</p></div></div>{performance.departments?.length ? <div className="dr-bars">{performance.departments.map((row) => { const max = Math.max(...performance.departments.map((item) => Number(item.consultations || 0)), 1); const done = Number(row.consultations || 0) ? Number(row.completed || 0) / Number(row.consultations) * 100 : 0; return <div className="dr-bar" key={row.department_name}><div className="dr-bar-label"><b>{row.department_name}</b><span>{row.consultations} visits · {row.completed} completed</span></div><div className="dr-bar-track"><i style={{ width: `${Math.max(3, Number(row.consultations || 0) / max * 100)}%` }}><u style={{ width: `${done}%` }}/></i></div><b className="dr-bar-value">{inr(row.revenue)}</b></div>; })}<p className="dr-span-legend"><span><i/> Visits</span><span><i className="is-done"/> Completed share</span></p></div> : <p className="hc-empty">Appointment activity will appear here once recorded.</p>}</section>
        <section className="ui-card dr-snapshot"><div className="hc-card-head"><div><h2>Performance snapshot</h2><p>Quick view of service activity</p></div></div><dl>
          <div><dt>Patient mix</dt><dd>{metrics.new_patients || 0} new · {metrics.follow_up_patients || 0} follow-up</dd></div>
          <div><dt>Appointment outcomes</dt><dd>{metrics.completed_appointments || 0} completed · {metrics.no_show_appointments || 0} no-shows</dd></div>
          <div><dt>Average revenue / completed visit</dt><dd>{metrics.completed_appointments ? inr(Math.round(Number(metrics.revenue || 0) / metrics.completed_appointments)) : inr(0)}</dd></div>
          <div><dt>Reporting period</dt><dd>{performanceRange.from} — {performanceRange.to}</dd></div>
        </dl></section>
      </div>
      <section className="ui-card ui-card--flush"><div className="hc-list-head"><b>Department performance details</b><small>Appointment volume, completed consultations, and consultation revenue</small></div><div className="ui-table-wrap"><table className="ui-table"><thead><tr><th>Department</th><th>Appointments</th><th>Completed</th><th>Completion rate</th><th>Revenue</th></tr></thead><tbody>{performance.departments?.length ? performance.departments.map((row) => <tr key={row.department_name}><td>{row.department_name}</td><td>{row.consultations}</td><td>{row.completed}</td><td>{row.consultations ? Math.round(row.completed / row.consultations * 100) : 0}%</td><td>{inr(row.revenue)}</td></tr>) : <EmptyRow colSpan={5}>No appointment performance data for this period.</EmptyRow>}</tbody></table></div></section>
    </>}

    {activeTab === 'reports' && <div className="dr-reports">
      <aside className="ui-card dr-report-types" aria-label="Report type"><small>Report type</small>{REPORT_TYPES.map((type) => { const Icon = type.icon; return <button type="button" key={type.value} aria-pressed={reportType === type.value} className={reportType === type.value ? 'is-on' : ''} onClick={() => setReportType(type.value)}><span className="hc-tile"><Icon size={15}/></span><span><b>{type.label}</b><small>{type.hint}</small></span></button>; })}</aside>
      <div className="dr-report-main">
        <section className="ui-card dr-report-bar">
          <div><h2>{REPORT_TYPES.find((type) => type.value === reportType)?.label || 'Report'}</h2><p>Build a report, refine the results, and download exactly the filtered data as a PDF or CSV.</p></div>
          <div className="dr-report-controls">
            {reportsNeedDates && <><label className="hc-date">From<input className="ui-input" type="date" max={reportTo || undefined} value={reportFrom} onChange={(event) => setReportFrom(event.target.value)}/></label><label className="hc-date">To<input className="ui-input" type="date" min={reportFrom || undefined} value={reportTo} onChange={(event) => setReportTo(event.target.value)}/></label></>}
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={loadReport} disabled={reportLoading}><FileBarChart size={14}/>{reportLoading ? 'Generating…' : 'Generate report'}</button>
            <span className="dr-grow"/>
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={exportReport} disabled={!visibleReportRows.length}><Download size={14}/> Export CSV</button>
            <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={downloadReportPdf} disabled={!visibleReportRows.length || pdfLoading}><Download size={14}/>{pdfLoading ? 'Creating PDF…' : 'Download PDF'}</button>
          </div>
          <dl className="dr-report-sum"><div><dt>Rows in report</dt><dd>{reportRows.length}</dd></div><div><dt>After filters</dt><dd>{visibleReportRows.length}</dd></div><div><dt>Date range</dt><dd>{reportsNeedDates ? `${reportFrom || 'All time'} – ${reportTo || 'Today'}` : 'Current records'}</dd></div></dl>
        </section>
        <section className="ui-card ui-card--flush"><div className="hc-list-head dr-preview-head"><b>Report preview</b><div><label className="ui-search"><Search size={15}/><input aria-label="Search report rows" value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} placeholder="Search report results…"/></label>{reportRows.some((row) => row.Status) && <select className="ui-select" aria-label="Filter report status" value={reportStatus} onChange={(event) => setReportStatus(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>}</div></div><div className="ui-table-wrap"><table className="ui-table"><thead><tr>{visibleReportRows[0] ? Object.keys(visibleReportRows[0]).map((key) => <th key={key}>{key}</th>) : reportRows[0] ? Object.keys(reportRows[0]).map((key) => <th key={key}>{key}</th>) : <th>Report</th>}</tr></thead><tbody>{reportLoading ? <EmptyRow colSpan={1}>Preparing report preview…</EmptyRow> : visibleReportRows.length ? visibleReportRows.map((row, index) => <tr key={index}>{Object.entries(row).map(([key, value]) => <td key={key}>{key === 'Status' && value ? <StatusChip status={value} /> : value == null ? '—' : String(value)}</td>)}</tr>) : <EmptyRow colSpan={Math.max(1, Object.keys(reportRows[0] || {}).length)}>{reportRows.length ? 'No records match your search and status filters.' : 'Generate a report to see its data here.'}</EmptyRow>}</tbody></table></div></section>
      </div>
    </div>}

    <Modal open={accountCreateOpen} onClose={() => { if (!accountSaving) setAccountCreateOpen(false); }} title="Create User Account" subtitle="Profile details are filled in. Set login credentials and choose an assigned role." footer={<><button type="button" className="ui-btn ui-btn--secondary" disabled={accountSaving} onClick={() => setAccountCreateOpen(false)}>Cancel</button><button type="submit" form="dr-account-form" className="ui-btn ui-btn--primary" disabled={accountSaving || !accountRoles.length}>{accountSaving ? 'Creating...' : 'Create and Link Account'}</button></>}>
      <form id="dr-account-form" className="hc-form" onSubmit={createAndLinkDoctorAccount}>
        <label>Name<input required minLength={2} value={accountForm.name} onChange={(event) => setAccountForm((form) => ({ ...form, name: event.target.value }))}/></label>
        <label>Email<input required type="email" value={accountForm.email} onChange={(event) => setAccountForm((form) => ({ ...form, email: event.target.value }))}/></label>
        <label>Phone number<input type="tel" value={accountForm.mobile} onChange={(event) => setAccountForm((form) => ({ ...form, mobile: event.target.value }))}/></label>
        <label>Password<input required type="password" minLength={8} autoComplete="new-password" value={accountForm.password} onChange={(event) => setAccountForm((form) => ({ ...form, password: event.target.value }))}/></label>
        <label className="hc-wide">Role<select required value={accountForm.roleId} onChange={(event) => setAccountForm((form) => ({ ...form, roleId: event.target.value }))}><option value="">Select a role</option>{accountRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select>{!accountRoles.length && <small className="hc-hint">No roles are available in the role hierarchy. Add roles in User Management first.</small>}</label>
      </form>
    </Modal>
    <Modal open={accountLinkOpen} onClose={() => setAccountLinkOpen(false)} title="Link User Account" subtitle="Choose an unlinked account. Any assigned role can be linked." footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={() => setAccountLinkOpen(false)}>Cancel</button><button type="button" className="ui-btn ui-btn--primary" disabled={!selectedAccountId || accountSaving || accountLoading} onClick={() => saveDoctorAccountLink(selectedAccountId)}>{accountSaving ? 'Linking...' : 'Link Account'}</button></>}>
      <div className="dr-link">
        <label className="ui-search"><Search size={15}/><input aria-label="Search accounts" value={accountSearch} onChange={(event) => setAccountSearch(event.target.value)} placeholder="Search name, email, or mobile" autoFocus/></label>
        <div className="dr-link-options" role="listbox" aria-label="Available user accounts">{accountLoading ? <p className="hc-empty">Loading accounts...</p> : matchingAccountOptions.length ? matchingAccountOptions.map((account) => <button type="button" role="option" aria-selected={selectedAccountId === account.id} className={selectedAccountId === account.id ? 'is-on' : ''} key={account.id} onClick={() => setSelectedAccountId(account.id)}><Avatar name={account.name} /><span><b>{account.name}</b><small>{account.email} · {account.mobile || 'No mobile'} · {account.status}</small></span></button>) : <p className="hc-empty">{accountOptions.length ? 'No accounts match your search.' : 'No unlinked active or invited user accounts are available.'}</p>}</div>
      </div>
    </Modal>
    <Modal open={modalOpen} size="lg" onClose={() => setModalOpen(false)} title={editingId ? 'Edit Doctor Profile' : 'Register Doctor'} subtitle="Healthcare doctor profile" footer={<><button type="button" className="ui-btn ui-btn--secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="dr-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Doctor Profile' : 'Register Doctor'}</button></>}>
      <form id="dr-form" className="hc-form" onSubmit={saveDoctor}>
        {editingId && <label className="hc-wide">Doctor ID<input value={doctors.find((item) => item.doctor_id === editingId)?.doctor_code || ''} readOnly/></label>}
        <div className="patients-form-row"><label>Doctor Name <b>*</b><input name="doctorName" value={doctorForm.doctorName} onChange={updateDoctorField} required maxLength="180"/></label><label>Gender<select name="gender" value={doctorForm.gender} onChange={updateDoctorField}><option value="">Select gender</option><option>Male</option><option>Female</option><option>Other</option></select></label></div>
        <div className="patients-form-row"><label>Date of Birth<input type="date" name="dateOfBirth" value={doctorForm.dateOfBirth} onChange={updateDoctorField}/></label><label>Mobile Number<input name="phone" value={doctorForm.phone} onChange={updateDoctorField} maxLength="30"/></label></div>
        <div className="patients-form-row"><label>Email<input type="email" name="email" value={doctorForm.email} onChange={updateDoctorField} maxLength="254"/></label><label>Qualification<input name="qualification" value={doctorForm.qualification} onChange={updateDoctorField} placeholder="MBBS, MD, MS"/></label></div>
        <div className="patients-form-row"><label>Specialization<input name="specialty" value={doctorForm.specialty} onChange={updateDoctorField} placeholder="Cardiology, Neurology..."/></label><label>Assigned Departments<select multiple size="3" value={doctorForm.departmentIds} onChange={(event) => setDoctorForm((current) => ({ ...current, departmentIds: Array.from(event.target.selectedOptions, (option) => option.value) }))}>{departments.map((department) => <option key={department.department_id} value={department.department_id}>{department.department_name}</option>)}</select><small>Use Ctrl / Cmd to select more than one.</small></label></div>
        <div className="patients-form-row"><label>Experience (Years)<input type="number" min="0" max="80" name="experienceYears" value={doctorForm.experienceYears} onChange={updateDoctorField}/></label><label>Medical Registration Number<input name="registrationNumber" value={doctorForm.registrationNumber} onChange={updateDoctorField}/></label></div>
        <div className="patients-form-row"><label>Consultation Fee<input type="number" min="0" step="0.01" name="consultationFee" value={doctorForm.consultationFee} onChange={updateDoctorField}/></label><label>Employment Type<select name="employmentType" value={doctorForm.employmentType} onChange={updateDoctorField}><option value="">Select type</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="visiting">Visiting</option></select></label></div>
        <div className="patients-form-row"><label>Joining Date<input type="date" name="joiningDate" value={doctorForm.joiningDate} onChange={updateDoctorField}/></label><label>Status<select name="status" value={doctorForm.status} onChange={updateDoctorField}><option value="active">Active</option><option value="inactive">Inactive</option></select></label></div>
        <label className="hc-wide">Medical Certifications<textarea rows="2" value={doctorForm.certificationsText} onChange={(event) => setDoctorForm((current) => ({ ...current, certificationsText: event.target.value }))} placeholder="Enter one certification per line"/></label>
        <label className="hc-wide">Profile Photo<input type="file" accept="image/*" onChange={choosePhoto}/>{doctorForm.profilePhoto && <span className="hc-photo-preview"><img src={doctorForm.profilePhoto} alt="Doctor profile preview"/><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setDoctorForm((current) => ({ ...current, profilePhoto: '' }))}>Remove photo</button></span>}</label>
      </form>
    </Modal>
  </main>;
}
