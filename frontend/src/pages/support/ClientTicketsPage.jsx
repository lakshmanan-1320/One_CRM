/**
 * frontend/src/pages/support/ClientTicketsPage.jsx
 *
 * Client Admin: Support Tickets List & Detail View.
 * Displays all tickets submitted by the client organization with search, status filters,
 * quick metrics, and detailed view modal with activity timeline & attachments.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  LifeBuoy,
  Plus,
  Search,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  Paperclip,
  Tag,
  Eye,
  X,
  Calendar,
  Layers,
  ShieldAlert,
  Loader2,
  ChevronRight,
  User,
  Check,
  RotateCcw,
  MessageSquare,
  LayoutList,
} from 'lucide-react';
import { useTicketStore } from '../../features/tickets/store/useTicketStore';
import useSupportChatStore from '../../features/chat/store/useSupportChatStore';
import Pagination from '../../components/ui/Pagination';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusChip } from '../../components/ui/StatusChip';
import './support-pages.css';

const STATUS_BADGES = {
  OPEN: { label: 'Open', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  IN_PROGRESS: { label: 'In Progress', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  PENDING_CLIENT: { label: 'Waiting for Client', color: 'var(--pa-violet, #7c3aed)', bg: 'var(--pa-violet-bg, #f5f3ff)', border: 'var(--pa-violet-line, #ddd6fe)' },
  RESOLVED: { label: 'Resolved', color: 'var(--pa-ok, #16a34a)', bg: 'var(--pa-ok-bg, #f0fdf4)', border: 'var(--pa-ok-line, #bbf7d0)' },
  CLOSED: { label: 'Closed', color: 'var(--pa-text-3, #64748b)', bg: 'var(--pa-fill-2, #f1f5f9)', border: 'var(--pa-line-3, #cbd5e1)' },
};

const PRIORITY_BADGES = {
  low: { label: 'Low', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  medium: { label: 'Medium', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  high: { label: 'High', color: 'var(--pa-accent-fg, #ea580c)', bg: 'var(--pa-accent-tint, #fff7ed)', border: 'var(--pa-accent-line, #fed7aa)' },
  urgent: { label: 'Urgent', color: 'var(--pa-bad, #dc2626)', bg: 'var(--pa-bad-bg, #fef2f2)', border: 'var(--pa-bad-line, #fecaca)' },
};

const CLIENT_ACTIVITY_FORMATS = {
  TICKET_CREATED: { title: 'Ticket Created', iconColor: 'var(--pa-accent-fg, #2563eb)', iconBg: 'var(--info-bg)' },
  TICKET_ASSIGNED: { title: 'Ticket Assigned to Support', iconColor: 'var(--pa-ok, #059669)', iconBg: 'var(--ok-bg)' },
  TICKET_REASSIGNED: { title: 'Ticket Assigned to Support', iconColor: 'var(--pa-ok, #059669)', iconBg: 'var(--ok-bg)' },
  TICKET_REPLY_SENT: { title: 'Support Reply Sent', iconColor: 'var(--pa-accent-fg, #0284c7)', iconBg: 'var(--info-bg)' },
  TICKET_CLIENT_REPLIED: { title: 'Client Reply Added', iconColor: 'var(--pa-accent-fg, #6366f1)', iconBg: 'var(--violet-bg)' },
  TICKET_STATUS_CHANGED: { title: 'Ticket Status Updated', iconColor: 'var(--pa-warn, #d97706)', iconBg: 'var(--warn-bg)' },
  TICKET_RESOLVED: { title: 'Ticket Resolved', iconColor: 'var(--pa-ok, #16a34a)', iconBg: 'var(--ok-bg)' },
  TICKET_CLOSED: { title: 'Ticket Closed', iconColor: 'var(--pa-text-2, #475569)', iconBg: 'var(--fill-2)' },
  TICKET_REOPENED: { title: 'Ticket Reopened', iconColor: 'var(--pa-accent-fg, #ea580c)', iconBg: 'var(--orange-tint)' },
  SLA_TIMER_PAUSED: { title: 'Awaiting Client Response', iconColor: 'var(--pa-warn, #d97706)', iconBg: 'var(--warn-bg)' },
  SLA_TIMER_RESUMED: { title: 'Ticket In Progress', iconColor: 'var(--pa-accent-fg, #0284c7)', iconBg: 'var(--info-bg)' },
};

export default function ClientTicketsPage() {
  const navigate = useNavigate();
  const {
    clientTickets,
    clientPagination,
    clientStats,
    isLoading,
    activeTicket,
    isLoadingTicket,
    error,
    fetchClientTickets,
    fetchClientTicketDetail,
    clearActiveTicket,
    closeClientTicket,
    reopenClientTicket,
    postClientReply,
    isSubmitting,
  } = useTicketStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [isReopening, setIsReopening] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  // Reset pagination to 1 when search or status filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery]);

  const [searchParams] = useSearchParams();
  const openTicketId = searchParams.get('openTicketId');
  const urlTicketId = searchParams.get('ticketId');

  const { openChat, unreadCounts, setInitialUnreadCounts } = useSupportChatStore();

  useEffect(() => {
    fetchClientTickets({
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      search: searchQuery || undefined,
      page: currentPage,
      limit: pageSize,
    });
  }, [fetchClientTickets, statusFilter, searchQuery, currentPage, pageSize]);

  // Sync initial unread counts from tickets list
  useEffect(() => {
    if (Array.isArray(clientTickets) && clientTickets.length > 0) {
      const counts = {};
      clientTickets.forEach((t) => {
        counts[t.ticket_id] = t.unread_count || 0;
      });
      setInitialUnreadCounts(counts);
    }
  }, [clientTickets, setInitialUnreadCounts]);

  const totalUnreadChat = useMemo(() => {
    if (!Array.isArray(clientTickets)) return 0;
    return clientTickets.reduce((sum, t) => {
      const count = unreadCounts[t.ticket_id] !== undefined ? unreadCounts[t.ticket_id] : (t.unread_count || 0);
      return sum + count;
    }, 0);
  }, [clientTickets, unreadCounts]);

  // Open ticket directly when navigated from notification
  useEffect(() => {
    if (openTicketId) {
      handleOpenDetail(openTicketId);
    }
  }, [openTicketId]);

  // Open chat directly if ticketId specified in URL
  useEffect(() => {
    if (urlTicketId) {
      openChat(urlTicketId, true);
    }
  }, [urlTicketId, openChat]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchClientTickets({
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      search: searchQuery || undefined,
      page: 1,
      limit: pageSize,
    });
  };

  const handleRefresh = () => {
    fetchClientTickets({
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      search: searchQuery || undefined,
      page: currentPage,
      limit: pageSize,
    });
  };

  const handleOpenDetail = async (ticketId) => {
    setIsDetailModalOpen(true);
    await fetchClientTicketDetail(ticketId);
  };

  const handleCloseDetail = () => {
    setIsDetailModalOpen(false);
    clearActiveTicket();
  };

  const handleCloseTicket = async () => {
    if (!activeTicket) return;
    setIsClosing(true);
    try {
      await closeClientTicket(activeTicket.ticket_id);
    } catch (err) {
      console.error('Failed to close ticket:', err);
    } finally {
      setIsClosing(false);
    }
  };

  const handleReopenTicket = async () => {
    if (!activeTicket || !reopenReason.trim()) return;
    setIsReopening(true);
    try {
      await reopenClientTicket(activeTicket.ticket_id, reopenReason.trim());
      setIsReopenModalOpen(false);
      setReopenReason('');
    } catch (err) {
      console.error('Failed to reopen ticket:', err);
    } finally {
      setIsReopening(false);
    }
  };

  const handleClientReply = async ({ message, files }) => {
    if (!activeTicket) return;
    await postClientReply(activeTicket.ticket_id, { message, files });
  };

  // Metrics
  const stats = useMemo(() => {
    if (clientStats) {
      return {
        total: clientStats.total ?? 0,
        open: clientStats.open ?? 0,
        inProgress: clientStats.in_progress ?? 0,
        resolved: clientStats.resolved ?? 0,
      };
    }
    const total = clientTickets.length;
    const open = clientTickets.filter((t) => t.status === 'OPEN').length;
    const inProgress = clientTickets.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'PENDING_CLIENT').length;
    const resolved = clientTickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length;
    return { total, open, inProgress, resolved };
  }, [clientTickets, clientStats]);

  const STATUS_TONES = { OPEN: 'info', IN_PROGRESS: 'warn', PENDING_CLIENT: 'violet', RESOLVED: 'ok', CLOSED: 'muted' };
  const PRIORITY_TONES = { low: 'info', medium: 'warn', high: 'bad', urgent: 'bad' };
  const lanes = [
    { value: 'ALL', label: 'All tickets', count: stats.total, icon: LayoutList, tone: 'all' },
    { value: 'OPEN', label: 'Open', count: stats.open, icon: AlertCircle, tone: 'info' },
    { value: 'IN_PROGRESS', label: 'In progress', count: stats.inProgress, icon: RefreshCw, tone: 'warn' },
    { value: 'RESOLVED', label: 'Resolved', count: stats.resolved, icon: CheckCircle2, tone: 'ok' },
  ];
  const ago = (value) => {
    if (!value) return '—';
    const days = Math.round((Date.now() - new Date(value).getTime()) / 86400000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
  };

  return (
    <div className="ui-page sp-page">
      <PageHeader
        crumbs={['Support', 'All Tickets']}
        title="Support Tickets"
        subtitle="Submit and track technical and platform support requests with our dedicated team."
        icon={LifeBuoy}
        actions={<>
          {totalUnreadChat > 0 && <span className="sp-unread"><MessageSquare size={14} /> {totalUnreadChat} unread repl{totalUnreadChat === 1 ? 'y' : 'ies'}</span>}
          <button type="button" className="ui-btn ui-btn--secondary" onClick={handleRefresh} disabled={isLoading}><RefreshCw size={15} className={isLoading ? 'sp-spin' : ''} /> Refresh</button>
          <button type="button" id="btn-create-ticket" className="ui-btn ui-btn--primary" onClick={() => navigate('/support/tickets/create')}><Plus size={15} /> Create Support Ticket</button>
        </>}
      />

      <div className="sp-lanes" role="group" aria-label="Filter by status">
        {lanes.map((lane) => {
          const Icon = lane.icon;
          const share = stats.total ? Math.round((lane.count / stats.total) * 100) : 0;
          return <button key={lane.value} type="button" aria-pressed={statusFilter === lane.value} className={`sp-lane tone-${lane.tone} ${statusFilter === lane.value ? 'is-on' : ''}`} onClick={() => setStatusFilter(lane.value)}>
            <span className="sp-lane-icon"><Icon size={17} /></span>
            <span className="sp-lane-text"><small>{lane.label}</small><b>{lane.count}</b></span>
            {lane.value !== 'ALL' && <span className="sp-lane-ring" style={{ '--p': `${share}%` }} aria-hidden="true"><em>{share}%</em></span>}
          </button>;
        })}
      </div>

      <form className="ui-card sp-filters" onSubmit={handleSearchSubmit} role="search">
        <label className="ui-search sp-search"><Search size={15} /><input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search by ticket #, subject, or category…" aria-label="Search tickets" /></label>
        <select className="ui-select sp-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="ALL">All statuses</option>
          {Object.entries(STATUS_BADGES).map(([key, badge]) => <option key={key} value={key}>{badge.label}</option>)}
        </select>
      </form>

      <section className="ui-card ui-card--flush sp-inbox" aria-label="Tickets">
        {isLoading ? <div className="sp-empty"><Loader2 size={26} className="sp-spin" /><p>Loading support tickets...</p></div>
          : clientTickets.length === 0 ? <div className="sp-empty">
            <span className="sp-empty-icon"><LifeBuoy size={26} /></span>
            <h3>No support tickets found</h3>
            <p>{searchQuery || statusFilter !== 'ALL' ? 'Try adjusting your search criteria or status filter.' : 'Need help or encountered an issue? Create your first support ticket to notify our technical team.'}</p>
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => navigate('/support/tickets/create')}><Plus size={15} /> Create Ticket</button>
          </div>
          : <ul id="table-client-tickets" className="sp-list">{clientTickets.map((t) => {
            const priority = (t.priority || 'medium').toLowerCase();
            const pBadge = PRIORITY_BADGES[priority] || PRIORITY_BADGES.medium;
            const sBadge = STATUS_BADGES[t.status] || STATUS_BADGES.OPEN;
            const unread = unreadCounts[t.ticket_id] !== undefined ? unreadCounts[t.ticket_id] : (t.unread_count || 0);
            const hasSupportReply = unread > 0 || t.status === 'PENDING_CLIENT' || t.has_unread_support_reply;
            return <li key={t.ticket_id} id={`ticket-row-${t.ticket_id}`} className={`sp-ticket p-${priority} ${hasSupportReply ? 'has-reply' : ''}`}>
              <button type="button" className="sp-ticket-main" onClick={() => handleOpenDetail(t.ticket_id)} title="View ticket">
                <span className="sp-ticket-top"><code>{t.ticket_number}</code><span>{t.needs_triage ? 'Other / Not Listed' : (t.category_name || 'Uncategorized')}{!t.needs_triage && t.sub_category_name ? ` › ${t.sub_category_name}` : ''}</span></span>
                <b>{t.subject}</b>
                <small>{t.description}</small>
              </button>
              <div className="sp-ticket-side">
                <div className="sp-chips">
                  {t.needs_triage ? <StatusChip tone="warn" label="Under review" /> : <StatusChip tone={PRIORITY_TONES[priority] || 'warn'} label={pBadge.label} />}
                  <StatusChip tone={STATUS_TONES[t.status] || 'info'} label={sBadge.label} dot />
                </div>
                <time dateTime={t.created_at} title={t.created_at ? new Date(t.created_at).toLocaleString() : ''}><Calendar size={12} /> {ago(t.created_at)}</time>
              </div>
              <div className="sp-ticket-actions">
                <button type="button" id={`btn-chat-ticket-${t.ticket_id}`} className={`ui-btn ui-btn--sm sp-chat ${hasSupportReply ? 'is-hot' : ''}`} onClick={() => openChat(t.ticket_id, true)} title={hasSupportReply ? 'Support responded! Click to open live chat' : 'Open Support Chat'}>
                  <MessageSquare size={14} /> Chat
                  {unread > 0 ? <em id={`badge-unread-chat-${t.ticket_id}`}>{unread} New</em> : hasSupportReply ? <em>Reply</em> : null}
                </button>
                <button type="button" id={`btn-view-ticket-${t.ticket_id}`} className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => handleOpenDetail(t.ticket_id)}><Eye size={14} /> View</button>
              </div>
            </li>;
          })}</ul>}

        {!isLoading && clientPagination && clientPagination.total > 0 && (
          <Pagination
            currentPage={clientPagination.page}
            totalPages={clientPagination.totalPages}
            totalItems={clientPagination.total}
            limit={clientPagination.limit}
            onPageChange={setCurrentPage}
            onLimitChange={(newLimit) => {
              setPageSize(newLimit);
              setCurrentPage(1);
            }}
            isLoading={isLoading}
          />
        )}
      </section>

      {/* Ticket Detail Drawer/Modal */}
      {isDetailModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(5, 7, 10, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
          onClick={handleCloseDetail}
        >
          <div
            style={{
              background: 'var(--surface-1-solid, #ffffff)',
              borderRadius: '22px',
              border: '1px solid var(--line-2)',
              maxWidth: '820px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
              position: 'relative',
              padding: '28px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
                paddingBottom: '18px',
                marginBottom: '20px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                  <span
                    style={{
                      fontFamily: 'monospace',
                      fontWeight: '800',
                      fontSize: '14px',
                      color: 'var(--pa-text-1, #0f172a)',
                      background: 'var(--pa-fill-2, #f1f5f9)',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      border: '1px solid var(--pa-line-3, #cbd5e1)',
                    }}
                  >
                    {activeTicket?.ticket_number || 'Loading...'}
                  </span>
                  {activeTicket?.status && (
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                        color: (STATUS_BADGES[activeTicket.status] || STATUS_BADGES.OPEN).color,
                        background: (STATUS_BADGES[activeTicket.status] || STATUS_BADGES.OPEN).bg,
                        border: `1px solid ${(STATUS_BADGES[activeTicket.status] || STATUS_BADGES.OPEN).border}`,
                      }}
                    >
                      {(STATUS_BADGES[activeTicket.status] || STATUS_BADGES.OPEN).label}
                    </span>
                  )}
                  {activeTicket?.needs_triage ? (
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                        color: 'var(--pa-warn, #b45309)',
                        background: 'var(--pa-warn-bg, #fef3c7)',
                        border: '1px solid var(--pa-warn-line, #fde68a)',
                      }}
                    >
                      Under Review
                    </span>
                  ) : activeTicket?.priority ? (
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '700',
                        color: (PRIORITY_BADGES[activeTicket.priority.toLowerCase()] || PRIORITY_BADGES.medium).color,
                        background: (PRIORITY_BADGES[activeTicket.priority.toLowerCase()] || PRIORITY_BADGES.medium).bg,
                        border: `1px solid ${(PRIORITY_BADGES[activeTicket.priority.toLowerCase()] || PRIORITY_BADGES.medium).border}`,
                        textTransform: 'uppercase',
                      }}
                    >
                      {activeTicket.priority}
                    </span>
                  ) : null}
                </div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                  {activeTicket?.subject || 'Ticket Details'}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleCloseDetail}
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

            {isLoadingTicket ? (
              <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--pa-text-3, #64748b)' }}>
                <Loader2 size={28} className="spin" style={{ margin: '0 auto 8px' }} />
                <p style={{ margin: 0, fontSize: '13px' }}>Loading ticket details...</p>
              </div>
            ) : (
              <>
                {/* Waiting for Client notice banner */}
                {activeTicket?.status === 'PENDING_CLIENT' && (
                  <div
                    style={{
                      background: 'var(--pa-violet-bg, #faf5ff)',
                      border: '1px solid var(--pa-violet-line, #e9d5ff)',
                      borderRadius: '10px',
                      padding: '14px 18px',
                      marginBottom: '18px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                    }}
                  >
                    <AlertCircle size={20} color="#7c3aed" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: '700', color: 'var(--pa-violet, #581c87)' }}>
                        Support is waiting for information from you
                      </div>
                      <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--pa-violet, #6b21a8)', lineHeight: 1.5 }}>
                        Please review the message from our support team in the conversation thread below and send your reply or attachments to resume investigation.
                      </p>
                    </div>
                  </div>
                )}

                {/* Resolved action banner */}
                {activeTicket?.status === 'RESOLVED' && (
                  <div
                    style={{
                      background: 'var(--pa-ok-bg, #f0fdf4)',
                      border: '1px solid var(--pa-ok-line, #bbf7d0)',
                      borderRadius: '10px',
                      padding: '16px 18px',
                      marginBottom: '18px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                      <CheckCircle2 size={20} color="#16a34a" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '14px', fontWeight: '700', color: 'var(--pa-ok, #166534)' }}>
                          This ticket has been marked as Resolved
                        </div>
                        {activeTicket.resolution_summary && (
                          <div
                            style={{
                              marginTop: '8px',
                              fontSize: '13px',
                              color: 'var(--pa-ok, #14532d)',
                              background: 'var(--pa-ok-bg, #dcfce7)',
                              padding: '10px 14px',
                              borderRadius: '8px',
                              lineHeight: 1.5,
                            }}
                          >
                            <strong>Resolution summary:</strong> {activeTicket.resolution_summary}
                          </div>
                        )}
                        <p style={{ margin: '8px 0 0', fontSize: '13px', color: 'var(--pa-ok, #166534)' }}>
                          If you are satisfied with this resolution, please click <strong>Accept & Close</strong>. If the issue persists, you may <strong>Reopen</strong> the ticket.
                        </p>
                        <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--pa-ok, #15803d)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '500' }}>
                          <Clock size={13} />
                          <span>Note: If no action is taken, this ticket will automatically close in 72 hours.</span>
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', marginLeft: '32px' }}>
                      <button
                        type="button"
                        id="btn-client-accept-close"
                        onClick={handleCloseTicket}
                        disabled={isClosing}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '8px 16px',
                          borderRadius: '8px',
                          background: '#16a34a',
                          color: '#ffffff',
                          border: 'none',
                          fontSize: '13px',
                          fontWeight: '600',
                          cursor: isClosing ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {isClosing ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
                        <span>Accept & Close Ticket</span>
                      </button>
                      <button
                        type="button"
                        id="btn-client-reopen"
                        onClick={() => setIsReopenModalOpen(true)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '8px 16px',
                          borderRadius: '8px',
                          background: 'var(--pa-surface-1, #ffffff)',
                          color: 'var(--pa-bad, #dc2626)',
                          border: '1px solid var(--pa-bad-line, #fca5a5)',
                          fontSize: '13px',
                          fontWeight: '600',
                          cursor: 'pointer',
                        }}
                      >
                        <RotateCcw size={15} />
                        <span>Reopen Ticket</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Needs Review notice banner */}
                {activeTicket?.needs_triage && (
                  <div
                    style={{
                      background: 'var(--pa-warn-bg, #fffbeb)',
                      border: '1px solid var(--pa-warn-line, #fef3c7)',
                      borderRadius: '10px',
                      padding: '12px 16px',
                      marginBottom: '18px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      color: 'var(--pa-warn, #92400e)',
                      fontSize: '13px',
                    }}
                  >
                    <AlertCircle size={18} color="#d97706" style={{ flexShrink: 0 }} />
                    <span>
                      This ticket was submitted under <strong>Other / Not Listed</strong>. Our support team is reviewing the issue and will classify it shortly.
                    </span>
                  </div>
                )}

                {/* Meta details grid */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '14px',
                    background: 'var(--pa-fill-1, #f8fafc)',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    marginBottom: '20px',
                    border: '1px solid var(--pa-line-2, #e2e8f0)',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600', textTransform: 'uppercase' }}>
                      Category
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #1e293b)', marginTop: '2px' }}>
                      {activeTicket?.needs_triage
                        ? 'Other / Not Listed'
                        : activeTicket?.category_name || 'Uncategorized'}
                      {!activeTicket?.needs_triage && activeTicket?.sub_category_name && (
                        <span style={{ color: 'var(--pa-text-3, #64748b)', fontWeight: '500' }}>
                          {' '}↳ {activeTicket.sub_category_name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600', textTransform: 'uppercase' }}>
                      Assigned Department
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #1e293b)', marginTop: '2px' }}>
                      {activeTicket?.needs_triage
                        ? 'Under Review'
                        : activeTicket?.department_name || 'System Auto-Routed'}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600', textTransform: 'uppercase' }}>
                      Submitted On
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-1, #1e293b)', marginTop: '2px' }}>
                      {activeTicket?.created_at ? new Date(activeTicket.created_at).toLocaleString() : '-'}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div style={{ marginBottom: '24px' }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: '700', color: 'var(--pa-text-2, #475569)', textTransform: 'uppercase' }}>
                    Issue Description
                  </h4>
                  <div
                    style={{
                      background: 'var(--pa-surface-1, #ffffff)',
                      border: '1px solid var(--pa-line-2, #e2e8f0)',
                      borderRadius: '10px',
                      padding: '14px 16px',
                      fontSize: '14px',
                      color: 'var(--pa-text-1, #1e293b)',
                      lineHeight: 1.6,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {activeTicket?.description}
                  </div>
                </div>

                {/* Files attached with the ticket are shown in the Live Chat (first message). */}

                {/* Live Support Chat Action Card */}
                <div
                  id="card-view-modal-live-chat"
                  style={{
                    background: 'var(--pa-accent-tint, #fff7ed)',
                    border: '1px solid var(--pa-accent-line, #fed7aa)',
                    borderRadius: '12px',
                    padding: '16px 20px',
                    marginBottom: '24px',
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
                        {(unreadCounts[activeTicket?.ticket_id] > 0 || activeTicket?.status === 'PENDING_CLIENT') && (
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
                            {unreadCounts[activeTicket?.ticket_id] > 0
                              ? `${unreadCounts[activeTicket?.ticket_id]} New Messages`
                              : 'Support Replied'}
                          </span>
                        )}
                        {Array.isArray(activeTicket?.messages) && activeTicket.messages.length > 0 && (
                          <span style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600' }}>
                            ({activeTicket.messages.length} {activeTicket.messages.length === 1 ? 'message' : 'messages'})
                          </span>
                        )}
                      </div>
                      <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--pa-accent-fg, #9a3412)', lineHeight: 1.4 }}>
                        {activeTicket?.status === 'PENDING_CLIENT'
                          ? '⚡ Support team responded and is waiting for your reply. Click below to continue in live chat.'
                          : 'Chat in real-time with technical specialists, view full conversation history, and exchange files.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    id="btn-modal-open-live-chat"
                    onClick={() => {
                      handleCloseDetail();
                      openChat(activeTicket.ticket_id, true);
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

                {/* Activity Timeline */}
                <div>
                  <h4 style={{ margin: '0 0 12px', fontSize: '13px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', textTransform: 'uppercase' }}>
                    Activity Timeline
                  </h4>
                  {activeTicket?.activities && activeTicket.activities.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {activeTicket.activities
                        .filter((act) => !['TICKET_AUTO_ASSIGNED', 'TICKET_ASSIGNMENT_SKIPPED', 'TICKET_ESCALATED_TO_SUPER_ADMIN', 'TICKET_NOTE_ADDED'].includes(act.activity_type) && !act.activity_type?.startsWith('SLA_FIRST_RESPONSE') && !act.activity_type?.startsWith('SLA_RESOLUTION'))
                        .map((act) => {
                          const fmt = CLIENT_ACTIVITY_FORMATS[act.activity_type] || {
                            title: act.activity_type.replace(/_/g, ' '),
                            iconColor: 'var(--pa-accent-fg, #2563eb)',
                            iconBg: 'var(--info-bg)',
                          };
                          const actorDisplay = act.actor_name === 'Round Robin Engine' ? 'Support Operations' : (act.actor_name || 'System');

                          return (
                            <div
                              key={act.activity_id}
                              style={{
                                display: 'flex',
                                gap: '12px',
                                alignItems: 'flex-start',
                                padding: '10px 14px',
                                borderRadius: '8px',
                                background: 'var(--pa-fill-1, #f8fafc)',
                                border: '1px solid var(--pa-line-2, #e2e8f0)',
                              }}
                            >
                              <div
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '50%',
                                  background: fmt.iconBg,
                                  color: fmt.iconColor,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <Clock size={15} />
                              </div>
                              <div>
                                <div style={{ fontSize: '13.5px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
                                  {fmt.title}
                                </div>
                                <div style={{ fontSize: '12px', color: 'var(--pa-text-2, #475569)', fontWeight: '500' }}>
                                  By {actorDisplay} •{' '}
                                  {act.created_at ? new Date(act.created_at).toLocaleString() : ''}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--pa-text-4, #94a3b8)' }}>No activity records.</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Reopen Ticket Modal */}
      {isReopenModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              background: 'var(--pa-surface-1, #ffffff)',
              borderRadius: '14px',
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <h3 style={{ margin: '0 0 10px', fontSize: '18px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
              Reopen Ticket
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
              Please describe why this issue is not resolved. This will return the ticket to your assigned support agent.
            </p>
            <textarea
              id="input-reopen-reason"
              rows={4}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Explain what is still not working..."
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                fontSize: '13px',
                boxSizing: 'border-box',
                outline: 'none',
                fontFamily: 'inherit',
                resize: 'vertical',
                marginBottom: '16px',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setIsReopenModalOpen(false);
                  setReopenReason('');
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--pa-line-3, #cbd5e1)',
                  background: 'var(--pa-surface-1, #ffffff)',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  color: 'var(--pa-text-3, #64748b)',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-reopen"
                onClick={handleReopenTicket}
                disabled={!reopenReason.trim() || isReopening}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#dc2626',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: !reopenReason.trim() || isReopening ? 'not-allowed' : 'pointer',
                  opacity: !reopenReason.trim() || isReopening ? 0.6 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {isReopening && <Loader2 size={14} className="spin" />}
                <span>Reopen Ticket</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
