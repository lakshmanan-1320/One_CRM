/**
 * frontend/src/pages/platform/tickets/components/TicketActivityTimeline.jsx
 *
 * Renders the Activity Timeline event stream and file attachments
 * for a support ticket.
 */

import React from 'react';
import { Clock } from 'lucide-react';
import TicketAttachments from './TicketAttachments';

export { TicketAttachments };

export function TicketActivityTimeline({ activities = [] }) {
  return (
    <div>
      <h4
        style={{
          margin: '0 0 12px',
          fontSize: '13px',
          fontWeight: '700',
          color: 'var(--pa-text-2, #475569)',
          textTransform: 'uppercase',
        }}
      >
        Activity Timeline
      </h4>
      {activities && activities.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {activities
            .filter((act) => act.activity_type !== 'TICKET_AUTO_ASSIGNED')
            .filter((act, idx, arr) => {
              if (idx === 0) return true;
              const prev = arr[idx - 1];
              return !(
                prev.activity_type === act.activity_type &&
                Math.abs(new Date(prev.created_at).getTime() - new Date(act.created_at).getTime()) < 2000
              );
            })
            .map((act) => (
            <div
              key={act.activity_id}
              style={{
                display: 'flex',
                gap: '12px',
                alignItems: 'flex-start',
                padding: '10px 14px',
                borderRadius: '8px',
                background: 'var(--pa-fill-1, #f8fafc)',
                border: '1px solid var(--pa-line-1, #f1f5f9)',
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'var(--pa-accent-tint, #eff6ff)',
                  color: 'var(--pa-accent-fg, #2563eb)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Clock size={15} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #1e293b)' }}>
                  {act.activity_type.replace(/_/g, ' ')}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                  By {act.actor_name === 'Auto-Assignment Engine' || act.actor_type === 'system' ? 'System' : act.actor_name || 'Super Admin'}
                  {act.actor_type && act.actor_type !== 'system' ? ` (${act.actor_type.replace(/_/g, ' ')})` : ''} •{' '}
                  {act.created_at ? new Date(act.created_at).toLocaleString() : ''}
                </div>

                {act.activity_type === 'TICKET_RECLASSIFIED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-text-2, #334155)',
                      background: 'var(--pa-surface-1, #ffffff)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                      lineHeight: 1.5,
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--pa-text-3, #64748b)' }}>From: </span>
                      <strong style={{ color: 'var(--pa-bad, #b91c1c)' }}>
                        {act.details.previous_category_name || 'Unclassified'}
                      </strong>
                      {act.details.previous_sub_category_name && (
                        <span style={{ color: 'var(--pa-text-3, #64748b)' }}> ↳ {act.details.previous_sub_category_name}</span>
                      )}{' '}
                      ({act.details.previous_department_name || 'None'})
                    </div>
                    <div style={{ marginTop: '2px' }}>
                      <span style={{ color: 'var(--pa-text-3, #64748b)' }}>To: </span>
                      <strong style={{ color: 'var(--pa-ok, #15803d)' }}>
                        {act.details.category_name}
                      </strong>
                      {act.details.sub_category_name && (
                        <span style={{ color: 'var(--pa-text-3, #64748b)' }}> ↳ {act.details.sub_category_name}</span>
                      )}{' '}
                      ({act.details.department_name})
                    </div>
                  </div>
                )}

                {act.activity_type === 'TICKET_CLASSIFIED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-text-2, #334155)',
                      background: 'var(--pa-surface-1, #ffffff)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                    }}
                  >
                    <span style={{ color: 'var(--pa-text-3, #64748b)' }}>Classified as: </span>
                    <strong style={{ color: 'var(--pa-ok, #15803d)' }}>{act.details.category_name}</strong>
                    {act.details.sub_category_name && (
                      <span style={{ color: 'var(--pa-text-3, #64748b)' }}> ↳ {act.details.sub_category_name}</span>
                    )}{' '}
                    ({act.details.department_name})
                  </div>
                )}

                {act.activity_type === 'TICKET_ASSIGNED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-text-2, #334155)',
                      background: 'var(--pa-surface-1, #ffffff)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                      lineHeight: 1.5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ color: 'var(--pa-text-3, #64748b)' }}>
                        {act.details.assignment_method === 'AUTO' ? 'Automatically assigned to:' : 'Assigned to:'}
                      </span>
                      <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{act.details.assigned_to_name}</strong>
                      {act.details.assignment_method && (
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10px',
                            fontWeight: '700',
                            background:
                              act.details.assignment_method === 'AUTO'
                                ? '#eff6ff'
                                : act.details.assignment_method === 'ADMIN_OVERRIDE'
                                ? '#fef2f2'
                                : '#f8fafc',
                            color:
                              act.details.assignment_method === 'AUTO'
                                ? '#1d4ed8'
                                : act.details.assignment_method === 'ADMIN_OVERRIDE'
                                ? '#b91c1c'
                                : '#475569',
                            border: '1px solid var(--pa-line-2, #e2e8f0)',
                          }}
                        >
                          {act.details.assignment_method === 'AUTO'
                            ? 'Auto-Assigned'
                            : act.details.assignment_method === 'ADMIN_OVERRIDE'
                            ? 'Admin Override'
                            : 'Manual'}
                        </span>
                      )}
                    </div>
                    {act.details.reason && (
                      <div style={{ fontSize: '11px', color: 'var(--pa-text-2, #475569)', marginTop: '3px' }}>
                        <span style={{ color: 'var(--pa-text-3, #64748b)' }}>Reason: </span>
                        <strong>{act.details.reason}</strong>
                      </div>
                    )}
                    {act.details.workload_at_assignment !== undefined && (
                      <div style={{ fontSize: '11px', color: 'var(--pa-text-2, #475569)', marginTop: '2px' }}>
                        <span style={{ color: 'var(--pa-text-3, #64748b)' }}>Workload at assignment: </span>
                        <strong>{act.details.workload_at_assignment} active tickets</strong>
                      </div>
                    )}
                    {act.details.override_reason && (
                      <div style={{ fontSize: '11px', color: 'var(--pa-bad, #b91c1c)', marginTop: '2px' }}>
                        <span style={{ fontWeight: '600' }}>Override Reason: </span>{act.details.override_reason}
                      </div>
                    )}
                  </div>
                )}

                {act.activity_type === 'TICKET_REASSIGNED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-text-2, #334155)',
                      background: 'var(--pa-surface-1, #ffffff)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                      lineHeight: 1.5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ color: 'var(--pa-text-3, #64748b)' }}>From: </span>
                      <strong style={{ color: 'var(--pa-bad, #b91c1c)' }}>{act.details.previous_assignee_name || 'Previous Agent'}</strong>
                      <span style={{ color: 'var(--pa-text-3, #64748b)' }}> ➔ To: </span>
                      <strong style={{ color: 'var(--pa-ok, #15803d)' }}>{act.details.assigned_to_name}</strong>
                      {act.details.assignment_method && (
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10px',
                            fontWeight: '700',
                            background:
                              act.details.assignment_method === 'ADMIN_OVERRIDE' ? 'var(--pa-bad-bg, #fef2f2)' : 'var(--pa-fill-1, #f8fafc)',
                            color:
                              act.details.assignment_method === 'ADMIN_OVERRIDE' ? 'var(--pa-bad, #b91c1c)' : 'var(--pa-text-2, #475569)',
                            border: '1px solid var(--pa-line-2, #e2e8f0)',
                          }}
                        >
                          {act.details.assignment_method === 'ADMIN_OVERRIDE' ? 'Admin Override' : 'Manual'}
                        </span>
                      )}
                    </div>
                    {act.details.workload_at_assignment !== undefined && (
                      <div style={{ fontSize: '11px', color: 'var(--pa-text-2, #475569)', marginTop: '2px' }}>
                        <span style={{ color: 'var(--pa-text-3, #64748b)' }}>Workload at assignment: </span>
                        <strong>{act.details.workload_at_assignment} active tickets</strong>
                      </div>
                    )}
                    {act.details.override_reason && (
                      <div style={{ fontSize: '11px', color: 'var(--pa-bad, #b91c1c)', marginTop: '2px' }}>
                        <span style={{ fontWeight: '600' }}>Override Reason: </span>{act.details.override_reason}
                      </div>
                    )}
                  </div>
                )}

                {act.activity_type === 'TICKET_STATUS_CHANGED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-text-2, #334155)',
                      background: 'var(--pa-surface-1, #ffffff)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                    }}
                  >
                    <span>Status changed from </span>
                    <strong style={{ color: 'var(--pa-text-2, #475569)' }}>
                      {((act.details.from_status || act.details.old_status) === 'PENDING_CLIENT')
                        ? 'Waiting for Client'
                        : (act.details.from_status || act.details.old_status)?.replace(/_/g, ' ')}
                    </strong>
                    <span> ➔ </span>
                    <strong style={{ color: 'var(--pa-accent-fg, #2563eb)' }}>
                      {((act.details.to_status || act.details.new_status) === 'PENDING_CLIENT')
                        ? 'Waiting for Client'
                        : (act.details.to_status || act.details.new_status)?.replace(/_/g, ' ')}
                    </strong>
                    {(act.details.reason || act.details.trigger) && (
                      <div style={{ marginTop: '2px', fontSize: '11px', color: 'var(--pa-text-3, #64748b)' }}>
                        Trigger: <strong>
                          {act.details.trigger === 'AUTO_CLOSE_INACTIVITY'
                            ? `Auto-Closed after ${act.details.hours_inactive || 72}h Inactivity`
                            : act.details.reason === 'CLIENT_REPLIED'
                            ? 'Client Replied'
                            : act.details.reason === 'WAITING_FOR_CLIENT'
                            ? 'Requested Client Action'
                            : (act.details.reason || act.details.trigger).replace(/_/g, ' ')}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                {act.activity_type === 'TICKET_RESOLVED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-ok, #15803d)',
                      background: 'var(--pa-ok-bg, #f0fdf4)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-ok-line, #bbf7d0)',
                    }}
                  >
                    <div style={{ fontWeight: '700', marginBottom: '2px' }}>Ticket Resolved</div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-ok, #166534)', whiteSpace: 'pre-wrap' }}>
                      "{act.details.resolution_notes}"
                    </div>
                  </div>
                )}

                {act.activity_type === 'TICKET_CLOSED' && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-text-2, #475569)',
                      background: 'var(--pa-fill-1, #f8fafc)',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                    }}
                  >
                    Ticket accepted & closed.
                  </div>
                )}

                {act.activity_type === 'TICKET_REOPENED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-warn, #b45309)',
                      background: 'var(--pa-warn-bg, #fffbeb)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-warn-line, #fde68a)',
                    }}
                  >
                    <div style={{ fontWeight: '700', marginBottom: '2px' }}>Ticket Reopened</div>
                    {act.details.reason && (
                      <div style={{ fontSize: '12px', color: 'var(--pa-warn, #92400e)', whiteSpace: 'pre-wrap' }}>
                        Reason: "{act.details.reason}"
                      </div>
                    )}
                  </div>
                )}

                {(act.activity_type === 'TICKET_REPLY_SENT' || act.activity_type === 'TICKET_CLIENT_REPLIED' || act.activity_type === 'TICKET_NOTE_ADDED') && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: act.activity_type === 'TICKET_NOTE_ADDED' ? 'var(--pa-warn, #92400e)' : 'var(--pa-text-2, #334155)',
                      background: act.activity_type === 'TICKET_NOTE_ADDED' ? 'var(--pa-warn-bg, #fffbeb)' : 'var(--pa-surface-1, #ffffff)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: `1px solid ${act.activity_type === 'TICKET_NOTE_ADDED' ? 'var(--pa-warn-line, #fde68a)' : 'var(--pa-line-2, #e2e8f0)'}`,
                    }}
                  >
                    <div style={{ fontWeight: '600', fontSize: '11px', color: 'var(--pa-text-3, #64748b)', marginBottom: '2px' }}>
                      {act.activity_type === 'TICKET_NOTE_ADDED' ? 'Internal Note Preview:' : 'Message Preview:'}
                    </div>
                    <div style={{ fontStyle: 'italic' }}>
                      "{act.details.preview || act.details.reply_preview || act.details.note_preview}"
                    </div>
                  </div>
                )}

                {act.activity_type === 'TICKET_ASSIGNMENT_SKIPPED' && act.details && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--pa-warn, #92400e)',
                      background: 'var(--pa-warn-bg, #fffbeb)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-warn-line, #fef3c7)',
                      lineHeight: 1.5,
                    }}
                  >
                    <div style={{ fontWeight: '700' }}>
                      Auto-Assignment Skipped
                    </div>
                    <div style={{ fontSize: '11px', marginTop: '2px' }}>
                      <span style={{ color: 'var(--pa-warn, #92400e)' }}>Reason: </span>
                      <strong>{act.details.explanation || act.details.reason?.replace(/_/g, ' ')}</strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--pa-text-4, #94a3b8)' }}>No activity records.</p>
      )}
    </div>
  );
}

export default TicketActivityTimeline;
