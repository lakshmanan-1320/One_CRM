/**
 * frontend/src/pages/platform/shifts/ShiftMembersModal.jsx
 *
 * Upgraded slide-over drawer component for:
 * 1. Solo Employee Assignment with a modern searchable user picker (clean avatars, tags, no duplicate users, no crude brackets)
 * 2. Department-Based Team Assignment (Bulk select department & members)
 * 3. Live duty roster view for the active shift
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Search,
  ChevronDown,
  UserCheck,
  CheckSquare,
  Square,
  Briefcase,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useShiftStore } from '../../../features/shifts/store/useShiftStore';
import { formatTime12h } from './CreateEditShiftModal';

export default function ShiftMembersModal() {
  const {
    activeShift,
    members,
    availableUsers,
    departments,
    departmentMembers,
    isLoadingMembers,
    isMemberSubmitting,
    isLoadingDepartments,
    isLoadingDeptMembers,
    memberError,
    closeMemberModal,
    assignMember,
    assignDepartmentMembers,
    updateMemberAssignment,
    removeMemberAssignment,
    fetchDepartments,
    fetchDepartmentMembers,
  } = useShiftStore();

  // Mode switcher: 'solo' (Individual) | 'department' (Bulk by department)
  const [assignMode, setAssignMode] = useState('solo');

  // Solo assignment state
  const [selectedUser, setSelectedUser] = useState(null);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().substring(0, 10)
  );
  const [effectiveTo, setEffectiveTo] = useState('');
  const dropdownRef = useRef(null);

  // Department bulk assignment state
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedDeptUserIds, setSelectedDeptUserIds] = useState([]);
  const [deptEffectiveFrom, setDeptEffectiveFrom] = useState(
    new Date().toISOString().substring(0, 10)
  );
  const [deptEffectiveTo, setDeptEffectiveTo] = useState('');

  // Inline editing state for assigned members
  const [editingId, setEditingId] = useState(null);
  const [editEffectiveFrom, setEditEffectiveFrom] = useState('');
  const [editEffectiveTo, setEditEffectiveTo] = useState('');

  // Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Load departments on modal mount
  useEffect(() => {
    if (activeShift) {
      fetchDepartments();
    }
  }, [activeShift, fetchDepartments]);

  // When selected department changes, fetch members & pre-select all
  useEffect(() => {
    if (selectedDeptId) {
      fetchDepartmentMembers(selectedDeptId);
    } else {
      setSelectedDeptUserIds([]);
    }
  }, [selectedDeptId, fetchDepartmentMembers]);

  // Pre-select all department members once loaded
  useEffect(() => {
    if (departmentMembers && departmentMembers.length > 0) {
      setSelectedDeptUserIds(departmentMembers.map((m) => m.platform_user_id));
    } else {
      setSelectedDeptUserIds([]);
    }
  }, [departmentMembers]);

  // Close custom user search dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!activeShift) return null;

  // Filtered available users for solo picker
  const filteredUsers = availableUsers.filter((u) => {
    const q = userSearchTerm.toLowerCase();
    const nameMatch = (u.name || u.platform_user_name || '').toLowerCase().includes(q);
    const emailMatch = (u.email || u.platform_user_email || '').toLowerCase().includes(q);
    const deptMatch = (u.department_name || '').toLowerCase().includes(q);
    return nameMatch || emailMatch || deptMatch;
  });

  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Solo Assignment Submit
  const handleSoloAssignSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUser) {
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
      platform_user_id: selectedUser.platform_user_id,
      effective_from: effectiveFrom,
      effective_to: effectiveTo || null,
      is_active: true,
    };

    const res = await assignMember(activeShift.shift_id, payload);
    if (res.success) {
      toast.success(`${selectedUser.name || selectedUser.platform_user_name} assigned to shift successfully!`);
      setSelectedUser(null);
      setUserSearchTerm('');
      setEffectiveTo('');
    } else {
      toast.error(res.error || 'Failed to assign employee.');
    }
  };

  // Department Bulk Assignment Submit
  const handleDeptAssignSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDeptId) {
      toast.warning('Please select a department.');
      return;
    }
    if (selectedDeptUserIds.length === 0) {
      toast.warning('Please select at least one employee from the department.');
      return;
    }
    if (!deptEffectiveFrom) {
      toast.warning('Effective From date is required.');
      return;
    }
    if (deptEffectiveTo && deptEffectiveTo < deptEffectiveFrom) {
      toast.error('Effective To date must be on or after Effective From date.');
      return;
    }

    const payload = {
      department_id: selectedDeptId,
      user_ids: selectedDeptUserIds,
      effective_from: deptEffectiveFrom,
      effective_to: deptEffectiveTo || null,
      is_active: true,
    };

    const res = await assignDepartmentMembers(activeShift.shift_id, payload);
    if (res.success) {
      const { assigned_count, skipped_count, skipped } = res.data || {};
      if (skipped_count > 0) {
        toast.info(
          `Assigned ${assigned_count} employee(s). ${skipped_count} skipped due to active overlapping shifts.`
        );
      } else {
        toast.success(`Successfully assigned all ${assigned_count} department members!`);
      }
      setSelectedDeptId('');
      setSelectedDeptUserIds([]);
    } else {
      toast.error(res.error || 'Failed to assign department team.');
    }
  };

  const handleToggleSelectAllDeptUsers = () => {
    if (selectedDeptUserIds.length === departmentMembers.length) {
      setSelectedDeptUserIds([]);
    } else {
      setSelectedDeptUserIds(departmentMembers.map((m) => m.platform_user_id));
    }
  };

  const handleToggleDeptUser = (userId) => {
    if (selectedDeptUserIds.includes(userId)) {
      setSelectedDeptUserIds(selectedDeptUserIds.filter((id) => id !== userId));
    } else {
      setSelectedDeptUserIds([...selectedDeptUserIds, userId]);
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
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        justifyContent: 'flex-end',
        zIndex: 1060,
      }}
      onClick={closeMemberModal}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '720px',
          height: '100%',
          backgroundColor: '#ffffff',
          boxShadow: '-10px 0 35px rgba(0, 0, 0, 0.2)',
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideInRight 0.25s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: '24px 28px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: '22px',
                  fontWeight: '800',
                  color: '#0f172a',
                  letterSpacing: '-0.02em',
                }}
              >
                {activeShift.shift_name}
              </h2>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: '700',
                  padding: '3px 10px',
                  borderRadius: '12px',
                  background: activeShift.is_active ? '#ecfdf5' : '#f1f5f9',
                  color: activeShift.is_active ? '#059669' : '#64748b',
                  border: `1px solid ${activeShift.is_active ? '#a7f3d0' : '#e2e8f0'}`,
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
                marginTop: '10px',
                flexWrap: 'wrap',
                fontSize: '13px',
                color: '#64748b',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  color: '#1e293b',
                  fontWeight: '600',
                  background: '#eff6ff',
                  padding: '3px 8px',
                  borderRadius: '6px',
                }}
              >
                <Clock size={14} color="#3b82f6" />
                {formatTime12h(activeShift.start_time)} – {formatTime12h(activeShift.end_time)}
              </span>

              <span>•</span>
              <span style={{ fontWeight: '500' }}>{activeShift.timezone || 'Asia/Kolkata'}</span>

              <span>•</span>
              <span style={{ fontWeight: '500', color: '#475569' }}>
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
              background: '#f1f5f9',
              border: 'none',
              color: '#64748b',
              cursor: 'pointer',
              padding: '8px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#e2e8f0')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#f1f5f9')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px' }}>
          {/* Assignment Card with Segmented Switcher */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '14px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
              padding: '20px',
              marginBottom: '28px',
            }}
          >
            {/* Mode Switcher Tabs */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserPlus size={18} color="#2563eb" />
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>
                  Assign Staff to this Shift
                </h3>
              </div>

              {/* Segmented Control */}
              <div
                style={{
                  display: 'flex',
                  background: '#f1f5f9',
                  padding: '3px',
                  borderRadius: '10px',
                  gap: '2px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setAssignMode('solo')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '7px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    background: assignMode === 'solo' ? '#ffffff' : 'transparent',
                    color: assignMode === 'solo' ? '#1e293b' : '#64748b',
                    boxShadow: assignMode === 'solo' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <UserCheck size={14} />
                  Individual
                </button>
                <button
                  type="button"
                  onClick={() => setAssignMode('department')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '7px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    background: assignMode === 'department' ? '#ffffff' : 'transparent',
                    color: assignMode === 'department' ? '#1e293b' : '#64748b',
                    boxShadow: assignMode === 'department' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Building size={14} />
                  By Department
                </button>
              </div>
            </div>

            {/* ─────────────────────────────────────────────────────────────
                MODE 1: SOLO ASSIGNMENT (MODERN USER PICKER)
               ───────────────────────────────────────────────────────────── */}
            {assignMode === 'solo' && (
              <form onSubmit={handleSoloAssignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Searchable Custom User Picker */}
                <div ref={dropdownRef} style={{ position: 'relative' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                    Select Employee *
                  </label>

                  {/* Trigger Box */}
                  {!selectedUser ? (
                    <div
                      onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        borderRadius: '9px',
                        border: `1px solid ${isDropdownOpen ? '#3b82f6' : '#cbd5e1'}`,
                        background: '#ffffff',
                        cursor: 'pointer',
                        boxShadow: isDropdownOpen ? '0 0 0 3px rgba(59, 130, 246, 0.15)' : 'none',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#94a3b8', fontSize: '14px' }}>
                        <Search size={16} />
                        <span>Search active employee by name, email, or department...</span>
                      </div>
                      <ChevronDown size={16} color="#64748b" />
                    </div>
                  ) : (
                    /* Selected User Pill Preview */
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 14px',
                        borderRadius: '9px',
                        border: '1px solid #93c5fd',
                        background: '#eff6ff',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '34px',
                            height: '34px',
                            borderRadius: '50%',
                            background: '#2563eb',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: '700',
                            fontSize: '13px',
                          }}
                        >
                          {getInitials(selectedUser.name || selectedUser.platform_user_name)}
                        </div>
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: '700', color: '#1e293b' }}>
                            {selectedUser.name || selectedUser.platform_user_name}
                          </div>
                          <div style={{ fontSize: '12px', color: '#64748b' }}>
                            {selectedUser.email || selectedUser.platform_user_email} • {selectedUser.department_name || 'No Department'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {selectedUser.current_active_shift_name && (
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: '600',
                              padding: '2px 8px',
                              borderRadius: '6px',
                              background: '#fef3c7',
                              color: '#b45309',
                              border: '1px solid #fde68a',
                            }}
                          >
                            Currently: {selectedUser.current_active_shift_name}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedUser(null)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#64748b',
                            cursor: 'pointer',
                            padding: '4px',
                            borderRadius: '4px',
                          }}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Dropdown Popover */}
                  {isDropdownOpen && !selectedUser && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        marginTop: '6px',
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '10px',
                        boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
                        zIndex: 100,
                        maxHeight: '280px',
                        overflowY: 'auto',
                      }}
                    >
                      {/* Search Input Header */}
                      <div style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9', position: 'sticky', top: 0, background: '#ffffff' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', padding: '6px 10px', borderRadius: '6px' }}>
                          <Search size={14} color="#94a3b8" />
                          <input
                            type="text"
                            value={userSearchTerm}
                            onChange={(e) => setUserSearchTerm(e.target.value)}
                            placeholder="Type to filter employees..."
                            autoFocus
                            style={{
                              border: 'none',
                              background: 'transparent',
                              outline: 'none',
                              fontSize: '13px',
                              width: '100%',
                            }}
                          />
                          {userSearchTerm && (
                            <button
                              type="button"
                              onClick={() => setUserSearchTerm('')}
                              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: 0 }}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* User Items */}
                      {filteredUsers.length === 0 ? (
                        <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                          No active employees found.
                        </div>
                      ) : (
                        filteredUsers.map((u) => {
                          const hasActiveShift = !!u.current_active_shift_name;
                          return (
                            <div
                              key={u.platform_user_id}
                              onClick={() => {
                                setSelectedUser(u);
                                setIsDropdownOpen(false);
                              }}
                              style={{
                                padding: '10px 14px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f8fafc',
                                transition: 'background 0.15s ease',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = '#ffffff')}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '50%',
                                    background: '#e0e7ff',
                                    color: '#4338ca',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: '700',
                                    fontSize: '12px',
                                  }}
                                >
                                  {getInitials(u.name || u.platform_user_name)}
                                </div>
                                <div>
                                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b' }}>
                                    {u.name || u.platform_user_name}
                                  </div>
                                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                                    {u.email || u.platform_user_email}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {u.department_name && u.department_name !== 'Unassigned' && (
                                  <span
                                    style={{
                                      fontSize: '11px',
                                      fontWeight: '600',
                                      padding: '2px 7px',
                                      borderRadius: '4px',
                                      background: '#f1f5f9',
                                      color: '#475569',
                                    }}
                                  >
                                    {u.department_name}
                                  </span>
                                )}
                                {hasActiveShift ? (
                                  <span
                                    style={{
                                      fontSize: '11px',
                                      fontWeight: '600',
                                      padding: '2px 8px',
                                      borderRadius: '6px',
                                      background: '#fef3c7',
                                      color: '#b45309',
                                    }}
                                  >
                                    {u.current_active_shift_name}
                                  </span>
                                ) : (
                                  <span
                                    style={{
                                      fontSize: '11px',
                                      fontWeight: '500',
                                      padding: '2px 6px',
                                      borderRadius: '4px',
                                      background: '#f8fafc',
                                      color: '#94a3b8',
                                    }}
                                  >
                                    Unassigned
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                {/* Dates Row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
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
                        padding: '9px 12px',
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
                      placeholder="Indefinite / Ongoing"
                      style={{
                        width: '100%',
                        padding: '9px 12px',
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
                      padding: '10px 14px',
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: '8px',
                      color: '#b91c1c',
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <AlertCircle size={16} />
                    <span>{memberError}</span>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                  <button
                    type="submit"
                    disabled={isMemberSubmitting || !selectedUser}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 20px',
                      borderRadius: '8px',
                      background: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: '700',
                      cursor: isMemberSubmitting || !selectedUser ? 'not-allowed' : 'pointer',
                      opacity: isMemberSubmitting || !selectedUser ? 0.6 : 1,
                    }}
                  >
                    {isMemberSubmitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Assigning...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus size={16} />
                        <span>Assign Employee</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* ─────────────────────────────────────────────────────────────
                MODE 2: DEPARTMENT TEAM ASSIGNMENT (BULK)
               ───────────────────────────────────────────────────────────── */}
            {assignMode === 'department' && (
              <form onSubmit={handleDeptAssignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#334155', marginBottom: '6px' }}>
                    Select Department *
                  </label>
                  <select
                    value={selectedDeptId}
                    onChange={(e) => setSelectedDeptId(e.target.value)}
                    required
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: '9px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14px',
                      background: '#ffffff',
                      outline: 'none',
                    }}
                  >
                    <option value="">-- Choose a Department --</option>
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_name} ({d.active_member_count || 0} active staff)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Department Members Checkbox List */}
                {selectedDeptId && (
                  <div>
                    {isLoadingDeptMembers ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                        <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                        Loading department members...
                      </div>
                    ) : departmentMembers.length === 0 ? (
                      <div
                        style={{
                          padding: '16px',
                          background: '#f8fafc',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          textAlign: 'center',
                          color: '#64748b',
                          fontSize: '13px',
                        }}
                      >
                        No active employees found in this department.
                      </div>
                    ) : (
                      <div>
                        {/* List Header with Select All */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            background: '#f8fafc',
                            borderRadius: '8px 8px 0 0',
                            border: '1px solid #e2e8f0',
                            borderBottom: 'none',
                          }}
                        >
                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              fontSize: '12px',
                              fontWeight: '700',
                              color: '#334155',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={
                                selectedDeptUserIds.length === departmentMembers.length &&
                                departmentMembers.length > 0
                              }
                              onChange={handleToggleSelectAllDeptUsers}
                              style={{ cursor: 'pointer' }}
                            />
                            Select All ({departmentMembers.length} members)
                          </label>
                          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                            {selectedDeptUserIds.length} of {departmentMembers.length} selected
                          </span>
                        </div>

                        {/* Members scroll box */}
                        <div
                          style={{
                            maxHeight: '180px',
                            overflowY: 'auto',
                            border: '1px solid #e2e8f0',
                            borderRadius: '0 0 8px 8px',
                          }}
                        >
                          {departmentMembers.map((m) => {
                            const isChecked = selectedDeptUserIds.includes(m.platform_user_id);
                            return (
                              <div
                                key={m.platform_user_id}
                                onClick={() => handleToggleDeptUser(m.platform_user_id)}
                                style={{
                                  padding: '8px 12px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  borderBottom: '1px solid #f1f5f9',
                                  cursor: 'pointer',
                                  background: isChecked ? '#f8fafc' : '#ffffff',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => {}} // Handled by row onClick
                                    style={{ cursor: 'pointer' }}
                                  />
                                  <div
                                    style={{
                                      width: '28px',
                                      height: '28px',
                                      borderRadius: '50%',
                                      background: '#e2e8f0',
                                      color: '#334155',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontWeight: '700',
                                      fontSize: '11px',
                                    }}
                                  >
                                    {getInitials(m.name || m.platform_user_name)}
                                  </div>
                                  <div>
                                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#1e293b' }}>
                                      {m.name || m.platform_user_name}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                                      {m.email || m.platform_user_email}
                                    </div>
                                  </div>
                                </div>

                                <div>
                                  {m.current_active_shift_name ? (
                                    <span
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: '600',
                                        padding: '2px 8px',
                                        borderRadius: '6px',
                                        background: '#fef3c7',
                                        color: '#b45309',
                                      }}
                                    >
                                      Currently: {m.current_active_shift_name}
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: '500',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        background: '#f1f5f9',
                                        color: '#94a3b8',
                                      }}
                                    >
                                      Unassigned
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Dates Row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                      Effective From *
                    </label>
                    <input
                      type="date"
                      value={deptEffectiveFrom}
                      onChange={(e) => setDeptEffectiveFrom(e.target.value)}
                      required
                      style={{
                        width: '100%',
                        padding: '9px 12px',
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
                      value={deptEffectiveTo}
                      onChange={(e) => setDeptEffectiveTo(e.target.value)}
                      placeholder="Indefinite / Ongoing"
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '13px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                  <button
                    type="submit"
                    disabled={isMemberSubmitting || !selectedDeptId || selectedDeptUserIds.length === 0}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 20px',
                      borderRadius: '8px',
                      background: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: '700',
                      cursor:
                        isMemberSubmitting || !selectedDeptId || selectedDeptUserIds.length === 0
                          ? 'not-allowed'
                          : 'pointer',
                      opacity:
                        isMemberSubmitting || !selectedDeptId || selectedDeptUserIds.length === 0 ? 0.6 : 1,
                    }}
                  >
                    {isMemberSubmitting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Assigning Team...</span>
                      </>
                    ) : (
                      <>
                        <Users size={16} />
                        <span>Assign {selectedDeptUserIds.length} Members</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* ─────────────────────────────────────────────────────────────
              CURRENT ASSIGNED MEMBERS LIST
             ───────────────────────────────────────────────────────────── */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} color="#475569" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
                  Assigned Staff Members ({members.length})
                </h3>
              </div>
            </div>

            {isLoadingMembers ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                <span>Loading assigned staff...</span>
              </div>
            ) : members.length === 0 ? (
              <div
                style={{
                  padding: '36px',
                  textAlign: 'center',
                  background: '#f8fafc',
                  borderRadius: '12px',
                  border: '1px dashed #cbd5e1',
                  color: '#64748b',
                }}
              >
                <Users size={32} color="#94a3b8" style={{ margin: '0 auto 8px' }} />
                <div style={{ fontSize: '14px', fontWeight: '600', color: '#334155' }}>
                  No employees assigned yet
                </div>
                <div style={{ fontSize: '12px', marginTop: '4px' }}>
                  Use the form above to assign individual staff or entire department teams.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {members.map((m) => {
                  const isEditing = editingId === m.user_shift_id;
                  const isDutyActive = m.is_on_duty;

                  return (
                    <div
                      key={m.user_shift_id}
                      style={{
                        padding: '14px 18px',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        transition: 'box-shadow 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        {/* User identity & Live Duty Badge */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '50%',
                              background: '#3b82f6',
                              color: '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: '700',
                              fontSize: '13px',
                            }}
                          >
                            {getInitials(m.platform_user_name)}
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1e293b' }}>
                                {m.platform_user_name}
                              </span>
                              {m.department_name && (
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: '600',
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    background: '#f1f5f9',
                                    color: '#475569',
                                  }}
                                >
                                  {m.department_name}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748b' }}>
                              {m.platform_user_email}
                            </div>
                          </div>
                        </div>

                        {/* Real-time Duty Pill */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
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

                          {/* Quick Actions */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(m)}
                              title="Edit effective dates"
                              style={{
                                padding: '6px',
                                background: 'transparent',
                                border: 'none',
                                color: '#64748b',
                                cursor: 'pointer',
                                borderRadius: '6px',
                              }}
                            >
                              <Edit2 size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(m.user_shift_id)}
                              title="Remove assignment"
                              style={{
                                padding: '6px',
                                background: 'transparent',
                                border: 'none',
                                color: '#ef4444',
                                cursor: 'pointer',
                                borderRadius: '6px',
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Dates Display or Inline Editor */}
                      {!isEditing ? (
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#64748b',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            paddingTop: '6px',
                            borderTop: '1px dashed #f1f5f9',
                          }}
                        >
                          <Calendar size={13} color="#94a3b8" />
                          <span>
                            Effective: <strong>{formatDisplayDate(m.effective_from)}</strong> to{' '}
                            <strong>{formatDisplayDate(m.effective_to)}</strong>
                          </span>
                        </div>
                      ) : (
                        <div
                          style={{
                            padding: '10px',
                            background: '#f8fafc',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', color: '#64748b' }}>From:</span>
                            <input
                              type="date"
                              value={editEffectiveFrom}
                              onChange={(e) => setEditEffectiveFrom(e.target.value)}
                              style={{
                                padding: '4px 8px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                fontSize: '12px',
                              }}
                            />
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', color: '#64748b' }}>To:</span>
                            <input
                              type="date"
                              value={editEffectiveTo}
                              onChange={(e) => setEditEffectiveTo(e.target.value)}
                              style={{
                                padding: '4px 8px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                fontSize: '12px',
                              }}
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSaveEdit(m)}
                            style={{
                              padding: '5px 12px',
                              background: '#2563eb',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            style={{
                              padding: '5px 10px',
                              background: '#e2e8f0',
                              color: '#475569',
                              border: 'none',
                              borderRadius: '6px',
                              fontSize: '12px',
                              cursor: 'pointer',
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {/* Delete Confirmation Popup */}
                      {confirmDeleteId === m.user_shift_id && (
                        <div
                          style={{
                            padding: '10px 14px',
                            background: '#fef2f2',
                            borderRadius: '8px',
                            border: '1px solid #fecaca',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span style={{ fontSize: '12px', color: '#991b1b', fontWeight: '500' }}>
                            Remove shift assignment for {m.platform_user_name}?
                          </span>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => handleRemove(m.user_shift_id)}
                              style={{
                                padding: '4px 10px',
                                background: '#dc2626',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '5px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer',
                              }}
                            >
                              Yes, Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{
                                padding: '4px 8px',
                                background: '#e2e8f0',
                                color: '#475569',
                                border: 'none',
                                borderRadius: '5px',
                                fontSize: '12px',
                                cursor: 'pointer',
                              }}
                            >
                              Cancel
                            </button>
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
    </div>
  );
}
