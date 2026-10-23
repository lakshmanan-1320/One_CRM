/**
 * frontend/src/pages/platform/departments/DepartmentMembersModal.jsx
 *
 * Slide-over / modal component for managing department members and workload capacities.
 */

import React, { useState } from 'react';
import {
  X,
  UserPlus,
  Trash2,
  Power,
  Check,
  AlertCircle,
  Loader2,
  Users,
  ShieldCheck,
  Sliders,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useDepartmentStore } from '../../../features/departments/store/useDepartmentStore';

export default function DepartmentMembersModal() {
  const {
    activeDepartment,
    members,
    availableUsers,
    isLoadingMembers,
    isMemberSubmitting,
    togglingMemberId,
    memberError,
    closeMemberModal,
    addMember,
    updateMember,
    toggleMemberStatus,
    removeMember,
  } = useDepartmentStore();

  // Add Member Form state
  const [selectedUserId, setSelectedUserId] = useState('');
  const [newMaxWorkload, setNewMaxWorkload] = useState(5);
  const [newIsEligible, setNewIsEligible] = useState(true);

  // Inline editing state for member workload: { [memberId]: number }
  const [editingWorkloadId, setEditingWorkloadId] = useState(null);
  const [editingWorkloadVal, setEditingWorkloadVal] = useState(5);

  // Removing confirmation state: memberId | null
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  if (!activeDepartment) return null;

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUserId) {
      toast.warning('Please select a platform user to add.');
      return;
    }

    const workloadNum = parseInt(newMaxWorkload, 10);
    if (isNaN(workloadNum) || workloadNum < 1 || workloadNum > 100) {
      toast.error('Max workload must be between 1 and 100.');
      return;
    }

    const res = await addMember(activeDepartment.department_id, {
      platform_user_id: selectedUserId,
      is_eligible_for_assignment: newIsEligible,
      max_workload: workloadNum,
      is_active: true,
    });

    if (res.success) {
      toast.success(`Added ${res.data.platform_user_name} to ${activeDepartment.department_name}.`);
      setSelectedUserId('');
      setNewMaxWorkload(5);
      setNewIsEligible(true);
    } else {
      toast.error(res.error || 'Failed to add department member.');
    }
  };

  const handleToggleEligibility = async (member) => {
    const nextEligible = !member.is_eligible_for_assignment;
    const res = await updateMember(activeDepartment.department_id, member.department_member_id, {
      is_eligible_for_assignment: nextEligible,
    });

    if (res.success) {
      toast.success(
        `${member.platform_user_name} is now ${nextEligible ? 'eligible' : 'excluded from'} automatic assignment.`
      );
    } else {
      toast.error(res.error || 'Failed to update assignment eligibility.');
    }
  };

  // Designated recipients get EMAIL alerts for client replies on unassigned tickets
  // in this department (otherwise those go to Super Admins).
  const handleToggleUnassignedAlerts = async (member) => {
    const next = !member.receives_unassigned_alerts;
    const res = await updateMember(activeDepartment.department_id, member.department_member_id, {
      receives_unassigned_alerts: next,
    });
    if (res.success) {
      toast.success(
        `${member.platform_user_name} will ${next ? 'now' : 'no longer'} receive emails for replies on unassigned tickets.`
      );
    } else {
      toast.error(res.error || 'Failed to update email alerts.');
    }
  };

  const handleStartEditWorkload = (member) => {
    setEditingWorkloadId(member.department_member_id);
    setEditingWorkloadVal(member.max_workload || 5);
  };

  const handleSaveWorkload = async (member) => {
    const workloadNum = parseInt(editingWorkloadVal, 10);
    if (isNaN(workloadNum) || workloadNum < 1 || workloadNum > 100) {
      toast.error('Workload capacity must be between 1 and 100.');
      return;
    }

    const res = await updateMember(activeDepartment.department_id, member.department_member_id, {
      max_workload: workloadNum,
    });

    if (res.success) {
      toast.success(`Updated workload capacity for ${member.platform_user_name} to ${workloadNum}.`);
      setEditingWorkloadId(null);
    } else {
      toast.error(res.error || 'Failed to update workload capacity.');
    }
  };

  const handleToggleStatus = async (member) => {
    const actionLabel = member.is_active ? 'deactivated' : 'activated';
    const res = await toggleMemberStatus(
      activeDepartment.department_id,
      member.department_member_id,
      member.is_active
    );

    if (res.success) {
      toast.success(`Member ${member.platform_user_name} ${actionLabel}.`);
    } else {
      toast.error(res.error || 'Failed to update member status.');
    }
  };

  const handleConfirmRemove = async (member) => {
    const userForRestoration = {
      platform_user_id: member.platform_user_id,
      platform_user_name: member.platform_user_name,
      platform_user_email: member.platform_user_email,
      role: member.role,
      platform_user_status: member.platform_user_status,
    };

    const res = await removeMember(
      activeDepartment.department_id,
      member.department_member_id,
      userForRestoration
    );

    if (res.success) {
      toast.success(`Removed ${member.platform_user_name} from ${activeDepartment.department_name}.`);
      setConfirmDeleteId(null);
    } else {
      toast.error(res.error || 'Failed to remove member.');
    }
  };

  const eligibleCount = members.filter((m) => m.is_active && m.is_eligible_for_assignment).length;
  const activeCount = members.filter((m) => m.is_active).length;

  return (
    <div
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && closeMemberModal()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
        background: 'rgba(13, 18, 28, 0.65)',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        className="card"
        style={{
          width: 'min(100%, 820px)',
          background: '#ffffff',
          borderRadius: '16px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '90vh',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#ffffff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#0f172a' }}>
                  {activeDepartment.department_name}
                </h2>
                <span
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '12px',
                    fontWeight: '600',
                    background: '#f1f5f9',
                    color: '#475569',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  {activeDepartment.department_code}
                </span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '13px', color: '#64748b' }}>
                Assign members, configure workload capacity, and control ticket assignment eligibility.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeMemberModal}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748b',
              background: '#f1f5f9',
              cursor: 'pointer',
              border: 'none',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Quick Metrics Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '12px',
            }}
          >
            <div
              style={{
                background: '#f8fafc',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid #e2e8f0',
              }}
            >
              <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>Total Members</div>
              <div style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a' }}>{members.length}</div>
            </div>
            <div
              style={{
                background: '#f0fdf4',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid #bbf7d0',
              }}
            >
              <div style={{ fontSize: '12px', color: '#166534', fontWeight: '600' }}>Active Members</div>
              <div style={{ fontSize: '18px', fontWeight: '800', color: '#15803d' }}>{activeCount}</div>
            </div>
            <div
              style={{
                background: '#eff6ff',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid #bfdbfe',
              }}
            >
              <div style={{ fontSize: '12px', color: '#1e40af', fontWeight: '600' }}>Round Robin Active</div>
              <div style={{ fontSize: '18px', fontWeight: '800', color: '#2563eb' }}>{eligibleCount}</div>
            </div>
          </div>

          {/* Error Banner */}
          {memberError && (
            <div
              style={{
                padding: '12px 16px',
                background: '#fef2f2',
                border: '1px solid #fee2e2',
                borderRadius: '8px',
                color: '#b91c1c',
                fontSize: '13.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={16} />
              <span>{memberError}</span>
            </div>
          )}

          {/* Add Member Section */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '18px 20px',
            }}
          >
            <div style={{ fontSize: '14px', fontWeight: '700', color: '#0f172a', marginBottom: '12px' }}>
              Add Platform User to Department
            </div>

            {availableUsers.length === 0 ? (
              <div style={{ fontSize: '13px', color: '#64748b', fontStyle: 'italic' }}>
                All available active platform users are already assigned to this department.
              </div>
            ) : (
              <form onSubmit={handleAddSubmit} style={{ display: 'grid', gap: '14px' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.5fr 1fr auto',
                    gap: '12px',
                    alignItems: 'flex-start',
                  }}
                >
                  {/* User Select */}
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                      Select Platform User <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <select
                      value={selectedUserId}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setSelectedUserId(uid);
                        const selectedUser = availableUsers.find((u) => u.platform_user_id === uid);
                        if (selectedUser?.role === 'manager') {
                          setNewIsEligible(false);
                          setNewMaxWorkload('0');
                        } else if (selectedUser) {
                          setNewIsEligible(true);
                          setNewMaxWorkload('5');
                        }
                      }}
                      required
                      style={{
                        width: '100%',
                        height: '40px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        padding: '0 10px',
                        fontSize: '13.5px',
                        background: '#ffffff',
                      }}
                    >
                      <option value="">-- Choose active user --</option>
                      {availableUsers.map((u) => (
                        <option key={u.platform_user_id} value={u.platform_user_id}>
                          {u.platform_user_name} ({u.role || 'user'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Max Workload Input */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label style={{ fontSize: '12.5px', fontWeight: '600', color: '#475569' }}>
                        Max Workload Capacity
                      </label>
                      <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                        {availableUsers.find((u) => u.platform_user_id === selectedUserId)?.role === 'manager'
                          ? 'Default: 0 for Manager'
                          : 'Default: 5 for Employee'}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={newMaxWorkload}
                      onChange={(e) => setNewMaxWorkload(e.target.value)}
                      required
                      style={{
                        width: '100%',
                        height: '40px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        padding: '0 10px',
                        fontSize: '13.5px',
                        background: '#ffffff',
                      }}
                    />
                  </div>

                  {/* Submit Button */}
                  <div style={{ paddingTop: '22px' }}>
                    <button
                      type="submit"
                      disabled={isMemberSubmitting || !selectedUserId}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        height: '40px',
                        padding: '0 18px',
                        borderRadius: '8px',
                        background: isMemberSubmitting || !selectedUserId ? '#94a3b8' : 'var(--accent, #f26b38)',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        fontWeight: '700',
                        border: 'none',
                        cursor: isMemberSubmitting || !selectedUserId ? 'not-allowed' : 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isMemberSubmitting ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <UserPlus size={15} />
                      )}
                      <span>Add Member</span>
                    </button>
                  </div>
                </div>

                {/* Eligibility Checkbox */}
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={newIsEligible}
                    onChange={(e) => setNewIsEligible(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: 'var(--accent, #f26b38)' }}
                  />
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#334155' }}>
                    Eligible for automatic True Round Robin ticket assignment
                  </span>
                </label>
              </form>
            )}
          </div>

          {/* Members Table */}
          <div>
            <div style={{ fontSize: '14px', fontWeight: '800', color: '#000000', marginBottom: '12px' }}>
              Current Department Members
            </div>

            {isLoadingMembers ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: '#000000' }}>
                <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: '#000000' }} />
                <div style={{ fontSize: '13.5px', fontWeight: '600', color: '#000000' }}>Loading members...</div>
              </div>
            ) : members.length === 0 ? (
              <div
                style={{
                  padding: '36px 20px',
                  textAlign: 'center',
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  borderRadius: '12px',
                  color: '#000000',
                }}
              >
                <Users size={32} color="#000000" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontSize: '14.5px', fontWeight: '800', color: '#000000', marginBottom: '4px' }}>
                  No members assigned yet
                </div>
                <p style={{ margin: 0, fontSize: '13px', color: '#000000' }}>
                  Use the form above to add your first platform user to this department.
                </p>
              </div>
            ) : (
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '2px solid #cbd5e1' }}>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: '#000000', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        User
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: '#000000', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        Max Workload
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: '#000000', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        Assignment
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: '#000000', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        Status
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: '#000000', textTransform: 'uppercase', textAlign: 'right', letterSpacing: '0.02em' }}>
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => {
                      const isToggling = togglingMemberId === member.department_member_id;
                      const isEditingWorkload = editingWorkloadId === member.department_member_id;

                      return (
                        <tr
                          key={member.department_member_id}
                          style={{
                            borderBottom: '1px solid #e2e8f0',
                            background: '#ffffff',
                          }}
                        >
                          {/* User info */}
                          <td style={{ padding: '14px 16px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  background: '#f1f5f9',
                                  color: '#000000',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: '800',
                                  fontSize: '13px',
                                  border: '1px solid #cbd5e1',
                                }}
                              >
                                {(member.platform_user_name || 'U').slice(0, 1).toUpperCase()}
                              </div>
                              <div>
                                <div style={{ fontSize: '13.5px', fontWeight: '800', color: '#000000' }}>
                                  {member.platform_user_name}
                                </div>
                                <div style={{ fontSize: '12px', fontWeight: '600', color: '#000000' }}>
                                  {member.platform_user_email}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Max Workload Capacity */}
                          <td style={{ padding: '14px 16px' }}>
                            {isEditingWorkload ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={editingWorkloadVal}
                                  onChange={(e) => setEditingWorkloadVal(e.target.value)}
                                  style={{
                                    width: '65px',
                                    height: '32px',
                                    padding: '0 8px',
                                    borderRadius: '6px',
                                    border: '1.5px solid #000000',
                                    fontSize: '13px',
                                    fontWeight: '800',
                                    color: '#000000',
                                  }}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveWorkload(member)}
                                  title="Save Workload"
                                  style={{
                                    width: '30px',
                                    height: '30px',
                                    borderRadius: '6px',
                                    background: '#16a34a',
                                    color: '#ffffff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: 'none',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Check size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingWorkloadId(null)}
                                  title="Cancel"
                                  style={{
                                    width: '30px',
                                    height: '30px',
                                    borderRadius: '6px',
                                    background: '#f1f5f9',
                                    color: '#000000',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: '1px solid #cbd5e1',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <X size={15} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStartEditWorkload(member)}
                                title="Click to adjust workload capacity"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '4px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  fontSize: '12.5px',
                                  fontWeight: '800',
                                  color: '#000000',
                                  cursor: 'pointer',
                                }}
                              >
                                <span style={{ color: '#000000', fontWeight: '800' }}>{member.max_workload !== undefined ? member.max_workload : 5} tickets</span>
                                <Sliders size={12} color="#000000" />
                              </button>
                            )}
                          </td>

                          {/* Eligibility Toggle */}
                          <td style={{ padding: '14px 16px' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleEligibility(member)}
                              title={
                                member.is_eligible_for_assignment
                                  ? 'Click to switch to Manual Only (Supervisory / Escalations)'
                                  : 'Click to include in automatic Round Robin routing'
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '4px 10px',
                                borderRadius: '12px',
                                fontSize: '12px',
                                fontWeight: '800',
                                color: '#000000',
                                background: member.is_eligible_for_assignment ? '#ecfdf5' : '#fffbeb',
                                border: member.is_eligible_for_assignment
                                  ? '1px solid #86efac'
                                  : '1px solid #fde68a',
                                cursor: 'pointer',
                              }}
                            >
                              {member.is_eligible_for_assignment ? (
                                <>
                                  <CheckCircle2 size={13} color="#16a34a" />
                                  <span style={{ color: '#000000', fontWeight: '800' }}>Eligible</span>
                                </>
                              ) : (
                                <>
                                  <XCircle size={13} color="#d97706" />
                                  <span style={{ color: '#000000', fontWeight: '800' }}>Excluded</span>
                                </>
                              )}
                            </button>
                            <label
                              title="Email this member when a client replies to an unassigned ticket in this department. If nobody is designated, Super Admins are emailed."
                              style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '11.5px', color: '#334155', cursor: 'pointer', whiteSpace: 'nowrap' }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(member.receives_unassigned_alerts)}
                                onChange={() => handleToggleUnassignedAlerts(member)}
                              />
                              Unassigned reply emails
                            </label>
                          </td>

                          {/* Status */}
                          <td style={{ padding: '14px 16px' }}>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(member)}
                              disabled={isToggling}
                              title={member.is_active ? 'Click to deactivate' : 'Click to activate'}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '4px 10px',
                                borderRadius: '12px',
                                fontSize: '12px',
                                fontWeight: '800',
                                color: '#000000',
                                background: member.is_active ? '#f0fdf4' : '#f8fafc',
                                border: member.is_active ? '1px solid #86efac' : '1px solid #cbd5e1',
                                cursor: isToggling ? 'not-allowed' : 'pointer',
                              }}
                            >
                              {isToggling ? (
                                <Loader2 size={12} className="animate-spin" color="#000000" />
                              ) : (
                                <Power size={11} color={member.is_active ? '#16a34a' : '#64748b'} />
                              )}
                              <span style={{ color: '#000000', fontWeight: '800' }}>{member.is_active ? 'Active' : 'Inactive'}</span>
                            </button>
                          </td>

                          {/* Remove Action */}
                          <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                            {confirmDeleteId === member.department_member_id ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '12px', color: '#b91c1c', fontWeight: '700' }}>
                                  Remove?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmRemove(member)}
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: '5px',
                                    background: '#ef4444',
                                    color: '#ffffff',
                                    fontSize: '11.5px',
                                    fontWeight: '800',
                                    border: 'none',
                                    cursor: 'pointer',
                                  }}
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: '5px',
                                    background: '#f1f5f9',
                                    color: '#000000',
                                    fontSize: '11.5px',
                                    fontWeight: '700',
                                    border: '1px solid #cbd5e1',
                                    cursor: 'pointer',
                                  }}
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(member.department_member_id)}
                                title="Remove member from department"
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  background: '#fef2f2',
                                  border: '1px solid #fecaca',
                                  color: '#000000',
                                  fontSize: '12px',
                                  fontWeight: '800',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <Trash2 size={13} color="#dc2626" />
                                <span style={{ color: '#000000', fontWeight: '700' }}>Remove</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '16px 24px',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'flex-end',
            background: '#f8fafc',
          }}
        >
          <button
            type="button"
            onClick={closeMemberModal}
            style={{
              padding: '9px 20px',
              borderRadius: '8px',
              fontSize: '13.5px',
              fontWeight: '600',
              color: '#334155',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              cursor: 'pointer',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
