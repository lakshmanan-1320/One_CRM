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
  // Managers are exempt from frontline capacity thresholds for intentional manual escalations
  const isSelectedMemberAtCapacity = Boolean(
    selectedMember && !isSelectedMemberManager && selectedMember.current_workload >= selectedMember.max_workload
  );
  const isSelectedMemberOffDuty = Boolean(
    selectedMember && !selectedMember.is_on_duty
  );
  const requiresOverride = isSelectedMemberAtCapacity || isSelectedMemberOffDuty;
  const isConfirmDisabled =
    !selectedAssigneeId ||
    isAssigning ||
    (requiresOverride && !overrideCapacity);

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
          background: '#ffffff',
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
            borderBottom: '1px solid #e2e8f0',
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
                  color: '#0f172a',
                  background: '#f1f5f9',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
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
                  color: '#475569',
                  background: '#f8fafc',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <Layers size={12} color="#64748b" />
                <span>{activeTicket?.department_name}</span>
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#0f172a' }}>
              {activeTicket?.assigned_to ? 'Reassign Ticket Agent' : 'Assign Ticket Agent'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#f1f5f9',
              border: 'none',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#64748b',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        {isLoadingMembers ? (
          <div style={{ padding: '40px 0', textAlign: 'center', color: '#64748b' }}>
            <Loader2 size={28} className="spin" style={{ margin: '0 auto 8px' }} />
            <p style={{ margin: 0, fontSize: '13px' }}>Loading department roster & live workloads...</p>
          </div>
        ) : assignableMembers.length === 0 ? (
          <div style={{ padding: '30px 20px', textAlign: 'center', color: '#64748b' }}>
            <UserX size={36} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
            <h4 style={{ margin: '0 0 6px', fontSize: '15px', color: '#0f172a' }}>
              No members found in {activeTicket?.department_name}
            </h4>
            <p style={{ margin: 0, fontSize: '13px' }}>
              Please enroll platform users into this department under Department Management.
            </p>
          </div>
        ) : (
          <div>
            <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#64748b' }}>
              Select an active member of <strong>{activeTicket?.department_name}</strong>. Workloads reflect active open tickets under this department.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
              {assignableMembers.map((member) => {
                const isSelected = selectedAssigneeId === member.platform_user_id;
                const isManager = member.role === 'manager' || member.department_role === 'manager';
                const isAccountActive = member.is_active && member.user_status === 'active';
                const isAtCapacity = !isManager && member.current_workload >= member.max_workload;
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
                        if (!isAtCapacity) {
                          setOverrideCapacity(false);
                        }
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
                        : isAtCapacity
                        ? '1px solid #fed7aa'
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
                          if (!isAtCapacity) setOverrideCapacity(false);
                        }}
                        style={{ cursor: isAssignable ? 'pointer' : 'not-allowed' }}
                      />

                      <div
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '50%',
                          background: isSelected ? '#dbeafe' : isManager ? '#ede9fe' : '#f1f5f9',
                          color: isSelected ? '#1d4ed8' : isManager ? '#7c3aed' : '#475569',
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
                          <span style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a' }}>
                            {member.name}
                          </span>
                          {isCurrent && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: '700',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: '#eff6ff',
                                color: '#2563eb',
                                border: '1px solid #bfdbfe',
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
                              background: isManager ? '#f5f3ff' : '#f1f5f9',
                              color: isManager ? '#7c3aed' : '#475569',
                              border: `1px solid ${isManager ? '#ddd6fe' : '#cbd5e1'}`,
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
                                background: '#ecfdf5',
                                color: '#047857',
                                border: '1px solid #a7f3d0',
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
                                background: '#fffbeb',
                                color: '#b45309',
                                border: '1px solid #fde68a',
                              }}
                              title="Currently outside scheduled shift hours"
                            >
                              ○ OFF DUTY
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {member.email}
                        </div>
                      </div>
                    </div>

                    {/* Capacity Pill & Workload Indicator */}
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      {isManager ? (
                        <div style={{ fontSize: '12px', fontWeight: '700', color: '#7c3aed' }}>
                          {member.current_workload} active {member.current_workload === 1 ? 'ticket' : 'tickets'}
                        </div>
                      ) : (
                        <>
                          <div style={{ fontSize: '12px', fontWeight: '700', color: isAtCapacity ? '#c2410c' : '#15803d' }}>
                            {member.current_workload} / {member.max_workload} active
                          </div>
                          <div>
                            {!member.is_eligible_for_assignment ? (
                              <span style={{ fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>
                                Ineligible
                              </span>
                            ) : isAtCapacity ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  fontSize: '10px',
                                  fontWeight: '700',
                                  background: '#ffedd5',
                                  color: '#c2410c',
                                  border: '1px solid #fed7aa',
                                }}
                              >
                                Full Capacity
                              </span>
                            ) : (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  fontSize: '10px',
                                  fontWeight: '700',
                                  background: '#dcfce7',
                                  color: '#15803d',
                                  border: '1px solid #bbf7d0',
                                }}
                              >
                                {member.available_capacity} free slot{member.available_capacity > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Admin Override Section if selected member is at capacity or off-duty */}
            {selectedMember && requiresOverride && (
              <div
                style={{
                  background: '#fff7ed',
                  border: '1px solid #fed7aa',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  marginBottom: '18px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <AlertTriangle size={18} color="#ea580c" />
                  <span style={{ fontSize: '13px', fontWeight: '700', color: '#9a3412' }}>
                    {isSelectedMemberAtCapacity && isSelectedMemberOffDuty
                      ? `Capacity Limit Reached (${selectedMember.current_workload}/${selectedMember.max_workload}) & Agent is OFF DUTY`
                      : isSelectedMemberAtCapacity
                      ? `Capacity Limit Reached (${selectedMember.current_workload} / ${selectedMember.max_workload})`
                      : 'Agent is Currently OFF DUTY (Outside Shift Hours)'}
                  </span>
                </div>
                <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#9a3412', lineHeight: 1.5 }}>
                  {isSelectedMemberAtCapacity && isSelectedMemberOffDuty
                    ? `${selectedMember.name} has reached maximum ticket capacity and is currently outside scheduled working hours. Check the box below to assign anyway.`
                    : isSelectedMemberAtCapacity
                    ? `${selectedMember.name} is currently handling ${selectedMember.current_workload} active tickets (limit: ${selectedMember.max_workload}). Check the box below to assign anyway.`
                    : `${selectedMember.name} is currently outside scheduled shift hours. Check the box below to assign anyway.`}
                </p>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: '700',
                    color: '#7c2d12',
                    marginBottom: '10px',
                  }}
                >
                  <input
                    type="checkbox"
                    id="checkbox-override-capacity"
                    checked={overrideCapacity}
                    onChange={(e) => setOverrideCapacity(e.target.checked)}
                  />
                  <span>
                    {isSelectedMemberAtCapacity && isSelectedMemberOffDuty
                      ? 'Assign beyond capacity limits and outside shift hours'
                      : isSelectedMemberAtCapacity
                      ? 'Assign beyond maximum capacity limit'
                      : 'Assign outside scheduled shift hours'}
                  </span>
                </label>

                {overrideCapacity && (
                  <div>
                    <input
                      type="text"
                      id="input-override-reason"
                      placeholder="Reason for override (e.g. urgent escalation, VIP client)..."
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid #fdba74',
                        fontSize: '12px',
                        outline: 'none',
                        background: '#ffffff',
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
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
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
                  boxShadow: '0 2px 8px rgba(242, 107, 56, 0.25)',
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
