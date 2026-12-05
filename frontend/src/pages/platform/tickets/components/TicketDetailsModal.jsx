/**
 * frontend/src/pages/platform/tickets/components/TicketDetailsModal.jsx
 *
 * Streamlined, Modern Helpdesk Modal for Support Tickets.
 * 2-Column Layout:
 * - Left Main Workspace: Original customer request & attachments, plus tabbed Conversation Thread & Activity Timeline.
 * - Right Context Sidebar: Clean cards for Status & Actions, Classification, Assignment & Workload, Client Info, and Metadata.
 */

import React, { useState } from 'react';
import {
  X,
  Loader2,
  Edit3,
  PlayCircle,
  CheckCircle2,
  Clock,
  Check,
  AlertCircle,
  Building,
  User,
  Mail,
  Layers,
  MessageSquare,
  History,
  UserPlus,
  RefreshCw,
  Calendar,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import { STATUS_BADGES, PRIORITY_BADGES, TicketStatusBadge, TicketSlaBadge } from './TicketStatusBadge';
import TicketClassification from './TicketClassification';
import { TicketActivityTimeline } from './TicketActivityTimeline';
import useSupportChatStore from '../../../../features/chat/store/useSupportChatStore';

// SLA deadlines can fall on another day (business hours, multi-day targets): show the date then.
const formatDue = (value) => {
  const d = new Date(value);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
};

const ESCALATION_REASON_TEXT = {
  SLA_MANAGER_GRACE_EXPIRED: 'Manager Grace Window Expired',
  SLA_RESOLUTION_BREACHED: 'Resolution SLA Deadline Exceeded',
  SLA_FIRST_RESPONSE_BREACHED_NO_MANAGER: 'First Response breached — no reporting manager',
  SLA_FIRST_RESPONSE_BREACHED_NO_ON_DUTY_MANAGER: 'First Response breached — no manager on shift',
  ASSIGNEE_OFF_SHIFT_NO_COVERAGE: 'Assignee went off shift — nobody on duty',
};

export default function TicketDetailsModal({
  isOpen,
  onClose,
  activeTicket,
  isLoadingTicket,
  isSuperAdmin,
  showAdminActions = false,
  canManageTickets = false,
  isTicketClosed = false,

  // Status & Conversation props
  onUpdateStatus,
  onSendMessage,
  isUpdatingStatus = false,
  isSendingMessage = false,

  // Classification props
  isEditingClassification,
  setIsEditingClassification,
  classifyCategoryId,
  setClassifyCategoryId,
  classifySubCategoryId,
  setClassifySubCategoryId,
  availableCategories,
  modalAvailableSubCategories,
  selectedModalCategory,
  selectedModalSubCategory,
  isClassifying,
  onSaveClassification,

  // Assignment props
  isAutoAssigning,
  onRetryAutoAssign,
  onOpenAssignModal,
  latestAssignmentActivity,
  latestSkippedActivity,
}) {
  const { openChat, unreadCounts } = useSupportChatStore();
  // Client/support replies live in the Live Chat only, not in the activity timeline.
  const timelineActivities = (activeTicket?.activities || []).filter(
    (a) => a.activity_type !== 'TICKET_REPLY_SENT' && a.activity_type !== 'TICKET_CLIENT_REPLIED'
  );
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [isResolving, setIsResolving] = useState(false);

  if (!isOpen) return null;

  const handleConfirmResolve = async () => {
    if (resolutionNotes.trim().length < 10) return;
    setIsResolving(true);
    try {
      if (onUpdateStatus) {
        await onUpdateStatus('RESOLVED', { resolution_notes: resolutionNotes.trim() });
      }
      setIsResolveModalOpen(false);
      setResolutionNotes('');
    } catch (err) {
      console.error('Resolution failed:', err);
    } finally {
      setIsResolving(false);
    }
  };

  const priorityMeta = PRIORITY_BADGES[activeTicket?.priority?.toLowerCase()] || PRIORITY_BADGES.medium;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--pa-surface-1, #ffffff)',
          borderRadius: '16px',
          maxWidth: '1280px',
          width: '95vw',
          height: '90vh',
          maxHeight: '920px',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.35)',
          overflow: 'hidden',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* =====================================================
            1. TOP HEADER BAR (Compact, Clean & Action-Oriented)
            ===================================================== */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 24px',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            background: 'var(--pa-surface-1, #ffffff)',
            flexShrink: 0,
            gap: '16px',
          }}
        >
          {/* Left: Ticket Identity Badges & Subject */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
            <span
              style={{
                fontFamily: 'monospace',
                fontWeight: '800',
                fontSize: '13px',
                color: 'var(--pa-text-1, #0f172a)',
                background: 'var(--pa-fill-2, #f1f5f9)',
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                flexShrink: 0,
              }}
            >
              {activeTicket?.ticket_number || 'TCK-...'}
            </span>

            {activeTicket?.needs_triage ? (
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: '700',
                  color: 'var(--pa-warn, #b45309)',
                  background: 'var(--pa-warn-bg, #fef3c7)',
                  border: '1px solid var(--pa-warn-line, #fde68a)',
                  flexShrink: 0,
                }}
              >
                Needs Review
              </span>
            ) : (
              activeTicket?.status && <TicketStatusBadge status={activeTicket.status} />
            )}

            {activeTicket?.priority && !activeTicket?.needs_triage && (
              <span
                style={{
                  padding: '3px 9px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: '700',
                  color: priorityMeta.color,
                  background: priorityMeta.bg,
                  border: `1px solid ${priorityMeta.border}`,
                  textTransform: 'uppercase',
                  flexShrink: 0,
                }}
              >
                {activeTicket.priority}
              </span>
            )}

            <h2
              style={{
                margin: 0,
                fontSize: '17px',
                fontWeight: '800',
                color: 'var(--pa-text-1, #0f172a)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={activeTicket?.subject}
            >
              {activeTicket?.subject || 'Review Ticket'}
            </h2>
          </div>

          {/* Right: Quick Action Buttons & Modal Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>

            {/* Live Chat Action Button */}
            {activeTicket && (
              <button
                type="button"
                id="btn-modal-header-live-chat"
                onClick={() => {
                  onClose();
                  openChat(activeTicket.ticket_id, false);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-accent-line, #fed7aa)',
                  background: 'var(--pa-accent-tint, #fff7ed)',
                  color: 'var(--pa-accent-fg, #ea580c)',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                title="Open Live Chat for this ticket"
              >
                <MessageSquare size={14} color="#ea580c" />
                <span>Live Chat</span>
                {unreadCounts[activeTicket.ticket_id] > 0 && (
                  <span
                    style={{
                      backgroundColor: 'var(--pa-accent, #ea580c)',
                      color: '#ffffff',
                      fontSize: '10px',
                      fontWeight: '800',
                      padding: '1px 6px',
                      borderRadius: '8px',
                    }}
                  >
                    {unreadCounts[activeTicket.ticket_id]}
                  </span>
                )}
              </button>
            )}


            {/* IN_PROGRESS -> Mark Waiting for Client */}
            {activeTicket?.status === 'IN_PROGRESS' && onUpdateStatus && (
              <button
                type="button"
                id="btn-status-mark-waiting"
                onClick={() => onUpdateStatus('PENDING_CLIENT')}
                disabled={isUpdatingStatus}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-violet-line, #ddd6fe)',
                  background: 'var(--pa-violet-bg, #f5f3ff)',
                  color: 'var(--pa-violet, #7c3aed)',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: isUpdatingStatus ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s ease',
                }}
                title="Ask the customer for information or action"
              >
                <Clock size={14} />
                <span>Mark Waiting for Client</span>
              </button>
            )}

            {/* IN_PROGRESS -> Resolve Ticket */}
            {activeTicket?.status === 'IN_PROGRESS' && (
              <button
                type="button"
                id="btn-open-resolve-modal"
                onClick={() => setIsResolveModalOpen(true)}
                disabled={isUpdatingStatus}
                style={{
                  padding: '7px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: isUpdatingStatus ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 1px 2px rgba(22,163,74,0.2)',
                }}
              >
                <CheckCircle2 size={14} />
                <span>Resolve Ticket</span>
              </button>
            )}

            {/* PENDING_CLIENT -> Resume Working */}
            {activeTicket?.status === 'PENDING_CLIENT' && onUpdateStatus && (
              <button
                type="button"
                id="btn-status-resume-working"
                onClick={() => onUpdateStatus('IN_PROGRESS')}
                disabled={isUpdatingStatus}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'var(--pa-accent, #2563eb)',
                  color: '#ffffff',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: isUpdatingStatus ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <PlayCircle size={14} />
                <span>Resume Working</span>
              </button>
            )}

            {/* RESOLVED -> Close Ticket (Super Admin / Manager) */}
            {activeTicket?.status === 'RESOLVED' && showAdminActions && onUpdateStatus && (
              <button
                type="button"
                id="btn-status-close-ticket"
                onClick={() => onUpdateStatus('CLOSED')}
                disabled={isUpdatingStatus}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  background: 'var(--pa-surface-1, #ffffff)',
                  color: 'var(--pa-text-2, #475569)',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: isUpdatingStatus ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Check size={14} />
                <span>Close Ticket</span>
              </button>
            )}

            {/* CLOSED -> Read-Only Badge */}
            {activeTicket?.status === 'CLOSED' && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 12px',
                  borderRadius: '6px',
                  background: 'var(--pa-fill-2, #f1f5f9)',
                  color: 'var(--pa-text-2, #475569)',
                  fontSize: '12px',
                  fontWeight: '700',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                }}
              >
                <Check size={13} color="#64748b" />
                <span>Ticket Closed • Read Only</span>
              </span>
            )}

            <div style={{ width: '1px', height: '22px', background: 'var(--pa-fill-3, #e2e8f0)', margin: '0 4px' }} />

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
                transition: 'all 0.15s ease',
              }}
              title="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* =====================================================
            2. BODY CONTENT (Loading / Empty / 2-Column Split)
            ===================================================== */}
        {isLoadingTicket ? (
          <div style={{ padding: '80px 0', textAlign: 'center', color: 'var(--pa-text-3, #64748b)', margin: 'auto' }}>
            <Loader2 size={36} className="spin" style={{ margin: '0 auto 12px', color: 'var(--pa-accent-fg, #2563eb)' }} />
            <p style={{ margin: 0, fontSize: '14px', fontWeight: '600', color: 'var(--pa-text-1, #0f172a)' }}>
              Loading ticket details...
            </p>
          </div>
        ) : !activeTicket ? (
          <div style={{ padding: '80px 20px', textAlign: 'center', color: 'var(--pa-text-3, #64748b)', margin: 'auto' }}>
            <p style={{ margin: '0 0 16px', fontSize: '15px', fontWeight: '600', color: 'var(--pa-text-1, #0f172a)' }}>
              Ticket details could not be loaded.
            </p>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                background: 'var(--pa-ink-solid, #0f172a)',
                color: '#ffffff',
                border: 'none',
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* =====================================================
                LEFT COLUMN: Main Workspace (~68% width)
                ===================================================== */}
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                overflowY: 'auto',
                padding: '24px 28px',
                gap: '20px',
              }}
            >
              {/* RESOLVED Banner */}
              {activeTicket.status === 'RESOLVED' && (
                <div
                  style={{
                    background: 'var(--pa-ok-bg, #f0fdf4)',
                    border: '1px solid var(--pa-ok-line, #bbf7d0)',
                    borderRadius: '12px',
                    padding: '16px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={18} color="#16a34a" />
                    <span style={{ fontSize: '13px', fontWeight: '800', color: 'var(--pa-ok, #15803d)' }}>
                      Ticket Resolved {activeTicket.resolved_at ? `• ${new Date(activeTicket.resolved_at).toLocaleString()}` : ''}
                    </span>
                  </div>
                  {activeTicket.resolution_notes && (
                    <div
                      style={{
                        fontSize: '13px',
                        color: 'var(--pa-ok, #166534)',
                        lineHeight: 1.5,
                        background: 'var(--pa-surface-1, #ffffff)',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid var(--pa-ok-line, #dcfce7)',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {activeTicket.resolution_notes}
                    </div>
                  )}
                </div>
              )}

              {/* PENDING_CLIENT Notice */}
              {activeTicket.status === 'PENDING_CLIENT' && (
                <div
                  style={{
                    background: 'var(--pa-violet-bg, #faf5ff)',
                    border: '1px solid var(--pa-violet-line, #e9d5ff)',
                    borderRadius: '12px',
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    color: 'var(--pa-violet, #6b21a8)',
                    fontSize: '13px',
                  }}
                >
                  <Clock size={18} color="#7c3aed" style={{ flexShrink: 0 }} />
                  <div>
                    <strong style={{ color: 'var(--pa-violet, #581c87)' }}>Waiting for Client:</strong> Support is waiting for additional information or attachments from the customer. Once the client replies, the ticket will automatically return to <strong>In Progress</strong>.
                  </div>
                </div>
              )}

              {/* Level 1 Escalation: Manager Intervention Required */}
              {activeTicket.escalation_level === 1 && activeTicket.status !== 'CLOSED' && (
                <div
                  id="ticket-level-1-escalation-banner"
                  style={{
                    background: 'var(--pa-accent-tint, #fff7ed)',
                    border: '1px solid var(--pa-accent-line, #fed7aa)',
                    borderRadius: '12px',
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <AlertTriangle size={20} color="#ea580c" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--pa-accent-fg, #9a3412)' }}>
                      ⚠️ SLA Breach: Escalated to Manager {activeTicket.escalated_to_manager_name ? `(${activeTicket.escalated_to_manager_name})` : ''}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-accent-fg, #c2410c)', marginTop: '2px' }}>
                      The assigned agent missed the First Response deadline. Manager grace window expires at{' '}
                      <strong>{activeTicket.manager_response_due_at ? new Date(activeTicket.manager_response_due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'soon'}</strong>.
                      A public reply or reassignment will resolve this escalation.
                    </div>
                  </div>
                </div>
              )}

              {/* Level 2 Escalation: Super Admin Concern Queue */}
              {activeTicket.escalation_level === 2 && activeTicket.status !== 'CLOSED' && (
                <div
                  id="ticket-level-2-escalation-banner"
                  style={{
                    background: 'var(--pa-bad-bg, #fef2f2)',
                    border: '1px solid var(--pa-bad-line, #fecaca)',
                    borderRadius: '12px',
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <AlertTriangle size={20} color="#dc2626" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--pa-bad, #991b1b)' }}>
                      🚨 Super Admin Concern Queue: Escalated ({activeTicket.escalation_reason || 'SLA Breached'})
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-bad, #b91c1c)', marginTop: '2px' }}>
                      {activeTicket.escalation_reason === 'SLA_MANAGER_GRACE_EXPIRED'
                        ? 'Manager grace period expired without intervention. Super Admin review or reassignment required.'
                        : activeTicket.escalation_reason === 'SLA_RESOLUTION_BREACHED'
                        ? 'Total ticket resolution time exceeded configured SLA policy. Super Admin review required.'
                        : 'This ticket requires immediate Super Admin intervention.'}
                    </div>
                  </div>
                </div>
              )}

              {/* Unassigned / Shift Escalation Alert Banner */}
              {!activeTicket.assigned_to && activeTicket.escalation_level === 0 && activeTicket.status !== 'CLOSED' && (
                <div
                  id="ticket-escalation-alert-banner"
                  style={{
                    background: 'var(--pa-accent-tint, #fff7ed)',
                    border: '1px solid var(--pa-accent-line, #fed7aa)',
                    borderRadius: '12px',
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <AlertTriangle size={20} color="#ea580c" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--pa-accent-fg, #9a3412)' }}>
                      {activeTicket.escalation_reason === 'NO_ON_DUTY_MEMBER'
                        ? 'Escalated: No Department Agents Currently On Duty'
                        : activeTicket.escalation_reason === 'NO_ELIGIBLE_MEMBER'
                        ? 'Escalated: No Eligible Agents In Department'
                        : 'Unassigned Ticket: Awaiting Agent Assignment'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-accent-fg, #c2410c)', marginTop: '2px' }}>
                      {activeTicket.escalation_reason === 'NO_ON_DUTY_MEMBER'
                        ? 'This ticket arrived outside scheduled shift hours. The automated queue will assign upon shift start, or you can assign manually on the right.'
                        : 'This ticket requires manual assignment to a department agent or manager.'}
                    </div>
                  </div>
                </div>
              )}

              {/* Needs Review / Classification Card */}
              {showAdminActions && activeTicket.status !== 'CLOSED' && (activeTicket.needs_triage || isEditingClassification) && (
                <div style={{ marginBottom: '4px' }}>
                  <TicketClassification
                    activeTicket={activeTicket}
                    isSuperAdmin={isSuperAdmin}
                    showAdminActions={showAdminActions}
                    isEditingClassification={isEditingClassification}
                    setIsEditingClassification={setIsEditingClassification}
                    classifyCategoryId={classifyCategoryId}
                    setClassifyCategoryId={setClassifyCategoryId}
                    classifySubCategoryId={classifySubCategoryId}
                    setClassifySubCategoryId={setClassifySubCategoryId}
                    availableCategories={availableCategories}
                    modalAvailableSubCategories={modalAvailableSubCategories}
                    selectedModalCategory={selectedModalCategory}
                    selectedModalSubCategory={selectedModalSubCategory}
                    isClassifying={isClassifying}
                    onSaveClassification={onSaveClassification}
                  />
                </div>
              )}

              {/* Original Customer Request Card */}
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '14px',
                  padding: '20px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                {/* Requester Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '14px',
                    paddingBottom: '14px',
                    borderBottom: '1px solid var(--pa-line-1, #f1f5f9)',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        background: 'var(--pa-accent-tint, #eff6ff)',
                        color: 'var(--pa-accent-fg, #2563eb)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: '800',
                        fontSize: '14px',
                        border: '1px solid var(--pa-accent-line, #bfdbfe)',
                      }}
                    >
                      {activeTicket.requester_name?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                          {activeTicket.requester_name}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                          • {activeTicket.tenant_name}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--pa-text-4, #94a3b8)', marginTop: '1px' }}>
                        {activeTicket.requester_email || 'No email provided'} • Submitted {activeTicket.created_at ? new Date(activeTicket.created_at).toLocaleString() : ''}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Request Description */}
                <div
                  style={{
                    fontSize: '14px',
                    color: 'var(--pa-text-1, #1e293b)',
                    lineHeight: 1.65,
                    whiteSpace: 'pre-wrap',
                    marginBottom: activeTicket.attachments?.length ? '16px' : '0',
                  }}
                >
                  {activeTicket.description}
                </div>

                {/* Files attached with the ticket are shown in the Live Chat (first message). */}
              </div>

              {/* Live Support Chat Action Card */}
              <div
                id="card-platform-modal-live-chat"
                style={{
                  background: 'var(--pa-accent-tint, #fff7ed)',
                  border: '1px solid var(--pa-accent-line, #fed7aa)',
                  borderRadius: '12px',
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '14px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      boxShadow: '0 2px 8px rgba(234, 88, 12, 0.25)',
                    }}
                  >
                    <MessageSquare size={22} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '15px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                        Support Conversation & Live Chat
                      </span>
                      {unreadCounts[activeTicket?.ticket_id] > 0 && (
                        <span
                          style={{
                            backgroundColor: '#ef4444',
                            color: '#ffffff',
                            fontSize: '11px',
                            fontWeight: '800',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            boxShadow: '0 0 6px rgba(239,68,68,0.4)',
                          }}
                        >
                          {unreadCounts[activeTicket?.ticket_id]} New Messages
                        </span>
                      )}
                      {Array.isArray(activeTicket?.messages) && activeTicket.messages.length > 0 && (
                        <span style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600' }}>
                          ({activeTicket.messages.length} {activeTicket.messages.length === 1 ? 'message' : 'messages'})
                        </span>
                      )}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--pa-accent-fg, #9a3412)', lineHeight: 1.4 }}>
                      Real-time messaging, file attachments, and communication with the client are managed through Live Chat.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="btn-modal-open-live-chat"
                  onClick={() => {
                    onClose();
                    openChat(activeTicket.ticket_id, false);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 18px',
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
                    color: '#ffffff',
                    fontSize: '13.5px',
                    fontWeight: '700',
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(234,88,12,0.3)',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.filter = 'brightness(0.92)')}
                  onMouseLeave={(e) => (e.currentTarget.style.filter = 'none')}
                >
                  <MessageSquare size={16} />
                  <span>Open Live Chat</span>
                </button>
              </div>

              {/* Activity Timeline Card */}
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  borderRadius: '12px',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  padding: '18px 20px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '16px',
                    paddingBottom: '12px',
                    borderBottom: '1px solid var(--pa-line-1, #f1f5f9)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <History size={16} color="#2563eb" />
                    <span style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                      Activity Timeline
                    </span>
                    <span
                      style={{
                        background: 'var(--pa-accent-tint, #eff6ff)',
                        color: 'var(--pa-accent-fg, #2563eb)',
                        padding: '1px 8px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '800',
                      }}
                    >
                      {timelineActivities.length}
                    </span>
                  </div>
                </div>

                <TicketActivityTimeline activities={timelineActivities} />
              </div>
            </div>

            {/* =====================================================
                RIGHT COLUMN: Context & Properties Sidebar (~32% width)
                ===================================================== */}
            <div
              style={{
                width: '350px',
                flexShrink: 0,
                background: 'var(--pa-fill-1, #f8fafc)',
                borderLeft: '1px solid var(--pa-line-2, #e2e8f0)',
                overflowY: 'auto',
                padding: '20px 22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {/* 1. Classification & Department Card */}
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--pa-text-3, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Classification
                  </span>
                  {showAdminActions && activeTicket.status !== 'CLOSED' && !activeTicket.needs_triage && (
                    <button
                      type="button"
                      id="btn-toggle-reclassify"
                      onClick={() => {
                        if (isEditingClassification) {
                          setIsEditingClassification(false);
                        } else {
                          setIsEditingClassification(true);
                          setClassifyCategoryId(activeTicket?.category_id || '');
                          setClassifySubCategoryId(activeTicket?.sub_category_id || '');
                        }
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        fontSize: '11px',
                        fontWeight: '700',
                        color: isEditingClassification ? 'var(--pa-bad, #dc2626)' : 'var(--pa-accent-fg, #2563eb)',
                        background: isEditingClassification ? 'var(--pa-bad-bg, #fef2f2)' : 'var(--pa-accent-tint, #eff6ff)',
                        border: `1px solid ${isEditingClassification ? 'var(--pa-bad-line, #fecaca)' : 'var(--pa-accent-line, #bfdbfe)'}`,
                        borderRadius: '6px',
                        cursor: 'pointer',
                      }}
                    >
                      <Edit3 size={11} />
                      <span>{isEditingClassification ? 'Close' : 'Reclassify'}</span>
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-4, #94a3b8)', fontWeight: '600' }}>DEPARTMENT</span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: activeTicket.needs_triage ? 'var(--pa-warn, #b45309)' : 'var(--pa-text-1, #0f172a)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                      <Layers size={14} color="#64748b" />
                      <span>{activeTicket.needs_triage ? 'Pending Review' : (activeTicket.department_name || 'Unassigned')}</span>
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-4, #94a3b8)', fontWeight: '600' }}>CATEGORY</span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)', marginTop: '2px' }}>
                      {activeTicket.needs_triage ? (
                        <span style={{ color: 'var(--pa-warn, #d97706)' }}>Other / Not Listed</span>
                      ) : (
                        activeTicket.category_name || 'Uncategorized'
                      )}
                    </div>
                    {!activeTicket.needs_triage && activeTicket.sub_category_name && (
                      <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600', marginTop: '1px' }}>
                        ↳ {activeTicket.sub_category_name}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Assignment & Workload Card */}
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--pa-text-3, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Assigned Agent
                  </span>
                  {showAdminActions && activeTicket.status !== 'CLOSED' && !activeTicket.needs_triage && (
                    <button
                      type="button"
                      id="btn-open-assign-modal"
                      onClick={onOpenAssignModal}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: activeTicket.assigned_to ? 'var(--pa-accent-tint, #eff6ff)' : 'var(--pa-ink-solid, #0f172a)',
                        border: activeTicket.assigned_to ? '1px solid var(--pa-accent-line, #bfdbfe)' : '1px solid var(--pa-line-3, #0f172a)',
                        color: activeTicket.assigned_to ? 'var(--pa-accent-fg, #1d4ed8)' : '#ffffff',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer',
                      }}
                    >
                      <UserPlus size={11} />
                      <span>{activeTicket.assigned_to ? 'Reassign' : 'Assign'}</span>
                    </button>
                  )}
                </div>

                {activeTicket.needs_triage ? (
                  <div style={{ fontSize: '12px', color: 'var(--pa-warn, #b45309)', background: 'var(--pa-warn-bg, #fffbeb)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-warn-line, #fef3c7)' }}>
                    Unclassified. Classify this issue to enable auto-routing.
                  </div>
                ) : activeTicket.assigned_to ? (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          background: 'var(--pa-accent-tint, #dbeafe)',
                          color: 'var(--pa-accent-fg, #1d4ed8)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: '800',
                          fontSize: '14px',
                          flexShrink: 0,
                        }}
                      >
                        {activeTicket.assigned_to_name?.charAt(0).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {activeTicket.assigned_to_name}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {activeTicket.assigned_to_email}
                        </div>
                      </div>
                    </div>

                    {/* Live Workload Bar */}
                    <div
                      style={{
                        background: 'var(--pa-fill-1, #f8fafc)',
                        border: '1px solid var(--pa-line-2, #e2e8f0)',
                        borderRadius: '8px',
                        padding: '8px 10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600' }}>Active Workload</span>
                      <span style={{ fontSize: '12px', fontWeight: '800', color: 'var(--pa-text-1, #1e293b)' }}>
                        {activeTicket.assigned_to_current_workload ?? 0} active tickets
                      </span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-warn, #b45309)', background: 'var(--pa-warn-bg, #fffbeb)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-warn-line, #fef3c7)', marginBottom: '10px' }}>
                      Currently unassigned.
                    </div>
                    {showAdminActions && activeTicket.status !== 'CLOSED' && (
                      <button
                        type="button"
                        id="btn-retry-auto-assign"
                        onClick={onRetryAutoAssign}
                        disabled={isAutoAssigning}
                        style={{
                          width: '100%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          padding: '7px 12px',
                          borderRadius: '8px',
                          background: 'var(--pa-fill-1, #f8fafc)',
                          border: '1px solid var(--pa-line-3, #cbd5e1)',
                          color: 'var(--pa-text-2, #334155)',
                          fontSize: '12px',
                          fontWeight: '700',
                          cursor: isAutoAssigning ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <RefreshCw size={13} className={isAutoAssigning ? 'spin' : ''} />
                        <span>{isAutoAssigning ? 'Routing...' : 'Retry Auto-Assign'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* SLA & Escalation Hierarchy Card */}
              <div
                id="ticket-sla-tracking-card"
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--pa-text-3, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    SLA & Escalation
                  </span>
                  <TicketSlaBadge ticket={activeTicket} />
                </div>
                {activeTicket.sla_calendar && (
                  <div style={{ fontSize: '11.5px', color: 'var(--pa-text-2, #475569)', marginTop: '-6px', marginBottom: '10px' }} title="SLA clock used by this ticket (fixed when the SLA started)">
                    SLA clock: <strong>{activeTicket.sla_calendar.is_24x7 ? '24×7' : activeTicket.sla_calendar.name}</strong>
                    {!activeTicket.sla_calendar.is_24x7 && activeTicket.sla_calendar.timezone ? ` (${activeTicket.sla_calendar.timezone})` : ''}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {/* First Response Clock */}
                  <div style={{ background: 'var(--pa-fill-1, #f8fafc)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-line-2, #e2e8f0)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--pa-text-2, #475569)' }}>First Response SLA</span>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: '800',
                          padding: '2px 6px',
                          borderRadius: '999px',
                          color: activeTicket.first_response_sla_status === 'BREACHED' ? 'var(--pa-bad, #dc2626)' : activeTicket.first_response_sla_status === 'FULFILLED' ? 'var(--pa-ok, #16a34a)' : 'var(--pa-accent-fg, #2563eb)',
                          background: activeTicket.first_response_sla_status === 'BREACHED' ? 'var(--pa-bad-bg, #fef2f2)' : activeTicket.first_response_sla_status === 'FULFILLED' ? 'var(--pa-ok-bg, #f0fdf4)' : 'var(--pa-accent-tint, #eff6ff)',
                        }}
                      >
                        {activeTicket.first_response_sla_status || 'ON_TRACK'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-text-1, #0f172a)', fontWeight: '600' }}>
                      {activeTicket.first_responded_at
                        ? `Responded: ${new Date(activeTicket.first_responded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : activeTicket.first_response_due_at
                        ? `Due by: ${formatDue(activeTicket.first_response_due_at)}`
                        : 'Pending schedule'}
                    </div>
                  </div>

                  {/* Resolution Clock */}
                  <div style={{ background: 'var(--pa-fill-1, #f8fafc)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-line-2, #e2e8f0)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--pa-text-2, #475569)' }}>Resolution SLA</span>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: '800',
                          padding: '2px 6px',
                          borderRadius: '999px',
                          color: activeTicket.resolution_sla_status === 'BREACHED' ? 'var(--pa-bad, #dc2626)' : activeTicket.resolution_sla_status === 'FULFILLED' ? 'var(--pa-ok, #16a34a)' : 'var(--pa-accent-fg, #2563eb)',
                          background: activeTicket.resolution_sla_status === 'BREACHED' ? 'var(--pa-bad-bg, #fef2f2)' : activeTicket.resolution_sla_status === 'FULFILLED' ? 'var(--pa-ok-bg, #f0fdf4)' : 'var(--pa-accent-tint, #eff6ff)',
                        }}
                      >
                        {activeTicket.resolution_sla_status || 'ON_TRACK'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--pa-text-1, #0f172a)', fontWeight: '600' }}>
                      {activeTicket.resolved_at
                        ? `Resolved: ${new Date(activeTicket.resolved_at).toLocaleDateString()}`
                        : activeTicket.resolution_due_at
                        ? `Due by: ${new Date(activeTicket.resolution_due_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}`
                        : 'Pending schedule'}
                    </div>
                  </div>

                  {/* Manager Grace / Escalation Info if applicable */}
                  {activeTicket.escalation_level === 1 && (
                    <div style={{ background: 'var(--pa-accent-tint, #fff7ed)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-accent-line, #fed7aa)' }}>
                      <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--pa-accent-fg, #c2410c)', marginBottom: '3px' }}>
                        Manager Intervention Window
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--pa-accent-fg, #9a3412)', fontWeight: '600' }}>
                        {activeTicket.escalated_to_manager_name ? `Manager: ${activeTicket.escalated_to_manager_name}` : 'Reporting Manager'}
                      </div>
                      {activeTicket.manager_response_due_at && (
                        <div style={{ fontSize: '11px', color: 'var(--pa-accent-fg, #ea580c)', marginTop: '2px' }}>
                          Grace expires: {formatDue(activeTicket.manager_response_due_at)}
                        </div>
                      )}
                    </div>
                  )}

                  {activeTicket.escalation_level === 2 && (
                    <div style={{ background: 'var(--pa-bad-bg, #fef2f2)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--pa-bad-line, #fecaca)' }}>
                      <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--pa-bad, #b91c1c)', marginBottom: '3px' }}>
                        Concern Queue Escalation
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--pa-bad, #991b1b)', fontWeight: '600' }}>
                        {ESCALATION_REASON_TEXT[activeTicket.escalation_reason] || activeTicket.escalation_reason || 'Escalated to Super Admin'}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Client Organization & Requester Card */}
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--pa-text-3, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '12px' }}>
                  Client Information
                </span>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-4, #94a3b8)', fontWeight: '600' }}>ORGANIZATION</span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                      <Building size={14} color="#64748b" />
                      <span>{activeTicket.tenant_name || 'Organization'}</span>
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-4, #94a3b8)', fontWeight: '600' }}>SUBMITTED BY</span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                      <User size={14} color="#64748b" />
                      <span>{activeTicket.requester_name || 'User'}</span>
                    </div>
                    {activeTicket.requester_email && (
                      <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                        <Mail size={13} color="#94a3b8" />
                        <span>{activeTicket.requester_email}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 4. Ticket Metadata Timestamps */}
              <div
                style={{
                  background: 'var(--pa-surface-1, #ffffff)',
                  border: '1px solid var(--pa-line-2, #e2e8f0)',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--pa-text-3, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '10px' }}>
                  Timestamps
                </span>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--pa-text-3, #64748b)' }}>
                    <span>Created:</span>
                    <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{activeTicket.created_at ? new Date(activeTicket.created_at).toLocaleDateString() : '-'}</strong>
                  </div>
                  {activeTicket.assigned_at && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--pa-text-3, #64748b)' }}>
                      <span>Assigned:</span>
                      <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{new Date(activeTicket.assigned_at).toLocaleDateString()}</strong>
                    </div>
                  )}
                  {activeTicket.resolved_at && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--pa-text-3, #64748b)' }}>
                      <span>Resolved:</span>
                      <strong style={{ color: 'var(--pa-ok, #16a34a)' }}>{new Date(activeTicket.resolved_at).toLocaleDateString()}</strong>
                    </div>
                  )}
                  {activeTicket.closed_at && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--pa-text-3, #64748b)' }}>
                      <span>Closed:</span>
                      <strong style={{ color: 'var(--pa-text-2, #475569)' }}>{new Date(activeTicket.closed_at).toLocaleDateString()}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =====================================================
          3. RESOLVE TICKET MODAL DIALOG
          ===================================================== */}
      {isResolveModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '20px',
          }}
          onClick={() => setIsResolveModalOpen(false)}
        >
          <div
            style={{
              background: 'var(--pa-surface-1, #ffffff)',
              borderRadius: '14px',
              maxWidth: '520px',
              width: '100%',
              boxShadow: '0 25px 60px rgba(0,0,0,0.3)',
              padding: '24px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                Resolve Ticket {activeTicket?.ticket_number}
              </h3>
              <button
                type="button"
                onClick={() => setIsResolveModalOpen(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--pa-text-3, #64748b)' }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: '0 0 14px', fontSize: '13px', color: 'var(--pa-text-3, #64748b)', lineHeight: 1.5 }}>
              Provide resolution details explaining how the issue was addressed. The customer will review these notes to accept or reopen the ticket.
            </p>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' }}>
                Resolution Notes *
              </label>
              <textarea
                id="textarea-resolution-notes"
                rows={4}
                placeholder="E.g., Investigated employee edit permission and synchronized the role mapping cache successfully..."
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  padding: '10px 12px',
                  fontSize: '13px',
                  outline: 'none',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: resolutionNotes.trim().length < 10 ? 'var(--pa-bad, #ef4444)' : 'var(--pa-text-3, #64748b)', marginTop: '4px' }}>
                <span>Minimum 10 characters required.</span>
                <span>{resolutionNotes.length}/2000</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setIsResolveModalOpen(false)}
                disabled={isResolving}
                style={{
                  padding: '8px 16px',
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
                id="btn-confirm-resolve"
                disabled={isResolving || resolutionNotes.trim().length < 10}
                onClick={handleConfirmResolve}
                style={{
                  padding: '8px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: isResolving || resolutionNotes.trim().length < 10 ? 'not-allowed' : 'pointer',
                  opacity: isResolving || resolutionNotes.trim().length < 10 ? 0.6 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {isResolving ? (
                  <>
                    <Loader2 size={14} className="spin" />
                    <span>Resolving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    <span>Resolve Ticket</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
