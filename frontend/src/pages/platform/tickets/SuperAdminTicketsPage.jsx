/**
 * frontend/src/pages/platform/tickets/SuperAdminTicketsPage.jsx
 *
 * Super Admin Management: Platform-wide Support Tickets.
 * Displays all tickets submitted across client organizations with rich filtering,
 * department & priority derivations, and full review modal.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useTicketStore } from '../../../features/tickets/store/useTicketStore';
import { useDepartmentStore } from '../../../features/departments/store/useDepartmentStore';
import { ticketService } from '../../../features/tickets/services/ticketService';
import { useAuth } from '../../../hooks/useAuth';
import { useSupportChatStore } from '../../../features/chat/store/useSupportChatStore';
import TicketMetricsAndFilters from './components/TicketMetricsAndFilters';
import TicketTable from './components/TicketTable';
import TicketDetailsModal from './components/TicketDetailsModal';
import TicketAssignModal from './components/TicketAssignModal';
import LiveDutyRosterDrawer from './components/LiveDutyRosterDrawer';

export default function SuperAdminTicketsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  // Supervisory ticket authority comes from the role's is_supervisory flag (Role Hierarchy).
  const isManager = user?.is_supervisory === true;
  const canManageTicket = isSuperAdmin || isManager;
  const currentUserId = user?.platform_user_id || user?.id;

  const {
    platformTickets,
    platformPagination,
    platformStats,
    isLoading,
    activeTicket,
    isLoadingTicket,
    error,
    fetchPlatformTickets,
    fetchPlatformTicketDetail,
    classifyTicket,
    clearActiveTicket,
    assignableMembers,
    isLoadingMembers,
    fetchAssignableMembers,
    assignTicket,
    autoAssignTicket,
    updatePlatformTicketStatus,
    postPlatformMessage,
    isSubmitting,
  } = useTicketStore();

  const { departments, fetchDepartments } = useDepartmentStore();

  // Role-appropriate default tab: 'ALL' for Super Admin, 'MY_TICKETS' for department agents
  const [activeTab, setActiveTab] = useState(() => (isSuperAdmin ? 'ALL' : 'MY_TICKETS'));

  useEffect(() => {
    if (isSuperAdmin && activeTab === 'MY_TICKETS') {
      setActiveTab('ALL');
    } else if (!isSuperAdmin && ((activeTab === 'NEEDS_REVIEW' && !isManager) || activeTab === 'ASSIGNED')) {
      setActiveTab('MY_TICKETS');
    }
  }, [isSuperAdmin, isManager, activeTab]);
  const [availableCategories, setAvailableCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDutyRosterOpen, setIsDutyRosterOpen] = useState(false);

  // Reset pagination to page 1 when search or any filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedDeptId, statusFilter, priorityFilter, activeTab, searchQuery]);

  // Classification Form state inside Review Modal
  const [classifyCategoryId, setClassifyCategoryId] = useState('');
  const [classifySubCategoryId, setClassifySubCategoryId] = useState('');
  const [isClassifying, setIsClassifying] = useState(false);
  const [isEditingClassification, setIsEditingClassification] = useState(false);

  // Manual & Auto Assignment State
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedAssigneeId, setSelectedAssigneeId] = useState('');
  const [overrideCapacity, setOverrideCapacity] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [isAutoAssigning, setIsAutoAssigning] = useState(false);

  const [searchParams] = useSearchParams();
  const openTicketId = searchParams.get('openTicketId');

  const { setInitialUnreadCounts, initChatSocket } = useSupportChatStore();

  useEffect(() => {
    initChatSocket(false);
  }, [initChatSocket]);

  useEffect(() => {
    fetchDepartments({ includeInactive: false });
    ticketService.getPlatformCategories()
      .then((data) => setAvailableCategories(Array.isArray(data) ? data : []))
      .catch((err) => console.error('Failed to load categories for classification:', err));
  }, [fetchDepartments]);

  // Synchronize unread message counts for all loaded platform tickets
  useEffect(() => {
    if (platformTickets && platformTickets.length > 0) {
      const counts = {};
      platformTickets.forEach((t) => {
        if (t.unread_count) {
          counts[t.ticket_id] = t.unread_count;
        }
      });
      setInitialUnreadCounts(counts);
    }
  }, [platformTickets, setInitialUnreadCounts]);

  const handleOpenReview = useCallback(async (ticketId) => {
    setIsDetailModalOpen(true);
    setClassifyCategoryId('');
    setClassifySubCategoryId('');
    setIsEditingClassification(false);

    if (availableCategories.length === 0) {
      ticketService.getPlatformCategories()
        .then((data) => setAvailableCategories(Array.isArray(data) ? data : []))
        .catch((err) => console.error('Failed to load categories on modal open:', err));
    }

    try {
      await fetchPlatformTicketDetail(ticketId);
    } catch (err) {
      console.error('Failed to load ticket details:', err);
      toast.error('Failed to load ticket details.');
    }
  }, [availableCategories.length, fetchPlatformTicketDetail]);

  // Open ticket directly when navigated from notification
  useEffect(() => {
    if (openTicketId) {
      handleOpenReview(openTicketId);
    }
  }, [openTicketId, handleOpenReview]);

  const fetchParams = useMemo(() => ({
    department_id: selectedDeptId === 'ALL' ? undefined : selectedDeptId,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    priority: priorityFilter === 'ALL' ? undefined : priorityFilter.toLowerCase(),
    tab: activeTab === 'ALL' || activeTab === 'MY_TICKETS' ? undefined : activeTab.toLowerCase(),
    assigned_to: activeTab === 'MY_TICKETS' ? currentUserId : undefined,
    search: searchQuery || undefined,
    page: currentPage,
    limit: pageSize,
  }), [selectedDeptId, statusFilter, priorityFilter, activeTab, searchQuery, currentUserId, currentPage, pageSize]);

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

  // Extract latest assignment and skipped auto-assignment activities for context
  const latestAssignmentActivity = useMemo(() => {
    if (!activeTicket?.activities) return null;
    return (
      [...activeTicket.activities]
        .reverse()
        .find((a) => a.activity_type === 'TICKET_ASSIGNED' || a.activity_type === 'TICKET_REASSIGNED') || null
    );
  }, [activeTicket?.activities]);

  const latestSkippedActivity = useMemo(() => {
    if (!activeTicket?.activities) return null;
    return (
      [...activeTicket.activities]
        .reverse()
        .find((a) => a.activity_type === 'TICKET_ASSIGNMENT_SKIPPED' || a.activity_type === 'TICKET_ASSIGNED_SKIPPED') || null
    );
  }, [activeTicket?.activities]);

  const handleSaveClassification = async () => {
    if (activeTicket?.status === 'CLOSED') {
      toast.error('Closed tickets cannot be reclassified.');
      return;
    }
    if (!canManageTicket) {
      toast.error('Only Managers and Super Admins can reclassify tickets.');
      return;
    }
    if (!classifyCategoryId) {
      toast.error('Please select a category to classify this ticket.');
      return;
    }

    const wasAlreadyClassified = Boolean(activeTicket.category_id);
    const isSameClassification =
      activeTicket.category_id === classifyCategoryId &&
      (activeTicket.sub_category_id || null) === (classifySubCategoryId || null);

    if (wasAlreadyClassified && isSameClassification) {
      toast.info('Classification unchanged.');
      setIsEditingClassification(false);
      return;
    }

    setIsClassifying(true);
    try {
      await classifyTicket(activeTicket.ticket_id, {
        category_id: classifyCategoryId,
        sub_category_id: classifySubCategoryId || null,
      });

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

  const handleOpenAssignModal = async () => {
    if (activeTicket?.status === 'CLOSED') {
      toast.error('Closed tickets cannot be reassigned.');
      return;
    }
    if (!canManageTicket) {
      toast.error('Only Managers and Super Admins can assign or reassign tickets.');
      return;
    }
    if (!activeTicket?.department_id) {
      toast.error('Ticket must be classified into a department before it can be assigned.');
      return;
    }
    setSelectedAssigneeId(activeTicket?.assigned_to || '');
    setOverrideCapacity(false);
    setOverrideReason('');
    setIsAssignModalOpen(true);
    try {
      await fetchAssignableMembers(activeTicket.ticket_id);
    } catch (err) {
      console.error('Failed to load assignable department members:', err);
      toast.error(
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to load department members for assignment.'
      );
    }
  };

  const handleCloseAssignModal = () => {
    setIsAssignModalOpen(false);
    setSelectedAssigneeId('');
    setOverrideCapacity(false);
    setOverrideReason('');
  };

  const handleConfirmAssignment = async () => {
    if (!selectedAssigneeId) {
      toast.error('Please select an agent to assign this ticket.');
      return;
    }

    const selectedMember = assignableMembers.find((m) => m.platform_user_id === selectedAssigneeId);
    if (!selectedMember) {
      toast.error('Selected agent not found in department roster.');
      return;
    }

    setIsAssigning(true);
    try {
      await assignTicket(activeTicket.ticket_id, {
        platform_user_id: selectedAssigneeId,
        override_capacity: overrideCapacity,
        override_shift: overrideCapacity,
        override_reason: overrideReason.trim() || undefined,
      });

      const isReassignment = Boolean(activeTicket?.assigned_to);
      toast.success(
        isReassignment
          ? `Ticket ${activeTicket.ticket_number} reassigned to ${selectedMember.name} successfully!`
          : `Ticket ${activeTicket.ticket_number} assigned to ${selectedMember.name} successfully!`
      );

      setIsAssignModalOpen(false);
      fetchPlatformTickets(fetchParams);
      await fetchPlatformTicketDetail(activeTicket.ticket_id);
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to assign ticket.';
      toast.error(message);
    } finally {
      setIsAssigning(false);
    }
  };

  const handleRetryAutoAssign = async () => {
    if (!activeTicket?.department_id || activeTicket?.needs_triage) {
      toast.error('Ticket must be classified before auto-assignment can run.');
      return;
    }

    setIsAutoAssigning(true);
    try {
      const response = await autoAssignTicket(activeTicket.ticket_id);
      if (response?.assignment?.success) {
        toast.success(`Ticket auto-assigned to ${response.assignment.assigned_to_name || 'department agent'}!`);
      } else {
        const reason = response?.assignment?.reason;
        const REASON_MESSAGES = {
          ALL_AGENTS_AT_MAX_WORKLOAD: 'All department agents are currently at maximum ticket capacity.',
          NO_ON_DUTY_MEMBER: 'No department agents are currently on duty for this shift.',
          NO_ELIGIBLE_MEMBER: 'No active eligible agents found in this department.',
          NO_AVAILABLE_MEMBER: 'No available department members with free capacity.',
          DEPARTMENT_NOT_FOUND: 'Department could not be found.',
          TICKET_CLOSED: 'Ticket is already closed.',
        };
        const friendlyMessage =
          REASON_MESSAGES[reason] ||
          (reason ? reason.replace(/_/g, ' ').toLowerCase() : 'No eligible agent available for assignment.');
        toast.warning(friendlyMessage);
      }
      fetchPlatformTickets(fetchParams);
      await fetchPlatformTicketDetail(activeTicket.ticket_id);
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Auto-assignment failed.';
      toast.error(message);
    } finally {
      setIsAutoAssigning(false);
    }
  };

  const handleUpdateStatus = async (newStatus, payload = {}) => {
    if (!activeTicket) return;
    try {
      await updatePlatformTicketStatus(activeTicket.ticket_id, {
        status: newStatus,
        ...payload,
      });
      const label = newStatus === 'PENDING_CLIENT' ? 'Waiting for Client' : newStatus.replace(/_/g, ' ');
      toast.success(`Ticket status updated to ${label}.`);
      fetchPlatformTickets(fetchParams);
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to update ticket status.';
      toast.error(message);
      throw err;
    }
  };

  const handleSendMessage = async (payload) => {
    if (!activeTicket) return;
    try {
      await postPlatformMessage(activeTicket.ticket_id, payload);
      toast.success(payload.is_internal ? 'Internal note added.' : 'Reply sent to customer.');
      fetchPlatformTickets(fetchParams);
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to send message.';
      toast.error(message);
      throw err;
    }
  };

  // Persistent queue counts across tab switching so badges don't zero out
  const [queueStats, setQueueStats] = useState(null);

  useEffect(() => {
    if (selectedDeptId === 'ALL' && statusFilter === 'ALL' && priorityFilter === 'ALL' && !searchQuery) {
      const isActive = (t) => t.status !== 'RESOLVED' && t.status !== 'CLOSED';
      const total = platformTickets.length;
      const activeTotal = platformTickets.filter(isActive).length;
      const needsReview = platformTickets.filter((t) => t.needs_triage).length;
      const unassigned = platformTickets.filter((t) => !t.assigned_to && !t.needs_triage && isActive(t)).length;
      const assigned = platformTickets.filter((t) => Boolean(t.assigned_to)).length;
      const activeAssigned = platformTickets.filter((t) => Boolean(t.assigned_to) && isActive(t)).length;
      const assignedToMe = platformTickets.filter(
        (t) => t.assigned_to === currentUserId
      ).length;
      const activeAssignedToMe = platformTickets.filter(
        (t) => t.assigned_to === currentUserId && isActive(t)
      ).length;
      const open = platformTickets.filter((t) => t.status === 'OPEN').length;
      const urgentOrHigh = platformTickets.filter(
        (t) => (t.priority || '').toLowerCase() === 'urgent' || (t.priority || '').toLowerCase() === 'high'
      ).length;
      const activeUrgentOrHigh = platformTickets.filter(
        (t) => ((t.priority || '').toLowerCase() === 'urgent' || (t.priority || '').toLowerCase() === 'high') && isActive(t)
      ).length;
      const concernQueue = platformTickets.filter(
        (t) => (t.escalation_level >= 2 || Boolean(t.escalation_reason)) && isActive(t)
      ).length;
      const managerEscalated = platformTickets.filter(
        (t) => t.escalation_level === 1 && isActive(t)
      ).length;
      const uniqueTenants = new Set(platformTickets.map((t) => t.tenant_id)).size;
      setQueueStats({
        total,
        activeTotal,
        needsReview,
        unassigned,
        assigned,
        activeAssigned,
        assignedToMe,
        activeAssignedToMe,
        open,
        urgentOrHigh,
        activeUrgentOrHigh,
        concernQueue,
        managerEscalated,
        uniqueTenants,
      });
    }
  }, [platformTickets, activeTab, selectedDeptId, statusFilter, priorityFilter, searchQuery, currentUserId]);

  // Metrics
  const stats = useMemo(() => {
    const isActive = (t) => t.status !== 'RESOLVED' && t.status !== 'CLOSED';
    const liveTotal = platformTickets.length;
    const liveActiveTotal = platformTickets.filter(isActive).length;
    const liveNeedsReview = platformTickets.filter((t) => t.needs_triage).length;
    const liveUnassigned = platformTickets.filter((t) => !t.assigned_to && !t.needs_triage && isActive(t)).length;
    const liveAssigned = platformTickets.filter((t) => Boolean(t.assigned_to)).length;
    const liveActiveAssigned = platformTickets.filter((t) => Boolean(t.assigned_to) && isActive(t)).length;
    const liveAssignedToMe = platformTickets.filter(
      (t) => t.assigned_to === currentUserId
    ).length;
    const liveActiveAssignedToMe = platformTickets.filter(
      (t) => t.assigned_to === currentUserId && isActive(t)
    ).length;
    const liveOpen = platformTickets.filter((t) => t.status === 'OPEN').length;
    const liveUrgentOrHigh = platformTickets.filter(
      (t) => (t.priority || '').toLowerCase() === 'urgent' || (t.priority || '').toLowerCase() === 'high'
    ).length;
    const liveActiveUrgentOrHigh = platformTickets.filter(
      (t) => ((t.priority || '').toLowerCase() === 'urgent' || (t.priority || '').toLowerCase() === 'high') && isActive(t)
    ).length;
    const liveConcernQueue = platformTickets.filter(
      (t) => (t.escalation_level >= 2 || Boolean(t.escalation_reason)) && isActive(t)
    ).length;
    const liveManagerEscalated = platformTickets.filter(
      (t) => t.escalation_level === 1 && isActive(t)
    ).length;
    const liveUniqueTenants = new Set(platformTickets.map((t) => t.tenant_id)).size;

    if (platformStats) {
      return {
        total: platformStats.total ?? 0,
        activeTotal: platformStats.active_total ?? 0,
        needsReview: platformStats.needs_review ?? 0,
        unassigned: platformStats.unassigned ?? 0,
        assigned: platformStats.assigned ?? 0,
        activeAssigned: platformStats.assigned ?? 0,
        assignedToMe: liveAssignedToMe,
        activeAssignedToMe: liveActiveAssignedToMe,
        open: platformStats.open ?? 0,
        urgentOrHigh: platformStats.urgent_or_high ?? 0,
        activeUrgentOrHigh: platformStats.urgent_or_high ?? 0,
        concernQueue: platformStats.concern_queue ?? 0,
        managerEscalated: platformStats.manager_escalated ?? 0,
        uniqueTenants: liveUniqueTenants,
      };
    }

    if (!queueStats) {
      return {
        total: liveTotal,
        activeTotal: liveActiveTotal,
        needsReview: liveNeedsReview,
        unassigned: liveUnassigned,
        assigned: liveAssigned,
        activeAssigned: liveActiveAssigned,
        assignedToMe: liveAssignedToMe,
        activeAssignedToMe: liveActiveAssignedToMe,
        open: liveOpen,
        urgentOrHigh: liveUrgentOrHigh,
        activeUrgentOrHigh: liveActiveUrgentOrHigh,
        concernQueue: liveConcernQueue,
        managerEscalated: liveManagerEscalated,
        uniqueTenants: liveUniqueTenants,
      };
    }

    return {
      total: queueStats.total,
      activeTotal: queueStats.activeTotal,
      needsReview: queueStats.needsReview,
      unassigned: queueStats.unassigned,
      assigned: queueStats.assigned,
      activeAssigned: queueStats.activeAssigned,
      assignedToMe: queueStats.assignedToMe,
      activeAssignedToMe: queueStats.activeAssignedToMe,
      open: queueStats.open,
      urgentOrHigh: queueStats.urgentOrHigh,
      activeUrgentOrHigh: queueStats.activeUrgentOrHigh,
      concernQueue: queueStats.concernQueue ?? liveConcernQueue,
      managerEscalated: queueStats.managerEscalated ?? liveManagerEscalated,
      uniqueTenants: queueStats.uniqueTenants,
    };
  }, [queueStats, platformTickets, currentUserId]);

  return (
    <div style={{ width: '100%', margin: '0', padding: '0 0 60px' }}>
      {/* Header Banner, KPI Metric Cards, Tabs, and Filter Controls */}
      <TicketMetricsAndFilters
        stats={stats}
        isLoading={isLoading}
        onRefresh={handleRefresh}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        departments={departments}
        selectedDeptId={selectedDeptId}
        setSelectedDeptId={setSelectedDeptId}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        priorityFilter={priorityFilter}
        setPriorityFilter={setPriorityFilter}
        isSuperAdmin={isSuperAdmin}
        canTriage={isManager}
        onOpenDutyRoster={() => setIsDutyRosterOpen(true)}
      />

      {/* Tickets Table */}
      <TicketTable
        isLoading={isLoading}
        platformTickets={platformTickets}
        onOpenReview={handleOpenReview}
        pagination={platformPagination}
        onPageChange={setCurrentPage}
        onLimitChange={(newLimit) => {
          setPageSize(newLimit);
          setCurrentPage(1);
        }}
      />

      {/* Review Modal */}
      <TicketDetailsModal
        isOpen={isDetailModalOpen}
        onClose={handleCloseReview}
        activeTicket={activeTicket}
        isLoadingTicket={isLoadingTicket}
        isSuperAdmin={isSuperAdmin}
        canManageTickets={canManageTicket}
        isTicketClosed={activeTicket?.status === 'CLOSED'}
        showAdminActions={canManageTicket && activeTicket?.status !== 'CLOSED'}
        onUpdateStatus={handleUpdateStatus}
        onSendMessage={handleSendMessage}
        isUpdatingStatus={isSubmitting}
        isSendingMessage={isSubmitting}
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
        onSaveClassification={handleSaveClassification}
        isAutoAssigning={isAutoAssigning}
        onRetryAutoAssign={handleRetryAutoAssign}
        onOpenAssignModal={handleOpenAssignModal}
        latestAssignmentActivity={latestAssignmentActivity}
        latestSkippedActivity={latestSkippedActivity}
      />

      {/* Assign / Reassign Agent Modal */}
      <TicketAssignModal
        isOpen={isAssignModalOpen}
        onClose={handleCloseAssignModal}
        activeTicket={activeTicket}
        isLoadingMembers={isLoadingMembers}
        assignableMembers={assignableMembers}
        selectedAssigneeId={selectedAssigneeId}
        setSelectedAssigneeId={setSelectedAssigneeId}
        overrideCapacity={overrideCapacity}
        setOverrideCapacity={setOverrideCapacity}
        overrideReason={overrideReason}
        setOverrideReason={setOverrideReason}
        isAssigning={isAssigning}
        onConfirmAssignment={handleConfirmAssignment}
      />

      {/* Live Agent Duty & Shift Status Drawer */}
      <LiveDutyRosterDrawer
        isOpen={isDutyRosterOpen}
        onClose={() => setIsDutyRosterOpen(false)}
        departments={departments}
      />
    </div>
  );
}
