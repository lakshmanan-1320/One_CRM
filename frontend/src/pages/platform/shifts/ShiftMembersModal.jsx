/**
 * frontend/src/pages/platform/shifts/ShiftMembersModal.jsx
 *
 * Slide-over drawer component for managing shift member assignments and viewing live duty status.
 */

import React, { useState } from 'react';
import {
  X,
  UserPlus,
  Trash2,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users,
  ShieldCheck,
  Edit2,
  Check,
  Building,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useShiftStore } from '../../../features/shifts/store/useShiftStore';
import { formatTime12h } from './CreateEditShiftModal';

export default function ShiftMembersModal() {
  const {
    activeShift,
    members,
    availableUsers,
    isLoadingMembers,
    isMemberSubmitting,
    memberError,
    closeMemberModal,
    assignMember,
    updateMemberAssignment,
    removeMemberAssignment,
  } = useShiftStore();

  const [selectedUserId, setSelectedUserId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().substring(0, 10)
  );
  const [effectiveTo, setEffectiveTo] = useState('');

  // Inline editing state for dates
  const [editingId, setEditingId] = useState(null);
  const [editEffectiveFrom, setEditEffectiveFrom] = useState('');
  const [editEffectiveTo, setEditEffectiveTo] = useState('');

  // Removing confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  if (!activeShift) return null;

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUserId) {
      toast.warning('Please select an employee to assign.');
      return;
    }
    if (!effectiveFrom) {
      toast.warning('Effective From date is required.');
      return;
    }
    if (effectiveTo && effectiveTo < effectiveFrom) {
      toast.error('Effective To date must be on or after Effective From date.');
      return;
    }

    const payload = {
      platform_user_id: selectedUserId,
      effective_from: effectiveFrom,
      effective_to: effectiveTo || null,
      is_active: true,
    };

    const res = await assignMember(activeShift.shift_id, payload);
    if (res.success) {
      toast.success('Employee assigned to shift successfully.');
      setSelectedUserId('');
      setEffectiveTo('');
    } else {
      toast.error(res.error || 'Failed to assign employee.');
    }
  };

  const handleStartEdit = (member) => {
    setEditingId(member.user_shift_id);
    setEditEffectiveFrom(
      typeof member.effective_from === 'string'
        ? member.effective_from.substring(0, 10)
        : new Date(member.effective_from).toISOString().substring(0, 10)
    );
    setEditEffectiveTo(
      member.effective_to
        ? (typeof member.effective_to === 'string'
            ? member.effective_to.substring(0, 10)
            : new Date(member.effective_to).toISOString().substring(0, 10))
        : ''
    );
  };

  const handleSaveEdit = async (member) => {
    if (!editEffectiveFrom) {
      toast.error('Effective From date is required.');
      return;
    }
    if (editEffectiveTo && editEffectiveTo < editEffectiveFrom) {
      toast.error('Effective To date cannot precede Effective From date.');
      return;
    }

    const res = await updateMemberAssignment(activeShift.shift_id, member.user_shift_id, {
      effective_from: editEffectiveFrom,
      effective_to: editEffectiveTo || null,
    });

    if (res.success) {
      toast.success('Assignment dates updated.');
      setEditingId(null);
    } else {
      toast.error(res.error || 'Failed to update dates.');
    }
  };

  const handleToggleMemberActive = async (member) => {
    const nextStatus = !member.is_active;
    const res = await updateMemberAssignment(activeShift.shift_id, member.user_shift_id, {
      is_active: nextStatus,
    });
    if (res.success) {
      toast.success(
        `Assignment ${nextStatus ? 'activated' : 'deactivated'} for ${member.platform_user_name}.`
      );
    } else {
      toast.error(res.error || 'Failed to update assignment status.');
    }
  };

  const handleRemove = async (userShiftId) => {
    const res = await removeMemberAssignment(activeShift.shift_id, userShiftId);
    if (res.success) {
      toast.success('Assignment removed successfully.');
      setConfirmDeleteId(null);
    } else {
      toast.error(res.error || 'Failed to remove assignment.');
    }
  };

  const formatDisplayDate = (d) => {
    if (!d) return 'Indefinite';
    if (typeof d === 'string') return d.substring(0, 10);
    return new Date(d).toISOString().substring(0, 10);
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        justifyContent: 'flex-end',
        zIndex: 1060,
      }}
      onClick={closeMemberModal}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '680px',
          height: '100%',
          backgroundColor: '#ffffff',
          boxShadow: '-8px 0 25px rgba(0, 0, 0, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideInRight 0.25s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: '24px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            background: 'linear-gradient(to bottom, #ffffff, #f8fafc)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: '20px',
                  fontWeight: '800',
                  color: '#0f172a',
                }}
              >
                {activeShift.shift_name}
              </h2>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: '700',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: activeShift.is_active ? '#ecfdf5' : '#f1f5f9',
                  color: activeShift.is_active ? '#059669' : '#64748b',
                }}
              >
                {activeShift.is_active ? 'Active Shift' : 'Inactive Shift'}
              </span>
            </div>

            {/* Timings and details banner */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                marginTop: '8px',
                flexWrap: 'wrap',
                fontSize: '13px',
                color: '#64748b',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  color: '#1e293b',
                  fontWeight: '600',
                }}
              >
                <Clock size={14} color="#3b82f6" />
                {formatTime12h(activeShift.start_time)} – {formatTime12h(activeShift.end_time)}
              </span>

              <span>•</span>
              <span>{activeShift.timezone || 'Asia/Kolkata'}</span>

              <span>•</span>
              <span>
                {Array.isArray(activeShift.working_days)
                  ? activeShift.working_days.map((d) => d.substring(0, 3)).join(', ')
                  : 'Mon-Fri'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={closeMemberModal}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
            }}
          >
            <X size={22} />
          </button>
        </div>

        {/* Drawer Body */}
        <div style={{ padding: '24px', overflowY: 'auto', flex: 1 }}>
          {/* Assignment Form */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '18px',
              marginBottom: '24px',
            }}
          >
            <div
              style={{
                fontSize: '14px',
                fontWeight: '700',
                color: '#1e293b',
                marginBottom: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <UserPlus size={16} color="var(--accent, #f26b38)" />
              <span>Assign Employee to this Shift</span>
            </div>

            <form onSubmit={handleAssignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                  Select Employee *
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '14px',
                    background: '#ffffff',
                    outline: 'none',
                  }}
                >
                  <option value="">-- Choose an active platform user --</option>
                  {availableUsers.map((u) => (
                    <option key={u.platform_user_id} value={u.platform_user_id}>
                      {u.name || u.platform_user_name} ({u.email || u.platform_user_email})
                      {u.current_active_shift_name ? ` [Current: ${u.current_active_shift_name}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                    Effective From *
                  </label>
                  <input
                    type="date"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    required
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '13px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                    Effective To (Optional)
                  </label>
                  <input
                    type="date"
                    value={effectiveTo}
                    onChange={(e) => setEffectiveTo(e.target.value)}
                    placeholder="Ongoing / Indefinite"
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '13px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              {memberError && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    fontSize: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <AlertCircle size={14} />
                  <span>{memberError}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                <button
                  type="submit"
                  disabled={isMemberSubmitting}
                  style={{
                    padding: '8px 18px',
                    borderRadius: '8px',
                    background: 'var(--accent, #f26b38)',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: isMemberSubmitting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {isMemberSubmitting && <Loader2 size={14} className="spin" />}
                  <span>Assign Employee</span>
                </button>
              </div>
            </form>
          </div>

          {/* Members List Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '14px',
            }}
          >
            <h3
              style={{
                margin: 0,
                fontSize: '15px',
                fontWeight: '700',
                color: '#0f172a',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Users size={16} />
              <span>Assigned Employees ({members.length})</span>
            </h3>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Historical & live duty records
            </span>
          </div>

          {/* Members Listing */}
          {isLoadingMembers ? (
            <div
              style={{
                textAlign: 'center',
                padding: '40px',
                color: '#64748b',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <Loader2 size={24} className="spin" color="#3b82f6" />
              <span>Loading assigned employees...</span>
            </div>
          ) : members.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '36px 20px',
                borderRadius: '12px',
                background: '#f8fafc',
                border: '1px dashed #cbd5e1',
                color: '#64748b',
                fontSize: '13px',
              }}
            >
              No employees assigned to this shift yet. Use the form above to assign staff.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {members.map((member) => {
                const isEditingThis = editingId === member.user_shift_id;
                const isOnDuty = member.current_duty_status === 'ON_DUTY';

                return (
                  <div
                    key={member.user_shift_id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      padding: '14px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontWeight: '700', fontSize: '14px', color: '#0f172a' }}>
                            {member.platform_user_name}
                          </span>
                          {member.department_name && (
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: '600',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                background: '#f1f5f9',
                                color: '#475569',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                              }}
                            >
                              <Building size={10} />
                              {member.department_name}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>
                          {member.platform_user_email}
                        </div>
                      </div>

                      {/* Live Duty Status Badge */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: '700',
                            padding: '4px 10px',
                            borderRadius: '20px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            background: isOnDuty ? '#dcfce7' : '#f1f5f9',
                            color: isOnDuty ? '#15803d' : '#64748b',
                            border: isOnDuty ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                          }}
                        >
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: isOnDuty ? '#22c55e' : '#94a3b8',
                              display: 'inline-block',
                            }}
                          />
                          {isOnDuty ? 'ON DUTY' : 'OFF DUTY'}
                        </span>
                      </div>
                    </div>

                    {/* Effective Dates row */}
                    {isEditingThis ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          background: '#f8fafc',
                          padding: '8px 12px',
                          borderRadius: '8px',
                        }}
                      >
                        <input
                          type="date"
                          value={editEffectiveFrom}
                          onChange={(e) => setEditEffectiveFrom(e.target.value)}
                          style={{
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '12px',
                          }}
                        />
                        <span style={{ fontSize: '12px', color: '#64748b' }}>to</span>
                        <input
                          type="date"
                          value={editEffectiveTo}
                          onChange={(e) => setEditEffectiveTo(e.target.value)}
                          style={{
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '12px',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(member)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '6px',
                            background: '#10b981',
                            color: '#ffffff',
                            border: 'none',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                          }}
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '6px',
                            background: '#e2e8f0',
                            color: '#475569',
                            border: 'none',
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '12px',
                          color: '#64748b',
                          background: '#f8fafc',
                          padding: '6px 10px',
                          borderRadius: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Calendar size={13} color="#64748b" />
                          <span>
                            {formatDisplayDate(member.effective_from)} $\rightarrow${' '}
                            {formatDisplayDate(member.effective_to)}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(member)}
                            title="Edit date range"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#64748b',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              padding: '2px',
                            }}
                          >
                            <Edit2 size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleMemberActive(member)}
                            title={member.is_active ? 'Deactivate assignment' : 'Activate assignment'}
                            style={{
                              background: member.is_active ? '#ecfdf5' : '#f1f5f9',
                              border: member.is_active ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                              color: member.is_active ? '#059669' : '#64748b',
                              borderRadius: '12px',
                              padding: '2px 8px',
                              fontSize: '11px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <span
                              style={{
                                width: '5px',
                                height: '5px',
                                borderRadius: '50%',
                                backgroundColor: member.is_active ? '#10b981' : '#94a3b8',
                              }}
                            />
                            <span>{member.is_active ? 'Active' : 'Inactive'}</span>
                          </button>

                          {confirmDeleteId === member.user_shift_id ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <button
                                type="button"
                                onClick={() => handleRemove(member.user_shift_id)}
                                style={{
                                  background: '#ef4444',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '2px 6px',
                                  fontSize: '11px',
                                  cursor: 'pointer',
                                }}
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                style={{
                                  background: '#e2e8f0',
                                  color: '#475569',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '2px 6px',
                                  fontSize: '11px',
                                  cursor: 'pointer',
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(member.user_shift_id)}
                              title="Remove assignment"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#94a3b8',
                                cursor: 'pointer',
                                padding: '2px',
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
