/**
 * frontend/src/pages/platform/departments/DepartmentMembersModal.jsx
 *
 * Slide-over / modal component for managing department members and round-robin eligibility.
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
  const [newIsEligible, setNewIsEligible] = useState(true);



  // Removing confirmation state: memberId | null
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  if (!activeDepartment) return null;

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUserId) {
      toast.warning('Please select a platform user to add.');
      return;
    }

    const res = await addMember(activeDepartment.department_id, {
      platform_user_id: selectedUserId,
      is_eligible_for_assignment: newIsEligible,
      is_active: true,
    });

    if (res.success) {
      toast.success(`Added ${res.data.platform_user_name} to ${activeDepartment.department_name}.`);
      setSelectedUserId('');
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
        style={{
          width: 'min(100%, 820px)',
          background: 'var(--pa-surface-1, #ffffff)',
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
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',

          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                background: 'var(--pa-accent-tint, #eff6ff)',
                color: 'var(--pa-accent-fg, #2563eb)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                  {activeDepartment.department_name}
                </h2>
                <span
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '12px',
                    fontWeight: '600',
                    background: 'var(--pa-fill-2, #f1f5f9)',
                    color: 'var(--pa-text-2, #475569)',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--pa-line-2, #e2e8f0)',
                  }}
                >
                  {activeDepartment.department_code}
                </span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
                Add members and choose who receives tickets automatically.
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
              color: 'var(--pa-text-3, #64748b)',
              background: 'var(--pa-fill-2, #f1f5f9)',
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
                background: 'var(--pa-fill-1, #f8fafc)',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid var(--pa-line-2, #e2e8f0)',
              }}
            >
              <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600' }}>Total Members</div>
              <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>{members.length}</div>
            </div>
            <div
              style={{
                background: 'var(--pa-ok-bg, #f0fdf4)',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid var(--pa-ok-line, #bbf7d0)',
              }}
            >
              <div style={{ fontSize: '12px', color: 'var(--pa-ok, #166534)', fontWeight: '600' }}>Active Members</div>
              <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-ok, #15803d)' }}>{activeCount}</div>
            </div>
            <div
              style={{
                background: 'var(--pa-accent-tint, #eff6ff)',
                padding: '12px 16px',
                borderRadius: '10px',
                border: '1px solid var(--pa-accent-line, #bfdbfe)',
              }}
            >
              <div style={{ fontSize: '12px', color: 'var(--pa-accent-fg, #1e40af)', fontWeight: '600' }}>Round Robin Active</div>
              <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-accent-fg, #2563eb)' }}>{eligibleCount}</div>
            </div>
          </div>

          {/* Error Banner */}
          {memberError && (
            <div
              style={{
                padding: '12px 16px',
                background: 'var(--pa-bad-bg, #fef2f2)',
                border: '1px solid var(--pa-bad-line, #fee2e2)',
                borderRadius: '8px',
                color: 'var(--pa-bad, #b91c1c)',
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
              background: 'var(--pa-fill-1, #f8fafc)',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
              borderRadius: '12px',
              padding: '18px 20px',
            }}
          >
            <div style={{ fontSize: '14px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)', marginBottom: '12px' }}>
              Add Platform User to Department
            </div>

            {availableUsers.length === 0 ? (
              <div style={{ fontSize: '13px', color: 'var(--pa-text-3, #64748b)', fontStyle: 'italic' }}>
                All available active platform users are already assigned to this department.
              </div>
            ) : (
              <form onSubmit={handleAddSubmit} style={{ display: 'grid', gap: '14px' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto',
                    gap: '12px',
                    alignItems: 'flex-start',
                  }}
                >
                  {/* User Select */}
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: '600', color: 'var(--pa-text-2, #475569)', marginBottom: '4px' }}>
                      Select Platform User <span style={{ color: 'var(--pa-bad, #ef4444)' }}>*</span>
                    </label>
                    <select
                      value={selectedUserId}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setSelectedUserId(uid);
                        const selectedUser = availableUsers.find((u) => u.platform_user_id === uid);
                        if (selectedUser?.role === 'manager') {
                          setNewIsEligible(false);
                        } else if (selectedUser) {
                          setNewIsEligible(true);
                        }
                      }}
                      required
                      style={{
                        width: '100%',
                        height: '40px',
                        borderRadius: '8px',
                        border: '1px solid var(--pa-line-3, #cbd5e1)',
                        padding: '0 10px',
                        fontSize: '13.5px',
                        background: 'var(--pa-surface-1, #ffffff)',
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
                        background: isMemberSubmitting || !selectedUserId ? 'var(--pa-fill-3, #94a3b8)' : 'var(--accent, #f26b38)',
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
                  <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--pa-text-2, #334155)' }}>
                    Eligible for automatic True Round Robin ticket assignment
                  </span>
                </label>
              </form>
            )}
          </div>

          {/* Members Table */}
          <div>
            <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #000000)', marginBottom: '12px' }}>
              Current Department Members
            </div>

            {isLoadingMembers ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--pa-text-1, #000000)' }}>
                <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--pa-text-1, #000000)' }} />
                <div style={{ fontSize: '13.5px', fontWeight: '600', color: 'var(--pa-text-1, #000000)' }}>Loading members...</div>
              </div>
            ) : members.length === 0 ? (
              <div
                style={{
                  padding: '36px 20px',
                  textAlign: 'center',
                  background: 'var(--pa-fill-1, #f8fafc)',
                  border: '1px dashed var(--pa-line-3, #cbd5e1)',
                  borderRadius: '12px',
                  color: 'var(--pa-text-1, #000000)',
                }}
              >
                <Users size={32} color="#000000" style={{ margin: '0 auto 10px' }} />
                <div style={{ fontSize: '14.5px', fontWeight: '800', color: 'var(--pa-text-1, #000000)', marginBottom: '4px' }}>
                  No members assigned yet
                </div>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--pa-text-1, #000000)' }}>
                  Use the form above to add your first platform user to this department.
                </p>
              </div>
            ) : (
              <div style={{ border: '1px solid var(--pa-line-3, #cbd5e1)', borderRadius: '10px', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: 'var(--pa-fill-1, #f8fafc)', borderBottom: '2px solid var(--pa-line-3, #cbd5e1)' }}>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: 'var(--pa-text-1, #000000)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        User
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: 'var(--pa-text-1, #000000)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        Assignment
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: 'var(--pa-text-1, #000000)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                        Status
                      </th>
                      <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: '800', color: 'var(--pa-text-1, #000000)', textTransform: 'uppercase', textAlign: 'right', letterSpacing: '0.02em' }}>
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => {
                      const isToggling = togglingMemberId === member.department_member_id;

                      return (
                        <tr
                          key={member.department_member_id}
                          style={{
                            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
                            background: 'var(--pa-surface-1, #ffffff)',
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
                                  background: 'var(--pa-fill-2, #f1f5f9)',
                                  color: 'var(--pa-text-1, #000000)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: '800',
                                  fontSize: '13px',
                                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                                }}
                              >
                                {(member.platform_user_name || 'U').slice(0, 1).toUpperCase()}
                              </div>
                              <div>
                                <div style={{ fontSize: '13.5px', fontWeight: '800', color: 'var(--pa-text-1, #000000)' }}>
                                  {member.platform_user_name}
                                </div>
                                <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--pa-text-1, #000000)' }}>
                                  {member.platform_user_email}
                                </div>
                              </div>
                            </div>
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
                                color: 'var(--pa-text-1, #000000)',
                                background: member.is_eligible_for_assignment ? 'var(--pa-ok-bg, #ecfdf5)' : 'var(--pa-warn-bg, #fffbeb)',
                                border: member.is_eligible_for_assignment
                                  ? '1px solid #86efac'
                                  : '1px solid #fde68a',
                                cursor: 'pointer',
                              }}
                            >
                              {member.is_eligible_for_assignment ? (
                                <>
                                  <CheckCircle2 size={13} color="#16a34a" />
                                  <span style={{ color: 'var(--pa-text-1, #000000)', fontWeight: '800' }}>Eligible</span>
                                </>
                              ) : (
                                <>
                                  <XCircle size={13} color="#d97706" />
                                  <span style={{ color: 'var(--pa-text-1, #000000)', fontWeight: '800' }}>Excluded</span>
                                </>
                              )}
                            </button>
                            <label
                              title="Email this member when a client replies to an unassigned ticket in this department. If nobody is designated, Super Admins are emailed."
                              style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '11.5px', color: 'var(--pa-text-2, #334155)', cursor: 'pointer', whiteSpace: 'nowrap' }}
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
                                color: 'var(--pa-text-1, #000000)',
                                background: member.is_active ? 'var(--pa-ok-bg, #f0fdf4)' : 'var(--pa-fill-1, #f8fafc)',
                                border: member.is_active ? '1px solid var(--pa-ok-line, #86efac)' : '1px solid var(--pa-line-3, #cbd5e1)',
                                cursor: isToggling ? 'not-allowed' : 'pointer',
                              }}
                            >
                              {isToggling ? (
                                <Loader2 size={12} className="animate-spin" color="#000000" />
                              ) : (
                                <Power size={11} color={member.is_active ? '#16a34a' : '#64748b'} />
                              )}
                              <span style={{ color: 'var(--pa-text-1, #000000)', fontWeight: '800' }}>{member.is_active ? 'Active' : 'Inactive'}</span>
                            </button>
                          </td>

                          {/* Remove Action */}
                          <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                            {confirmDeleteId === member.department_member_id ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '12px', color: 'var(--pa-bad, #b91c1c)', fontWeight: '700' }}>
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
                                    background: 'var(--pa-fill-2, #f1f5f9)',
                                    color: 'var(--pa-text-1, #000000)',
                                    fontSize: '11.5px',
                                    fontWeight: '700',
                                    border: '1px solid var(--pa-line-3, #cbd5e1)',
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
                                  background: 'var(--pa-bad-bg, #fef2f2)',
                                  border: '1px solid var(--pa-bad-line, #fecaca)',
                                  color: 'var(--pa-text-1, #000000)',
                                  fontSize: '12px',
                                  fontWeight: '800',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <Trash2 size={13} color="#dc2626" />
                                <span style={{ color: 'var(--pa-text-1, #000000)', fontWeight: '700' }}>Remove</span>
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
            borderTop: '1px solid var(--pa-line-2, #e2e8f0)',
            display: 'flex',
            justifyContent: 'flex-end',
            background: 'var(--pa-fill-1, #f8fafc)',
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
              color: 'var(--pa-text-2, #334155)',
              background: 'var(--pa-surface-1, #ffffff)',
              border: '1px solid var(--pa-line-3, #cbd5e1)',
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
