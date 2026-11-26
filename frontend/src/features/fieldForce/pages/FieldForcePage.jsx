import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, CalendarDays, Check, CheckCircle2, Clock3, DollarSign, Download, Filter, LocateFixed, MapPin, Pencil, Plus, RefreshCw, RotateCcw, Route, Save, Search, Settings2, ShieldCheck, Store, ToggleLeft, ToggleRight, Trash2, UserCheck, Users, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { useAuth } from '../../../hooks/useAuth';
import { usePermissions } from '../../../hooks/usePermissions';
import { currentUserOnly } from '../../../utils/currentUser';
import { createPdfBlob, safeFilename, saveBlob } from '../../../pages/documents/documentPdf.js';
import './FieldForcePage.css';

const ROOT = '/field-force';
const unwrap = (response) => response.data?.data ?? response.data;
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const reportDateRange = (period, anchorDate) => {
  const [year, month, day] = dateKey(anchorDate).split('-').map(Number);
  const anchor = new Date(year, month - 1, day, 12);
  let start;
  let end;
  if (period === 'week') {
    start = new Date(anchor);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end = new Date(start);
    end.setDate(end.getDate() + 7);
  } else if (period === 'year') {
    start = new Date(year, 0, 1, 12);
    end = new Date(year + 1, 0, 1, 12);
  } else {
    start = new Date(year, month - 1, 1, 12);
    end = new Date(year, month, 1, 12);
  }
  const toKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { startDate: toKey(start), endDate: toKey(end) };
};
const dateKey = (value) => {
  if (!value) return '';
  const text = String(value);
  const isoDate = text.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (isoDate) return isoDate;
  const dayFirstDate = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dayFirstDate) {
    const first = Number(dayFirstDate[1]);
    const second = Number(dayFirstDate[2]);
    const day = first > 12 ? first : second > 12 ? second : first;
    const month = first > 12 ? second : second > 12 ? first : second;
    return `${dayFirstDate[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};
const displayDate = (value) => {
  const key = dateKey(value);
  if (!key) return '—';
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
};
const dateTime = (value) => value ? new Date(value).toLocaleString() : '—';
const visitDuration = (checkInAt, checkOutAt) => {
  if (!checkInAt || !checkOutAt) return '';
  const totalMinutes = Math.max(0, Math.round((new Date(checkOutAt) - new Date(checkInAt)) / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${minutes} min`;
  return `${hours} hr${hours === 1 ? '' : 's'}${minutes ? ` ${minutes} min` : ''}`;
};
const attendanceDuration = (checkInAt, checkOutAt) => {
  if (!checkInAt || !checkOutAt) return 'On shift';
  const totalMinutes = Math.max(0, Math.round((new Date(checkOutAt) - new Date(checkInAt)) / 60000));
  return durationLabel(totalMinutes);
};
const durationLabel = (totalMinutes) => {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} hr${hours === 1 ? '' : 's'} ${minutes} min${minutes === 1 ? '' : 's'}`;
};
const attendancePlace = (name, latitude, longitude) => {
  if (latitude == null || longitude == null) return name || '—';
  const label = name || `${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`;
  return <a href={`https://maps.google.com/?q=${latitude},${longitude}`} target="_blank" rel="noreferrer" title="Open attendance location in Google Maps">{label}</a>;
};
const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const distanceKm = (lat1, lon1, lat2, lon2) => {
  const rad = (degrees) => degrees * Math.PI / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
const locationAge = (value) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hr${hours === 1 ? '' : 's'} ago`;
};
const MODULES = {
  dashboard: ['Field Dashboard', 'Live summary of your field operation.'],
  team: ['Field Team', 'Create crews and assign active field representatives.'],
  gps: ['GPS & Location Tracking', 'View the latest shared field locations and manage your own tracking.'],
  visits: ['Visits & Check-in', 'Record customer visits, location check-ins, and outcomes.'],
  attendance: ['Field Attendance', 'Clock in and out with the location captured by your device.'],
  expenses: ['Expense Management', 'Submit daily field expenses and review their status.'],
  reports: ['Field Reports', 'Review visits, attendance, and expense summaries.'],
  settings: ['Field Force Settings', 'Configure location capture, geofence, and expense categories.'],
};
const errorText = (error, fallback) => error.response?.data?.error?.message || fallback;

function Card({ children, className = '' }) { return <section className={`ff-card ${className}`}>{children}</section>; }
function Metric({ icon: Icon, label, value, tone = 'blue', hint }) {
  return <Card className="ff-metric"><span className={`ff-metric-icon ${tone}`}><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong>{hint && <span>{hint}</span>}</div></Card>;
}
function TrendChart({ title, hint, points, valueLabel = (value) => String(value) }) {
  const maxValue = Math.max(1, ...points.map((point) => Number(point.value) || 0));
  return <Card className="ff-trend-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div><div className="ff-trend-bars">{points.map((point) => {
    const value = Number(point.value) || 0;
    const height = value ? Math.max(5, (value / maxValue) * 100) : 0;
    return <div className="ff-trend-column" key={point.label} title={`${point.label}: ${valueLabel(value)}`}><span className="ff-trend-value">{valueLabel(value)}</span><div className="ff-trend-track"><i style={{ height: `${height}%` }} /></div><small>{point.label}</small></div>;
  })}</div></Card>;
}
function BreakdownChart({ title, hint, items, valueLabel = (value) => String(value) }) {
  const maxValue = Math.max(1, ...items.map((item) => Number(item.value) || 0));
  return <Card className="ff-breakdown-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div>{items.length ? <div className="ff-breakdown-list">{items.map((item) => <div className="ff-breakdown-item" key={item.label}><div className="ff-breakdown-label"><span>{item.label}</span><b>{valueLabel(item.value)}</b></div><div className="ff-breakdown-track"><i style={{ width: `${Math.max(item.value ? 3 : 0, (Number(item.value || 0) / maxValue) * 100)}%` }} /></div></div>)}</div> : <Empty>No data for this period.</Empty>}</Card>;
}
function LineChart({ title, hint, points }) {
  const max = Math.max(1, ...points.map((point) => Number(point.value) || 0));
  const coords = points.map((point, index) => ({ ...point, x: points.length < 2 ? 50 : 8 + index * 84 / (points.length - 1), y: 88 - (Number(point.value || 0) / max) * 72 }));
  return <Card className="ff-viz-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div>{points.some((point) => Number(point.value)) ? <div className="ff-line-wrap"><svg viewBox="0 0 100 100" role="img" aria-label={title}><polyline className="ff-line-path" points={coords.map((point) => `${point.x},${point.y}`).join(' ')} />{coords.map((point) => <circle key={point.label} cx={point.x} cy={point.y} r="2.1"><title>{point.label}: {point.value}</title></circle>)}</svg><div className="ff-line-labels">{coords.map((point) => <small key={point.label} title={point.label}>{point.label}</small>)}</div></div> : <Empty>No data for this period.</Empty>}</Card>;
}
function PieChart({ title, hint, items }) {
  const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0);
  const colors = ['#1769d2', '#18a875', '#f2a93b', '#8861ce', '#e45a64', '#23a3b3'];
  let cursor = 0;
  const segments = items.map((item, index) => { const start = cursor; cursor += total ? Number(item.value || 0) / total * 100 : 0; return `${colors[index % colors.length]} ${start}% ${cursor}%`; });
  return <Card className="ff-viz-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div>{total ? <div className="ff-pie-layout"><div className="ff-pie" style={{ background: `conic-gradient(${segments.join(', ')})` }} role="img" aria-label={`${title}, ${total} total`}><span>{total}<small>Total</small></span></div><div className="ff-pie-legend">{items.map((item, index) => <div key={item.label}><i style={{ background: colors[index % colors.length] }} /><span>{item.label}</span><b>{item.value} ({Math.round(Number(item.value) / total * 100)}%)</b></div>)}</div></div> : <Empty>No data for this period.</Empty>}</Card>;
}
function ScatterChart({ title, hint, points }) {
  const maxX = Math.max(1, ...points.map((point) => point.x));
  const maxY = Math.max(1, ...points.map((point) => point.y));
  return <Card className="ff-viz-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div>{points.length ? <div className="ff-scatter-wrap"><div className="ff-scatter" role="img" aria-label={title}>{points.map((point) => <i key={point.label} title={`${point.label}: ${point.x} visits, ${money(point.y)} expenses`} style={{ left: `${8 + point.x / maxX * 84}%`, bottom: `${8 + point.y / maxY * 80}%`, width: `${Math.min(20, 9 + Math.sqrt(point.x + 1) * 2)}px`, height: `${Math.min(20, 9 + Math.sqrt(point.x + 1) * 2)}px` }} />)}</div><div className="ff-scatter-axis"><span>Fewer visits</span><span>More visits →</span><span>Low expenses ↑ High expenses</span></div><div className="ff-pie-legend">{points.slice(0, 8).map((point) => <small key={point.label}>{point.label}: {point.x} visits · {money(point.y)}</small>)}</div></div> : <Empty>No representative data for this period.</Empty>}</Card>;
}
function HistogramChart({ title, hint, bins }) {
  const max = Math.max(1, ...bins.map((bin) => Number(bin.value) || 0));
  return <Card className="ff-viz-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div>{bins.length ? <div className="ff-histogram">{bins.map((bin) => <div key={bin.label} title={`${bin.label}: ${bin.value} claims`}><b>{bin.value}</b><i style={{ height: `${bin.value ? Math.max(5, bin.value / max * 100) : 0}%` }} /><small>{bin.label}</small></div>)}</div> : <Empty>No expense amounts for this period.</Empty>}</Card>;
}
function NetworkChart({ title, hint, rows }) {
  const reps = [...new Set(rows.map((row) => row.user_name).filter(Boolean))].slice(0, 6);
  const kinds = ['visit', 'attendance', 'expense'].filter((kind) => rows.some((row) => row.activity_type === kind));
  const nodes = [...reps.map((name, index) => ({ id: `r${index}`, label: name, x: 32, y: 14 + index * (72 / Math.max(1, reps.length - 1)), kind: 'rep' })), ...kinds.map((kind, index) => ({ id: kind, label: `${kind[0].toUpperCase()}${kind.slice(1)}s`, x: 112, y: 20 + index * (60 / Math.max(1, kinds.length - 1)), kind: 'type' }))];
  return <Card className="ff-viz-card ff-network-card"><div className="ff-section-heading"><div><h2>{title}</h2><p>{hint}</p></div></div>{reps.length && kinds.length ? <svg className="ff-network" viewBox="0 0 150 100" role="img" aria-label={title}>{reps.flatMap((name, index) => kinds.map((kind) => { const count = rows.filter((row) => row.user_name === name && row.activity_type === kind).length; const from = nodes[index]; const to = nodes[reps.length + kinds.indexOf(kind)]; return count ? <line key={`${name}-${kind}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={Math.min(1.8, .4 + count * .18)} opacity=".45"><title>{name} · {kind}: {count}</title></line> : null; }))}{nodes.map((node) => <g key={node.id}><circle className={node.kind === 'rep' ? 'ff-network-rep' : 'ff-network-kind'} cx={node.x} cy={node.y} r="3.1" /><text x={node.x} y={node.y + 1} textAnchor={node.kind === 'rep' ? 'end' : 'start'}>{node.label.length > 16 ? `${node.label.slice(0, 14)}…` : node.label}</text></g>)}</svg> : <Empty>No representative activity to connect.</Empty>}</Card>;
}
function Empty({ children = 'Nothing here yet.' }) { return <div className="ff-empty">{children}</div>; }
function Table({ columns, rows, empty }) {
  if (!rows?.length) return <Empty>{empty}</Empty>;
  return <div className="ff-table-wrap"><table className="ff-table"><thead><tr>{columns.map((column) => <th key={column.label}>{column.label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || row.team_id || row.visit_id || row.route_id || row.attendance_id || row.expense_id || row.activity_id || index}>{columns.map((column) => <td key={column.label}>{column.render ? column.render(row) : row[column.key] || '—'}</td>)}</tr>)}</tbody></table></div>;
}
function Field({ label, children, className = '' }) { return <label className={`ff-field ${className}`}><span>{label}</span>{children}</label>; }
async function currentLocation() {
  if (!navigator.geolocation) throw new Error('This browser does not provide location access.');
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracyM: coords.accuracy }),
    (error) => reject(new Error(error.code === 1 ? 'Allow location access in your browser to continue.' : 'Could not read your current location. Try again outside or check your GPS.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
  ));
}

