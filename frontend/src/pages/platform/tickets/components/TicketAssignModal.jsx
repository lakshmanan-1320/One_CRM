/**
 * frontend/src/pages/platform/tickets/components/TicketAssignModal.jsx
 *
 * Modal for assigning or reassigning a platform support ticket to an active department member.
 * Displays real-time workload capacity indicators, capacity exhaustion warnings,
 * admin override checkbox + justification input, and confirm/cancel actions.
 */

import React from 'react';
import {
  Layers,
  X,
  Loader2,
  UserX,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

export default function TicketAssignModal({
  isOpen,
  onClose,
  activeTicket,
  isLoadingMembers,
  assignableMembers = [],
  selectedAssigneeId,
  setSelectedAssigneeId,
  overrideCapacity,
  setOverrideCapacity,
  overrideReason,
  setOverrideReason,
  isAssigning,
  onConfirmAssignment,
}) {
  if (!isOpen) return null;

  const selectedMember = assignableMembers.find((m) => m.platform_user_id === selectedAssigneeId);
  const isSelectedMemberManager = Boolean(
    selectedMember && (selectedMember.role === 'manager' || selectedMember.department_role === 'manager')
  );
  // Off-duty check (informative)
  const isSelectedMemberOffDuty = Boolean(
    selectedMember && !selectedMember.is_on_duty
  );
  // Assigning to someone off shift needs an explicit admin override (the server enforces this too).
  const needsOverride = isSelectedMemberOffDuty && !overrideCapacity;
  const isConfirmDisabled = !selectedAssigneeId || isAssigning || needsOverride;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1100,
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--pa-surface-1, #ffffff)',
          borderRadius: '16px',
          maxWidth: '580px',
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 25px 60px rgba(0,0,0,0.25)',
          position: 'relative',
          padding: '24px 28px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            paddingBottom: '16px',
            marginBottom: '18px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontWeight: '800',
                  fontSize: '13px',
                  color: 'var(--pa-text-1, #0f172a)',
                  background: 'var(--pa-fill-2, #f1f5f9)',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                }}
              >
                {activeTicket?.ticket_number}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '12px',
                  fontWeight: '600',
                  color: 'var(--pa-text-2, #475569)',
                  background: 'var(--pa-fill-1, #f8fafc)',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                }}
              >
                <Layers size={12} color="#64748b" />
                <span>{activeTicket?.department_name}</span>
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
              {activeTicket?.assigned_to ? 'Reassign Ticket Agent' : 'Assign Ticket Agent'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'var(--pa-fill-2, #f1f5f9)',
              border: 'none',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--pa-text-3, #64748b)',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        {isLoadingMembers ? (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--pa-text-3, #64748b)' }}>
            <Loader2 size={28} className="spin" style={{ margin: '0 auto 8px' }} />
            <p style={{ margin: 0, fontSize: '13px' }}>Loading department roster & live workloads...</p>
          </div>
        ) : assignableMembers.length === 0 ? (
          <div style={{ padding: '30px 20px', textAlign: 'center', color: 'var(--pa-text-3, #64748b)' }}>
            <UserX size={36} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
            <h4 style={{ margin: '0 0 6px', fontSize: '15px', color: 'var(--pa-text-1, #0f172a)' }}>
              No members found in {activeTicket?.department_name}
            </h4>
            <p style={{ margin: 0, fontSize: '13px' }}>
              Please enroll platform users into this department under Department Management.
            </p>
          </div>
        ) : (
          <div>
            <p style={{ margin: '0 0 14px', fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
              Select an active member of <strong>{activeTicket?.department_name}</strong>. Workloads reflect active open tickets under this department.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
              {assignableMembers.map((member) => {
                const isSelected = selectedAssigneeId === member.platform_user_id;
                const isManager = member.role === 'manager' || member.department_role === 'manager';
                const isAccountActive = member.is_active && member.user_status === 'active';
                // Managers and active department members can be manually assigned for escalations
                const isAssignable = isAccountActive;
                const isCurrent = activeTicket?.assigned_to === member.platform_user_id;

                return (
                  <div
                    key={member.platform_user_id}
                    id={`assign-member-row-${member.platform_user_id}`}
                    onClick={() => {
                      if (isAssignable) {
                        setSelectedAssigneeId(member.platform_user_id);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected
                        ? '2px solid #2563eb'
                        : isManager
                        ? '1px solid #e9d5ff'
                        : '1px solid #e2e8f0',
                      background: isSelected
                        ? '#f0f7ff'
                        : !isAssignable
                        ? '#f8fafc'
                        : isManager
                        ? '#faf5ff'
                        : '#ffffff',
                      cursor: !isAssignable ? 'not-allowed' : 'pointer',
                      opacity: !isAssignable ? 0.6 : 1,
                      transition: 'all 0.1s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <input
                        type="radio"
                        name="assignee_radio"
                        checked={isSelected}
                        disabled={!isAssignable}
                        onChange={() => {
                          setSelectedAssigneeId(member.platform_user_id);
                        }}
                        style={{ cursor: isAssignable ? 'pointer' : 'not-allowed' }}
                      />

                      <div
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '50%',
                          background: isSelected ? 'var(--pa-accent-tint, #dbeafe)' : isManager ? 'var(--pa-violet-bg, #ede9fe)' : 'var(--pa-fill-2, #f1f5f9)',
                          color: isSelected ? 'var(--pa-accent-fg, #1d4ed8)' : isManager ? 'var(--pa-violet, #7c3aed)' : 'var(--pa-text-2, #475569)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: '700',
                          fontSize: '13px',
                          flexShrink: 0,
                        }}
                      >
                        {member.name?.charAt(0).toUpperCase()}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
                            {member.name}
                          </span>
                          {isCurrent && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: '700',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'var(--pa-accent-tint, #eff6ff)',
                                color: 'var(--pa-accent-fg, #2563eb)',
                                border: '1px solid var(--pa-accent-line, #bfdbfe)',
                              }}
                            >
                              Current
                            </span>
                          )}
                          {/* Dynamic Role Badge from API */}
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: '700',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              background: isManager ? 'var(--pa-violet-bg, #f5f3ff)' : 'var(--pa-fill-2, #f1f5f9)',
                              color: isManager ? 'var(--pa-violet, #7c3aed)' : 'var(--pa-text-2, #475569)',
                              border: `1px solid ${isManager ? 'var(--pa-violet-line, #ddd6fe)' : 'var(--pa-line-3, #cbd5e1)'}`,
                              textTransform: 'capitalize',
                            }}
                          >
                            {member.role ? (member.role.toLowerCase() === 'super_admin' ? 'Super Admin' : member.role.replace(/_/g, ' ')) : (member.department_role || 'Member')}
                          </span>

                          {member.is_on_duty ? (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: '700',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'var(--pa-ok-bg, #ecfdf5)',
                                color: 'var(--pa-ok, #047857)',
                                border: '1px solid var(--pa-ok-line, #a7f3d0)',
                              }}
                              title={member.shift_name ? `Active shift: ${member.shift_name}` : 'On Duty'}
                            >
                              ● ON DUTY
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: '700',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'var(--pa-warn-bg, #fffbeb)',
                                color: 'var(--pa-warn, #b45309)',
                                border: '1px solid var(--pa-warn-line, #fde68a)',
                              }}
                              title="Currently outside scheduled shift hours"
                            >
                              ○ OFF DUTY
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {member.email}
                        </div>
                      </div>
                    </div>

                    {/* Workload Indicator */}
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: '800', color: isManager ? 'var(--pa-violet, #7c3aed)' : 'var(--pa-text-1, #0f172a)' }}>
                        {member.current_workload} active {member.current_workload === 1 ? 'ticket' : 'tickets'}
                      </div>
                      <div style={{ fontSize: '11px', color: member.is_on_duty ? 'var(--pa-ok, #047857)' : 'var(--pa-text-4, #94a3b8)', marginTop: '2px', fontWeight: '600' }}>
                        {member.is_on_duty ? '● On Shift' : '○ Outside Shift'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Off-duty agent: warning + explicit admin override */}
            {isSelectedMemberOffDuty && (
              <div
                style={{
                  marginBottom: '16px',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  background: 'var(--pa-warn-bg, #fffbeb)',
                  border: '1px solid var(--pa-warn-line, #fde68a)',
                  fontSize: '12.5px',
                  color: 'var(--pa-warn, #92400e)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                  <AlertTriangle size={15} color="#d97706" style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>
                    <strong>{selectedMember?.name}</strong> is off shift and may not see this ticket until their next shift.
                    The SLA timer keeps running.
                  </span>
                </div>

                <label
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px', fontWeight: '700', color: 'var(--pa-warn, #78350f)', cursor: 'pointer' }}
                >
                  <input
                    id="chk-admin-override"
                    type="checkbox"
                    checked={Boolean(overrideCapacity)}
                    onChange={(e) => setOverrideCapacity(e.target.checked)}
                  />
                  Assign anyway (admin override)
                </label>

                {overrideCapacity && (
                  <div style={{ marginTop: '8px' }}>
                    <label htmlFor="input-override-reason" style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: 'var(--pa-warn, #78350f)', marginBottom: '4px' }}>
                      Reason (recommended, saved to the timeline)
                    </label>
                    <input
                      id="input-override-reason"
                      type="text"
                      maxLength={500}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="e.g. Only ashmitha knows this client's setup"
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        border: '1px solid var(--pa-warn-line, #fcd34d)',
                        background: 'var(--pa-surface-1, #ffffff)',
                        fontSize: '12.5px',
                        color: 'var(--pa-text-1, #0f172a)',
                        outline: 'none',
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Footer Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  background: 'var(--pa-surface-1, #ffffff)',
                  color: 'var(--pa-text-2, #475569)',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                id="btn-confirm-assignment"
                onClick={onConfirmAssignment}
                disabled={isConfirmDisabled}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '9px 20px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'var(--accent, #f26b38)',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: isConfirmDisabled ? 'not-allowed' : 'pointer',
                  opacity: isConfirmDisabled ? 0.5 : 1,
                  boxShadow: isConfirmDisabled ? 'none' : '0 2px 8px rgba(242, 107, 56, 0.25)',
                  transition: 'all 0.15s ease',
                }}
              >
                {isAssigning ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                <span>{activeTicket?.assigned_to ? 'Confirm Reassignment' : 'Confirm Assignment'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
