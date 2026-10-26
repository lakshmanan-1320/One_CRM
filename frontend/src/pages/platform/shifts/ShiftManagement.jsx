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

  return (
    <div
      style={{
        width: '100%',
        margin: 0,
        padding: '0 0 60px 0',
        boxSizing: 'border-box',
        minHeight: '100vh',
      }}
    >
      {/* ─────────────────────────────────────────────────────────────────
          HEADER & TOP TABS
         ───────────────────────────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div>
          <h1
            style={{
              margin: '0 0 6px 0',
              fontSize: '28px',
              fontWeight: '800',
              color: '#0f172a',
              letterSpacing: '-0.02em',
            }}
          >
            Shift Management
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Configure dynamic operating schedules, assign staff solo or by department, and track real-time duty status.
          </p>
        </div>

        {/* Top Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {activeTab === 'shifts' ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 20px',
                borderRadius: '10px',
                background: 'var(--accent, #f26b38)',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: '700',
                border: 'none',
                boxShadow: '0 4px 14px rgba(242, 107, 56, 0.25)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Plus size={18} />
              <span>New Shift</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (shifts.length > 0) {
                  const firstActive = shifts.find((s) => s.is_active) || shifts[0];
                  openMemberModal(firstActive);
                } else {
                  toast.info('Create a shift first.');
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 20px',
                borderRadius: '10px',
                background: '#2563eb',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: '700',
                border: 'none',
                boxShadow: '0 4px 14px rgba(37, 99, 235, 0.25)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <UserCheck size={18} />
              <span>Assign Staff to Shift</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Tab Bar Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          borderBottom: '2px solid #e2e8f0',
          marginBottom: '24px',
          background: 'transparent',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('shifts')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 18px',
            border: 'none',
            borderBottom: activeTab === 'shifts' ? '3px solid #2563eb' : '3px solid transparent',
            marginBottom: '-2px',
            background: 'transparent',
            color: activeTab === 'shifts' ? '#2563eb' : '#64748b',
            fontSize: '15px',
            fontWeight: activeTab === 'shifts' ? '700' : '600',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <Clock size={18} />
          <span>Shift Master</span>
          <span
            style={{
              fontSize: '12px',
              padding: '2px 8px',
              borderRadius: '10px',
              background: activeTab === 'shifts' ? '#eff6ff' : '#f1f5f9',
              color: activeTab === 'shifts' ? '#2563eb' : '#64748b',
              fontWeight: '700',
            }}
          >
            {shifts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roster')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 18px',
            border: 'none',
            borderBottom: activeTab === 'roster' ? '3px solid #2563eb' : '3px solid transparent',
            marginBottom: '-2px',
            background: 'transparent',
            color: activeTab === 'roster' ? '#2563eb' : '#64748b',
            fontSize: '15px',
            fontWeight: activeTab === 'roster' ? '700' : '600',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <Users size={18} />
          <span>Staff Roster & Assignments</span>
          <span
            style={{
              fontSize: '12px',
              padding: '2px 8px',
              borderRadius: '10px',
              background: activeTab === 'roster' ? '#eff6ff' : '#f1f5f9',
              color: activeTab === 'roster' ? '#2563eb' : '#64748b',
              fontWeight: '700',
            }}
          >
            {roster.length}
          </span>
        </button>

      </div>


      {/* ─────────────────────────────────────────────────────────────────
          TAB 1: SHIFT MASTER VIEW
         ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'shifts' && (
        <>
          {/* Metric Stat Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '16px',
              marginBottom: '24px',
            }}
          >
            {/* Total Shifts */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#eff6ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#2563eb',
                }}
              >
                <Clock size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Total Shifts</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{shiftMetrics.total}</div>
              </div>
            </div>

            {/* Active Shifts */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#ecfdf5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#059669',
                }}
              >
                <CheckCircle2 size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Active Shifts</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{shiftMetrics.active}</div>
              </div>
            </div>

            {/* Overnight Shifts */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#f5f3ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#7c3aed',
                }}
              >
                <Moon size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Overnight Shifts</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{shiftMetrics.overnight}</div>
              </div>
            </div>

            {/* Total Assigned Staff */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#fff7ed',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ea580c',
                }}
              >
                <Users size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Assigned Staff</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{shiftMetrics.totalAssigned}</div>
              </div>
            </div>
          </div>

          {/* Filter and Search Bar */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              padding: '14px 18px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '14px',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '260px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  flex: 1,
                  maxWidth: '380px',
                }}
              >
                <Search size={16} color="#94a3b8" />
                <input
                  type="text"
                  placeholder="Search shifts or code..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    fontSize: '13px',
                    width: '100%',
                  }}
                />
              </div>

              {/* Status Filter Buttons */}
              <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '3px', borderRadius: '8px' }}>
                {['ALL', 'ACTIVE', 'INACTIVE'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      background: statusFilter === st ? '#ffffff' : 'transparent',
                      color: statusFilter === st ? '#1e293b' : '#64748b',
                      boxShadow: statusFilter === st ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {st === 'ALL' ? 'All' : st === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => fetchShifts(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#475569',
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>

          {/* Shifts Master Table */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
              overflow: 'hidden',
            }}
          >
            {isLoading ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
                <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '14px', fontWeight: '600' }}>Loading shift master...</div>
              </div>
            ) : filteredShifts.length === 0 ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
                <Clock size={40} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '16px', fontWeight: '700', color: '#1e293b' }}>
                  No shifts found
                </div>
                <div style={{ fontSize: '13px', marginTop: '4px' }}>
                  Create your organization's first dynamic shift to get started.
                </div>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr
                    style={{
                      background: '#f8fafc',
                      borderBottom: '1px solid #e2e8f0',
                      color: '#475569',
                      fontSize: '11px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      fontWeight: '700',
                    }}
                  >
                    <th style={{ padding: '14px 20px' }}>Shift Details</th>
                    <th style={{ padding: '14px 16px' }}>Schedule Window</th>
                    <th style={{ padding: '14px 16px' }}>Working Days</th>
                    <th style={{ padding: '14px 16px' }}>Timezone</th>
                    <th style={{ padding: '14px 16px' }}>Assigned Staff</th>
                    <th style={{ padding: '14px 16px' }}>Status</th>
                    <th style={{ padding: '14px 20px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredShifts.map((shift) => {
                    const isOvernight = shift.start_time > shift.end_time;
                    const isToggling = togglingId === shift.shift_id;
                    const duration = getDurationString(shift.start_time, shift.end_time);

                    return (
                      <tr
                        key={shift.shift_id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        {/* Shift Name & Code */}
                        <td style={{ padding: '16px 20px' }}>
                          <div style={{ fontWeight: '700', fontSize: '14px', color: '#0f172a' }}>
                            {shift.shift_name}
                          </div>
                          <div
                            style={{
                              fontSize: '12px',
                              color: '#64748b',
                              fontFamily: 'monospace',
                              marginTop: '2px',
                            }}
                          >
                            {shift.shift_code}
                          </div>
                        </td>

                        {/* Schedule Window */}
                        <td style={{ padding: '16px 16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontWeight: '700', fontSize: '13px', color: '#1e293b' }}>
                              {formatTime12h(shift.start_time)} – {formatTime12h(shift.end_time)}
                            </span>
                            <span
                              style={{
                                fontSize: '11px',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                background: '#f1f5f9',
                                color: '#64748b',
                                fontWeight: '600',
                              }}
                            >
                              {duration}
                            </span>
                          </div>

                          {isOvernight && (
                            <div
                              style={{
                                marginTop: '4px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                fontWeight: '700',
                                color: '#7c3aed',
                                background: '#f5f3ff',
                                padding: '2px 6px',
                                borderRadius: '4px',
                              }}
                            >
                              <Moon size={11} />
                              <span>Overnight Shift</span>
                            </div>
                          )}
                        </td>

                        {/* Working Days */}
                        <td style={{ padding: '16px 16px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxWidth: '240px' }}>
                            {Array.isArray(shift.working_days) && shift.working_days.length > 0 ? (
                              shift.working_days.map((day) => (
                                <span
                                  key={day}
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: '600',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: '#eff6ff',
                                    color: '#1d4ed8',
                                  }}
                                >
                                  {day.substring(0, 3)}
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: '12px', color: '#94a3b8' }}>None</span>
                            )}
                          </div>
                        </td>

                        {/* Timezone */}
                        <td style={{ padding: '16px 16px' }}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '12px',
                              color: '#475569',
                            }}
                          >
                            <Globe size={13} color="#94a3b8" />
                            <span>{shift.timezone || 'Asia/Kolkata'}</span>
                          </div>
                        </td>

                        {/* Assigned Staff */}
                        <td style={{ padding: '16px 16px' }}>
                          <button
                            type="button"
                            onClick={() => viewShiftRoster(shift)}
                            title="View assigned staff in the Roster"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '5px 12px',
                              borderRadius: '20px',
                              background: shift.active_member_count > 0 ? '#ecfdf5' : '#f1f5f9',
                              color: shift.active_member_count > 0 ? '#059669' : '#64748b',
                              border: `1px solid ${shift.active_member_count > 0 ? '#a7f3d0' : '#e2e8f0'}`,
                              fontSize: '12px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <Users size={13} />
                            <span>{shift.active_member_count || 0} active</span>
                          </button>
                        </td>

                        {/* Status Toggle Switch */}
                        <td style={{ padding: '16px 16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(shift)}
                              disabled={isToggling}
                              aria-label={`Toggle active status for ${shift.shift_name}`}
                              style={{
                                width: '40px',
                                height: '22px',
                                borderRadius: '12px',
                                background: shift.is_active ? '#10b981' : '#cbd5e1',
                                border: 'none',
                                position: 'relative',
                                cursor: isToggling ? 'not-allowed' : 'pointer',
                                transition: 'background 0.2s ease',
                                padding: 0,
                                flexShrink: 0,
                              }}
                            >
                              <div
                                style={{
                                  width: '16px',
                                  height: '16px',
                                  borderRadius: '50%',
                                  background: '#ffffff',
                                  position: 'absolute',
                                  top: '3px',
                                  left: shift.is_active ? '21px' : '3px',
                                  transition: 'left 0.2s ease',
                                  boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                                }}
                              />
                            </button>

                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: '700',
                                color: shift.is_active ? '#059669' : '#94a3b8',
                              }}
                            >
                              {shift.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                        </td>

                        {/* Actions */}
                        <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(shift)}
                              title="Edit shift"
                              style={{
                                padding: '6px',
                                background: 'transparent',
                                border: 'none',
                                color: '#64748b',
                                cursor: 'pointer',
                                borderRadius: '6px',
                              }}
                            >
                              <Edit2 size={16} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteShift(shift)}
                              title="Delete shift"
                              style={{
                                padding: '6px',
                                background: 'transparent',
                                border: 'none',
                                color: '#ef4444',
                                cursor: 'pointer',
                                borderRadius: '6px',
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          TAB 2: STAFF ROSTER & ASSIGNMENTS VIEW
         ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'roster' && (
        <>
          {/* Roster Stat Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '16px',
              marginBottom: '24px',
            }}
          >
            {/* Total Staff */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#eff6ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#2563eb',
                }}
              >
                <Users size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Total Staff Members</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{rosterMetrics.totalStaff}</div>
              </div>
            </div>

            {/* Live ON DUTY */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #a7f3d0',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.08)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#ecfdf5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#059669',
                }}
              >
                <CheckCircle2 size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#059669', fontWeight: '700' }}>Currently ON DUTY</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#065f46' }}>{rosterMetrics.onDuty}</div>
              </div>
            </div>

            {/* Currently OFF DUTY */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#64748b',
                }}
              >
                <Moon size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Currently OFF DUTY</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{rosterMetrics.offDuty}</div>
              </div>
            </div>

            {/* Unassigned Staff */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                padding: '18px 20px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
              }}
            >
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: '#fff1f2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#e11d48',
                }}
              >
                <UserX size={22} />
              </div>
              <div>
                <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>No Shift Assigned</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{rosterMetrics.unassigned}</div>
              </div>
            </div>
          </div>

          {/* Roster Filters Toolbar */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              padding: '14px 18px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '14px',
              marginBottom: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, flexWrap: 'wrap' }}>
              {/* Search */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  minWidth: '240px',
                }}
              >
                <Search size={16} color="#94a3b8" />
                <input
                  type="text"
                  placeholder="Search staff by name or email..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    fontSize: '13px',
                    width: '100%',
                  }}
                />
              </div>

              {/* Department Filter Dropdown */}
              <select
                value={rosterDeptFilter}
                onChange={(e) => setRosterDeptFilter(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '13px',
                  outline: 'none',
                  color: '#334155',
                }}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_name}
                  </option>
                ))}
              </select>

              {/* Shift Filter Dropdown */}
              <select
                value={rosterShiftFilter}
                onChange={(e) => setRosterShiftFilter(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '13px',
                  outline: 'none',
                  color: '#334155',
                }}
              >
                <option value="ALL">All Shifts</option>
                <option value="UNASSIGNED">Unassigned Only</option>
                {shifts.map((s) => (
                  <option key={s.shift_id} value={s.shift_id}>
                    {s.shift_name}
                  </option>
                ))}
              </select>

              {/* Duty Filter Pills */}
              <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '3px', borderRadius: '8px' }}>
                {[
                  { key: 'ALL', label: 'All' },
                  { key: 'ON_DUTY', label: '● On Duty' },
                  { key: 'OFF_DUTY', label: '○ Off Duty' },
                  { key: 'UNASSIGNED', label: 'Unassigned' },
                ].map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRosterDutyFilter(key)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      background: rosterDutyFilter === key ? '#ffffff' : 'transparent',
                      color:
                        rosterDutyFilter === key
                          ? key === 'ON_DUTY'
                            ? '#059669'
                            : '#1e293b'
                          : '#64748b',
                      boxShadow: rosterDutyFilter === key ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setIsDistributeOpen(true)}
              title="Split a department across shifts in one step"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              <Shuffle size={14} />
              <span>Distribute department</span>
            </button>
            <button
              type="button"
              onClick={() => fetchRoster()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#475569',
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} className={isLoadingRoster ? 'animate-spin' : ''} />
              <span>Refresh Roster</span>
            </button>
            </div>
          </div>

          {selectedUsers.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                padding: '10px 16px',
                marginBottom: '12px',
                borderRadius: '10px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: '13px',
                color: '#1e3a8a',
              }}
            >
              <strong>{selectedUsers.length} selected</strong>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsBulkAssignOpen(true)}
                  style={{ padding: '6px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#ffffff', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                >
                  Assign shift
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedUserIds(new Set())}
                  style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #bfdbfe', background: '#ffffff', color: '#1d4ed8', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Roster Table */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
              overflow: 'hidden',
            }}
          >
            {isLoadingRoster ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
                <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '14px', fontWeight: '600' }}>Evaluating live staff duty roster...</div>
              </div>
            ) : filteredRoster.length === 0 ? (
              <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
                <Users size={40} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '16px', fontWeight: '700', color: '#1e293b' }}>
                  No matching employees found
                </div>
                <div style={{ fontSize: '13px', marginTop: '4px' }}>
                  Adjust your search or filter settings to view staff assignments.
                </div>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr
                    style={{
                      background: '#f8fafc',
                      borderBottom: '1px solid #e2e8f0',
                      color: '#475569',
                      fontSize: '11px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      fontWeight: '700',
                    }}
                  >
                    <th style={{ padding: '14px 0 14px 20px', width: '32px' }}>
                      <input
                        type="checkbox"
                        aria-label="Select all shown"
                        checked={allFilteredSelected}
                        onChange={toggleAllFiltered}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    <th style={{ padding: '14px 20px' }}>Employee</th>
                    <th style={{ padding: '14px 16px' }}>Department</th>
                    <th style={{ padding: '14px 16px' }}>Assigned Shift</th>
                    <th style={{ padding: '14px 16px' }}>Schedule Window</th>
                    <th style={{ padding: '14px 16px' }}>Live Duty Status</th>
                    <th style={{ padding: '14px 16px' }}>Effective Dates</th>
                    <th style={{ padding: '14px 20px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoster.map((user) => {
                    const isDutyActive = user.is_on_duty;
                    const hasShift = !!user.shift_id;
                    const isOvernight = user.start_time && user.end_time && user.start_time > user.end_time;

                    return (
                      <tr
                        key={user.platform_user_id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          transition: 'background 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td style={{ padding: '14px 0 14px 20px' }}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${user.name || user.platform_user_name}`}
                            checked={selectedUserIds.has(user.platform_user_id)}
                            onChange={() => toggleUserSelected(user.platform_user_id)}
                            style={{ cursor: 'pointer' }}
                          />
                        </td>

                        {/* Employee Details with Avatar */}
                        <td style={{ padding: '14px 20px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <div
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '50%',
                                background: hasShift ? '#3b82f6' : '#94a3b8',
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: '700',
                                fontSize: '13px',
                                flexShrink: 0,
                              }}
                            >
                              {getInitials(user.name || user.platform_user_name)}
                            </div>
                            <div>
                              <div style={{ fontWeight: '700', fontSize: '14px', color: '#0f172a' }}>
                                {user.name || user.platform_user_name}
                              </div>
                              <div style={{ fontSize: '12px', color: '#64748b' }}>
                                {user.email || user.platform_user_email}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Department */}
                        <td style={{ padding: '14px 16px' }}>
                          {user.department_names && user.department_names !== 'Unassigned' ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {user.department_names.split(', ').map((deptName) => (
                                <span
                                  key={deptName}
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: '600',
                                    padding: '2px 8px',
                                    borderRadius: '5px',
                                    background: '#f1f5f9',
                                    color: '#334155',
                                  }}
                                >
                                  {deptName}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#94a3b8' }}>Unassigned</span>
                          )}
                        </td>

                        {/* Assigned Shift */}
                        <td style={{ padding: '14px 16px' }}>
                          {hasShift ? (
                            <div>
                              <div style={{ fontWeight: '700', fontSize: '13px', color: '#1e293b' }}>
                                {user.shift_name}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b', fontFamily: 'monospace' }}>
                                {user.shift_code}
                              </div>
                              {user.in_rotation && (
                                <span
                                  title="Moves to the next shift every week"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px', fontSize: '10px', fontWeight: '700', color: '#6d28d9', background: '#f5f3ff', padding: '1px 6px', borderRadius: '4px' }}
                                >
                                  <RotateCw size={10} /> weekly
                                </span>
                              )}
                              {user.next_shift_name && (
                                <div style={{ fontSize: '11px', color: '#2563eb', marginTop: '2px' }}>
                                  Next: {user.next_shift_name} from {formatDisplayDate(user.next_effective_from)}
                                </div>
                              )}
                            </div>
                          ) : user.next_shift_name ? (
                            <div style={{ fontSize: '12px', color: '#2563eb', fontWeight: '600' }}>
                              {user.next_shift_name} from {formatDisplayDate(user.next_effective_from)}
                              {user.in_rotation && <span style={{ marginLeft: '4px', color: '#6d28d9' }}>↻</span>}
                            </div>
                          ) : (
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: '11px',
                                fontWeight: '600',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                background: '#fef2f2',
                                color: '#b91c1c',
                              }}
                            >
                              No Shift Assigned
                            </span>
                          )}
                        </td>

                        {/* Schedule Window */}
                        <td style={{ padding: '14px 16px' }}>
                          {hasShift ? (
                            <div>
                              <div style={{ fontSize: '13px', fontWeight: '600', color: '#1e293b' }}>
                                {formatTime12h(user.start_time)} – {formatTime12h(user.end_time)}
                              </div>
                              {isOvernight && (
                                <span
                                  style={{
                                    fontSize: '10px',
                                    fontWeight: '700',
                                    color: '#7c3aed',
                                    background: '#f5f3ff',
                                    padding: '1px 5px',
                                    borderRadius: '4px',
                                  }}
                                >
                                  🌙 Overnight
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#94a3b8' }}>—</span>
                          )}
                        </td>

                        {/* Live Duty Status Badge */}
                        <td style={{ padding: '14px 16px' }}>
                          {hasShift ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '12px',
                                fontWeight: '700',
                                padding: '4px 10px',
                                borderRadius: '12px',
                                background: isDutyActive ? '#ecfdf5' : '#f8fafc',
                                color: isDutyActive ? '#059669' : '#64748b',
                                border: `1px solid ${isDutyActive ? '#a7f3d0' : '#e2e8f0'}`,
                              }}
                            >
                              <span
                                style={{
                                  width: '7px',
                                  height: '7px',
                                  borderRadius: '50%',
                                  background: isDutyActive ? '#10b981' : '#94a3b8',
                                }}
                              />
                              {isDutyActive ? 'ON DUTY' : 'OFF DUTY'}
                            </span>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#94a3b8' }}>—</span>
                          )}
                        </td>

                        {/* Effective Dates */}
                        <td style={{ padding: '14px 16px' }}>
                          {hasShift ? (
                            <div style={{ fontSize: '12px', color: '#475569' }}>
                              <span>{formatDisplayDate(user.effective_from)}</span>
                              <span style={{ color: '#94a3b8', margin: '0 4px' }}>to</span>
                              <span>{formatDisplayDate(user.effective_to)}</span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#94a3b8' }}>—</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td style={{ padding: '14px 20px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenShiftDrawerForUser(user)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                background: hasShift ? '#f1f5f9' : '#eff6ff',
                                border: `1px solid ${hasShift ? '#cbd5e1' : '#bfdbfe'}`,
                                color: hasShift ? '#334155' : '#1d4ed8',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                              }}
                            >
                              <span>{hasShift ? 'Manage Shift' : 'Assign Shift'}</span>
                              <ChevronRight size={13} />
                            </button>

                            {hasShift && (
                              <button
                                type="button"
                                onClick={() => handleRemoveRosterAssignment(user)}
                                title="Remove shift assignment"
                                style={{
                                  padding: '5px 8px',
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#ef4444',
                                  cursor: 'pointer',
                                  borderRadius: '6px',
                                }}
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
            )}
          </div>
        </>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          MODALS & DRAWERS
         ───────────────────────────────────────────────────────────────── */}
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
