/**
 * frontend/src/pages/platform/shifts/ShiftManagement.jsx
 *
 * Super Admin Dynamic Shift Management page.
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
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useShiftStore } from '../../../features/shifts/store/useShiftStore';
import CreateEditShiftModal, { formatTime12h } from './CreateEditShiftModal';
import ShiftMembersModal from './ShiftMembersModal';

export default function ShiftManagement() {
  const {
    shifts,
    isLoading,
    togglingId,
    fetchShifts,
    toggleShiftStatus,
    deleteShift,
    openMemberModal,
  } = useShiftStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState(null);

  useEffect(() => {
    fetchShifts(true);
  }, [fetchShifts]);

  // Derived filtered shifts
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

  // Metrics summary
  const metrics = useMemo(() => {
    const total = shifts.length;
    const active = shifts.filter((s) => s.is_active).length;
    const overnight = shifts.filter((s) => s.start_time > s.end_time).length;
    const totalAssigned = shifts.reduce((acc, s) => acc + (s.active_member_count || 0), 0);
    return { total, active, overnight, totalAssigned };
  }, [shifts]);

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
      } else {
        toast.error(res.error || 'Failed to delete shift.');
      }
    }
  };

  // Helper to compute duration in hours/minutes
  const getDurationString = (start, end) => {
    if (!start || !end) return '';
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    let diffMins = (eh * 60 + em) - (sh * 60 + sm);
    if (diffMins < 0) {
      diffMins += 24 * 60; // Overnight crossover
    }
    const hrs = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs} hrs`;
  };

  return (
    <div style={{ width: '100%', margin: '0', padding: '0 0 60px' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1
            style={{
              margin: '0 0 6px',
              fontSize: '24px',
              fontWeight: '800',
              color: '#0f172a',
              letterSpacing: '-0.02em',
            }}
          >
            Shift Management
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Configure dynamic operating shifts, working days, and manage employee schedule assignments.
          </p>
        </div>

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
      </div>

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
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{metrics.total}</div>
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
              color: '#10b981',
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '13px', color: '#64748b', fontWeight: '600' }}>Active Shifts</div>
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{metrics.active}</div>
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
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{metrics.overnight}</div>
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
            <div style={{ fontSize: '22px', fontWeight: '800', color: '#0f172a' }}>{metrics.totalAssigned}</div>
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
              width: '100%',
              maxWidth: '340px',
            }}
          >
            <Search size={16} color="#94a3b8" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shifts or code..."
              style={{
                border: 'none',
                background: 'transparent',
                outline: 'none',
                fontSize: '13px',
                width: '100%',
              }}
            />
          </div>

          {/* Status Filters */}
          <div style={{ display: 'flex', gap: '6px' }}>
            {[
              { id: 'ALL', label: 'All' },
              { id: 'ACTIVE', label: 'Active' },
              { id: 'INACTIVE', label: 'Inactive' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                style={{
                  padding: '6px 14px',
                  borderRadius: '20px',
                  fontSize: '12px',
                  fontWeight: '600',
                  border: statusFilter === f.id ? '1px solid #2563eb' : '1px solid #e2e8f0',
                  background: statusFilter === f.id ? '#eff6ff' : '#ffffff',
                  color: statusFilter === f.id ? '#1d4ed8' : '#64748b',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchShifts(true)}
          title="Refresh shifts"
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid #e2e8f0',
            background: '#ffffff',
            color: '#64748b',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '13px',
            fontWeight: '600',
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Shifts Table */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
          overflow: 'hidden',
        }}
      >
        {isLoading && shifts.length === 0 ? (
          <div
            style={{
              padding: '60px 20px',
              textAlign: 'center',
              color: '#64748b',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <Loader2 size={28} className="spin" color="#3b82f6" />
            <div style={{ fontSize: '15px', fontWeight: '600' }}>Loading platform shifts...</div>
          </div>
        ) : filteredShifts.length === 0 ? (
          <div
            style={{
              padding: '60px 20px',
              textAlign: 'center',
              color: '#64748b',
            }}
          >
            <Clock size={36} color="#cbd5e1" style={{ marginBottom: '12px' }} />
            <div style={{ fontSize: '16px', fontWeight: '700', color: '#1e293b' }}>
              {searchQuery ? 'No shifts match your search' : 'No shifts configured yet'}
            </div>
            <p style={{ margin: '6px 0 16px', fontSize: '13px' }}>
              {searchQuery
                ? 'Try adjusting your search query or status filter.'
                : 'Click "New Shift" above to create your first dynamic operational shift.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={handleOpenCreate}
                style={{
                  padding: '8px 18px',
                  borderRadius: '8px',
                  background: 'var(--accent, #f26b38)',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer',
                }}
              >
                Create First Shift
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr
                  style={{
                    background: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    color: '#64748b',
                    fontSize: '12px',
                    fontWeight: '700',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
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
                          onClick={() => openMemberModal(shift)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: '20px',
                            background: shift.active_member_count > 0 ? '#ecfdf5' : '#f1f5f9',
                            color: shift.active_member_count > 0 ? '#059669' : '#64748b',
                            border: '1px solid transparent',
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
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={shift.is_active}
                            disabled={isToggling}
                            onClick={() => handleToggleStatus(shift)}
                            title={
                              shift.is_active
                                ? 'Click to deactivate shift'
                                : 'Click to activate shift'
                            }
                            style={{
                              position: 'relative',
                              display: 'inline-flex',
                              alignItems: 'center',
                              width: '40px',
                              height: '22px',
                              borderRadius: '9999px',
                              backgroundColor: shift.is_active ? '#10b981' : '#cbd5e1',
                              border: 'none',
                              cursor: isToggling ? 'not-allowed' : 'pointer',
                              transition: 'background-color 0.2s ease, opacity 0.2s ease',
                              padding: '2px',
                              outline: 'none',
                              opacity: isToggling ? 0.6 : 1,
                              boxShadow: shift.is_active
                                ? '0 1px 3px rgba(16, 185, 129, 0.3)'
                                : 'none',
                            }}
                          >
                            <span
                              style={{
                                display: 'block',
                                width: '18px',
                                height: '18px',
                                borderRadius: '50%',
                                backgroundColor: '#ffffff',
                                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                                transition: 'transform 0.2s ease',
                                transform: shift.is_active
                                  ? 'translateX(18px)'
                                  : 'translateX(0px)',
                              }}
                            />
                          </button>

                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '12px',
                              fontWeight: '700',
                              background: shift.is_active ? '#dcfce7' : '#f1f5f9',
                              color: shift.is_active ? '#15803d' : '#64748b',
                              border: shift.is_active
                                ? '1px solid #bbf7d0'
                                : '1px solid #e2e8f0',
                            }}
                          >
                            {isToggling ? (
                              <Loader2 size={11} className="spin" />
                            ) : (
                              <span
                                style={{
                                  width: '6px',
                                  height: '6px',
                                  borderRadius: '50%',
                                  backgroundColor: shift.is_active ? '#16a34a' : '#94a3b8',
                                }}
                              />
                            )}
                            <span>{shift.is_active ? 'Active' : 'Inactive'}</span>
                          </span>
                        </div>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => openMemberModal(shift)}
                            title="Manage Assigned Employees"
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: '1px solid #e2e8f0',
                              background: '#ffffff',
                              color: '#334155',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Users size={13} />
                            <span>Members</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(shift)}
                            title="Edit Shift"
                            style={{
                              padding: '6px 8px',
                              borderRadius: '6px',
                              border: '1px solid #e2e8f0',
                              background: '#ffffff',
                              color: '#475569',
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteShift(shift)}
                            title={
                              shift.total_member_count > 0
                                ? 'Shift has history. Deactivate instead.'
                                : 'Delete Shift'
                            }
                            style={{
                              padding: '6px 8px',
                              borderRadius: '6px',
                              border: '1px solid #fee2e2',
                              background: '#fff5f5',
                              color: '#ef4444',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <CreateEditShiftModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        editingShift={editingShift}
      />

      {/* Members Assignment Slide-over Drawer */}
      <ShiftMembersModal />
    </div>
  );
}