export default function FieldForcePage({ section }) {
  const { panel, user, navigation } = useAuth();
  const { isClientAdmin, hasPermission } = usePermissions();
  const [data, setData] = useState(null);
  const [activityRows, setActivityRows] = useState([]);
  const [reportPeriod, setReportPeriod] = useState('month');
  const [reportAnchorDate, setReportAnchorDate] = useState(localDate());
  const [exportingReport, setExportingReport] = useState(false);
  const [users, setUsers] = useState([]);
  const [visitCustomers, setVisitCustomers] = useState([]);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [visitFilterDraft, setVisitFilterDraft] = useState({ search: '', status: '', representative: '', dateFrom: '', dateTo: '' });
  const [visitFilters, setVisitFilters] = useState({ search: '', status: '', representative: '', dateFrom: '', dateTo: '' });
  const [visitPage, setVisitPage] = useState(1);
  const [attendanceFilterDraft, setAttendanceFilterDraft] = useState({ search: '', status: '', dateFrom: '', dateTo: '' });
  const [attendanceFilters, setAttendanceFilters] = useState({ search: '', status: '', dateFrom: '', dateTo: '' });
  const [attendancePage, setAttendancePage] = useState(1);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [expenseCanAssign, setExpenseCanAssign] = useState(false);
  const [expenseFilterDraft, setExpenseFilterDraft] = useState({ search: '', status: '', category: '', dateFrom: '', dateTo: '' });
  const [expenseFilters, setExpenseFilters] = useState({ search: '', status: '', category: '', dateFrom: '', dateTo: '' });
  const [expensePage, setExpensePage] = useState(1);
  const [activityFilterDraft, setActivityFilterDraft] = useState({ search: '', type: '', status: '', dateFrom: '', dateTo: '' });
  const [activityFilters, setActivityFilters] = useState({ search: '', type: '', status: '', dateFrom: '', dateTo: '' });
  const [activityPage, setActivityPage] = useState(1);
  const [canAssignVisits, setCanAssignVisits] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const checkoutRequests = useRef(new Set());
  const [tracking, setTracking] = useState(false);
  const [customerLocation, setCustomerLocation] = useState({ latitude: '', longitude: '' });
  const [teamForm, setTeamForm] = useState({ name: '', description: '', userIds: [], leadUserId: '' });
  const [editingTeam, setEditingTeam] = useState(null);
  const [visitForm, setVisitForm] = useState({ customerIds: [], customerName: '', customerAddress: '', notes: '', assignedTo: '', plannedDate: localDate() });
  const [expenseForm, setExpenseForm] = useState({ assignedTo: '', expenseDate: localDate(), category: 'Travel', amount: '', notes: '', receiptUrl: '' });
  const [settingsForm, setSettingsForm] = useState({ locationCaptureIntervalSeconds: 30, geofenceRadiusMeters: 150, requireVisitCheckInLocation: true, expenseCategories: ['Travel', 'Meals', 'Lodging', 'Fuel', 'Other'] });
  const isAdmin = panel === 'client_admin' || Boolean(user?.is_client_admin) || isClientAdmin;
  const visitActions = navigation.find((menu) => menu.key === 'field_sales')
    ?.subItems?.find((item) => item.key === 'visits-check-in')?.actions || [];
  const canCreateVisits = isAdmin || visitActions.includes('create');
  const canEditVisits = isAdmin || visitActions.includes('edit') || hasPermission('field_sales.visits-check-in.edit');
  const expenseActions = navigation.find((menu) => menu.key === 'field_sales')
    ?.subItems?.find((item) => item.key === 'expense-management')?.actions || [];
  const canCreateExpenses = isAdmin || expenseActions.includes('create') || hasPermission('field_sales.expense-management.create');
  const canEditExpenses = isAdmin || expenseActions.includes('edit') || hasPermission('field_sales.expense-management.edit');
  const canDeleteExpenses = isAdmin || expenseActions.includes('delete') || hasPermission('field_sales.expense-management.delete');
  const gpsScope = navigation
    .find((menu) => menu.key === 'field_sales')
    ?.subItems?.find((item) => item.key === 'gps-location-tracking')?.scope;
  const canViewTeamLocations = isAdmin || ['team', 'branch', 'all'].includes(gpsScope);
  const currentUserId = user?.user_id || user?.id;
  const selfUserOptions = currentUserOnly(users, user);
  const [title, subtitle] = MODULES[section] || MODULES.dashboard;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      let result;
      if (section === 'dashboard') {
        const { startDate, endDate } = reportDateRange('week', localDate());
        const query = new URLSearchParams({ startDate, endDate }).toString();
        const [summaryResponse, activityResponse] = await Promise.all([axiosClient.get(`${ROOT}/dashboard`), axiosClient.get(`${ROOT}/dashboard/activity?${query}`)]);
        setActivityRows(unwrap(activityResponse) || []);
        result = summaryResponse;
      }
      else if (section === 'team') {
        const [teamResponse, userResponse] = await Promise.all([axiosClient.get(`${ROOT}/teams`), isAdmin ? axiosClient.get(`${ROOT}/users`) : Promise.resolve(null)]);
        if (userResponse) setUsers(unwrap(userResponse) || []);
        result = teamResponse;
      } else if (section === 'gps') {
        const [locations, settings] = await Promise.all([axiosClient.get(`${ROOT}/locations`), axiosClient.get(`${ROOT}/settings/effective`)]);
        setSettingsForm((form) => ({ ...form, locationCaptureIntervalSeconds: unwrap(settings)?.locationCaptureIntervalSeconds ?? 30 }));
        result = locations;
      }
      else if (section === 'visits') {
        const [visitResponse, assigneeResponse, customersResponse] = await Promise.all([
          axiosClient.get(`${ROOT}/visits`),
          canCreateVisits ? axiosClient.get(`${ROOT}/visits/assignees`) : Promise.resolve(null),
          axiosClient.get(`${ROOT}/visits/customers`),
        ]);
        setVisitCustomers(unwrap(customersResponse) || []);
        if (assigneeResponse) {
          const assignment = unwrap(assigneeResponse) || {};
          setUsers(assignment.users || []);
          setCanAssignVisits(Boolean(assignment.canAssign));
        } else {
          setUsers([]);
          setCanAssignVisits(false);
        }
        result = visitResponse;
      }
      else if (section === 'attendance') result = await axiosClient.get(`${ROOT}/attendance`);
      else if (section === 'expenses') {
        const [expenseResponse, assigneeResponse] = await Promise.all([
          axiosClient.get(`${ROOT}/expenses`),
          canCreateExpenses ? axiosClient.get(`${ROOT}/expenses/assignees`) : Promise.resolve(null),
        ]);
        if (assigneeResponse) {
          const assignment = unwrap(assigneeResponse) || {};
          setUsers(assignment.users || []);
          setExpenseCanAssign(Boolean(assignment.canAssign));
        } else {
          setUsers([]);
          setExpenseCanAssign(false);
        }
        result = expenseResponse;
      }
      else if (section === 'reports') {
        const { startDate, endDate } = reportDateRange(reportPeriod, reportAnchorDate);
        const query = new URLSearchParams({ startDate, endDate }).toString();
        const [summaryResponse, activityResponse] = await Promise.all([axiosClient.get(`${ROOT}/reports?${query}`), axiosClient.get(`${ROOT}/reports/activity?${query}`)]);
        setActivityRows(unwrap(activityResponse) || []);
        result = summaryResponse;
      }
      else if (section === 'settings') result = await axiosClient.get(`${ROOT}/settings`);
      setData(unwrap(result));
      if (section === 'settings') {
        const settings = unwrap(result) || {};
        setSettingsForm({
          locationCaptureIntervalSeconds: settings.general?.locationCaptureIntervalSeconds ?? 30,
          geofenceRadiusMeters: settings.general?.geofenceRadiusMeters ?? 150,
          requireVisitCheckInLocation: settings.general?.requireVisitCheckInLocation ?? true,
          expenseCategories: settings.expense_categories || ['Travel', 'Meals', 'Lodging', 'Fuel', 'Other'],
        });
      }
    } catch (error) {
      toast.error(errorText(error, `Unable to load ${title.toLowerCase()}.`));
      if (section === 'visits') setVisitCustomers([]);
      if (section === 'dashboard' || section === 'reports') setActivityRows([]);
      setData(section === 'dashboard' || section === 'reports' || section === 'settings' ? {} : []);
    } finally { setLoading(false); }
  }, [section, title, isAdmin, canCreateVisits, canCreateExpenses, reportPeriod, reportAnchorDate]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (section !== 'visits' || !currentUserId) return undefined;
    const activeVisits = (Array.isArray(data) ? data : []).filter(
      (visit) => visit.status === 'in_progress' && visit.user_id === currentUserId,
    );
    if (!activeVisits.length) return undefined;
    let active = true;
    let capturePending = false;
    let hasShownError = false;
    const captureVisitLocation = async () => {
      if (capturePending) return;
      capturePending = true;
      try {
        const location = await currentLocation();
        if (!active) return;
        const visitsStillActive = activeVisits.filter((visit) => !checkoutRequests.current.has(visit.visit_id));
        await Promise.all(visitsStillActive.map(async (visit) => {
          const response = await axiosClient.post(`${ROOT}/visits/${visit.visit_id}/location`, location);
          const sample = unwrap(response);
          if (sample?.ignored) return;
          setData((current) => (Array.isArray(current) ? current.map((item) => item.visit_id === visit.visit_id
            ? { ...item, latest_latitude: sample.latitude, latest_longitude: sample.longitude, latest_location_at: sample.recorded_at }
            : item) : current));
        }));
        hasShownError = false;
      } catch (error) {
        if (!hasShownError) toast.error(errorText(error, 'Visit GPS update failed. Keep location access enabled while checked in.'));
        hasShownError = true;
      } finally { capturePending = false; }
    };
    const timer = window.setInterval(captureVisitLocation, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [section, data, currentUserId]);

  useEffect(() => {
    if (section !== 'gps' || !canViewTeamLocations) return undefined;
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, [section, canViewTeamLocations, load]);

  useEffect(() => {
    if (!tracking || section !== 'gps') return undefined;
    let active = true;
    const capture = async () => {
      try {
        const location = await currentLocation();
        if (active) await axiosClient.post(`${ROOT}/locations`, location);
      } catch (error) { if (active) toast.error(errorText(error, 'Location update failed.')); }
    };
    capture();
    const timer = window.setInterval(capture, (settingsForm.locationCaptureIntervalSeconds || 30) * 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [tracking, section, settingsForm.locationCaptureIntervalSeconds]);

  const runSave = async (callback, successMessage) => {
    setSaving(true);
    try { await callback(); toast.success(successMessage); await load(); }
    catch (error) { toast.error(errorText(error, 'Could not save. Please try again.')); }
    finally { setSaving(false); }
  };

  const saveTeam = (event) => {
    event.preventDefault();
    const teamPayload = { ...teamForm, userIds: [currentUserId], leadUserId: teamForm.leadUserId === currentUserId ? currentUserId : '' };
    const request = editingTeam
      ? axiosClient.put(`${ROOT}/teams/${editingTeam.team_id}`, teamPayload)
      : axiosClient.post(`${ROOT}/teams`, teamPayload);
    runSave(async () => { await request; setTeamForm({ name: '', description: '', userIds: [], leadUserId: '' }); setEditingTeam(null); }, editingTeam ? 'Team updated.' : 'Team created.');
  };
  const editTeam = (team) => {
    setEditingTeam(team);
    setTeamForm({ name: team.name, description: team.description || '', userIds: (team.members || []).map((member) => member.user_id), leadUserId: team.lead_user_id || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const deleteTeam = (team) => {
    if (!window.confirm(`Delete the ${team.name} team?`)) return;
    runSave(() => axiosClient.delete(`${ROOT}/teams/${team.team_id}`), 'Team deleted.');
  };
  const toggleMember = (userId) => setTeamForm((form) => {
    const userIds = form.userIds.includes(userId) ? form.userIds.filter((id) => id !== userId) : [...form.userIds, userId];
    return { ...form, userIds, leadUserId: userIds.includes(form.leadUserId) ? form.leadUserId : '' };
  });

  const startTracking = async () => {
    try { await currentLocation(); setTracking(true); }
    catch (error) { toast.error(error.message); }
  };
  const checkInVisit = (visit) => runSave(async () => {
    const location = await currentLocation();
    await axiosClient.post(`${ROOT}/visits/${visit.visit_id}/check-in`, location);
  }, 'Customer visit checked in with GPS.');
  const completeVisit = (visit) => {
    const outcome = window.prompt('Visit outcome (for example: order placed, follow-up needed):', visit.outcome || '');
    if (outcome === null) return;
    const contactName = window.prompt('Customer contact met (optional):', visit.contact_name || '');
    if (contactName === null) return;
    const followUpDate = window.prompt('Follow-up date (YYYY-MM-DD, optional):', visit.follow_up_date?.slice(0, 10) || '');
    if (followUpDate === null) return;
    checkoutRequests.current.add(visit.visit_id);
    runSave(async () => {
      const location = await currentLocation();
      await axiosClient.patch(`${ROOT}/visits/${visit.visit_id}`, { outcome, contactName, followUpDate: followUpDate || null, notes: visit.notes, ...location });
    }, 'Visit checked out and completed with GPS.').finally(() => checkoutRequests.current.delete(visit.visit_id));
  };
  const saveVisit = (event) => {
    event.preventDefault();
    runSave(async () => {
      const body = { ...visitForm, assignedTo: currentUserId, customerId: visitForm.customerIds[0] };
      if (editingVisit) await axiosClient.put(`${ROOT}/visits/${editingVisit.visit_id}`, body);
      else await axiosClient.post(`${ROOT}/visits`, body);
      setVisitModalOpen(false);
      setEditingVisit(null);
      setVisitForm({ customerIds: [], customerName: '', customerAddress: '', notes: '', assignedTo: '', plannedDate: localDate() });
    }, editingVisit ? 'Visit plan updated.' : `Visit plans created for ${visitForm.customerIds.length} customer${visitForm.customerIds.length === 1 ? '' : 's'}.`);
  };
  const toggleVisitCustomer = (customerId) => setVisitForm((form) => ({ ...form, customerIds: form.customerIds.includes(customerId) ? form.customerIds.filter((id) => id !== customerId) : [...form.customerIds, customerId] }));
  const openVisitModal = (visit = null) => {
    setEditingVisit(visit);
    setVisitForm(visit ? {
      customerIds: visit.customer_id ? [visit.customer_id] : [], customerName: visit.customer_name || '', customerAddress: visit.customer_address || '',
      notes: visit.notes || '', assignedTo: visit.user_id || '', plannedDate: String(visit.planned_date).slice(0, 10),
    } : {
      customerIds: [], customerName: '', customerAddress: '', notes: '',
      assignedTo: currentUserId || '',
      plannedDate: localDate(),
    });
    setVisitModalOpen(true);
  };
  const toggleVisitActive = (visit) => runSave(
    () => axiosClient.patch(`${ROOT}/visits/${visit.visit_id}/status`, { isActive: visit.is_active === false || visit.status === 'cancelled' }),
    visit.is_active === false || visit.status === 'cancelled' ? 'Visit plan reactivated.' : 'Visit plan deactivated.',
  );
  const openCustomerDirections = async (latitude, longitude) => {
    const destinationUrl = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
    const mapWindow = window.open(destinationUrl, '_blank');
    if (!mapWindow) { toast.error('Allow pop-ups to open directions in Google Maps.'); return; }
    mapWindow.opener = null;
    try {
      const origin = await currentLocation();
      mapWindow.location.replace(`https://www.google.com/maps/dir/?api=1&origin=${origin.latitude},${origin.longitude}&destination=${latitude},${longitude}&travelmode=driving`);
    } catch (error) {
      toast.info(`${error.message || 'Current GPS unavailable.'} Google Maps opened the customer destination; choose your starting point there.`);
    }
  };
  const updateVisitFilter = (event) => setVisitFilterDraft((filters) => ({ ...filters, [event.target.name]: event.target.value }));
  const checkAttendance = (direction) => runSave(async () => {
    const location = await currentLocation();
    await axiosClient.post(`${ROOT}/attendance/check-${direction}`, location);
  }, direction === 'in' ? 'Attendance check-in saved.' : 'Attendance check-out saved.');
  const updateAttendanceFilter = (event) => setAttendanceFilterDraft((filters) => ({ ...filters, [event.target.name]: event.target.value }));
  const applyAttendanceFilters = () => { setAttendanceFilters({ ...attendanceFilterDraft }); setAttendancePage(1); };
  const resetAttendanceFilters = () => {
    const cleared = { search: '', status: '', dateFrom: '', dateTo: '' };
    setAttendanceFilterDraft(cleared);
    setAttendanceFilters(cleared);
    setAttendancePage(1);
  };
  const createExpense = (event) => {
    event.preventDefault();
    runSave(async () => {
      const body = { ...expenseForm, assignedTo: expenseForm.assignedTo || currentUserId, amount: Number(expenseForm.amount), receiptUrl: expenseForm.receiptUrl.trim() || null };
      if (editingExpense) await axiosClient.put(`${ROOT}/expenses/${editingExpense.expense_id}`, body);
      else await axiosClient.post(`${ROOT}/expenses`, body);
      setExpenseModalOpen(false);
      setEditingExpense(null);
      setExpenseForm({ assignedTo: expenseCanAssign && users.length === 1 ? users[0].user_id : currentUserId || '', expenseDate: localDate(), category: settingsForm.expenseCategories[0] || 'Other', amount: '', notes: '', receiptUrl: '' });
    }, editingExpense ? 'Expense updated and sent for review.' : 'Expense submitted for review.');
  };
  const openExpenseModal = () => {
    setEditingExpense(null);
    setExpenseForm({ assignedTo: expenseCanAssign ? (users.length === 1 ? users[0].user_id : '') : currentUserId || '', expenseDate: localDate(), category: settingsForm.expenseCategories[0] || 'Travel', amount: '', notes: '', receiptUrl: '' });
    setExpenseModalOpen(true);
  };
  const editExpense = (expense) => {
    setEditingExpense(expense);
    setExpenseForm({ assignedTo: expense.user_id || currentUserId || '', expenseDate: dateKey(expense.expense_date), category: expense.category || 'Travel', amount: String(expense.amount || ''), notes: expense.notes || '', receiptUrl: expense.receipt_url || '' });
    setExpenseModalOpen(true);
  };
  const deleteExpense = (expense) => {
    if (!window.confirm(`Delete the ${expense.category} expense for ${money(expense.amount)}?`)) return;
    runSave(() => axiosClient.delete(`${ROOT}/expenses/${expense.expense_id}`), 'Expense deleted.');
  };
  const updateExpenseFilter = (event) => setExpenseFilterDraft((filters) => ({ ...filters, [event.target.name]: event.target.value }));
  const applyExpenseFilters = () => { setExpenseFilters({ ...expenseFilterDraft }); setExpensePage(1); };
  const resetExpenseFilters = () => {
    const cleared = { search: '', status: '', category: '', dateFrom: '', dateTo: '' };
    setExpenseFilterDraft(cleared);
    setExpenseFilters(cleared);
    setExpensePage(1);
  };
  const updateActivityFilter = (event) => setActivityFilterDraft((filters) => ({ ...filters, [event.target.name]: event.target.value }));
  const applyActivityFilters = () => { setActivityFilters({ ...activityFilterDraft }); setActivityPage(1); };
  const resetActivityFilters = () => {
    const cleared = { search: '', type: '', status: '', dateFrom: '', dateTo: '' };
    setActivityFilterDraft(cleared);
    setActivityFilters(cleared);
    setActivityPage(1);
  };
  const reviewExpense = (expense, status) => {
    const reviewNote = window.prompt(`${status === 'approved' ? 'Approval' : 'Rejection'} note (optional):`, '');
    if (reviewNote === null) return;
    runSave(() => axiosClient.patch(`${ROOT}/expenses/${expense.expense_id}/review`, { status, reviewNote }), `Expense ${status}.`);
  };
  const saveSettings = (event) => {
    event.preventDefault();
    runSave(() => axiosClient.put(`${ROOT}/settings`, settingsForm), 'Field Force settings saved.');
  };
  const addExpenseCategory = () => setSettingsForm((form) => ({ ...form, expenseCategories: [...form.expenseCategories, ''] }));
  const updateExpenseCategory = (index, value) => setSettingsForm((form) => ({ ...form, expenseCategories: form.expenseCategories.map((item, current) => current === index ? value : item) }));

  const reportMetrics = useMemo(() => data || {}, [data]);
  const visitRows = useMemo(() => {
    const query = visitFilters.search.trim().toLowerCase();
    return (Array.isArray(data) ? data : []).filter((visit) => {
      const visitDate = String(visit.planned_date || '').slice(0, 10);
      const matchesSearch = !query || [visit.customer_name, visit.customer_address, visit.user_name, visit.notes, visit.outcome, visit.contact_name]
        .some((value) => String(value || '').toLowerCase().includes(query));
      return matchesSearch
        && (!visitFilters.status || visit.status === visitFilters.status)
        && (!visitFilters.representative || visit.user_id === visitFilters.representative)
        && (!visitFilters.dateFrom || visitDate >= visitFilters.dateFrom)
        && (!visitFilters.dateTo || visitDate <= visitFilters.dateTo);
    }).sort((a, b) => String(b.planned_date).localeCompare(String(a.planned_date)) || (a.visit_order || 0) - (b.visit_order || 0));
  }, [data, visitFilters]);
  const visitPageCount = Math.max(1, Math.ceil(visitRows.length / 10));
  const visibleVisitRows = visitRows.slice((Math.min(visitPage, visitPageCount) - 1) * 10, Math.min(visitPage, visitPageCount) * 10);
  const visitMetrics = {
    total: Array.isArray(data) ? data.length : 0,
    planned: Array.isArray(data) ? data.filter((visit) => visit.status === 'planned').length : 0,
    active: Array.isArray(data) ? data.filter((visit) => visit.status === 'in_progress').length : 0,
    completed: Array.isArray(data) ? data.filter((visit) => visit.status === 'completed').length : 0,
  };
  useEffect(() => { setVisitPage(1); }, [visitFilters]);
  const nearestRepresentatives = useMemo(() => {
    const latitude = Number(customerLocation.latitude);
    const longitude = Number(customerLocation.longitude);
    const hasTarget = customerLocation.latitude !== '' && customerLocation.longitude !== ''
      && Number.isFinite(latitude) && Number.isFinite(longitude)
      && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    return (Array.isArray(data) ? data : []).map((location) => ({
      ...location,
      distanceKm: hasTarget ? distanceKm(latitude, longitude, Number(location.latitude), Number(location.longitude)) : null,
    })).sort((a, b) => a.distanceKm == null || b.distanceKm == null ? 0 : a.distanceKm - b.distanceKm);
  }, [data, customerLocation]);
  const myAttendance = (Array.isArray(data) ? data : []).filter((item) => String(item.user_id) === String(user?.user_id || user?.id));
  const attendanceToday = myAttendance.find((item) => dateKey(item.attendance_date) === localDate())
    || myAttendance.find((item) => !item.check_out_at);
  const attendanceRows = useMemo(() => {
    const query = attendanceFilters.search.trim().toLowerCase();
    return (Array.isArray(data) ? data : []).filter((row) => {
      const rowDate = dateKey(row.attendance_date);
      const matchesSearch = !query || [row.user_name, row.check_in_location_name, row.check_out_location_name]
        .some((value) => String(value || '').toLowerCase().includes(query));
      return matchesSearch
        && (!attendanceFilters.status || (attendanceFilters.status === 'on_shift' ? !row.check_out_at : Boolean(row.check_out_at)))
        && (!attendanceFilters.dateFrom || rowDate >= attendanceFilters.dateFrom)
        && (!attendanceFilters.dateTo || rowDate <= attendanceFilters.dateTo);
    }).sort((a, b) => dateKey(b.attendance_date).localeCompare(dateKey(a.attendance_date)) || new Date(b.check_in_at) - new Date(a.check_in_at));
  }, [data, attendanceFilters]);
  const attendancePageCount = Math.max(1, Math.ceil(attendanceRows.length / 10));
  const visibleAttendanceRows = attendanceRows.slice((Math.min(attendancePage, attendancePageCount) - 1) * 10, Math.min(attendancePage, attendancePageCount) * 10);
  const allAttendanceRows = Array.isArray(data) ? data : [];
  const completedAttendanceRows = allAttendanceRows.filter((row) => row.check_out_at);
  const attendanceTotalMinutes = completedAttendanceRows.reduce((total, row) => total + Math.max(0, Math.round((new Date(row.check_out_at) - new Date(row.check_in_at)) / 60000)), 0);
  const allExpenseRows = Array.isArray(data) ? data : [];
  const expenseRows = useMemo(() => {
    const query = expenseFilters.search.trim().toLowerCase();
    return allExpenseRows.filter((expense) => {
      const expenseDate = dateKey(expense.expense_date);
      const matchesSearch = !query || [expense.user_name, expense.category, expense.notes, expense.review_note]
        .some((value) => String(value || '').toLowerCase().includes(query));
      return matchesSearch
        && (!expenseFilters.status || expense.status === expenseFilters.status)
        && (!expenseFilters.category || expense.category === expenseFilters.category)
        && (!expenseFilters.dateFrom || expenseDate >= expenseFilters.dateFrom)
        && (!expenseFilters.dateTo || expenseDate <= expenseFilters.dateTo);
    }).sort((a, b) => dateKey(b.expense_date).localeCompare(dateKey(a.expense_date)) || new Date(b.created_at) - new Date(a.created_at));
  }, [allExpenseRows, expenseFilters]);
  const expensePageCount = Math.max(1, Math.ceil(expenseRows.length / 10));
  const visibleExpenseRows = expenseRows.slice((Math.min(expensePage, expensePageCount) - 1) * 10, Math.min(expensePage, expensePageCount) * 10);
  const expenseTotal = allExpenseRows.reduce((total, expense) => total + Number(expense.amount || 0), 0);
  const pendingExpenseCount = allExpenseRows.filter((expense) => expense.status === 'pending').length;
  const approvedExpenseCount = allExpenseRows.filter((expense) => expense.status === 'approved').length;
  useEffect(() => { setExpensePage(1); }, [expenseFilters]);
  const filteredActivityRows = useMemo(() => {
    const query = activityFilters.search.trim().toLowerCase();
    return activityRows.filter((row) => {
      const rowDate = dateKey(row.activity_date);
      const matchesSearch = !query || [row.user_name, row.title, row.details, row.activity_type]
        .some((value) => String(value || '').toLowerCase().includes(query));
      return matchesSearch
        && (!activityFilters.type || row.activity_type === activityFilters.type)
        && (!activityFilters.status || row.status === activityFilters.status)
        && (!activityFilters.dateFrom || rowDate >= activityFilters.dateFrom)
        && (!activityFilters.dateTo || rowDate <= activityFilters.dateTo);
    }).sort((a, b) => dateKey(b.activity_date).localeCompare(dateKey(a.activity_date)));
  }, [activityRows, activityFilters]);
  const reportActivityDaily = useMemo(() => {
    const { startDate, endDate } = reportDateRange(reportPeriod, reportAnchorDate);
    const start = new Date(`${startDate}T12:00:00`);
    const end = new Date(`${endDate}T12:00:00`);
    const bucketCount = reportPeriod === 'year' ? 12 : reportPeriod === 'month' ? 5 : 7;
    const buckets = Array.from({ length: bucketCount }, (_, index) => ({
      label: reportPeriod === 'year' ? new Date(start.getFullYear(), index, 1).toLocaleDateString(undefined, { month: 'short' }) : reportPeriod === 'month' ? `Week ${index + 1}` : new Date(start.getFullYear(), start.getMonth(), start.getDate() + index).toLocaleDateString(undefined, { weekday: 'short' }),
      visits: 0,
      attendance: 0,
      expenses: 0,
    }));
    activityRows.forEach((row) => {
      const key = dateKey(row.activity_date);
      if (!key || key < startDate || key >= endDate) return;
      const date = new Date(`${key}T12:00:00`);
      const index = reportPeriod === 'year' ? date.getMonth() : reportPeriod === 'month' ? Math.min(4, Math.floor((date.getDate() - 1) / 7)) : Math.floor((date - start) / 86400000);
      if (index < 0 || index >= bucketCount) return;
      if (row.activity_type === 'visit') buckets[index].visits += 1;
      if (row.activity_type === 'attendance') buckets[index].attendance += 1;
      if (row.activity_type === 'expense') buckets[index].expenses += Number(row.amount || 0);
    });
    return buckets;
  }, [activityRows, reportPeriod, reportAnchorDate]);
  const selectedPeriodRows = useMemo(() => {
    const { startDate, endDate } = reportDateRange(reportPeriod, reportAnchorDate);
    return activityRows.filter((row) => { const key = dateKey(row.activity_date); return key >= startDate && key < endDate; });
  }, [activityRows, reportPeriod, reportAnchorDate]);
  const dashboardActivityRows = useMemo(() => {
    const { startDate, endDate } = reportDateRange('week', localDate());
    return activityRows.filter((row) => { const key = dateKey(row.activity_date); return key >= startDate && key < endDate; });
  }, [activityRows]);
  const dashboardActivityDaily = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const { startDate } = reportDateRange('week', localDate());
    const start = new Date(`${startDate}T12:00:00`);
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    const key = dateKey(date);
    const rows = dashboardActivityRows.filter((row) => dateKey(row.activity_date) === key);
    return {
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      visits: rows.filter((row) => row.activity_type === 'visit').length,
      attendance: rows.filter((row) => row.activity_type === 'attendance').length,
      expenses: rows.filter((row) => row.activity_type === 'expense').reduce((sum, row) => sum + Number(row.amount || 0), 0),
    };
  }), [dashboardActivityRows]);
  const dashboardVisitStatuses = useMemo(() => {
    const labels = { completed: 'Completed', in_progress: 'In progress', planned: 'Planned', cancelled: 'Cancelled' };
    return Object.entries(dashboardActivityRows.filter((row) => row.activity_type === 'visit').reduce((counts, row) => ({ ...counts, [row.status]: (counts[row.status] || 0) + 1 }), {}))
      .map(([status, value]) => ({ label: labels[status] || status, value }));
  }, [dashboardActivityRows]);
  const dashboardExpenseCategories = useMemo(() => Object.entries(dashboardActivityRows.filter((row) => row.activity_type === 'expense').reduce((totals, row) => ({ ...totals, [row.title || 'Other']: (totals[row.title || 'Other'] || 0) + Number(row.amount || 0) }), {}))
    .map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 6), [dashboardActivityRows]);
  const reportBreakdowns = useMemo(() => {
    const { startDate, endDate } = reportDateRange(reportPeriod, reportAnchorDate);
    const rows = selectedPeriodRows;
    const grouped = (source, keyFor, valueFor = () => 1) => Object.entries(source.reduce((result, row) => { const key = keyFor(row); result[key] = (result[key] || 0) + valueFor(row); return result; }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    return {
      visits: grouped(rows.filter((row) => row.activity_type === 'visit'), (row) => ({ completed: 'Completed', in_progress: 'In progress', planned: 'Planned', cancelled: 'Cancelled' }[row.status] || row.status)),
      expenses: grouped(rows.filter((row) => row.activity_type === 'expense'), (row) => row.title || 'Other', (row) => Number(row.amount || 0)).slice(0, 6),
      attendance: grouped(rows.filter((row) => row.activity_type === 'attendance'), (row) => row.status === 'completed' ? 'Checked out' : 'On shift'),
    };
  }, [selectedPeriodRows]);
  const reportVizRows = useMemo(() => {
    return selectedPeriodRows;
  }, [selectedPeriodRows]);
  const scatterPoints = useMemo(() => {
    const byRep = dashboardActivityRows.reduce((result, row) => {
      const name = row.user_name || 'Representative';
      result[name] ||= { label: name, x: 0, y: 0 };
      if (row.activity_type === 'visit') result[name].x += 1;
      if (row.activity_type === 'expense') result[name].y += Number(row.amount || 0);
      return result;
    }, {});
    return Object.values(byRep).slice(0, 30);
  }, [dashboardActivityRows]);
  const reportScatterPoints = useMemo(() => {
    const byRep = reportVizRows.reduce((result, row) => {
      const name = row.user_name || 'Representative';
      result[name] ||= { label: name, x: 0, y: 0 };
      if (row.activity_type === 'visit') result[name].x += 1;
      if (row.activity_type === 'expense') result[name].y += Number(row.amount || 0);
      return result;
    }, {});
    return Object.values(byRep).slice(0, 30);
  }, [reportVizRows]);
  const expenseHistogram = useMemo(() => {
    const amounts = dashboardActivityRows.filter((row) => row.activity_type === 'expense').map((row) => Number(row.amount || 0)).filter(Number.isFinite);
    if (!amounts.length) return [];
    const min = Math.min(...amounts); const max = Math.max(...amounts); const width = Math.max(1, (max - min) / 5);
    return Array.from({ length: 5 }, (_, index) => {
      const from = min + index * width; const to = index === 4 ? max : from + width;
      return { label: `${money(from)}–${money(to)}`, value: amounts.filter((amount) => amount >= from && (index === 4 ? amount <= to : amount < to)).length };
    });
  }, [dashboardActivityRows]);
  const reportExpenseHistogram = useMemo(() => {
    const amounts = reportVizRows.filter((row) => row.activity_type === 'expense').map((row) => Number(row.amount || 0)).filter(Number.isFinite);
    if (!amounts.length) return [];
    const min = Math.min(...amounts); const max = Math.max(...amounts); const width = Math.max(1, (max - min) / 5);
    return Array.from({ length: 5 }, (_, index) => {
      const from = min + index * width; const to = index === 4 ? max : from + width;
      return { label: `${money(from)}–${money(to)}`, value: amounts.filter((amount) => amount >= from && (index === 4 ? amount <= to : amount < to)).length };
    });
  }, [reportVizRows]);
  const activityPageCount = Math.max(1, Math.ceil(filteredActivityRows.length / 10));
  const visibleActivityRows = filteredActivityRows.slice((Math.min(activityPage, activityPageCount) - 1) * 10, Math.min(activityPage, activityPageCount) * 10);
  useEffect(() => { setActivityPage(1); }, [activityFilters]);
  const renderActivityLog = () => <Card className="ff-visits-table-card">
    <div className="ff-section-heading"><div><h2>Field activity</h2><p>Visits, attendance, and expense records visible to your account.</p></div></div>
    <div className="ff-visits-filters" aria-label="Filter field activity">
      <label className="ff-visit-search"><Search size={16} /><input name="search" value={activityFilterDraft.search} onChange={updateActivityFilter} placeholder="Search representative or activity" aria-label="Search field activity" /></label>
      <select name="type" value={activityFilterDraft.type} onChange={updateActivityFilter} aria-label="Filter by activity type"><option value="">All activity types</option><option value="visit">Visits</option><option value="attendance">Attendance</option><option value="expense">Expenses</option></select>
      <select name="status" value={activityFilterDraft.status} onChange={updateActivityFilter} aria-label="Filter field activity by status"><option value="">All statuses</option>{['planned', 'in_progress', 'completed', 'pending', 'approved', 'rejected', 'cancelled'].map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}</select>
      <label className="ff-visit-date-filter">From<input type="date" name="dateFrom" value={activityFilterDraft.dateFrom} onChange={updateActivityFilter} aria-label="Activity date from" /></label>
      <label className="ff-visit-date-filter">To<input type="date" name="dateTo" value={activityFilterDraft.dateTo} onChange={updateActivityFilter} aria-label="Activity date to" /></label>
      <button type="button" className="ff-secondary" onClick={applyActivityFilters}><Filter size={15} />Filter</button>
      <button type="button" className="ff-secondary" onClick={resetActivityFilters}><RotateCcw size={15} />Reset</button>
    </div>
    <Table rows={visibleActivityRows} empty={activityRows.length ? 'No activity matches these filters.' : 'No field activity records yet.'} columns={[
      { label: 'Type', render: (row) => row.activity_type.replace(/^./, (letter) => letter.toUpperCase()) },
      { label: 'Date', render: (row) => displayDate(row.activity_date) },
      { label: 'Representative', key: 'user_name' },
      { label: 'Record', key: 'title' },
      { label: 'Details', render: (row) => row.details || '—' },
      { label: 'Status', render: (row) => <span className={`ff-status ${row.status}`}>{row.status.replace('_', ' ')}</span> },
      { label: 'Amount', render: (row) => row.amount == null ? '—' : money(row.amount) },
    ]} />
    {!loading && <div className="ff-visits-pagination"><span>Showing {filteredActivityRows.length ? (Math.min(activityPage, activityPageCount) - 1) * 10 + 1 : 0}–{Math.min(Math.min(activityPage, activityPageCount) * 10, filteredActivityRows.length)} of {filteredActivityRows.length}</span><div><button type="button" className="ff-secondary" disabled={activityPage <= 1} onClick={() => setActivityPage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {Math.min(activityPage, activityPageCount)} of {activityPageCount}</span><button type="button" className="ff-secondary" disabled={activityPage >= activityPageCount} onClick={() => setActivityPage((page) => Math.min(activityPageCount, page + 1))}>Next</button></div></div>}
  </Card>;
  const downloadFieldReport = async () => {
    setExportingReport(true);
    try {
      const range = reportDateRange(reportPeriod, reportAnchorDate);
      const periodName = { week: 'Weekly', month: 'Monthly', year: 'Yearly' }[reportPeriod];
      const reportRows = activityRows.filter((row) => { const key = dateKey(row.activity_date); return key >= range.startDate && key < range.endDate; });
      const tableRows = reportRows.map((row) => `<tr><td>${escapeHtml(row.activity_type)}</td><td>${escapeHtml(displayDate(row.activity_date))}</td><td>${escapeHtml(row.user_name)}</td><td>${escapeHtml(row.title)}</td><td>${escapeHtml(row.status.replace('_', ' '))}</td><td>${row.amount == null ? '—' : escapeHtml(money(row.amount))}</td><td>${escapeHtml(row.details || '—')}</td></tr>`).join('');
      const page = `<h1>${periodName} Field Report</h1><p><strong>Period:</strong> ${escapeHtml(displayDate(range.startDate))} to ${escapeHtml(displayDate(new Date(new Date(`${range.endDate}T12:00:00`).setDate(new Date(`${range.endDate}T12:00:00`).getDate() - 1))))}</p><h2>Summary</h2><table><tbody><tr><th>Customer visits</th><td>${reportMetrics.visits?.total || 0}</td><th>Completed</th><td>${reportMetrics.visits?.completed || 0}</td></tr><tr><th>Attendance days</th><td>${reportMetrics.attendance?.days || 0}</td><th>Representatives</th><td>${reportMetrics.attendance?.people || 0}</td></tr><tr><th>Expense claims</th><td>${reportMetrics.expenses?.claims || 0}</td><th>Expense amount</th><td>${escapeHtml(money(reportMetrics.expenses?.amount))}</td></tr><tr><th>Pending expenses</th><td colspan="3">${reportMetrics.expenses?.pending || 0}</td></tr></tbody></table><h2>Activity records</h2><table><thead><tr><th>Type</th><th>Date</th><th>Representative</th><th>Record</th><th>Status</th><th>Amount</th><th>Details</th></tr></thead><tbody>${tableRows || '<tr><td colspan="7">No activity records for this period.</td></tr>'}</tbody></table>`;
      const blob = await createPdfBlob({ header_html: '<strong>Field Force Management</strong>', pages: [page], footer_html: '<p>Generated from Field Reports.</p>' });
      saveBlob(blob, safeFilename(`Field-Report-${reportPeriod}-${reportAnchorDate}`));
      toast.success('Field report PDF downloaded.');
    } catch (error) {
      toast.error(error.message || 'Unable to download the field report.');
    } finally { setExportingReport(false); }
  };

  return <main className="field-force-page">
    <header className="ff-page-head"><div><span className="eyebrow">FIELD FORCE MANAGEMENT</span><h1>{title}</h1><p>{subtitle}</p></div><div className="ff-page-head-actions">{section === 'visits' && canCreateVisits && <button type="button" className="ff-primary" onClick={() => openVisitModal()}><Plus size={16} />Plan Visit</button>}{section === 'expenses' && canCreateExpenses && <button type="button" className="ff-primary" onClick={openExpenseModal}><Plus size={16} />Add Expense</button>}{section === 'reports' && <button type="button" className="ff-primary" onClick={downloadFieldReport} disabled={loading || exportingReport}><Download size={16} />{exportingReport ? 'Preparing PDF…' : 'Download PDF'}</button>}<button type="button" className="ff-refresh" onClick={load} disabled={loading}><RefreshCw size={16} className={loading ? 'ff-spin' : ''} />Refresh</button></div></header>
    {loading && !data ? <Card><Empty>Loading field force data…</Empty></Card> : <>
      {section === 'dashboard' && <>
        <div className="ff-metrics-grid">
          <Metric icon={MapPin} label="Visits logged" value={data?.visits?.total || 0} hint={`${data?.visits?.completed || 0} completed`} />
          <Metric icon={Clock3} label="Attendance today" value={data?.attendance?.today || 0} hint={`${data?.attendance?.currently_out || 0} still checked in`} tone="violet" />
          <Metric icon={DollarSign} label="Expenses pending" value={data?.expenses?.pending || 0} hint={money(data?.expenses?.pending_amount)} tone="amber" />
          <Metric icon={Users} label="Field teams" value={data?.teams || 0} hint={`${data?.representatives || 0} assigned representatives`} tone="green" />
        </div>
        <div className="ff-analytics-grid">
          <TrendChart title="Visits this week" hint="Field visits by day" points={dashboardActivityDaily.map((point) => ({ label: point.label, value: point.visits }))} valueLabel={(value) => String(value)} />
          <TrendChart title="Attendance this week" hint="Field check-ins by day" points={dashboardActivityDaily.map((point) => ({ label: point.label, value: point.attendance }))} valueLabel={(value) => String(value)} />
          <TrendChart title="Expenses this week" hint="Submitted expense amounts by day" points={dashboardActivityDaily.map((point) => ({ label: point.label, value: point.expenses }))} valueLabel={money} />
        </div>
        <div className="ff-analytics-grid ff-breakdown-grid"><BreakdownChart title="Visit status" hint="Status of visible field visits" items={dashboardVisitStatuses} /><BreakdownChart title="Expenses by category" hint="Submitted amounts by expense type" items={dashboardExpenseCategories} valueLabel={money} /></div>
        <div className="ff-analytics-grid ff-viz-grid"><LineChart title="Visit trend line" hint="Daily visits this week" points={dashboardActivityDaily.map((point) => ({ label: point.label, value: point.visits }))} /><PieChart title="Visit status share" hint="This week's share of visits by status" items={dashboardVisitStatuses} /><HistogramChart title="Expense histogram" hint="This week's claim amounts" bins={expenseHistogram} /><ScatterChart title="Representative comparison" hint="This week's visit count versus submitted expenses" points={scatterPoints} /><NetworkChart title="Team activity network" hint="Representative connections this week" rows={dashboardActivityRows} /></div>
        <Card><div className="ff-section-heading"><div><h2>Today's field work</h2><p>Keep customer visits, attendance, and expenses up to date.</p></div><Activity size={21} /></div><div className="ff-dashboard-steps"><span><CheckCircle2 size={18} /> Check in at your assigned customer</span><span><LocateFixed size={18} /> Share GPS while working</span><span><Store size={18} /> Record each customer visit</span></div></Card>
        {renderActivityLog()}
      </>}

      {section === 'team' && <div className="ff-two-col">
        {isAdmin && <Card><div className="ff-section-heading"><div><h2>{editingTeam ? 'Edit field team' : 'Create a field team'}</h2><p>Assign one or several active non-admin users to a crew.</p></div><Users size={20} /></div>
          <form className="ff-form" onSubmit={saveTeam}><Field label="Team name"><input required maxLength="140" value={teamForm.name} onChange={(event) => setTeamForm({ ...teamForm, name: event.target.value })} placeholder="North Chennai Crew" /></Field><Field label="Description"><textarea rows="3" value={teamForm.description} onChange={(event) => setTeamForm({ ...teamForm, description: event.target.value })} placeholder="Area, focus, or crew notes" /></Field>
            <div className="ff-member-picker"><strong>Select representatives <small>({teamForm.userIds.filter((id) => id === currentUserId).length} selected)</small></strong>{selfUserOptions.length ? selfUserOptions.map((person) => <label key={person.user_id || person.id} className="ff-member-option"><input type="checkbox" checked={teamForm.userIds.includes(person.user_id || person.id)} onChange={() => toggleMember(person.user_id || person.id)} /><span><b>{person.user_name || person.name}</b><small>{person.role_name || 'Current user'}{person.email ? ` · ${person.email}` : ''}</small></span></label>) : <Empty>Unable to identify the current user.</Empty>}</div>
            <Field label="Team lead (optional)"><select value={teamForm.leadUserId} disabled={!teamForm.userIds.length} onChange={(event) => setTeamForm({ ...teamForm, leadUserId: event.target.value })}><option value="">No team lead</option>{selfUserOptions.map((person) => <option key={person.user_id || person.id} value={person.user_id || person.id}>{person.user_name || person.name} · {person.role_name || 'Current user'}</option>)}</select></Field>
            <div className="ff-form-actions"><button className="ff-primary" disabled={saving || !teamForm.userIds.length}><Save size={15} />{editingTeam ? 'Save team' : 'Create team'}</button>{editingTeam && <button type="button" className="ff-secondary" onClick={() => { setEditingTeam(null); setTeamForm({ name: '', description: '', userIds: [], leadUserId: '' }); }}>Cancel</button>}</div>
          </form></Card>}
        <Card className="ff-wide"><div className="ff-section-heading"><div><h2>Teams and crews</h2><p>One-person and multi-person teams are both supported.</p></div></div>
          {loading ? <Empty>Loading teams…</Empty> : <div className="ff-team-grid">{(data || []).map((team) => { const lead = (team.members || []).find((member) => member.user_id === team.lead_user_id); return <article className="ff-team-card" key={team.team_id}><div><h3>{team.name}</h3><p>{team.description || 'No description'}</p></div>{lead && <div className="ff-team-lead"><ShieldCheck size={14} /><span><b>{lead.user_name}</b><small>Team lead · {lead.role_name}</small></span></div>}<strong>{team.members?.length || 0} members</strong><div className="ff-avatar-list">{(team.members || []).slice(0, 5).map((member) => <span title={`${member.user_name}${member.role_name ? ` · ${member.role_name}` : ''}`} key={member.user_id}>{member.user_name?.slice(0, 1)?.toUpperCase()}</span>)}</div>{isAdmin && <footer><button type="button" onClick={() => editTeam(team)}><Pencil size={14} /> Edit</button><button type="button" className="ff-danger-text" onClick={() => deleteTeam(team)}><Trash2 size={14} /> Delete</button></footer>}</article>; })}{!data?.length && <Empty>Create a crew to start assigning field representatives.</Empty>}</div>}
        </Card>
      </div>}

      {section === 'gps' && <>
        {!isAdmin && <Card className="ff-gps-control"><div><span className={`ff-live-dot ${tracking ? 'on' : ''}`} /><div><h2>{tracking ? 'Location sharing is on' : 'Location sharing is paused'}</h2><p>When on, this page records your current position every {settingsForm.locationCaptureIntervalSeconds} seconds. Keep this page open while sharing.</p></div></div>{tracking ? <button className="ff-secondary" onClick={() => setTracking(false)}>Stop sharing</button> : <button className="ff-primary" onClick={startTracking}><LocateFixed size={15} />Start sharing</button>}</Card>}
        {canViewTeamLocations && <Card><div className="ff-section-heading"><div><h2>Find a representative near a customer</h2><p>Enter the customer's map coordinates to rank representatives by their latest shared location.</p></div><MapPin size={20} /></div><div className="ff-inline-fields ff-nearby-fields"><Field label="Customer latitude"><input type="number" min="-90" max="90" step="any" placeholder="13.0827" value={customerLocation.latitude} onChange={(event) => setCustomerLocation((current) => ({ ...current, latitude: event.target.value }))} /></Field><Field label="Customer longitude"><input type="number" min="-180" max="180" step="any" placeholder="80.2707" value={customerLocation.longitude} onChange={(event) => setCustomerLocation((current) => ({ ...current, longitude: event.target.value }))} /></Field></div>{customerLocation.latitude && customerLocation.longitude && <p className="ff-note">Distance is approximate straight-line distance. Open directions for the driving route.</p>}</Card>}
        <Card><div className="ff-section-heading"><div><h2>{canViewTeamLocations ? 'Team locations' : 'Your latest shared location'}</h2><p>{canViewTeamLocations ? 'Locations refresh every 30 seconds. Representatives must start sharing from their own account.' : 'Your latest GPS point visible to your manager.'}</p><small className="ff-note">Address labels by Google Maps.</small></div><MapPin size={20} /></div><Table rows={nearestRepresentatives} empty="No locations have been shared yet. Representatives need to start sharing from the GPS page." columns={[{ label: 'Representative', key: 'user_name' }, { label: 'Last update', render: (row) => <span className={`ff-location-freshness ${Date.now() - new Date(row.recorded_at).getTime() > 15 * 60000 ? 'stale' : ''}`} title={dateTime(row.recorded_at)}>{locationAge(row.recorded_at)}{Date.now() - new Date(row.recorded_at).getTime() > 15 * 60000 ? ' - stale' : ' - recent'}</span> }, { label: 'Team', render: (row) => row.team_names || 'Unassigned' }, { label: 'Location', render: (row) => row.location_name || `${Number(row.latitude).toFixed(5)}, ${Number(row.longitude).toFixed(5)}` }, ...(canViewTeamLocations && customerLocation.latitude && customerLocation.longitude ? [{ label: 'Approx. distance', render: (row) => row.distanceKm == null ? 'Not available' : `${row.distanceKm.toFixed(1)} km` }] : []), { label: 'Map', render: (row) => <a target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${row.latitude},${row.longitude}`}>View location</a> }, ...(canViewTeamLocations && customerLocation.latitude && customerLocation.longitude ? [{ label: 'Dispatch', render: (row) => <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&origin=${row.latitude},${row.longitude}&destination=${customerLocation.latitude},${customerLocation.longitude}&travelmode=driving`}>Directions</a> }] : [])]} /></Card>
      </>}

      {section === 'visits' && <>
        <div className="ff-visits-toolbar"><div><h2>Visit plans and check-in records</h2><p>Choose a representative and customer, plan the visit, then capture check-in and check-out.</p></div></div>
        <div className="ff-metrics-grid"><Metric icon={Store} label="Total visits" value={visitMetrics.total} /><Metric icon={CalendarDays} label="Planned" value={visitMetrics.planned} tone="amber" /><Metric icon={Clock3} label="In progress" value={visitMetrics.active} tone="violet" /><Metric icon={UserCheck} label="Completed" value={visitMetrics.completed} tone="green" /></div>
        <Card className="ff-visits-table-card">
          <div className="ff-visits-filters">
            <label className="ff-visit-search"><Search size={16} /><input name="search" value={visitFilterDraft.search} onChange={updateVisitFilter} placeholder="Search customer, representative, notes" aria-label="Search visits" /></label>
            <select name="status" value={visitFilterDraft.status} onChange={updateVisitFilter} aria-label="Filter visits by status"><option value="">All statuses</option><option value="planned">Planned</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Inactive</option></select>
            {users.length > 1 && <select name="representative" value={visitFilterDraft.representative} onChange={updateVisitFilter} aria-label="Filter by representative"><option value="">All representatives</option>{users.map((person) => <option key={person.user_id} value={person.user_id}>{person.user_name}</option>)}</select>}
            <label className="ff-visit-date-filter">From<input type="date" name="dateFrom" value={visitFilterDraft.dateFrom} onChange={updateVisitFilter} aria-label="Visit date from" /></label>
            <label className="ff-visit-date-filter">To<input type="date" name="dateTo" value={visitFilterDraft.dateTo} onChange={updateVisitFilter} aria-label="Visit date to" /></label>
            <button type="button" className="ff-secondary" onClick={() => { setVisitFilters({ ...visitFilterDraft }); setVisitPage(1); }}><Filter size={15} />Filter</button>
            <button type="button" className="ff-secondary" onClick={() => { const cleared = { search: '', status: '', representative: '', dateFrom: '', dateTo: '' }; setVisitFilterDraft(cleared); setVisitFilters(cleared); setVisitPage(1); }}><RotateCcw size={15} />Reset</button>
          </div>
          <div className="ff-table-wrap"><table className="ff-table ff-visits-table"><thead><tr><th>Customer / Shop</th><th>Representative</th><th>Visit Date</th><th>Purpose</th><th>Check-in</th><th>Check-out</th><th>Check-in GPS</th><th>Customer Route</th><th>Total Time</th><th>Review / Outcome</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {loading ? <tr><td colSpan="12" className="ff-visits-empty">Loading visits…</td></tr> : visibleVisitRows.length === 0 ? <tr><td colSpan="12" className="ff-visits-empty">{visitRows.length ? 'No visits match these filters.' : 'No visits yet. Select Plan Visit to create one.'}</td></tr> : visibleVisitRows.map((visit) => <tr key={visit.visit_id}>
              <td><b>{visit.customer_name}</b><small>{visit.customer_address || 'Address not added'}</small></td><td>{visit.user_name || '—'}</td><td>{displayDate(visit.planned_date)}</td><td className="ff-visit-purpose">{visit.notes || '—'}</td><td>{dateTime(visit.check_in_at)}</td><td>{dateTime(visit.check_out_at)}</td><td>{visit.check_in_latitude != null && visit.check_in_longitude != null ? <a className="ff-visit-map-link" href={`https://maps.google.com/?q=${visit.check_in_latitude},${visit.check_in_longitude}`} target="_blank" rel="noreferrer" title={`Check-in GPS: ${visit.check_in_latitude}, ${visit.check_in_longitude}`}><MapPin size={14} />View map</a> : '—'}</td><td>{visit.customer_latitude != null && visit.customer_longitude != null ? <button type="button" className="ff-visit-map-link" onClick={() => openCustomerDirections(visit.customer_latitude, visit.customer_longitude)} title={`Directions to ${visit.customer_name}`}><Route size={14} />Directions</button> : <span className="ff-customer-no-gps">Customer GPS not set</span>}</td><td>{visitDuration(visit.check_in_at, visit.check_out_at) || (visit.status === 'in_progress' ? 'In progress' : '—')}</td><td className="ff-visit-purpose">{visit.outcome || (visit.contact_name ? `Met ${visit.contact_name}` : '—')}{visit.follow_up_date && <small>Follow-up: {displayDate(visit.follow_up_date)}</small>}</td><td><span className={`ff-status ${visit.is_active === false || visit.status === 'cancelled' ? 'cancelled' : visit.status}`}>{visit.is_active === false || visit.status === 'cancelled' ? 'Inactive' : visit.status.replace('_', ' ')}</span></td>
              <td><div className="ff-visit-actions">{canEditVisits ? <><button type="button" className="ff-visit-edit" title={!isAdmin && visit.status !== 'planned' && visit.status !== 'cancelled' ? 'Only an admin can edit a visit after it has started or completed' : 'Edit visit'} disabled={!isAdmin && visit.status !== 'planned' && visit.status !== 'cancelled'} onClick={() => openVisitModal(visit)}><Pencil size={16} /></button><button type="button" className={`ff-visit-toggle ${visit.is_active === false || visit.status === 'cancelled' ? 'is-inactive' : 'is-active'}`} title={visit.is_active === false || visit.status === 'cancelled' ? 'Mark active' : 'Mark inactive'} aria-label={visit.is_active === false || visit.status === 'cancelled' ? 'Mark active' : 'Mark inactive'} disabled={!isAdmin && visit.status !== 'planned' && visit.status !== 'cancelled'} onClick={() => toggleVisitActive(visit)}>{visit.is_active === false || visit.status === 'cancelled' ? <ToggleLeft size={19} /> : <ToggleRight size={19} />}</button></> : <><button type="button" className="ff-visit-edit" disabled title="Edit access is required"><Pencil size={16} /></button><button type="button" className={`ff-visit-toggle ${visit.is_active === false || visit.status === 'cancelled' ? 'is-inactive' : 'is-active'}`} disabled title="Edit access is required">{visit.is_active === false || visit.status === 'cancelled' ? <ToggleLeft size={19} /> : <ToggleRight size={19} />}</button></>}{canEditVisits && visit.status === 'planned' && visit.is_active !== false && visit.user_id === currentUserId && <button type="button" className="ff-visit-checkin" disabled={saving} onClick={() => checkInVisit(visit)}><MapPin size={14} />Check in</button>}{canEditVisits && visit.status === 'in_progress' && visit.user_id === currentUserId && <button type="button" className="ff-visit-checkout" disabled={saving} onClick={() => completeVisit(visit)}><Check size={14} />Check out</button>}</div></td>
            </tr>)}
          </tbody></table></div>
          {!loading && <div className="ff-visits-pagination"><span>Showing {visitRows.length ? (Math.min(visitPage, visitPageCount) - 1) * 10 + 1 : 0}–{Math.min(Math.min(visitPage, visitPageCount) * 10, visitRows.length)} of {visitRows.length}</span><div><button type="button" className="ff-secondary" disabled={visitPage <= 1} onClick={() => setVisitPage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {Math.min(visitPage, visitPageCount)} of {visitPageCount}</span><button type="button" className="ff-secondary" disabled={visitPage >= visitPageCount} onClick={() => setVisitPage((page) => Math.min(visitPageCount, page + 1))}>Next</button></div></div>}
        </Card>
        {visitModalOpen && <div className="ff-visit-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setVisitModalOpen(false); }}><section className="ff-visit-modal" role="dialog" aria-modal="true" aria-labelledby="visit-modal-title"><header><div><span className="eyebrow">FIELD FORCE VISIT</span><h2 id="visit-modal-title">{editingVisit ? 'Edit Visit Plan' : 'Plan a Visit'}</h2></div><button type="button" aria-label="Close" onClick={() => setVisitModalOpen(false)}><X size={19} /></button></header><form className="ff-form" onSubmit={saveVisit}>
          <Field label="Representative"><select required value={visitForm.assignedTo || currentUserId} disabled={!canAssignVisits} onChange={(event) => setVisitForm({ ...visitForm, assignedTo: event.target.value })}>{selfUserOptions.map((person) => <option key={person.user_id || person.id} value={person.user_id || person.id}>{person.user_name || person.name} · {person.role_name || 'Current user'}</option>)}</select></Field>
          <Field label={editingVisit ? 'Customer / shop' : 'Customer / shops (select one or more)'}><div className="ff-customer-multi-select">{visitCustomers.map((customer) => <label key={customer.customer_id}><input type={editingVisit ? 'radio' : 'checkbox'} name="visitCustomers" checked={visitForm.customerIds.includes(customer.customer_id)} onChange={() => toggleVisitCustomer(customer.customer_id)} /><span><b>{customer.shop_name || customer.customer_name}</b><small>{customer.customer_name}{customer.address ? ` · ${customer.address}` : ''}</small></span></label>)}</div></Field>
          {visitForm.customerIds.length > 0 && <p className="ff-note">{visitForm.customerIds.length} customer{visitForm.customerIds.length === 1 ? '' : 's'} selected. Each will be saved as a separate visit record.</p>}
          {!visitCustomers.length && <p className="ff-note">No active customers found. Add customers on the Customers page before planning visits.</p>}
          <Field label="Visit date"><input type="date" required value={visitForm.plannedDate} onChange={(event) => setVisitForm({ ...visitForm, plannedDate: event.target.value })} /></Field>
          <Field label="Visit purpose / notes"><textarea rows="4" maxLength="4000" required value={visitForm.notes} onChange={(event) => setVisitForm({ ...visitForm, notes: event.target.value })} placeholder="Why is this visit needed? What should the representative discuss or follow up on?" /></Field>
          <footer><button type="button" className="ff-secondary" onClick={() => setVisitModalOpen(false)}>Cancel</button><button type="submit" className="ff-primary" disabled={saving || !visitForm.customerIds.length || !visitForm.assignedTo || !visitForm.notes.trim()}><CalendarDays size={15} />{editingVisit ? 'Save Changes' : `Plan ${visitForm.customerIds.length || ''} Visit${visitForm.customerIds.length === 1 ? '' : 's'}`}</button></footer>
        </form></section></div>}
      </>}

      {section === 'attendance' && <>
        <Card className="ff-attendance-control"><div><span className="ff-metric-icon violet"><Clock3 size={20} /></span><div><h2>{attendanceToday?.check_out_at ? 'Shift completed' : attendanceToday ? 'You are checked in' : 'Start your field day'}</h2><p>{attendanceToday ? `Checked in at ${dateTime(attendanceToday.check_in_at)}${attendanceToday.check_out_at ? ` · Checked out at ${dateTime(attendanceToday.check_out_at)}` : ''}` : 'Check in to record today’s attendance and your location.'}</p></div></div>{!attendanceToday ? <button className="ff-primary" onClick={() => checkAttendance('in')}><MapPin size={15} />Check in</button> : !attendanceToday.check_out_at && <button className="ff-secondary" onClick={() => checkAttendance('out')}><Check size={15} />Check out</button>}</Card>
        <div className="ff-metrics-grid" aria-label="Attendance summary">
          <Metric icon={Users} label="Attendance records" value={allAttendanceRows.length} />
          <Metric icon={Clock3} label="Currently checked in" value={allAttendanceRows.filter((row) => !row.check_out_at).length} tone="violet" />
          <Metric icon={CheckCircle2} label="Completed shifts" value={completedAttendanceRows.length} tone="green" />
          <Metric icon={CalendarDays} label="Hours logged" value={durationLabel(attendanceTotalMinutes)} tone="amber" />
        </div>
        <Card className="ff-visits-table-card">
          <div className="ff-section-heading"><div><h2>Attendance log</h2><p>Check-in and check-out places are saved with GPS coordinates.</p></div></div>
          <div className="ff-visits-filters" aria-label="Filter attendance records">
            <label className="ff-visit-search"><Search size={16} /><input name="search" value={attendanceFilterDraft.search} onChange={updateAttendanceFilter} placeholder="Search representative or place" aria-label="Search attendance" /></label>
            <select name="status" value={attendanceFilterDraft.status} onChange={updateAttendanceFilter} aria-label="Filter attendance by status"><option value="">All shifts</option><option value="on_shift">Currently checked in</option><option value="completed">Completed shifts</option></select>
            <label className="ff-visit-date-filter">From<input type="date" name="dateFrom" value={attendanceFilterDraft.dateFrom} onChange={updateAttendanceFilter} aria-label="Attendance date from" /></label>
            <label className="ff-visit-date-filter">To<input type="date" name="dateTo" value={attendanceFilterDraft.dateTo} onChange={updateAttendanceFilter} aria-label="Attendance date to" /></label>
            <button type="button" className="ff-secondary" onClick={applyAttendanceFilters}><Filter size={15} />Filter</button>
            <button type="button" className="ff-secondary" onClick={resetAttendanceFilters}><RotateCcw size={15} />Reset</button>
          </div>
          <Table rows={visibleAttendanceRows} empty={allAttendanceRows.length ? 'No attendance records match these filters.' : 'No attendance records yet.'} columns={[{ label: 'Representative', key: 'user_name' }, { label: 'Date', render: (row) => displayDate(row.attendance_date) }, { label: 'Check in', render: (row) => dateTime(row.check_in_at) }, { label: 'Check-in place', render: (row) => attendancePlace(row.check_in_location_name, row.check_in_latitude, row.check_in_longitude) }, { label: 'Check out', render: (row) => dateTime(row.check_out_at) }, { label: 'Check-out place', render: (row) => attendancePlace(row.check_out_location_name, row.check_out_latitude, row.check_out_longitude) }, { label: 'Hours', render: (row) => attendanceDuration(row.check_in_at, row.check_out_at) }]} />
          {!loading && <div className="ff-visits-pagination"><span>Showing {attendanceRows.length ? (Math.min(attendancePage, attendancePageCount) - 1) * 10 + 1 : 0}–{Math.min(Math.min(attendancePage, attendancePageCount) * 10, attendanceRows.length)} of {attendanceRows.length}</span><div><button type="button" className="ff-secondary" disabled={attendancePage <= 1} onClick={() => setAttendancePage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {Math.min(attendancePage, attendancePageCount)} of {attendancePageCount}</span><button type="button" className="ff-secondary" disabled={attendancePage >= attendancePageCount} onClick={() => setAttendancePage((page) => Math.min(attendancePageCount, page + 1))}>Next</button></div></div>}
        </Card>
      </>}

      {section === 'expenses' && <>
        <div className="ff-metrics-grid" aria-label="Expense summary">
          <Metric icon={DollarSign} label="Expense claims" value={allExpenseRows.length} />
          <Metric icon={Download} label="Total amount" value={money(expenseTotal)} tone="violet" />
          <Metric icon={Clock3} label="Pending review" value={pendingExpenseCount} tone="amber" />
          <Metric icon={CheckCircle2} label="Approved" value={approvedExpenseCount} tone="green" />
        </div>
        <Card className="ff-visits-table-card">
          <div className="ff-section-heading"><div><h2>Expense records</h2><p>{isAdmin ? 'Review and approve representative expenses.' : 'Track your submitted expenses and their review status.'}</p></div></div>
          <div className="ff-visits-filters" aria-label="Filter expenses">
            <label className="ff-visit-search"><Search size={16} /><input name="search" value={expenseFilterDraft.search} onChange={updateExpenseFilter} placeholder="Search representative, category, notes" aria-label="Search expenses" /></label>
            <select name="status" value={expenseFilterDraft.status} onChange={updateExpenseFilter} aria-label="Filter expenses by status"><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
            <select name="category" value={expenseFilterDraft.category} onChange={updateExpenseFilter} aria-label="Filter expenses by category"><option value="">All categories</option>{[...new Set([...settingsForm.expenseCategories, ...allExpenseRows.map((expense) => expense.category)].filter(Boolean))].map((category) => <option key={category} value={category}>{category}</option>)}</select>
            <label className="ff-visit-date-filter">From<input type="date" name="dateFrom" value={expenseFilterDraft.dateFrom} onChange={updateExpenseFilter} aria-label="Expense date from" /></label>
            <label className="ff-visit-date-filter">To<input type="date" name="dateTo" value={expenseFilterDraft.dateTo} onChange={updateExpenseFilter} aria-label="Expense date to" /></label>
            <button type="button" className="ff-secondary" onClick={applyExpenseFilters}><Filter size={15} />Filter</button>
            <button type="button" className="ff-secondary" onClick={resetExpenseFilters}><RotateCcw size={15} />Reset</button>
          </div>
          <Table rows={visibleExpenseRows} empty={allExpenseRows.length ? 'No expenses match these filters.' : 'No expense claims yet. Select Add Expense to create one.'} columns={[
            { label: 'Representative', key: 'user_name' },
            { label: 'Date', render: (row) => displayDate(row.expense_date) },
            { label: 'Category', key: 'category' },
            { label: 'Amount', render: (row) => money(row.amount) },
            { label: 'Notes', render: (row) => row.notes || '—' },
            { label: 'Receipt', render: (row) => row.receipt_url ? <a href={row.receipt_url} target="_blank" rel="noreferrer"><Download size={14} /> View</a> : '—' },
            { label: 'Status', render: (row) => <span className={`ff-status ${row.status}`}>{row.status}</span> },
            { label: 'Actions', render: (row) => <div className="ff-record-actions">{isAdmin && row.status === 'pending' && <><button type="button" className="ff-primary" onClick={() => reviewExpense(row, 'approved')}><Check size={14} />Approve</button><button type="button" className="ff-danger" onClick={() => reviewExpense(row, 'rejected')}>Reject</button></>}{canEditExpenses && <button type="button" className="ff-visit-edit" title="Edit expense" aria-label={`Edit ${row.category} expense`} onClick={() => editExpense(row)}><Pencil size={15} /></button>}{canDeleteExpenses && <button type="button" className="ff-danger" title="Delete expense" aria-label={`Delete ${row.category} expense`} onClick={() => deleteExpense(row)}><Trash2 size={15} /></button>}{!canEditExpenses && !canDeleteExpenses && !(isAdmin && row.status === 'pending') && '—'}</div> },
          ]} />
          {!loading && <div className="ff-visits-pagination"><span>Showing {expenseRows.length ? (Math.min(expensePage, expensePageCount) - 1) * 10 + 1 : 0}–{Math.min(Math.min(expensePage, expensePageCount) * 10, expenseRows.length)} of {expenseRows.length}</span><div><button type="button" className="ff-secondary" disabled={expensePage <= 1} onClick={() => setExpensePage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {Math.min(expensePage, expensePageCount)} of {expensePageCount}</span><button type="button" className="ff-secondary" disabled={expensePage >= expensePageCount} onClick={() => setExpensePage((page) => Math.min(expensePageCount, page + 1))}>Next</button></div></div>}
        </Card>
        {expenseModalOpen && <div className="ff-visit-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpenseModalOpen(false); }}><section className="ff-visit-modal" role="dialog" aria-modal="true" aria-labelledby="expense-modal-title"><header><div><span className="eyebrow">FIELD FORCE EXPENSE</span><h2 id="expense-modal-title">{editingExpense ? 'Edit Expense' : 'Add Expense'}</h2></div><button type="button" aria-label="Close" onClick={() => setExpenseModalOpen(false)}><X size={19} /></button></header><form className="ff-form" onSubmit={createExpense}>
          <Field label="Representative"><select required value={expenseForm.assignedTo || currentUserId} disabled={!expenseCanAssign} onChange={(event) => setExpenseForm({ ...expenseForm, assignedTo: event.target.value })}>{selfUserOptions.map((person) => <option key={person.user_id || person.id} value={person.user_id || person.id}>{person.user_name || person.name} · {person.role_name || 'Current user'}</option>)}</select></Field>
          <div className="ff-inline-fields"><Field label="Expense date"><input required type="date" value={expenseForm.expenseDate} onChange={(event) => setExpenseForm({ ...expenseForm, expenseDate: event.target.value })} /></Field><Field label="Category"><select required value={expenseForm.category} onChange={(event) => setExpenseForm({ ...expenseForm, category: event.target.value })}>{(settingsForm.expenseCategories.length ? settingsForm.expenseCategories : ['Travel', 'Meals', 'Lodging', 'Fuel', 'Other']).map((category) => <option key={category} value={category}>{category}</option>)}</select></Field></div>
          <Field label="Amount"><input required type="number" min="0.01" step="0.01" value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} placeholder="0.00" /></Field>
          <Field label="Notes"><textarea rows="3" value={expenseForm.notes} onChange={(event) => setExpenseForm({ ...expenseForm, notes: event.target.value })} placeholder="Business purpose or details" /></Field>
          <Field label="Receipt link (optional)"><input type="url" value={expenseForm.receiptUrl} onChange={(event) => setExpenseForm({ ...expenseForm, receiptUrl: event.target.value })} placeholder="https://…" /></Field>
          <footer><button type="button" className="ff-secondary" onClick={() => setExpenseModalOpen(false)}>Cancel</button><button className="ff-primary" disabled={saving || !expenseForm.assignedTo}>{editingExpense ? <Save size={15} /> : <Plus size={15} />}{editingExpense ? 'Save Changes' : 'Add Expense'}</button></footer>
        </form></section></div>}
      </>}

      {section === 'reports' && <>
        <Card className="ff-report-controls"><div><div className="ff-section-heading"><div><h2>Choose report period</h2><p>Select a week, month, or year to refresh the report and PDF.</p></div><CalendarDays size={20} /></div><div className="ff-report-periods" role="group" aria-label="Report period">{[['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']].map(([value, label]) => <button key={value} type="button" className={reportPeriod === value ? 'active' : ''} aria-pressed={reportPeriod === value} onClick={() => setReportPeriod(value)}>{label}</button>)}</div></div><Field label={reportPeriod === 'week' ? 'Choose a date in the week' : reportPeriod === 'year' ? 'Choose a year' : 'Choose a month'}><input type={reportPeriod === 'year' ? 'number' : reportPeriod === 'month' ? 'month' : 'date'} min={reportPeriod === 'year' ? '2000' : undefined} max={reportPeriod === 'year' ? '2100' : undefined} value={reportPeriod === 'year' ? reportAnchorDate.slice(0, 4) : reportPeriod === 'month' ? reportAnchorDate.slice(0, 7) : reportAnchorDate} onChange={(event) => { const value = event.target.value; if (!value) return; setReportAnchorDate(reportPeriod === 'year' ? `${value}-01-01` : reportPeriod === 'month' ? `${value}-01` : value); }} /></Field></Card>
        <div className="ff-metrics-grid"><Metric icon={MapPin} label="Customer visits" value={reportMetrics.visits?.total || 0} hint={`${reportMetrics.visits?.completed || 0} completed`} /><Metric icon={Users} label="Attendance days" value={reportMetrics.attendance?.days || 0} hint={`${reportMetrics.attendance?.people || 0} representatives`} tone="violet" /><Metric icon={DollarSign} label="Expense claims" value={reportMetrics.expenses?.claims || 0} hint={money(reportMetrics.expenses?.amount)} tone="amber" /><Metric icon={Clock3} label="Pending claims" value={reportMetrics.expenses?.pending || 0} hint="Awaiting review" tone="green" /></div>
        <div className="ff-analytics-grid"><TrendChart title="Visits by day" hint="Activity inside the selected period" points={reportActivityDaily.map((point) => ({ label: point.label, value: point.visits }))} /><TrendChart title="Expense amount by day" hint="Submitted expenses inside the selected period" points={reportActivityDaily.map((point) => ({ label: point.label, value: point.expenses }))} valueLabel={money} /></div>
        <div className="ff-analytics-grid ff-breakdown-grid"><BreakdownChart title="Visit outcomes" hint="Visits grouped by status" items={reportBreakdowns.visits} /><BreakdownChart title="Attendance status" hint="Attendance sessions grouped by shift status" items={reportBreakdowns.attendance} /><BreakdownChart title="Expense categories" hint="Amount submitted per category" items={reportBreakdowns.expenses} valueLabel={money} /></div>
        <div className="ff-analytics-grid ff-viz-grid"><LineChart title="Visit trend line" hint="Visit activity in the selected period" points={reportActivityDaily.map((point) => ({ label: point.label, value: point.visits }))} /><PieChart title="Visit status share" hint="Share of visits by status" items={reportBreakdowns.visits} /><HistogramChart title="Expense histogram" hint="Claims grouped by amount range" bins={reportExpenseHistogram} /><ScatterChart title="Representative comparison" hint="Visit count versus submitted expenses" points={reportScatterPoints} /><NetworkChart title="Activity network" hint="Representatives connected to their activity types" rows={reportVizRows} /></div>
        {renderActivityLog()}<Card><div className="ff-section-heading"><div><h2>Field activity summary</h2><p>Totals across the records visible to your account.</p></div></div><p className="ff-note">Reports include recorded visits, attendance sessions, and submitted expense amounts. GPS history is retained separately under Location Tracking.</p></Card></>}

      {section === 'settings' && isAdmin && <Card><div className="ff-section-heading"><div><h2>Workspace field rules</h2><p>These settings apply to all field representatives in this workspace.</p></div><Settings2 size={20} /></div><form className="ff-form ff-settings-form" onSubmit={saveSettings}><div className="ff-inline-fields"><Field label="Location update interval (seconds)"><input type="number" min="15" max="3600" value={settingsForm.locationCaptureIntervalSeconds} onChange={(event) => setSettingsForm({ ...settingsForm, locationCaptureIntervalSeconds: Number(event.target.value) })} /></Field><Field label="Geofence radius (meters)"><input type="number" min="10" max="10000" value={settingsForm.geofenceRadiusMeters} onChange={(event) => setSettingsForm({ ...settingsForm, geofenceRadiusMeters: Number(event.target.value) })} /></Field></div><label className="ff-check-field"><input type="checkbox" checked={settingsForm.requireVisitCheckInLocation} onChange={(event) => setSettingsForm({ ...settingsForm, requireVisitCheckInLocation: event.target.checked })} /> Require GPS coordinates for visit check-in</label><div className="ff-stops"><strong>Expense categories</strong>{settingsForm.expenseCategories.map((category, index) => <div className="ff-category-row" key={index}><input value={category} onChange={(event) => updateExpenseCategory(index, event.target.value)} /><button type="button" aria-label="Remove expense category" onClick={() => setSettingsForm((form) => ({ ...form, expenseCategories: form.expenseCategories.filter((_, current) => current !== index) }))}><X size={15} /></button></div>)}<button type="button" className="ff-link-button" onClick={addExpenseCategory}><Plus size={14} />Add category</button></div><button className="ff-primary" disabled={saving}><Save size={15} />Save settings</button></form></Card>}
      {section === 'settings' && !isAdmin && <Card><Empty><ShieldCheck size={17} /> Field Force settings are managed by your Client Admin.</Empty></Card>}
    </>}
  </main>;
}
