/**
 * frontend/src/pages/platform/tickets/SuperAdminTicketsPage.jsx
 *
 * Super Admin Management: Platform-wide Support Tickets.
 * Displays all tickets submitted across client organizations with rich filtering,
 * department & priority derivations, and full review modal.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  LifeBuoy,
  Search,
  RefreshCw,
  Building2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Paperclip,
  Tag,
  Eye,
  X,
  Layers,
  ShieldAlert,
  Loader2,
  User,
  Mail,
  ChevronRight,
  Filter,
  Edit3,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useTicketStore } from '../../../features/tickets/store/useTicketStore';
import { useDepartmentStore } from '../../../features/departments/store/useDepartmentStore';
import { ticketService } from '../../../features/tickets/services/ticketService';

const STATUS_BADGES = {
  OPEN: { label: 'Open', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  IN_PROGRESS: { label: 'In Progress', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  RESOLVED: { label: 'Resolved', color: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0' },
  CLOSED: { label: 'Closed', color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1' },
};

const PRIORITY_BADGES = {
  low: { label: 'Low', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  medium: { label: 'Medium', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  high: { label: 'High', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' },
  urgent: { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
};

export default function SuperAdminTicketsPage() {
  const {
    platformTickets,
    platformPagination,
    isLoading,
    activeTicket,
    isLoadingTicket,
    error,
    fetchPlatformTickets,
    fetchPlatformTicketDetail,
    classifyTicket,
    clearActiveTicket,
  } = useTicketStore();

  const { departments, fetchDepartments } = useDepartmentStore();

  const [activeTab, setActiveTab] = useState('ALL'); // 'ALL' | 'NEEDS_REVIEW' | 'UNASSIGNED' | 'ASSIGNED'
  const [availableCategories, setAvailableCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  // Classification Form state inside Review Modal
  const [classifyCategoryId, setClassifyCategoryId] = useState('');
  const [classifySubCategoryId, setClassifySubCategoryId] = useState('');
  const [isClassifying, setIsClassifying] = useState(false);
  const [isEditingClassification, setIsEditingClassification] = useState(false);

  useEffect(() => {
    fetchDepartments({ includeInactive: false });
    ticketService.getPlatformCategories()
      .then((data) => setAvailableCategories(Array.isArray(data) ? data : []))
      .catch((err) => console.error('Failed to load categories for classification:', err));
  }, [fetchDepartments]);

  const fetchParams = useMemo(() => ({
    department_id: selectedDeptId === 'ALL' ? undefined : selectedDeptId,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    priority: priorityFilter === 'ALL' ? undefined : priorityFilter.toLowerCase(),
    tab: activeTab === 'ALL' ? undefined : activeTab.toLowerCase(),
    search: searchQuery || undefined,
  }), [selectedDeptId, statusFilter, priorityFilter, activeTab, searchQuery]);

  useEffect(() => {
    fetchPlatformTickets(fetchParams);
  }, [fetchPlatformTickets, fetchParams]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchPlatformTickets(fetchParams);
  };

  const handleRefresh = () => {
    fetchPlatformTickets(fetchParams);
  };

  const handleOpenReview = async (ticketId) => {
    setIsDetailModalOpen(true);
    setClassifyCategoryId('');
    setClassifySubCategoryId('');
    setIsEditingClassification(false);

    if (availableCategories.length === 0) {
      ticketService.getPlatformCategories()
        .then((data) => setAvailableCategories(Array.isArray(data) ? data : []))
        .catch((err) => console.error('Failed to load categories on modal open:', err));
    }

    await fetchPlatformTicketDetail(ticketId);
  };

  const handleCloseReview = () => {
    setIsDetailModalOpen(false);
    clearActiveTicket();
    setClassifyCategoryId('');
    setClassifySubCategoryId('');
    setIsEditingClassification(false);
  };

  // Sub-categories available for the selected category in the classification modal
  const selectedModalCategory = useMemo(() => {
    return availableCategories.find((c) => c.category_id === classifyCategoryId) || null;
  }, [availableCategories, classifyCategoryId]);

  const modalAvailableSubCategories = useMemo(() => {
    return selectedModalCategory?.sub_categories || [];
  }, [selectedModalCategory]);

  const selectedModalSubCategory = useMemo(() => {
    if (!classifySubCategoryId) return null;
    return modalAvailableSubCategories.find((s) => s.category_id === classifySubCategoryId) || null;
  }, [modalAvailableSubCategories, classifySubCategoryId]);

  const handleSaveClassification = async () => {
    if (!classifyCategoryId) {
      toast.error('Please select a category to classify this ticket.');
      return;
    }

    setIsClassifying(true);
    try {
      await classifyTicket(activeTicket.ticket_id, {
        category_id: classifyCategoryId,
        sub_category_id: classifySubCategoryId || null,
      });

      const wasAlreadyClassified = Boolean(activeTicket.category_id);
      toast.success(
        wasAlreadyClassified
          ? `Ticket ${activeTicket.ticket_number} reclassified successfully!`
          : `Ticket ${activeTicket.ticket_number} classified successfully!`
      );

      setIsEditingClassification(false);

      // Refresh platform tickets queue
      fetchPlatformTickets(fetchParams);

      // Refresh active ticket details in modal
      await fetchPlatformTicketDetail(activeTicket.ticket_id);
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to classify ticket.';
      toast.error(message);
    } finally {
      setIsClassifying(false);
    }
  };

  // Metrics
  const stats = useMemo(() => {
    const total = platformTickets.length;
    const needsReview = platformTickets.filter((t) => t.needs_triage).length;
    const open = platformTickets.filter((t) => t.status === 'OPEN').length;
    const urgentOrHigh = platformTickets.filter(
      (t) => (t.priority || '').toLowerCase() === 'urgent' || (t.priority || '').toLowerCase() === 'high'
    ).length;
    const uniqueTenants = new Set(platformTickets.map((t) => t.tenant_id)).size;
    return { total, needsReview, open, urgentOrHigh, uniqueTenants };
  }, [platformTickets]);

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
            Platform Support Tickets
          </h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
            Monitor, prioritize, and triage support requests submitted by all client organizations across departments.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: '10px',
            background: '#ffffff',
            color: '#334155',
            fontSize: '14px',
            fontWeight: '600',
            border: '1px solid #cbd5e1',
            cursor: 'pointer',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          <RefreshCw size={16} className={isLoading ? 'spin' : ''} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Total Platform Tickets */}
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

        {/* Needs Review */}
        <div
          id="metric-card-needs-review"
          onClick={() => setActiveTab('NEEDS_REVIEW')}
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: stats.needsReview > 0 ? '1px solid #fde68a' : '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            cursor: 'pointer',
            transition: 'transform 0.1s ease',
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
              color: '#b45309',
              flexShrink: 0,
            }}
          >
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#b45309', textTransform: 'uppercase' }}>
              Needs Review
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#b45309', lineHeight: 1.2 }}>
              {stats.needsReview}
            </div>
          </div>
        </div>

        {/* Urgent / High */}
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
              background: '#fef2f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#dc2626',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              Urgent / High
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#dc2626', lineHeight: 1.2 }}>
              {stats.urgentOrHigh}
            </div>
          </div>
        </div>

        {/* Active Clients */}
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
            <Building2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              Active Clients
            </div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#16a34a', lineHeight: 1.2 }}>
              {stats.uniqueTenants}
            </div>
          </div>
        </div>
      </div>

      {/* Queue Filter Tabs: All Tickets | Needs Review | Unassigned | Assigned */}
      <div
        id="queue-tabs-container"
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '14px',
          marginBottom: '20px',
          overflowX: 'auto',
        }}
      >
        <button
          type="button"
          id="tab-all-tickets"
          onClick={() => setActiveTab('ALL')}
          style={{
            padding: '8px 16px',
            borderRadius: '8px',
            border: activeTab === 'ALL' ? '1px solid #0f172a' : '1px solid #e2e8f0',
            background: activeTab === 'ALL' ? '#0f172a' : '#ffffff',
            color: activeTab === 'ALL' ? '#ffffff' : '#475569',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          All Tickets
        </button>

        <button
          type="button"
          id="tab-needs-review"
          onClick={() => setActiveTab('NEEDS_REVIEW')}
          style={{
            padding: '8px 16px',
            borderRadius: '8px',
            border: activeTab === 'NEEDS_REVIEW' ? '1px solid #b45309' : '1px solid #e2e8f0',
            background: activeTab === 'NEEDS_REVIEW' ? '#b45309' : '#ffffff',
            color: activeTab === 'NEEDS_REVIEW' ? '#ffffff' : '#92400e',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'all 0.15s ease',
          }}
        >
          <span>Needs Review</span>
          {stats.needsReview > 0 && (
            <span
              style={{
                background: activeTab === 'NEEDS_REVIEW' ? '#ffffff' : '#fef3c7',
                color: activeTab === 'NEEDS_REVIEW' ? '#b45309' : '#92400e',
                padding: '1px 7px',
                borderRadius: '999px',
                fontSize: '11px',
                fontWeight: '800',
              }}
            >
              {stats.needsReview}
            </span>
          )}
        </button>

        <button
          type="button"
          id="tab-unassigned"
          onClick={() => setActiveTab('UNASSIGNED')}
          style={{
            padding: '8px 16px',
            borderRadius: '8px',
            border: activeTab === 'UNASSIGNED' ? '1px solid #0f172a' : '1px solid #e2e8f0',
            background: activeTab === 'UNASSIGNED' ? '#0f172a' : '#ffffff',
            color: activeTab === 'UNASSIGNED' ? '#ffffff' : '#475569',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          Unassigned
        </button>

        <button
          type="button"
          id="tab-assigned"
          onClick={() => setActiveTab('ASSIGNED')}
          style={{
            padding: '8px 16px',
            borderRadius: '8px',
            border: activeTab === 'ASSIGNED' ? '1px solid #0f172a' : '1px solid #e2e8f0',
            background: activeTab === 'ASSIGNED' ? '#0f172a' : '#ffffff',
            color: activeTab === 'ASSIGNED' ? '#ffffff' : '#475569',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          Assigned
        </button>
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
            maxWidth: '380px',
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
              id="input-platform-search"
              placeholder="Search ticket #, subject, client, requester..."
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
          {/* Department Filter */}
          <select
            id="select-platform-dept-filter"
            value={selectedDeptId}
            onChange={(e) => setSelectedDeptId(e.target.value)}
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
            <option value="ALL">All Departments</option>
            {departments.map((dept) => (
              <option key={dept.department_id} value={dept.department_id}>
                {dept.department_name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            id="select-platform-status-filter"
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
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>

          {/* Priority Filter */}
          <select
            id="select-platform-priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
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
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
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

                      {/* Assigned To Placeholder (Phase 5 assignment) */}
                      <td style={{ padding: '14px 16px' }}>
                        <span
                          style={{
                            fontSize: '12px',
                            color: '#94a3b8',
                            fontStyle: 'italic',
                          }}
                        >
                          Unassigned
                        </span>
                      </td>

                      {/* Created */}
                      <td style={{ padding: '14px 16px', color: '#64748b', fontSize: '12px' }}>
                        {t.created_at ? new Date(t.created_at).toLocaleDateString() : '-'}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                        <button
                          type="button"
                          id={`btn-review-ticket-${t.ticket_id}`}
                          onClick={() => handleOpenReview(t.ticket_id)}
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Modal */}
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
          onClick={handleCloseReview}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '760px',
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
                      Needs Review
                    </span>
                  ) : (
                    <>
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
                          {activeTicket.status}
                        </span>
                      )}
                      {activeTicket?.priority && (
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
                      )}
                    </>
                  )}
                </div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: '#0f172a' }}>
                  {activeTicket?.subject || 'Review Ticket'}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleCloseReview}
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
                {/* Needs Review Banner & Classification Section */}
                {(activeTicket?.needs_triage || isEditingClassification) && (
                  <div>
                    {/* Banner: Only for unclassified tickets */}
                    {activeTicket?.needs_triage && (
                      <div
                        style={{
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          borderRadius: '10px',
                          padding: '14px 18px',
                          marginBottom: '20px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          color: '#92400e',
                          fontSize: '14px',
                        }}
                      >
                        <AlertTriangle size={20} color="#d97706" style={{ flexShrink: 0 }} />
                        <span>
                          This ticket was submitted under <strong>Other / Not Listed</strong>. Please review and classify the issue.
                        </span>
                      </div>
                    )}

                    {/* Classification / Reclassification Form Box */}
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '20px',
                        marginBottom: '20px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '14px' }}>
                        <div>
                          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>
                            {activeTicket?.needs_triage ? 'Classify Support Issue' : 'Reclassify Ticket & Department'}
                          </h3>
                          <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748b' }}>
                            {activeTicket?.needs_triage
                              ? 'Assign a Category to route this unclassified ticket to its designated department.'
                              : 'Select the updated Category. Assigned department and priority will be re-derived automatically.'}
                          </p>
                        </div>
                        {!activeTicket?.needs_triage && (
                          <button
                            type="button"
                            onClick={() => setIsEditingClassification(false)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              cursor: 'pointer',
                              color: '#64748b',
                              padding: '4px',
                            }}
                            title="Cancel reclassification"
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                          gap: '16px',
                          marginBottom: '16px',
                        }}
                      >
                        <div>
                          <label
                            htmlFor="select-classify-category"
                            style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}
                          >
                            Category <span style={{ color: '#ef4444' }}>*</span>
                          </label>
                          <select
                            id="select-classify-category"
                            value={classifyCategoryId}
                            onChange={(e) => {
                              setClassifyCategoryId(e.target.value);
                              setClassifySubCategoryId('');
                            }}
                            style={{
                              width: '100%',
                              padding: '10px 14px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              fontSize: '13px',
                              background: '#ffffff',
                              outline: 'none',
                            }}
                          >
                            <option value="">Select Category...</option>
                            {availableCategories.map((c) => (
                              <option key={c.category_id} value={c.category_id}>
                                {c.category_name} ({c.department_name || 'Dept'})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="select-classify-subcategory"
                            style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}
                          >
                            Sub-Category <span style={{ fontSize: '12px', fontWeight: '400', color: '#64748b' }}>(Optional)</span>
                          </label>
                          <select
                            id="select-classify-subcategory"
                            value={classifySubCategoryId}
                            onChange={(e) => setClassifySubCategoryId(e.target.value)}
                            disabled={!classifyCategoryId || modalAvailableSubCategories.length === 0}
                            style={{
                              width: '100%',
                              padding: '10px 14px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              fontSize: '13px',
                              background: !classifyCategoryId ? '#f1f5f9' : '#ffffff',
                              outline: 'none',
                              cursor: !classifyCategoryId ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <option value="">
                              {!classifyCategoryId
                                ? 'First select category'
                                : modalAvailableSubCategories.length === 0
                                ? 'No sub-categories available'
                                : 'Select Specific Sub-Category'}
                            </option>
                            {modalAvailableSubCategories.map((s) => (
                              <option key={s.category_id} value={s.category_id}>
                                {s.category_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Derivation summary preview */}
                      {selectedModalCategory && (
                        <div
                          style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            padding: '12px 16px',
                            marginBottom: '16px',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '24px',
                            fontSize: '13px',
                          }}
                        >
                          <div>
                            <span style={{ color: '#64748b' }}>Derived Department: </span>
                            <strong style={{ color: '#0f172a' }}>{selectedModalCategory.department_name}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b' }}>Derived Priority: </span>
                            <strong style={{ color: '#0f172a', textTransform: 'capitalize' }}>
                              {selectedModalSubCategory?.default_priority || selectedModalCategory.default_priority || 'medium'}
                            </strong>
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <button
                          type="button"
                          id="btn-save-classification"
                          onClick={handleSaveClassification}
                          disabled={!classifyCategoryId || isClassifying}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '10px 22px',
                            borderRadius: '8px',
                            background: 'var(--accent, #f26b38)',
                            color: '#ffffff',
                            border: 'none',
                            fontSize: '13px',
                            fontWeight: '700',
                            cursor: !classifyCategoryId || isClassifying ? 'not-allowed' : 'pointer',
                            opacity: !classifyCategoryId || isClassifying ? 0.6 : 1,
                            boxShadow: '0 2px 8px rgba(242, 107, 56, 0.25)',
                          }}
                        >
                          {isClassifying ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                          <span>{activeTicket?.needs_triage ? 'Save Classification' : 'Update Classification'}</span>
                        </button>

                        {!activeTicket?.needs_triage && (
                          <button
                            type="button"
                            onClick={() => setIsEditingClassification(false)}
                            style={{
                              padding: '10px 18px',
                              borderRadius: '8px',
                              background: '#f1f5f9',
                              color: '#475569',
                              border: '1px solid #cbd5e1',
                              fontSize: '13px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Client & Department routing grid */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '14px',
                    background: '#f8fafc',
                    borderRadius: '10px',
                    padding: '16px',
                    marginBottom: '20px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                      Client Organization
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.tenant_name || 'Organization'}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                      Requester
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.requester_name || 'User'}
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b' }}>
                      {activeTicket?.requester_email || '-'}
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                      Assigned Department
                    </span>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: activeTicket?.needs_triage ? '#b45309' : '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.needs_triage ? 'Pending Classification' : (activeTicket?.department_name || 'Unassigned')}
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
                      <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>
                        Classification
                      </span>
                      {!activeTicket?.needs_triage && (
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
                            fontWeight: '600',
                            color: isEditingClassification ? '#dc2626' : '#2563eb',
                            background: isEditingClassification ? '#fef2f2' : '#eff6ff',
                            border: `1px solid ${isEditingClassification ? '#fecaca' : '#bfdbfe'}`,
                            borderRadius: '6px',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <Edit3 size={11} />
                          <span>{isEditingClassification ? 'Close' : 'Reclassify'}</span>
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                      {activeTicket?.needs_triage ? (
                        <span style={{ color: '#d97706' }}>Other / Not Listed</span>
                      ) : (
                        <>
                          {activeTicket?.category_name || 'Uncategorized'}
                          {activeTicket?.sub_category_name && (
                            <span style={{ color: '#64748b', fontWeight: '500' }}>
                              {' '}↳ {activeTicket.sub_category_name}
                            </span>
                          )}
                        </>
                      )}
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

                {/* Attachments Section */}
                {activeTicket?.attachments && activeTicket.attachments.length > 0 && (
                  <div style={{ marginBottom: '24px' }}>
                    <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                      Attached Files ({activeTicket.attachments.length})
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {activeTicket.attachments.map((att) => (
                        <div
                          key={att.attachment_id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            padding: '8px 12px',
                          }}
                        >
                          <Paperclip size={16} color="#64748b" />
                          <span style={{ fontSize: '13px', fontWeight: '600', color: '#1e293b' }}>
                            {att.file_name}
                          </span>
                          <span style={{ fontSize: '12px', color: '#64748b' }}>
                            ({(att.file_size / 1024).toFixed(1)} KB)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Activity Timeline */}
                <div>
                  <h4 style={{ margin: '0 0 12px', fontSize: '13px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
                    Activity Timeline
                  </h4>
                  {activeTicket?.activities && activeTicket.activities.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {activeTicket.activities.map((act) => (
                        <div
                          key={act.activity_id}
                          style={{
                            display: 'flex',
                            gap: '12px',
                            alignItems: 'flex-start',
                            padding: '10px 14px',
                            borderRadius: '8px',
                            background: '#f8fafc',
                            border: '1px solid #f1f5f9',
                          }}
                        >
                          <div
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              background: '#eff6ff',
                              color: '#2563eb',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Clock size={15} />
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '13px', fontWeight: '700', color: '#1e293b' }}>
                              {act.activity_type.replace(/_/g, ' ')}
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748b' }}>
                              By {act.actor_name || 'System'} ({act.actor_type}) •{' '}
                              {act.created_at ? new Date(act.created_at).toLocaleString() : ''}
                            </div>
                            {act.activity_type === 'TICKET_RECLASSIFIED' && act.details && (
                              <div
                                style={{
                                  marginTop: '6px',
                                  fontSize: '12px',
                                  color: '#334155',
                                  background: '#ffffff',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid #e2e8f0',
                                  lineHeight: 1.5,
                                }}
                              >
                                <div>
                                  <span style={{ color: '#64748b' }}>From: </span>
                                  <strong style={{ color: '#b91c1c' }}>
                                    {act.details.previous_category_name || 'Unclassified'}
                                  </strong>{' '}
                                  ({act.details.previous_department_name || 'None'})
                                </div>
                                <div style={{ marginTop: '2px' }}>
                                  <span style={{ color: '#64748b' }}>To: </span>
                                  <strong style={{ color: '#15803d' }}>
                                    {act.details.category_name}
                                  </strong>{' '}
                                  ({act.details.department_name})
                                </div>
                              </div>
                            )}
                            {act.activity_type === 'TICKET_CLASSIFIED' && act.details && (
                              <div
                                style={{
                                  marginTop: '6px',
                                  fontSize: '12px',
                                  color: '#334155',
                                  background: '#ffffff',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid #e2e8f0',
                                }}
                              >
                                <span style={{ color: '#64748b' }}>Classified as: </span>
                                <strong style={{ color: '#15803d' }}>{act.details.category_name}</strong>{' '}
                                ({act.details.department_name})
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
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
    </div>
  );
}
