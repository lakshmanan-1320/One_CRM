/**
 * frontend/src/pages/platform/tickets/components/TicketAssignmentCard.jsx
 *
 * Assignment & Workload Routing card for a support ticket.
 * Displays current assignee, workload capacity (e.g. 2/5 active),
 * unassigned status with auto-assignment skip reasons,
 * and admin action buttons (Auto-Assign / Assign / Reassign Agent).
 */

import React from 'react';
import {
  User,
  RefreshCw,
  UserPlus,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  UserX,
} from 'lucide-react';

export function TicketAssignmentCard({
  activeTicket,
  isSuperAdmin,
  isAutoAssigning,
  onRetryAutoAssign,
  onOpenAssignModal,
  latestAssignmentActivity,
  latestSkippedActivity,
}) {
  if (!activeTicket) return null;

  return (
    <div
      style={{
        background: 'var(--pa-surface-1, #ffffff)',
        border: '1px solid var(--pa-line-2, #e2e8f0)',
        borderRadius: '12px',
        padding: '18px 20px',
        marginBottom: '20px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              background: 'var(--pa-accent-tint, #eff6ff)',
              color: 'var(--pa-accent-fg, #2563eb)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <User size={18} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
              Assignment & Workload Routing
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
              Department-based routing with capacity constraints & least-workload selection
            </p>
          </div>
        </div>

        {/* Action buttons (Super Admin only) */}
        {isSuperAdmin && !activeTicket.needs_triage && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Only show Retry Auto-Assign button if ticket is currently unassigned */}
            {!activeTicket.assigned_to && (
              <button
                type="button"
                id="btn-retry-auto-assign"
                onClick={onRetryAutoAssign}
                disabled={isAutoAssigning}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 14px',
                  borderRadius: '8px',
                  background: 'var(--pa-fill-1, #f8fafc)',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  color: 'var(--pa-text-2, #334155)',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: isAutoAssigning ? 'not-allowed' : 'pointer',
                  opacity: isAutoAssigning ? 0.7 : 1,
                }}
                title="Retry automatic least-workload routing within department"
              >
                <RefreshCw size={13} className={isAutoAssigning ? 'spin' : ''} />
                <span>{isAutoAssigning ? 'Routing...' : 'Auto-Assign'}</span>
              </button>
            )}

            <button
              type="button"
              id="btn-open-assign-modal"
              onClick={onOpenAssignModal}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 14px',
                borderRadius: '8px',
                background: activeTicket.assigned_to ? 'var(--pa-accent-tint, #eff6ff)' : 'var(--pa-ink-solid, #0f172a)',
                border: activeTicket.assigned_to ? '1px solid var(--pa-accent-line, #bfdbfe)' : '1px solid var(--pa-line-3, #0f172a)',
                color: activeTicket.assigned_to ? 'var(--pa-accent-fg, #1d4ed8)' : '#ffffff',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer',
              }}
              title={activeTicket.assigned_to ? 'Reassign to another department member' : 'Super Admin manual assignment / override fallback'}
            >
              <UserPlus size={14} />
              <span>{activeTicket.assigned_to ? 'Reassign Agent' : 'Assign Agent'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Assignee Details View */}
      {activeTicket.needs_triage ? (
        <div
          style={{
            background: 'var(--pa-warn-bg, #fffbeb)',
            border: '1px solid var(--pa-warn-line, #fef3c7)',
            borderRadius: '8px',
            padding: '12px 14px',
            fontSize: '12px',
            color: 'var(--pa-warn, #92400e)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertTriangle size={16} color="#d97706" style={{ flexShrink: 0 }} />
          <span>Ticket is unclassified. Assign a Category above to route to a department and enable automatic assignment.</span>
        </div>
      ) : activeTicket.assigned_to ? (
        /* CASE: ASSIGNED */
        <div
          style={{
            background: 'var(--pa-fill-1, #f8fafc)',
            border: '1px solid var(--pa-line-2, #e2e8f0)',
            borderRadius: '10px',
            padding: '16px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '50%',
                background: 'var(--pa-accent-tint, #dbeafe)',
                color: 'var(--pa-accent-fg, #1d4ed8)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: '800',
                fontSize: '15px',
                border: '1px solid var(--pa-accent-line, #bfdbfe)',
                flexShrink: 0,
              }}
            >
              {activeTicket.assigned_to_name?.charAt(0).toUpperCase()}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                  {activeTicket.assigned_to_name}
                </span>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '700',
                    background:
                      latestAssignmentActivity?.details?.assignment_method === 'AUTO'
                        ? '#eff6ff'
                        : latestAssignmentActivity?.details?.assignment_method === 'ADMIN_OVERRIDE'
                        ? '#fef2f2'
                        : '#f8fafc',
                    color:
                      latestAssignmentActivity?.details?.assignment_method === 'AUTO'
                        ? '#1d4ed8'
                        : latestAssignmentActivity?.details?.assignment_method === 'ADMIN_OVERRIDE'
                        ? '#b91c1c'
                        : '#475569',
                    border: '1px solid var(--pa-line-2, #e2e8f0)',
                  }}
                >
                  {latestAssignmentActivity?.details?.assignment_method === 'AUTO'
                    ? 'Auto-Assigned'
                    : latestAssignmentActivity?.details?.assignment_method === 'ADMIN_OVERRIDE'
                    ? 'Admin Override'
                    : 'Manually Assigned'}
                </span>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', marginTop: '2px' }}>
                {activeTicket.assigned_to_email || 'Agent'} • Department: <strong>{activeTicket.department_name}</strong>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', textTransform: 'uppercase', fontWeight: '700' }}>
                Current Workload
              </div>
              <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', marginTop: '2px' }}>
                <span style={{ color: 'var(--pa-accent-fg, #2563eb)' }}>
                  {activeTicket.assigned_to_current_workload ?? latestAssignmentActivity?.details?.workload_at_assignment ?? '—'}
                </span>
                <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--pa-text-3, #64748b)', marginLeft: '6px' }}>active tickets</span>
              </div>
            </div>

            <div style={{ textAlign: 'right', borderLeft: '1px solid var(--pa-line-2, #e2e8f0)', paddingLeft: '16px' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: '700',
                  color: 'var(--pa-ok, #15803d)',
                  background: 'var(--pa-ok-bg, #dcfce7)',
                  border: '1px solid var(--pa-ok-line, #bbf7d0)',
                }}
              >
                <CheckCircle2 size={12} />
                <span>Assigned</span>
              </span>
              {activeTicket.assigned_at && (
                <div style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', marginTop: '4px' }}>
                  {new Date(activeTicket.assigned_at).toLocaleString()}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* CASE: UNASSIGNED FALLBACK */
        <div
          style={{
            background: 'var(--pa-fill-1, #f8fafc)',
            border: '1px solid var(--pa-line-2, #e2e8f0)',
            borderRadius: '10px',
            padding: '16px 18px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  background: 'var(--pa-bad-bg, #fee2e2)',
                  color: 'var(--pa-bad, #dc2626)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <UserX size={18} />
              </div>
              <div>
                <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                  Currently Unassigned
                </div>
                <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', marginTop: '1px' }}>
                  Routed to <strong>{activeTicket.department_name}</strong>
                </div>
              </div>
            </div>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 12px',
                borderRadius: '999px',
                fontSize: '11px',
                fontWeight: '700',
                color: 'var(--pa-bad, #991b1b)',
                background: 'var(--pa-bad-bg, #fee2e2)',
                border: '1px solid var(--pa-bad-line, #fecaca)',
              }}
            >
              Unassigned
            </span>
          </div>

          {/* Explicit Reason Box */}
          <div
            style={{
              marginTop: '14px',
              padding: '12px 14px',
              borderRadius: '8px',
              background: 'var(--pa-warn-bg, #fffbeb)',
              border: '1px solid var(--pa-warn-line, #fef3c7)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '800', color: 'var(--pa-warn, #92400e)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <AlertCircle size={14} color="#d97706" />
              <span>Reason</span>
            </div>
            <div style={{ marginTop: '4px', fontSize: '13px', fontWeight: '600', color: 'var(--pa-warn, #78350f)' }}>
              {latestSkippedActivity?.details?.explanation || (
                latestSkippedActivity?.details?.reason === 'NO_AVAILABLE_MEMBER'
                  ? `No available ${activeTicket.department_name} member has remaining capacity.`
                  : latestSkippedActivity?.details?.reason === 'NO_ELIGIBLE_MEMBER'
                  ? `No eligible ${activeTicket.department_name} member available.`
                  : `No available ${activeTicket.department_name} member has remaining capacity.`
              )}
            </div>
            <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--pa-warn, #b45309)', lineHeight: 1.4 }}>
              Super Admin can manually assign an agent above (with capacity override), or click <strong>Retry Auto-Assign</strong> once a team member resolves active tickets.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TicketAssignmentCard;
