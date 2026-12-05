/**
 * frontend/src/pages/platform/tickets/components/TicketMetricsAndFilters.jsx
 *
 * Support desk header (title + live queue figures), queue tabs and the
 * "Active filters" bar for the Platform Support Tickets inbox.
 */

import React from 'react';
import { LifeBuoy, RefreshCw, Clock, Search, X, SlidersHorizontal, Siren, TriangleAlert } from 'lucide-react';
import PageHeader from '../../../../components/ui/PageHeader';
import SegmentedTabs from '../../../../components/ui/SegmentedTabs';

const countOrNull = (value) => (value > 0 ? value : null);

function HeaderStat({ label, value, sub, tone, onClick, id }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      id={id}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`tk-stat ${tone ? `tk-stat--${tone}` : ''} ${onClick ? 'tk-stat--link' : ''}`}
    >
      <span>{label}</span>
      <b>{value ?? 0}</b>
      {sub && <small>{sub}</small>}
    </Tag>
  );
}

export default function TicketMetricsAndFilters({
  stats,
  isLoading,
  onRefresh,
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  onSearchSubmit,
  departments = [],
  selectedDeptId,
  setSelectedDeptId,
  statusFilter,
  setStatusFilter,
  priorityFilter,
  setPriorityFilter,
  isSuperAdmin = true,
  canTriage = false, // managers classify Needs Review tickets into their own departments
  onOpenDutyRoster,
}) {
  const activeUrgent = stats.activeUrgentOrHigh ?? 0;
  const urgentSub = stats.urgentOrHigh > 0 && activeUrgent === 0
    ? 'All resolved'
    : stats.urgentOrHigh > 0 ? `${stats.urgentOrHigh} total logged` : null;

  const tabs = isSuperAdmin
    ? [
      { value: 'ALL', id: 'tab-all-tickets', label: 'All tickets' },
      { value: 'NEEDS_REVIEW', id: 'tab-needs-review', label: 'Needs review', count: countOrNull(stats.needsReview), tone: 'warn' },
      { value: 'UNASSIGNED', id: 'tab-unassigned', label: 'Unassigned', count: countOrNull(stats.unassigned) },
      { value: 'ASSIGNED', id: 'tab-assigned', label: 'Assigned', count: countOrNull(stats.activeAssigned ?? stats.assigned) },
      { value: 'CONCERN_QUEUE', id: 'tab-concern-queue', label: 'Concern queue', icon: Siren, count: countOrNull(stats.concernQueue || 0), tone: 'bad' },
    ]
    : [
      { value: 'MY_TICKETS', id: 'tab-my-tickets', label: 'Assigned to me', count: countOrNull(stats.activeAssignedToMe || 0) },
      { value: 'ALL', id: 'tab-all-tickets', label: 'Department queue', count: countOrNull(stats.activeTotal ?? stats.total) },
      { value: 'UNASSIGNED', id: 'tab-unassigned', label: 'Unassigned', count: countOrNull(stats.unassigned) },
      ...(canTriage
        ? [{ value: 'NEEDS_REVIEW', id: 'tab-needs-review-manager', label: 'Needs review', count: countOrNull(stats.needsReview), tone: 'warn' }]
        : []),
      ...((stats.managerEscalated || 0) > 0
        ? [{ value: 'MANAGER_ESCALATED', id: 'tab-manager-escalated', label: 'Escalated', icon: TriangleAlert, count: stats.managerEscalated, tone: 'bad' }]
        : []),
    ];

  const activeFilters = [selectedDeptId !== 'ALL', statusFilter !== 'ALL', priorityFilter !== 'ALL', Boolean(searchQuery)].filter(Boolean).length;

  const clearFilters = () => {
    setSelectedDeptId('ALL');
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setSearchQuery('');
  };

  return (
    <>
      <PageHeader
        variant="split"
        icon={LifeBuoy}
        crumbs={['Support', 'Tickets']}
        title="Support desk"
        subtitle={isSuperAdmin
          ? 'Monitor, prioritize and triage requests from every client organization.'
          : 'Resolve and collaborate on tickets assigned to you and your department queue.'}
        context={(
          <div className="tk-stats">
            <HeaderStat
              label={isSuperAdmin ? 'Active tickets' : 'Department active'}
              value={stats.activeTotal ?? stats.total}
              sub={stats.total > 0 ? `${stats.total} in history` : null}
            />
            {isSuperAdmin ? (
              <HeaderStat
                id="metric-card-needs-review"
                label="Needs review"
                value={stats.needsReview}
                tone={stats.needsReview > 0 ? 'warn' : undefined}
                onClick={() => setActiveTab('NEEDS_REVIEW')}
              />
            ) : (
              <HeaderStat
                id="metric-card-assigned-to-me"
                label="Assigned to me"
                value={stats.activeAssignedToMe ?? 0}
                sub={stats.assignedToMe > 0 ? `${stats.assignedToMe} in history` : null}
                tone={(stats.activeAssignedToMe || 0) > 0 ? 'accent' : undefined}
                onClick={() => setActiveTab('MY_TICKETS')}
              />
            )}
            <HeaderStat label="Urgent / high" value={activeUrgent} sub={urgentSub} tone={activeUrgent > 0 ? 'bad' : undefined} />
            <HeaderStat label="Clients" value={stats.uniqueTenants} tone="ok" />
          </div>
        )}
      />

      <div className="tk-toolbar">
        <div className="tk-toolbar-row">
          <div id="queue-tabs-container" className="tk-tabs">
            <SegmentedTabs label="Ticket queues" options={tabs} value={activeTab} onChange={setActiveTab} />
          </div>
          <div className="tk-toolbar-actions">
            {onOpenDutyRoster && (
              <button
                id="btn-live-duty-roster"
                type="button"
                className="ui-btn ui-btn--secondary"
                onClick={onOpenDutyRoster}
                title="View live shifts, working hours, and duty roster of all agents"
              >
                <Clock size={16} />
                Live duty
              </button>
            )}
            <button
              type="button"
              className="ui-btn ui-btn--invert ui-btn--icon"
              onClick={onRefresh}
              title="Refresh queue"
              aria-label="Refresh queue"
            >
              <RefreshCw size={16} className={isLoading ? 'spin' : ''} />
            </button>
          </div>
        </div>

        <div className="ui-filterbar tk-filters">
          <span className="ui-filterbar-label">
            <SlidersHorizontal size={15} />
            Filters
            {activeFilters > 0 && <span className="ui-filterbar-count">{activeFilters}</span>}
          </span>

          <form onSubmit={onSearchSubmit} className="ui-search tk-search" role="search">
            <Search size={16} />
            <input
              type="text"
              id="input-platform-search"
              placeholder="Ticket #, subject, client, requester…"
              aria-label="Search tickets"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </form>

          <select
            id="select-platform-dept-filter"
            className="ui-select"
            aria-label="Department"
            value={selectedDeptId}
            onChange={(e) => setSelectedDeptId(e.target.value)}
          >
            <option value="ALL">All departments</option>
            {departments.map((dept) => (
              <option key={dept.department_id} value={dept.department_id}>
                {dept.department_name}
              </option>
            ))}
          </select>

          <select
            id="select-platform-status-filter"
            className="ui-select"
            aria-label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="PENDING_CLIENT">Waiting for Client</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>

          <select
            id="select-platform-priority-filter"
            className="ui-select"
            aria-label="Priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="ALL">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          {activeFilters > 0 && (
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={clearFilters}>
              <X size={14} />
              Clear
            </button>
          )}
        </div>
      </div>
    </>
  );
}
