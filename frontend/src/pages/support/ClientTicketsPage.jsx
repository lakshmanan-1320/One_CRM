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

const STATUS_BADGES = {
  OPEN: { label: 'Open', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  IN_PROGRESS: { label: 'In Progress', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  PENDING_CLIENT: { label: 'Waiting for Client', color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
  RESOLVED: { label: 'Resolved', color: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0' },
  CLOSED: { label: 'Closed', color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1' },
};

const PRIORITY_BADGES = {
  low: { label: 'Low', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  medium: { label: 'Medium', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  high: { label: 'High', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' },
  urgent: { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
};

const CLIENT_ACTIVITY_FORMATS = {
  TICKET_CREATED: { title: 'Ticket Created', iconColor: '#2563eb', iconBg: '#eff6ff' },
  TICKET_ASSIGNED: { title: 'Ticket Assigned to Support', iconColor: '#059669', iconBg: '#ecfdf5' },
  TICKET_REASSIGNED: { title: 'Ticket Assigned to Support', iconColor: '#059669', iconBg: '#ecfdf5' },
  TICKET_REPLY_SENT: { title: 'Support Reply Sent', iconColor: '#0284c7', iconBg: '#f0f9ff' },
  TICKET_CLIENT_REPLIED: { title: 'Client Reply Added', iconColor: '#6366f1', iconBg: '#eef2ff' },
  TICKET_STATUS_CHANGED: { title: 'Ticket Status Updated', iconColor: '#d97706', iconBg: '#fffbeb' },
  TICKET_RESOLVED: { title: 'Ticket Resolved', iconColor: '#16a34a', iconBg: '#f0fdf4' },
  TICKET_CLOSED: { title: 'Ticket Closed', iconColor: '#475569', iconBg: '#f1f5f9' },
  TICKET_REOPENED: { title: 'Ticket Reopened', iconColor: '#ea580c', iconBg: '#fff7ed' },
  SLA_TIMER_PAUSED: { title: 'Awaiting Client Response', iconColor: '#d97706', iconBg: '#fffbeb' },
  SLA_TIMER_RESUMED: { title: 'Ticket In Progress', iconColor: '#0284c7', iconBg: '#f0f9ff' },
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

  return (
    <div style={{ width: '100%', margin: '0', padding: '0 0 60px' }}>
      {/* Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1
            style={{
              margin: '0 0 6px',
              fontSize: '24px',
              fontWeight: '800',
              color: '#0f172a',
              letterSpacing: '-0.02em',
            }}
          >
            Support Tickets
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Submit and track technical and platform support requests with our dedicated team.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            id="btn-create-ticket"
            onClick={() => navigate('/support/tickets/create')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 20px',
              borderRadius: '10px',
              background: 'var(--accent, #f26b38)',
              color: '#ffffff',
              fontSize: '14px',
              fontWeight: '700',
              border: 'none',
              boxShadow: '0 4px 14px rgba(242, 107, 56, 0.25)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <Plus size={18} />
            <span>Create Support Ticket</span>
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Total Tickets */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#475569',
              flexShrink: 0,
            }}
          >
            <LifeBuoy size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              Total Tickets
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#0f172a', lineHeight: 1.2 }}>
              {stats.total}
            </div>
          </div>
        </div>

        {/* Open Tickets */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
              flexShrink: 0,
            }}
          >
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              Open Tickets
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#2563eb', lineHeight: 1.2 }}>
              {stats.open}
            </div>
          </div>
        </div>

        {/* In Progress */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#fef3c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#d97706',
              flexShrink: 0,
            }}
          >
            <RefreshCw size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              In Progress
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#d97706', lineHeight: 1.2 }}>
              {stats.inProgress}
            </div>
          </div>
        </div>

        {/* Resolved */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#f0fdf4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#16a34a',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              Resolved
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#16a34a', lineHeight: 1.2 }}>
              {stats.resolved}
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '12px',
          padding: '16px 20px',
          border: '1px solid #e2e8f0',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
        }}
      >
        <form
          onSubmit={handleSearchSubmit}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flex: '1',
            minWidth: '240px',
            maxWidth: '440px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '8px 12px',
              width: '100%',
            }}
          >
            <Search size={16} color="#64748b" />
            <input
              type="text"
              id="input-ticket-search"
              placeholder="Search by ticket #, subject, or category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                border: 'none',
                background: 'transparent',
                outline: 'none',
                fontSize: '13px',
                color: '#0f172a',
                width: '100%',
              }}
            />
          </div>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <select
            id="select-ticket-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              color: '#334155',
              background: '#ffffff',
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="PENDING_CLIENT">Waiting for Client</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>

          <button
            type="button"
            id="btn-refresh-tickets"
            onClick={handleRefresh}
            title="Refresh tickets"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} className={isLoading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Tickets Table */}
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
            <p style={{ margin: 0, fontSize: '14px' }}>Loading support tickets...</p>
          </div>
        ) : clientTickets.length === 0 ? (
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
            <p style={{ margin: '0 0 20px', fontSize: '14px', color: '#64748b', maxWidth: '400px', marginLeft: 'auto', marginRight: 'auto' }}>
              {searchQuery || statusFilter !== 'ALL'
                ? 'Try adjusting your search criteria or status filter.'
                : 'Need help or encountered an issue? Create your first support ticket to notify our technical team.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('/support/tickets/create')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 18px',
                borderRadius: '8px',
                background: 'var(--accent, #f26b38)',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: '700',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <Plus size={16} />
              <span>Create Ticket</span>
            </button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              id="table-client-tickets"
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: '13px',
              }}
            >
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569' }}>Ticket #</th>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569' }}>Subject</th>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569' }}>Category</th>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569' }}>Priority</th>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569' }}>Status</th>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569' }}>Created</th>
                  <th style={{ padding: '12px 18px', fontWeight: '700', color: '#475569', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {clientTickets.map((t) => {
                  const priority = (t.priority || 'medium').toLowerCase();
                  const pBadge = PRIORITY_BADGES[priority] || PRIORITY_BADGES.medium;
                  const sBadge = STATUS_BADGES[t.status] || STATUS_BADGES.OPEN;

                  return (
                    <tr
                      key={t.ticket_id}
                      id={`ticket-row-${t.ticket_id}`}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.1s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* Ticket # */}
                      <td style={{ padding: '14px 18px' }}>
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

                      {/* Subject */}
                      <td style={{ padding: '14px 18px', maxWidth: '320px' }}>
                        <div
                          style={{
                            fontWeight: '700',
                            color: '#1e293b',
                            marginBottom: '2px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {t.subject}
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#64748b',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {t.description}
                        </div>
                      </td>

                      {/* Category */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontWeight: '600', color: '#334155' }}>
                          {t.needs_triage ? 'Other / Not Listed' : (t.category_name || 'Uncategorized')}
                        </div>
                        {!t.needs_triage && t.sub_category_name && (
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            ↳ {t.sub_category_name}
                          </div>
                        )}
                      </td>

                      {/* Priority / Classification */}
                      <td style={{ padding: '14px 18px' }}>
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
                            Under Review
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
                      <td style={{ padding: '14px 18px' }}>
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
                      </td>

                      {/* Created */}
                      <td style={{ padding: '14px 18px', color: '#64748b', fontSize: '12px' }}>
                        {t.created_at ? new Date(t.created_at).toLocaleDateString() : '-'}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                          {(() => {
                            const unread = unreadCounts[t.ticket_id] !== undefined
                              ? unreadCounts[t.ticket_id]
                              : (t.unread_count || 0);
                            const hasSupportReply = unread > 0 || t.status === 'PENDING_CLIENT' || t.has_unread_support_reply;
                            return (
                              <button
                                type="button"
                                id={`btn-chat-ticket-${t.ticket_id}`}
                                onClick={() => openChat(t.ticket_id, true)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '6px 12px',
                                  borderRadius: '6px',
                                  border: hasSupportReply ? '1px solid #fca5a5' : '1px solid #fed7aa',
                                  background: hasSupportReply ? '#fef2f2' : '#fff7ed',
                                  color: hasSupportReply ? '#dc2626' : '#ea580c',
                                  fontSize: '12px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease',
                                  boxShadow: hasSupportReply ? '0 1px 4px rgba(239,68,68,0.18)' : 'none',
                                }}
                                title={hasSupportReply ? 'Support responded! Click to open live chat' : 'Open Support Chat'}
                              >
                                <MessageSquare size={13} color={hasSupportReply ? '#dc2626' : '#ea580c'} />
                                <span>Chat</span>
                                {unread > 0 ? (
                                  <span
                                    id={`badge-unread-chat-${t.ticket_id}`}
                                    style={{
                                      backgroundColor: '#ef4444',
                                      color: '#ffffff',
                                      fontSize: '10px',
                                      fontWeight: '800',
                                      padding: '1px 6px',
                                      borderRadius: '8px',
                                      boxShadow: '0 0 6px rgba(239, 68, 68, 0.45)',
                                    }}
                                  >
                                    {unread} New
                                  </span>
                                ) : hasSupportReply ? (
                                  <span
                                    style={{
                                      backgroundColor: '#ef4444',
                                      color: '#ffffff',
                                      fontSize: '9.5px',
                                      fontWeight: '800',
                                      padding: '1px 5px',
                                      borderRadius: '8px',
                                    }}
                                  >
                                    Reply
                                  </span>
                                ) : null}
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            id={`btn-view-ticket-${t.ticket_id}`}
                            onClick={() => handleOpenDetail(t.ticket_id)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '6px 12px',
                              borderRadius: '6px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#334155',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={13} />
                            <span>View</span>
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
      </div>

      {/* Ticket Detail Drawer/Modal */}
      {isDetailModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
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
              background: '#ffffff',
              borderRadius: '16px',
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
                borderBottom: '1px solid #e2e8f0',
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
                      color: '#0f172a',
                      background: '#f1f5f9',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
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
                        color: '#b45309',
                        background: '#fef3c7',
                        border: '1px solid #fde68a',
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
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#0f172a' }}>
                  {activeTicket?.subject || 'Ticket Details'}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleCloseDetail}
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

            {isLoadingTicket ? (
              <div style={{ padding: '40px 0', textAlign: 'center', color: '#64748b' }}>
                <Loader2 size={28} className="spin" style={{ margin: '0 auto 8px' }} />
                <p style={{ margin: 0, fontSize: '13px' }}>Loading ticket details...</p>
              </div>
            ) : (
              <>
                {/* Waiting for Client notice banner */}
                {activeTicket?.status === 'PENDING_CLIENT' && (
                  <div
                    style={{
                      background: '#faf5ff',
                      border: '1px solid #e9d5ff',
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
                      <div style={{ fontSize: '14px', fontWeight: '700', color: '#581c87' }}>
                        Support is waiting for information from you
                      </div>
                      <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#6b21a8', lineHeight: 1.5 }}>
                        Please review the message from our support team in the conversation thread below and send your reply or attachments to resume investigation.
                      </p>
                    </div>
                  </div>
                )}

                {/* Resolved action banner */}
                {activeTicket?.status === 'RESOLVED' && (
                  <div
                    style={{
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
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
                        <div style={{ fontSize: '14px', fontWeight: '700', color: '#166534' }}>
                          This ticket has been marked as Resolved
                        </div>
                        {activeTicket.resolution_summary && (
                          <div
                            style={{
                              marginTop: '8px',
                              fontSize: '13px',
                              color: '#14532d',
                              background: '#dcfce7',
                              padding: '10px 14px',
                              borderRadius: '8px',
                              lineHeight: 1.5,
                            }}
                          >
                            <strong>Resolution summary:</strong> {activeTicket.resolution_summary}
                          </div>
                        )}
                        <p style={{ margin: '8px 0 0', fontSize: '13px', color: '#166534' }}>
                          If you are satisfied with this resolution, please click <strong>Accept & Close</strong>. If the issue persists, you may <strong>Reopen</strong> the ticket.
                        </p>
                        <div style={{ marginTop: '6px', fontSize: '12px', color: '#15803d', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '500' }}>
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
                          background: '#ffffff',
                          color: '#dc2626',
                          border: '1px solid #fca5a5',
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
                      background: '#fffbeb',
                      border: '1px solid #fef3c7',
                      borderRadius: '10px',
                      padding: '12px 16px',
                      marginBottom: '18px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      color: '#92400e',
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
                    background: '#f8fafc',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    marginBottom: '20px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                      Category
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.needs_triage
                        ? 'Other / Not Listed'
                        : activeTicket?.category_name || 'Uncategorized'}
                      {!activeTicket?.needs_triage && activeTicket?.sub_category_name && (
                        <span style={{ color: '#64748b', fontWeight: '500' }}>
                          {' '}↳ {activeTicket.sub_category_name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                      Assigned Department
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.needs_triage
                        ? 'Under Review'
                        : activeTicket?.department_name || 'System Auto-Routed'}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                      Submitted On
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.created_at ? new Date(activeTicket.created_at).toLocaleString() : '-'}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div style={{ marginBottom: '24px' }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Issue Description
                  </h4>
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '14px 16px',
                      fontSize: '14px',
                      color: '#1e293b',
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
                    background: '#fff7ed',
                    border: '1px solid #fed7aa',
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
                        <span style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a' }}>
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
                          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                            ({activeTicket.messages.length} {activeTicket.messages.length === 1 ? 'message' : 'messages'})
                          </span>
                        )}
                      </div>
                      <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#9a3412', lineHeight: 1.4 }}>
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
                  <h4 style={{ margin: '0 0 12px', fontSize: '13px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase' }}>
                    Activity Timeline
                  </h4>
                  {activeTicket?.activities && activeTicket.activities.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {activeTicket.activities
                        .filter((act) => !['TICKET_AUTO_ASSIGNED', 'TICKET_ASSIGNMENT_SKIPPED', 'TICKET_ESCALATED_TO_SUPER_ADMIN', 'TICKET_NOTE_ADDED'].includes(act.activity_type) && !act.activity_type?.startsWith('SLA_FIRST_RESPONSE') && !act.activity_type?.startsWith('SLA_RESOLUTION'))
                        .map((act) => {
                          const fmt = CLIENT_ACTIVITY_FORMATS[act.activity_type] || {
                            title: act.activity_type.replace(/_/g, ' '),
                            iconColor: '#2563eb',
                            iconBg: '#eff6ff',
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
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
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
                                <div style={{ fontSize: '13.5px', fontWeight: '700', color: '#0f172a' }}>
                                  {fmt.title}
                                </div>
                                <div style={{ fontSize: '12px', color: '#475569', fontWeight: '500' }}>
                                  By {actorDisplay} •{' '}
                                  {act.created_at ? new Date(act.created_at).toLocaleString() : ''}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8' }}>No activity records.</p>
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
              background: '#ffffff',
              borderRadius: '14px',
              maxWidth: '480px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <h3 style={{ margin: '0 0 10px', fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
              Reopen Ticket
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#64748b' }}>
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
                border: '1px solid #cbd5e1',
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
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  color: '#64748b',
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
