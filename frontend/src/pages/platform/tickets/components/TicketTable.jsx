/**
 * frontend/src/pages/platform/tickets/components/TicketTable.jsx
 *
 * Data table for platform support tickets.
 * Displays ticket number, client & requester, subject/category,
 * department, priority, status, assignee avatar/chip, creation date,
 * and review/classify action button.
 */

import React from 'react';
import { Loader2, LifeBuoy, Layers, Eye, MessageSquare } from 'lucide-react';
import { STATUS_BADGES, PRIORITY_BADGES, TicketSlaBadge } from './TicketStatusBadge';
import useSupportChatStore from '../../../../features/chat/store/useSupportChatStore';
import Pagination from '../../../../components/ui/Pagination';

export default function TicketTable({
  isLoading,
  platformTickets = [],
  onOpenReview,
  pagination,
  onPageChange,
  onLimitChange,
}) {
  const { openChat, unreadCounts } = useSupportChatStore();
  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '12px',
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
      }}
    >
      {isLoading ? (
        <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
          <Loader2 size={32} className="spin" style={{ margin: '0 auto 12px' }} />
          <p style={{ margin: 0, fontSize: '14px' }}>Loading platform tickets...</p>
        </div>
      ) : platformTickets.length === 0 ? (
        <div style={{ padding: '60px 20px', textAlign: 'center' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              color: '#64748b',
            }}
          >
            <LifeBuoy size={28} />
          </div>
          <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: '700', color: '#0f172a' }}>
            No support tickets found
          </h3>
          <p style={{ margin: 0, fontSize: '14px', color: '#64748b' }}>
            No client support tickets match your filter criteria.
          </p>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table
            id="table-platform-tickets"
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              textAlign: 'left',
              fontSize: '13px',
            }}
          >
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Ticket #</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Client & Requester</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Subject</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Department</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Priority</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Status</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>SLA</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Assigned To</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569' }}>Created</th>
                <th style={{ padding: '12px 16px', fontWeight: '700', color: '#475569', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {platformTickets.map((t) => {
                const priority = (t.priority || 'medium').toLowerCase();
                const pBadge = PRIORITY_BADGES[priority] || PRIORITY_BADGES.medium;
                const sBadge = STATUS_BADGES[t.status] || STATUS_BADGES.OPEN;

                return (
                  <tr
                    key={t.ticket_id}
                    id={`platform-ticket-row-${t.ticket_id}`}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background-color 0.1s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    {/* Ticket # */}
                    <td style={{ padding: '14px 16px' }}>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontWeight: '700',
                          fontSize: '13px',
                          color: '#0f172a',
                          background: '#f1f5f9',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        {t.ticket_number}
                      </span>
                    </td>

                    {/* Client & Requester */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: '700', color: '#0f172a' }}>
                        {t.tenant_name || 'Organization'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                        {t.requester_name || 'Requester'}
                      </div>
                    </td>

                    {/* Subject */}
                    <td style={{ padding: '14px 16px', maxWidth: '280px' }}>
                      <div
                        style={{
                          fontWeight: '600',
                          color: '#1e293b',
                          marginBottom: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {t.subject}
                      </div>
                      <div style={{ fontSize: '11px', color: t.needs_triage ? '#d97706' : '#64748b', fontWeight: t.needs_triage ? '600' : '400' }}>
                        {t.needs_triage ? 'Other / Not Listed' : `${t.category_name || 'Uncategorized'}${t.sub_category_name ? ' ↳ ' + t.sub_category_name : ''}`}
                      </div>
                    </td>

                    {/* Department */}
                    <td style={{ padding: '14px 16px' }}>
                      {t.needs_triage ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontWeight: '600',
                            color: '#b45309',
                            background: '#fffbeb',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            border: '1px solid #fef3c7',
                            fontSize: '12px',
                          }}
                        >
                          <Layers size={13} color="#d97706" />
                          <span>Pending Classification</span>
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontWeight: '600',
                            color: '#334155',
                            background: '#f8fafc',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            border: '1px solid #e2e8f0',
                            fontSize: '12px',
                          }}
                        >
                          <Layers size={13} color="#64748b" />
                          <span>{t.department_name}</span>
                        </span>
                      )}
                    </td>

                    {/* Priority */}
                    <td style={{ padding: '14px 16px' }}>
                      {t.needs_triage ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '700',
                            color: '#b45309',
                            background: '#fef3c7',
                            border: '1px solid #fde68a',
                            letterSpacing: '0.04em',
                          }}
                        >
                          Pending Review
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '700',
                            color: pBadge.color,
                            background: pBadge.bg,
                            border: `1px solid ${pBadge.border}`,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          {pBadge.label}
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td style={{ padding: '14px 16px' }}>
                      {t.needs_triage ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '700',
                            color: '#b45309',
                            background: '#fef3c7',
                            border: '1px solid #fde68a',
                          }}
                        >
                          Needs Review
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '700',
                            color: sBadge.color,
                            background: sBadge.bg,
                            border: `1px solid ${sBadge.border}`,
                          }}
                        >
                          {sBadge.label}
                        </span>
                      )}
                    </td>

                    {/* SLA Status */}
                    <td style={{ padding: '14px 16px' }}>
                      <TicketSlaBadge ticket={t} />
                    </td>

                    {/* Assigned To */}
                    <td style={{ padding: '14px 16px' }}>
                      {t.assigned_to_name ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div
                            style={{
                              width: '26px',
                              height: '26px',
                              borderRadius: '50%',
                              background: '#eff6ff',
                              color: '#2563eb',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: '700',
                              fontSize: '11px',
                              border: '1px solid #bfdbfe',
                              flexShrink: 0,
                            }}
                          >
                            {t.assigned_to_name.charAt(0).toUpperCase()}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: '700',
                                color: '#1e293b',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                maxWidth: '140px',
                              }}
                            >
                              {t.assigned_to_name}
                            </div>
                            {t.assignee_duty && (
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  marginTop: '2px',
                                }}
                                title={
                                  t.assignee_duty.shift_name
                                    ? `${t.assignee_duty.shift_name}: ${t.assignee_duty.start_time || ''}–${t.assignee_duty.end_time || ''}`
                                    : 'Shift Status'
                                }
                              >
                                <span
                                  style={{
                                    display: 'inline-block',
                                    width: '6px',
                                    height: '6px',
                                    borderRadius: '50%',
                                    backgroundColor: t.assignee_duty.is_on_duty ? '#10b981' : '#94a3b8',
                                    boxShadow: t.assignee_duty.is_on_duty ? '0 0 5px rgba(16, 185, 129, 0.6)' : 'none',
                                    flexShrink: 0,
                                  }}
                                />
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: '600',
                                    color: t.assignee_duty.is_on_duty ? '#047857' : '#64748b',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    maxWidth: '135px',
                                  }}
                                >
                                  {t.assignee_duty.is_on_duty ? 'On Duty' : 'Off Duty'}
                                  {t.assignee_duty.shift_name ? ` · ${t.assignee_duty.shift_name}` : ''}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : t.escalation_reason ? (
                        <span
                          id={`badge-escalation-${t.ticket_id}`}
                          title={`Concern: ${t.escalation_reason}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '3px 8px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '700',
                            color: '#b91c1c',
                            background: '#fef2f2',
                            border: '1px solid #fecaca',
                          }}
                        >
                          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#ef4444' }} />
                          {t.escalation_reason === 'NO_ON_DUTY_MEMBER' ? 'Concern: Off Duty' : 'Concern: Unstaffed'}
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: t.needs_triage ? '#b45309' : '#64748b',
                            background: t.needs_triage ? '#fef3c7' : '#f1f5f9',
                            border: t.needs_triage ? '1px solid #fde68a' : '1px solid #e2e8f0',
                          }}
                        >
                          {t.needs_triage ? 'Unclassified' : 'Unassigned'}
                        </span>
                      )}
                    </td>

                    {/* Created */}
                    <td style={{ padding: '14px 16px', color: '#64748b', fontSize: '12px' }}>
                      {t.created_at ? new Date(t.created_at).toLocaleDateString() : '-'}
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          id={`btn-chat-platform-ticket-${t.ticket_id}`}
                          onClick={() => openChat(t.ticket_id, false)}
                          title={unreadCounts[t.ticket_id] > 0 ? 'New client message. Click to open live chat' : 'Open live chat'}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            // Red while the client has unread messages
                            border: unreadCounts[t.ticket_id] > 0 ? '1px solid #fca5a5' : '1px solid #fed7aa',
                            background: unreadCounts[t.ticket_id] > 0 ? '#fef2f2' : '#fff7ed',
                            color: unreadCounts[t.ticket_id] > 0 ? '#dc2626' : '#ea580c',
                            fontSize: '12px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <MessageSquare size={13} color={unreadCounts[t.ticket_id] > 0 ? '#dc2626' : '#ea580c'} />
                          <span>Chat</span>
                          {unreadCounts[t.ticket_id] > 0 && (
                            <span
                              style={{
                                backgroundColor: '#ef4444',
                                color: '#ffffff',
                                fontSize: '10px',
                                fontWeight: '800',
                                padding: '1px 6px',
                                borderRadius: '8px',
                              }}
                            >
                              {unreadCounts[t.ticket_id]} New
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          id={`btn-review-ticket-${t.ticket_id}`}
                          onClick={() => onOpenReview(t.ticket_id)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            border: t.needs_triage ? '1px solid #fde68a' : '1px solid #cbd5e1',
                            background: t.needs_triage ? '#fef3c7' : '#ffffff',
                            color: t.needs_triage ? '#92400e' : '#334155',
                            fontSize: '12px',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          <Eye size={14} />
                          <span>{t.needs_triage ? 'Classify' : 'Review'}</span>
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

      {/* Pagination Footer */}
      {!isLoading && pagination && pagination.total > 0 && (
        <Pagination
          currentPage={pagination.page}
          totalPages={pagination.totalPages}
          totalItems={pagination.total}
          limit={pagination.limit}
          onPageChange={onPageChange}
          onLimitChange={onLimitChange}
          isLoading={isLoading}
        />
      )}
    </div>
  );
}
