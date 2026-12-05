/**
 * frontend/src/pages/platform/shifts/ShiftManagement.jsx
 *
 * Super Admin Dynamic Shift Management page.
 * Includes:
 * 1. "Shift Master" Tab: Dynamic shifts CRUD, 12h timings, active toggle switch, overnight detection.
 * 2. "Staff Roster & Assignments" Tab: Full-width roster of all platform users, department memberships,
 *    current shift schedules, and real-time ON_DUTY / OFF_DUTY duty status.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  Plus,
  Search,
  RefreshCw,
  Users,
  Calendar,
  Moon,
  Sun,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  Power,
  Globe,
  UserCheck,
  Building,
  Filter,
  Check,
  ChevronRight,
  UserX,
  Shuffle,
  RotateCw,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useShiftStore } from '../../../features/shifts/store/useShiftStore';
import CreateEditShiftModal, { formatTime12h } from './CreateEditShiftModal';
import ShiftMembersModal from './ShiftMembersModal';
import DistributeShiftsModal from './DistributeShiftsModal';
import BulkAssignShiftModal from './BulkAssignShiftModal';
import PageHeader from '../../../components/ui/PageHeader';
import SegmentedTabs from '../../../components/ui/SegmentedTabs';
import StatusChip from '../../../components/ui/StatusChip';
import './shifts.css';

export default function ShiftManagement() {
  const {
    shifts,
    isLoading,
    togglingId,
    roster,
    isLoadingRoster,
    departments,
    fetchShifts,
    fetchRoster,
    fetchDepartments,
    toggleShiftStatus,
    deleteShift,
    openMemberModal,
    removeMemberAssignment,
  } = useShiftStore();

  // Top-level Navigation Tab: 'shifts' (Shift Master) | 'roster' (Staff Roster)
  const [activeTab, setActiveTab] = useState('shifts');

  // Shift Master filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState(null);

  // Staff Roster filters
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterDeptFilter, setRosterDeptFilter] = useState('');
  const [rosterShiftFilter, setRosterShiftFilter] = useState('ALL');
  const [rosterDutyFilter, setRosterDutyFilter] = useState('ALL'); // 'ALL' | 'ON_DUTY' | 'OFF_DUTY' | 'UNASSIGNED'

  // Distribute department / multi-select bulk assign
  const [isDistributeOpen, setIsDistributeOpen] = useState(false);
  const [isBulkAssignOpen, setIsBulkAssignOpen] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState(() => new Set());

  // Quick Assign Shift from Roster modal state
  const [quickAssignShiftModalOpen, setQuickAssignShiftModalOpen] = useState(false);
  const [selectedQuickShiftId, setSelectedQuickShiftId] = useState('');

  // Initial Data Fetch
  useEffect(() => {
    fetchShifts(true);
    fetchRoster();
    fetchDepartments();
  }, [fetchShifts, fetchRoster, fetchDepartments]);

  // Derived filtered shifts for Master Tab
  const filteredShifts = useMemo(() => {
    return shifts.filter((shift) => {
      const matchesSearch =
        searchQuery === '' ||
        shift.shift_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        shift.shift_code.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && shift.is_active) ||
        (statusFilter === 'INACTIVE' && !shift.is_active);

      return matchesSearch && matchesStatus;
    });
  }, [shifts, searchQuery, statusFilter]);

  // Derived filtered roster for Roster Tab
  const filteredRoster = useMemo(() => {
    return roster.filter((user) => {
      const q = rosterSearch.toLowerCase();
      const matchesSearch =
        !rosterSearch.trim() ||
        (user.name || user.platform_user_name || '').toLowerCase().includes(q) ||
        (user.email || user.platform_user_email || '').toLowerCase().includes(q);

      const matchesDept =
        !rosterDeptFilter ||
        (user.departments &&
          Array.isArray(user.departments) &&
          user.departments.some((d) => d.department_id === rosterDeptFilter));

      const matchesShift =
        rosterShiftFilter === 'ALL' ||
        (rosterShiftFilter === 'UNASSIGNED' && !user.shift_id) ||
        user.shift_id === rosterShiftFilter;

      const matchesDuty =
        rosterDutyFilter === 'ALL' ||
        user.current_duty_status === rosterDutyFilter;

      return matchesSearch && matchesDept && matchesShift && matchesDuty;
    });
  }, [roster, rosterSearch, rosterDeptFilter, rosterShiftFilter, rosterDutyFilter]);

  const selectedUsers = useMemo(
    () => roster.filter((u) => selectedUserIds.has(u.platform_user_id)),
    [roster, selectedUserIds]
  );
  const allFilteredSelected =
    filteredRoster.length > 0 && filteredRoster.every((u) => selectedUserIds.has(u.platform_user_id));
  const toggleUserSelected = (userId) =>
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  const toggleAllFiltered = () =>
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      filteredRoster.forEach((u) => (allFilteredSelected ? next.delete(u.platform_user_id) : next.add(u.platform_user_id)));
      return next;
    });

  // Shift Master Metrics
  const shiftMetrics = useMemo(() => {
    const total = shifts.length;
    const active = shifts.filter((s) => s.is_active).length;
    const overnight = shifts.filter((s) => s.start_time > s.end_time).length;
    const totalAssigned = shifts.reduce((acc, s) => acc + (s.active_member_count || 0), 0);
    return { total, active, overnight, totalAssigned };
  }, [shifts]);

  // Roster Metrics
  const rosterMetrics = useMemo(() => {
    const totalStaff = roster.length;
    const onDuty = roster.filter((r) => r.is_on_duty).length;
    const offDuty = roster.filter((r) => !r.is_on_duty && r.shift_id).length;
    const unassigned = roster.filter((r) => !r.shift_id).length;
    return { totalStaff, onDuty, offDuty, unassigned };
  }, [roster]);

  const handleOpenCreate = () => {
    setEditingShift(null);
    setIsCreateModalOpen(true);
  };

  const handleOpenEdit = (shift) => {
    setEditingShift(shift);
    setIsCreateModalOpen(true);
  };

  const handleToggleStatus = async (shift) => {
    const res = await toggleShiftStatus(shift.shift_id, shift.is_active);
    if (res.success) {
      toast.success(
        `Shift "${shift.shift_name}" is now ${res.is_active ? 'active' : 'inactive'}.`
      );
      fetchRoster(); // refresh duty roster
    } else {
      toast.error(res.error || 'Failed to toggle shift status.');
    }
  };

  const handleDeleteShift = async (shift) => {
    if (shift.total_member_count > 0) {
      toast.warning(
        `Shift "${shift.shift_name}" has ${shift.total_member_count} employee assignment record(s). To preserve audit history, please deactivate the shift instead.`
      );
      return;
    }

    if (window.confirm(`Are you sure you want to delete shift "${shift.shift_name}"?`)) {
      const res = await deleteShift(shift.shift_id);
      if (res.success) {
        toast.success(`Shift "${shift.shift_name}" deleted.`);
        fetchRoster();
      } else {
        toast.error(res.error || 'Failed to delete shift.');
      }
    }
  };

  const handleRemoveRosterAssignment = async (user) => {
    if (!user.shift_id || !user.user_shift_id) return;
    if (
      window.confirm(
        `Remove shift assignment for ${user.name || user.platform_user_name}?`
      )
    ) {
      const res = await removeMemberAssignment(user.shift_id, user.user_shift_id);
      if (res.success) {
        toast.success(`Removed assignment for ${user.name || user.platform_user_name}.`);
        fetchRoster();
      } else {
        toast.error(res.error || 'Failed to remove assignment.');
      }
    }
  };

  // Opens the assign panel for this person. Pick the shift in the panel header.
  const handleOpenShiftDrawerForUser = (user) => {
    const prefillUser = {
      platform_user_id: user.platform_user_id,
      platform_user_name: user.name || user.platform_user_name,
      platform_user_email: user.email || user.platform_user_email,
      department_name: (user.departments || []).map((d) => d.department_name).join(', ') || null,
      current_active_shift_name: user.shift_name || null,
    };
    const current = user.shift_id && shifts.find((s) => s.shift_id === user.shift_id);
    const fallback = shifts.find((s) => s.is_active && /general/i.test(s.shift_name)) || shifts.find((s) => s.is_active) || shifts[0];
    if (!current && !fallback) {
      toast.info('Please create a shift first.');
      return;
    }
    openMemberModal(current || fallback, { prefillUser });
  };

  // Assignments are managed in one place: the Staff Roster tab.
  const viewShiftRoster = (shift) => {
    setRosterShiftFilter(shift.shift_id);
    setActiveTab('roster');
  };

  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const getDurationString = (start, end) => {
    if (!start || !end) return '';
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    let startMin = sh * 60 + sm;
    let endMin = eh * 60 + em;
    if (endMin <= startMin) {
      endMin += 24 * 60; // crosses midnight
    }
    const diffMin = endMin - startMin;
    const hours = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours} hrs`;
  };

  const formatDisplayDate = (d) => {
    if (!d) return 'Ongoing';
    if (typeof d === 'string' && d.length === 10) return d;
    // DATE values arrive as UTC timestamps of local midnight; show the local calendar date.
    const x = new Date(d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  // ── 24h timeline helpers (presentation only) ───────────────────────────────
  const toMinutes = (t) => {
    if (!t) return 0;
    const [h, m] = String(t).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const bandSegments = (start, end) => {
    const a = toMinutes(start);
    const b = toMinutes(end);
    if (b > a) return [[a, b]];
    return [[a, 1440], [0, b]].filter(([x, y]) => y > x);
  };
  const pct = (minutes) => `${(minutes / 1440) * 100}%`;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const WEEK = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

  // Coverage: how many active shifts run in each hour of the day.
  const coverage = Array.from({ length: 24 }, (_, hour) => {
    const minute = hour * 60 + 30;
    return shifts.filter((s) => s.is_active && bandSegments(s.start_time, s.end_time).some(([a, b]) => minute >= a && minute < b)).length;
  });
  const maxCoverage = Math.max(1, ...coverage);
  const uncoveredHours = coverage.filter((c) => c === 0).length;

  const openAssignStaff = () => {
    if (shifts.length > 0) {
      const firstActive = shifts.find((s) => s.is_active) || shifts[0];
      openMemberModal(firstActive);
    } else {
      toast.info('Create a shift first.');
    }
  };

  const dutySplit = [
    { key: 'on', value: rosterMetrics.onDuty, label: 'On duty' },
    { key: 'off', value: rosterMetrics.offDuty, label: 'Off duty' },
    { key: 'none', value: rosterMetrics.unassigned, label: 'Unassigned' },
  ];

  return (
    <div className="ui-page sm-page">
      <PageHeader
        icon={Clock}
        crumbs={['Platform', 'Shift management']}
        title="Shift management"
        subtitle="Configure operating schedules, assign staff solo or by department, and track real-time duty status."
        actions={activeTab === 'shifts' ? (
          <button type="button" className="ui-btn ui-btn--primary" onClick={handleOpenCreate}>
            <Plus size={16} />
            New shift
          </button>
        ) : (
          <button type="button" className="ui-btn ui-btn--primary" onClick={openAssignStaff}>
            <UserCheck size={16} />
            Assign staff to shift
          </button>
        )}
      />

      <SegmentedTabs
        label="Shift views"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'shifts', label: 'Shift master', icon: Calendar, count: shiftMetrics.total },
          { value: 'roster', label: 'Staff roster', icon: Users, count: rosterMetrics.totalStaff },
        ]}
      />

      {/* ── TAB 1: SHIFT MASTER — 24h timeline board ─────────────────────── */}
      {activeTab === 'shifts' && (
        <>
          <section className="ui-card sm-coverage" aria-label="24 hour coverage">
            <div className="sm-coverage-head">
              <div>
                <span className="sm-eyebrow">Today&apos;s coverage</span>
                <h2>
                  {uncoveredHours === 0 ? 'Covered around the clock' : `${uncoveredHours}h without an active shift`}
                </h2>
              </div>
              <div className="ui-stats sm-stats">
                <div className="ui-stat"><span>Active shifts</span><b>{shiftMetrics.active}<small>/{shiftMetrics.total}</small></b></div>
                <div className="ui-stat"><span>Overnight</span><b>{shiftMetrics.overnight}</b></div>
                <div className="ui-stat"><span>Assigned staff</span><b>{shiftMetrics.totalAssigned}</b></div>
              </div>
            </div>
            <div className="sm-histogram" role="img" aria-label="Active shifts per hour">
              {coverage.map((count, hour) => (
                <span
                  key={hour}
                  className={`${count === 0 ? 'is-gap' : ''} ${hour === now.getHours() ? 'is-now' : ''}`}
                  style={{ '--h': `${Math.max(8, (count / maxCoverage) * 100)}%` }}
                  title={`${String(hour).padStart(2, '0')}:00 — ${count} active shift${count === 1 ? '' : 's'}`}
                />
              ))}
            </div>
            <div className="sm-axis" aria-hidden="true">
              {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
                <span key={h} style={{ left: pct(h * 60) }}>{String(h % 24).padStart(2, '0')}</span>
              ))}
            </div>
          </section>

          <section className="ui-card ui-card--flush sm-board">
            <div className="sm-toolbar">
              <div className="ui-search">
                <Search size={16} />
                <input
                  type="text"
                  placeholder="Search shifts or code…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search shifts"
                />
              </div>
              <SegmentedTabs
                size="sm"
                label="Status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: 'All' },
                  { value: 'ACTIVE', label: 'Active' },
                  { value: 'INACTIVE', label: 'Inactive' },
                ]}
              />
              <button type="button" className="ui-btn ui-btn--secondary sm-push" onClick={() => fetchShifts(true)}>
                <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>

            {isLoading ? (
              <div className="ui-empty">
                <Loader2 size={28} className="animate-spin" color="var(--orange-soft)" />
                <span>Loading shift master…</span>
              </div>
            ) : filteredShifts.length === 0 ? (
              <div className="ui-empty">
                <span className="ui-empty-icon"><Clock size={22} /></span>
                <b>No shifts found</b>
                <span>Create your organization&apos;s first dynamic shift to get started.</span>
              </div>
            ) : (
              <>
                <div className="sm-row sm-row--head" aria-hidden="true">
                  <span>Shift</span>
                  <span className="sm-track-head">
                    {[0, 6, 12, 18].map((h) => (
                      <i key={h} style={{ left: pct(h * 60) }}>{String(h).padStart(2, '0')}:00</i>
                    ))}
                  </span>
                  <span>Days</span>
                  <span>Staff</span>
                  <span />
                </div>
                <ul className="sm-rows">
                  {filteredShifts.map((shift) => {
                    const isOvernight = shift.start_time > shift.end_time;
                    const isToggling = togglingId === shift.shift_id;
                    const duration = getDurationString(shift.start_time, shift.end_time);
                    const days = Array.isArray(shift.working_days) ? shift.working_days.map((d) => String(d).toUpperCase()) : [];

                    return (
                      <li key={shift.shift_id} className={`sm-row ${shift.is_active ? '' : 'is-inactive'}`}>
                        <div className="sm-shift">
                          <span className={`sm-shift-icon ${isOvernight ? 'is-night' : ''}`}>
                            {isOvernight ? <Moon size={16} /> : <Sun size={16} />}
                          </span>
                          <span className="sm-shift-text">
                            <b>{shift.shift_name}</b>
                            <small>
                              <span className="sm-mono">{shift.shift_code}</span>
                              <span className="sm-sep">·</span>
                              <Globe size={11} /> {shift.timezone || 'Asia/Kolkata'}
                            </small>
                          </span>
                        </div>

                        <div className="sm-track" title={`${formatTime12h(shift.start_time)} – ${formatTime12h(shift.end_time)} (${duration})`}>
                          {[6, 12, 18].map((h) => <i key={h} className="sm-grid" style={{ left: pct(h * 60) }} />)}
                          {bandSegments(shift.start_time, shift.end_time).map(([a, b]) => (
                            <span
                              key={a}
                              className={`sm-band ${isOvernight ? 'is-night' : ''}`}
                              style={{ left: pct(a), width: pct(b - a) }}
                            />
                          ))}
                          <i className="sm-now" style={{ left: pct(nowMinutes) }} />
                          <span className="sm-track-label">
                            {formatTime12h(shift.start_time)} – {formatTime12h(shift.end_time)}
                            <em>{duration}</em>
                            {isOvernight && <em className="sm-night-tag">Overnight</em>}
                          </span>
                        </div>

                        <div className="sm-days" aria-label={days.length ? `Works ${days.join(', ').toLowerCase()}` : 'No working days'}>
                          {WEEK.map((day) => (
                            <span key={day} className={days.includes(day) ? 'is-on' : ''} title={day.charAt(0) + day.slice(1).toLowerCase()}>
                              {day.charAt(0)}
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          className={`sm-staff ${shift.active_member_count > 0 ? 'has-staff' : ''}`}
                          onClick={() => viewShiftRoster(shift)}
                          title="View assigned staff in the Roster"
                        >
                          <Users size={13} />
                          {shift.active_member_count || 0} active
                        </button>

                        <div className="sm-actions">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(shift.is_active)}
                            className={`sm-switch ${shift.is_active ? 'is-on' : ''}`}
                            onClick={() => handleToggleStatus(shift)}
                            disabled={isToggling}
                            aria-label={`Toggle active status for ${shift.shift_name}`}
                            title={shift.is_active ? 'Active — click to deactivate' : 'Inactive — click to activate'}
                          >
                            <span />
                          </button>
                          <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => handleOpenEdit(shift)} title="Edit shift" aria-label={`Edit ${shift.shift_name}`}>
                            <Edit2 size={15} />
                          </button>
                          <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm sm-danger" onClick={() => handleDeleteShift(shift)} title="Delete shift" aria-label={`Delete ${shift.shift_name}`}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </>
      )}

      {/* ── TAB 2: STAFF ROSTER & ASSIGNMENTS ─────────────────────────────── */}
      {activeTab === 'roster' && (
        <>
          <section className="ui-card ui-card--tight sm-duty">
            <div className="sm-duty-total">
              <span className="sm-eyebrow">Live duty</span>
              <b>{rosterMetrics.onDuty}<small> of {rosterMetrics.totalStaff} on duty</small></b>
            </div>
            <div className="sm-duty-bar" aria-hidden="true">
              {dutySplit.map((part) => (
                <span key={part.key} className={`sm-duty-${part.key}`} style={{ flex: Math.max(part.value, 0.0001) }} />
              ))}
            </div>
            <div className="sm-duty-legend">
              {dutySplit.map((part) => (
                <button
                  key={part.key}
                  type="button"
                  className={`sm-duty-key sm-duty-key--${part.key}`}
                  onClick={() => setRosterDutyFilter({ on: 'ON_DUTY', off: 'OFF_DUTY', none: 'UNASSIGNED' }[part.key])}
                >
                  <i /> {part.label} <b>{part.value}</b>
                </button>
              ))}
            </div>
          </section>

          <section className="ui-card ui-card--flush sm-roster">
            <div className="sm-toolbar">
              <div className="ui-search">
                <Search size={16} />
                <input
                  type="text"
                  placeholder="Search staff by name or email…"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  aria-label="Search staff"
                />
              </div>
              <select className="ui-select sm-select" value={rosterDeptFilter} onChange={(e) => setRosterDeptFilter(e.target.value)} aria-label="Department">
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                ))}
              </select>
              <select className="ui-select sm-select" value={rosterShiftFilter} onChange={(e) => setRosterShiftFilter(e.target.value)} aria-label="Shift">
                <option value="ALL">All shifts</option>
                <option value="UNASSIGNED">Unassigned only</option>
                {shifts.map((s) => (
                  <option key={s.shift_id} value={s.shift_id}>{s.shift_name}</option>
                ))}
              </select>
              <SegmentedTabs
                size="sm"
                label="Duty"
                value={rosterDutyFilter}
                onChange={setRosterDutyFilter}
                options={[
                  { value: 'ALL', label: 'All' },
                  { value: 'ON_DUTY', label: 'On duty' },
                  { value: 'OFF_DUTY', label: 'Off duty' },
                  { value: 'UNASSIGNED', label: 'Unassigned' },
                ]}
              />
              <div className="sm-push sm-toolbar-actions">
                <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setIsDistributeOpen(true)} title="Split a department across shifts in one step">
                  <Shuffle size={14} />
                  Distribute department
                </button>
                <button type="button" className="ui-btn ui-btn--secondary ui-btn--icon" onClick={() => fetchRoster()} title="Refresh roster" aria-label="Refresh roster">
                  <RefreshCw size={14} className={isLoadingRoster ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            {selectedUsers.length > 0 && (
              <div className="sm-bulk">
                <strong>{selectedUsers.length} selected</strong>
                <div>
                  <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => setIsBulkAssignOpen(true)}>
                    Assign shift
                  </button>
                  <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setSelectedUserIds(new Set())}>
                    Clear
                  </button>
                </div>
              </div>
            )}

            {isLoadingRoster ? (
              <div className="ui-empty">
                <Loader2 size={28} className="animate-spin" color="var(--orange-soft)" />
                <span>Evaluating live staff duty roster…</span>
              </div>
            ) : filteredRoster.length === 0 ? (
              <div className="ui-empty">
                <span className="ui-empty-icon"><Users size={22} /></span>
                <b>No matching employees found</b>
                <span>Adjust your search or filter settings to view staff assignments.</span>
              </div>
            ) : (
              <div className="ui-table-wrap">
                <table className="ui-table sm-table">
                  <thead>
                    <tr>
                      <th className="sm-check">
                        <input type="checkbox" aria-label="Select all shown" checked={allFilteredSelected} onChange={toggleAllFiltered} />
                      </th>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Assigned shift</th>
                      <th>Schedule</th>
                      <th>Duty</th>
                      <th>Effective</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoster.map((user) => {
                      const isDutyActive = user.is_on_duty;
                      const hasShift = !!user.shift_id;
                      const isOvernight = user.start_time && user.end_time && user.start_time > user.end_time;
                      const displayName = user.name || user.platform_user_name;

                      return (
                        <tr key={user.platform_user_id} className={selectedUserIds.has(user.platform_user_id) ? 'is-selected' : ''}>
                          <td className="sm-check">
                            <input
                              type="checkbox"
                              aria-label={`Select ${displayName}`}
                              checked={selectedUserIds.has(user.platform_user_id)}
                              onChange={() => toggleUserSelected(user.platform_user_id)}
                            />
                          </td>
                          <td>
                            <div className="ui-cell-main">
                              <span className={`sm-avatar ${hasShift ? '' : 'is-idle'}`}>{getInitials(displayName)}</span>
                              <span className="ui-cell-text">
                                <b>{displayName}</b>
                                <small>{user.email || user.platform_user_email}</small>
                              </span>
                            </div>
                          </td>
                          <td>
                            {user.department_names && user.department_names !== 'Unassigned' ? (
                              <div className="sm-chips">
                                {user.department_names.split(', ').map((deptName) => (
                                  <span key={deptName} className="ui-chip ui-chip--muted">{deptName}</span>
                                ))}
                              </div>
                            ) : (
                              <span className="ui-muted">Unassigned</span>
                            )}
                          </td>
                          <td>
                            {hasShift ? (
                              <div className="sm-assigned">
                                <b>{user.shift_name}</b>
                                <small className="sm-mono">{user.shift_code}</small>
                                {user.in_rotation && (
                                  <span className="ui-chip ui-chip--violet" title="Moves to the next shift every week">
                                    <RotateCw size={10} /> weekly
                                  </span>
                                )}
                                {user.next_shift_name && (
                                  <small className="sm-next">Next: {user.next_shift_name} from {formatDisplayDate(user.next_effective_from)}</small>
                                )}
                              </div>
                            ) : user.next_shift_name ? (
                              <small className="sm-next">
                                {user.next_shift_name} from {formatDisplayDate(user.next_effective_from)}
                                {user.in_rotation && ' ↻'}
                              </small>
                            ) : (
                              <span className="ui-chip ui-chip--bad">No shift assigned</span>
                            )}
                          </td>
                          <td>
                            {hasShift ? (
                              <div className="sm-schedule">
                                <span>{formatTime12h(user.start_time)} – {formatTime12h(user.end_time)}</span>
                                <span className="sm-mini-track" aria-hidden="true">
                                  {bandSegments(user.start_time, user.end_time).map(([a, b]) => (
                                    <i key={a} className={isOvernight ? 'is-night' : ''} style={{ left: pct(a), width: pct(b - a) }} />
                                  ))}
                                </span>
                              </div>
                            ) : (
                              <span className="ui-muted">—</span>
                            )}
                          </td>
                          <td>
                            {hasShift ? (
                              <StatusChip status={isDutyActive ? 'On duty' : 'Off duty'} tone={isDutyActive ? 'ok' : 'muted'} />
                            ) : (
                              <span className="ui-muted">—</span>
                            )}
                          </td>
                          <td className="sm-dates">
                            {hasShift ? (
                              <>
                                {formatDisplayDate(user.effective_from)}
                                <span className="ui-muted"> → </span>
                                {formatDisplayDate(user.effective_to)}
                              </>
                            ) : (
                              <span className="ui-muted">—</span>
                            )}
                          </td>
                          <td>
                            <div className="sm-actions">
                              <button
                                type="button"
                                className={`ui-btn ui-btn--sm ${hasShift ? 'ui-btn--secondary' : 'ui-btn--primary'}`}
                                onClick={() => handleOpenShiftDrawerForUser(user)}
                              >
                                {hasShift ? 'Manage' : 'Assign'}
                                <ChevronRight size={13} />
                              </button>
                              {hasShift && (
                                <button
                                  type="button"
                                  className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm sm-danger"
                                  onClick={() => handleRemoveRosterAssignment(user)}
                                  title="Remove shift assignment"
                                  aria-label={`Remove shift assignment for ${displayName}`}
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ── MODALS & DRAWERS ──────────────────────────────────────────────── */}
      <CreateEditShiftModal
        isOpen={isCreateModalOpen}
        editingShift={editingShift}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingShift(null);
        }}
      />

      <ShiftMembersModal />

      <DistributeShiftsModal
        isOpen={isDistributeOpen}
        onClose={() => setIsDistributeOpen(false)}
        onApplied={() => {
          fetchRoster();
          fetchShifts(true);
        }}
        shifts={shifts}
        departments={departments}
        initialDepartmentId={rosterDeptFilter}
      />

      <BulkAssignShiftModal
        isOpen={isBulkAssignOpen}
        onClose={() => setIsBulkAssignOpen(false)}
        onApplied={() => {
          setSelectedUserIds(new Set());
          fetchRoster();
          fetchShifts(true);
        }}
        shifts={shifts}
        users={selectedUsers}
      />
    </div>
  );
}
