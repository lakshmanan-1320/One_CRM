/**
 * frontend/src/pages/platform/tickets/components/TicketMetricsAndFilters.jsx
 *
 * Header banner, KPI metric cards, Queue filter tabs, and Search & Filter controls
 * for the Platform Support Tickets queue.
 */

import React from 'react';
import {
  LifeBuoy,
  RefreshCw,
  Clock,
  AlertTriangle,
  Building2,
  Search,
  UserCheck,
} from 'lucide-react';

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
  return (
    <>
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
            {isSuperAdmin
              ? 'Monitor, prioritize, and triage support requests submitted by all client organizations across departments.'
              : 'View, resolve, and collaborate on client support tickets assigned to you and your department queue.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {onOpenDutyRoster && (
            <button
              id="btn-live-duty-roster"
              type="button"
              onClick={onOpenDutyRoster}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                borderRadius: '10px',
                background: '#eff6ff',
                color: '#1d4ed8',
                fontSize: '14px',
                fontWeight: '600',
                border: '1px solid #bfdbfe',
                cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(37,99,235,0.08)',
                transition: 'all 0.15s ease',
              }}
              title="View live shifts, working hours, and duty roster of all agents"
            >
              <Clock size={16} color="#2563eb" />
              <span>Live Duty Status</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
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
        {/* Total Platform / Department Tickets */}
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
              {isSuperAdmin ? 'Total Tickets' : 'Department Tickets'}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
              <div style={{ fontSize: '24px', fontWeight: '800', color: '#0f172a', lineHeight: 1.2 }}>
                {stats.activeTotal ?? stats.total}
              </div>
              <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '500' }}>
                active
              </div>
            </div>
            {stats.total > 0 && (
              <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px', fontWeight: '500' }}>
                {stats.total} total in history
              </div>
            )}
          </div>
        </div>

        {/* Needs Review for Super Admin | Assigned to Me for Department User */}
        {isSuperAdmin ? (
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
        ) : (
          <div
            id="metric-card-assigned-to-me"
            onClick={() => setActiveTab('MY_TICKETS')}
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              padding: '18px 20px',
              border: (stats.activeAssignedToMe || 0) > 0 ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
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
                background: (stats.activeAssignedToMe || 0) > 0 ? '#eff6ff' : '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: (stats.activeAssignedToMe || 0) > 0 ? '#2563eb' : '#64748b',
                flexShrink: 0,
              }}
            >
              <UserCheck size={22} />
            </div>
            <div>
              <div style={{ fontSize: '12px', fontWeight: '600', color: (stats.activeAssignedToMe || 0) > 0 ? '#2563eb' : '#64748b', textTransform: 'uppercase' }}>
                Assigned to Me
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                <div style={{ fontSize: '24px', fontWeight: '800', color: (stats.activeAssignedToMe || 0) > 0 ? '#2563eb' : '#0f172a', lineHeight: 1.2 }}>
                  {stats.activeAssignedToMe ?? 0}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '500' }}>
                  active
                </div>
              </div>
              {stats.assignedToMe > 0 && (
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px', fontWeight: '500' }}>
                  {stats.assignedToMe} total in history
                </div>
              )}
            </div>
          </div>
        )}

        {/* Urgent / High */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px 20px',
            border: (stats.activeUrgentOrHigh || 0) > 0 ? '1px solid #fecaca' : '1px solid #e2e8f0',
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
              background: (stats.activeUrgentOrHigh || 0) > 0 ? '#fef2f2' : '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: (stats.activeUrgentOrHigh || 0) > 0 ? '#dc2626' : '#64748b',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>
              Urgent / High
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
              <div style={{ fontSize: '24px', fontWeight: '800', color: (stats.activeUrgentOrHigh || 0) > 0 ? '#dc2626' : '#0f172a', lineHeight: 1.2 }}>
                {stats.activeUrgentOrHigh ?? 0}
              </div>
              <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '500' }}>
                active
              </div>
            </div>
            {stats.urgentOrHigh > 0 && (stats.activeUrgentOrHigh || 0) === 0 ? (
              <div style={{ fontSize: '11px', color: '#16a34a', marginTop: '2px', fontWeight: '600' }}>
                All resolved
              </div>
            ) : stats.urgentOrHigh > 0 ? (
              <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px', fontWeight: '500' }}>
                {stats.urgentOrHigh} total logged
              </div>
            ) : null}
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

      {/* Queue Filter Tabs */}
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
        {isSuperAdmin ? (
          <>
            {/* Super Admin Tab 1: All Tickets */}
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

            {/* Super Admin Tab 2: Needs Review (Classification triage queue) */}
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

            {/* Super Admin Tab 3: Unassigned (Classified tickets waiting for agent assignment) */}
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
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>Unassigned</span>
              {stats.unassigned > 0 && (
                <span
                  style={{
                    background: activeTab === 'UNASSIGNED' ? '#ffffff' : '#f1f5f9',
                    color: activeTab === 'UNASSIGNED' ? '#0f172a' : '#475569',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.unassigned}
                </span>
              )}
            </button>

            {/* Super Admin Tab 4: Assigned (Tickets currently with an assigned agent) */}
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
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>Assigned</span>
              {(stats.activeAssigned ?? stats.assigned) > 0 && (
                <span
                  style={{
                    background: activeTab === 'ASSIGNED' ? '#ffffff' : '#f1f5f9',
                    color: activeTab === 'ASSIGNED' ? '#0f172a' : '#475569',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.activeAssigned ?? stats.assigned}
                </span>
              )}
            </button>

            {/* Super Admin Tab 5: Concern Queue (Escalated & unassignable tickets) */}
            <button
              type="button"
              id="tab-concern-queue"
              onClick={() => setActiveTab('CONCERN_QUEUE')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: activeTab === 'CONCERN_QUEUE' ? '1px solid #dc2626' : '1px solid #fecaca',
                background: activeTab === 'CONCERN_QUEUE' ? '#dc2626' : '#fef2f2',
                color: activeTab === 'CONCERN_QUEUE' ? '#ffffff' : '#b91c1c',
                fontSize: '13px',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>🚨 Concern Queue</span>
              {(stats.concernQueue || 0) > 0 && (
                <span
                  style={{
                    background: activeTab === 'CONCERN_QUEUE' ? '#ffffff' : '#fee2e2',
                    color: activeTab === 'CONCERN_QUEUE' ? '#dc2626' : '#b91c1c',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.concernQueue}
                </span>
              )}
            </button>
          </>
        ) : (
          <>
            {/* Department Agent Tab 1: Assigned to Me (Primary personal queue) */}
            <button
              type="button"
              id="tab-my-tickets"
              onClick={() => setActiveTab('MY_TICKETS')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: activeTab === 'MY_TICKETS' ? '1px solid #0f172a' : '1px solid #e2e8f0',
                background: activeTab === 'MY_TICKETS' ? '#0f172a' : '#ffffff',
                color: activeTab === 'MY_TICKETS' ? '#ffffff' : '#475569',
                fontSize: '13px',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>Assigned to Me</span>
              {(stats.activeAssignedToMe || 0) > 0 ? (
                <span
                  style={{
                    background: activeTab === 'MY_TICKETS' ? '#ffffff' : '#eff6ff',
                    color: activeTab === 'MY_TICKETS' ? '#0f172a' : '#2563eb',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.activeAssignedToMe}
                </span>
              ) : null}
            </button>

            {/* Department Agent Tab 2: Department Queue (All tickets in agent's department) */}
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
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>Department Queue</span>
              {(stats.activeTotal ?? stats.total) > 0 ? (
                <span
                  style={{
                    background: activeTab === 'ALL' ? '#ffffff' : '#f1f5f9',
                    color: activeTab === 'ALL' ? '#0f172a' : '#475569',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.activeTotal ?? stats.total}
                </span>
              ) : null}
            </button>

            {/* Department Agent Tab 3: Unassigned (Tickets available to pick up or route) */}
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
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>Unassigned</span>
              {stats.unassigned > 0 && (
                <span
                  style={{
                    background: activeTab === 'UNASSIGNED' ? '#ffffff' : '#f1f5f9',
                    color: activeTab === 'UNASSIGNED' ? '#0f172a' : '#475569',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.unassigned}
                </span>
              )}
            </button>

            {canTriage && (
              <>
                {/* Manager Tab: Needs Review (unclassified tickets they can take into their departments) */}
                <button
                  type="button"
                  id="tab-needs-review-manager"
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

              </>
            )}

            {/* Department Agent / Manager Tab: Escalated Tickets */}
            {(stats.managerEscalated || 0) > 0 && (
              <button
                type="button"
                id="tab-manager-escalated"
                onClick={() => setActiveTab('MANAGER_ESCALATED')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: activeTab === 'MANAGER_ESCALATED' ? '1px solid #ea580c' : '1px solid #fed7aa',
                  background: activeTab === 'MANAGER_ESCALATED' ? '#ea580c' : '#fff7ed',
                  color: activeTab === 'MANAGER_ESCALATED' ? '#ffffff' : '#c2410c',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  transition: 'all 0.15s ease',
                }}
              >
                <span>⚠️ Escalated</span>
                <span
                  style={{
                    background: activeTab === 'MANAGER_ESCALATED' ? '#ffffff' : '#ffedd5',
                    color: activeTab === 'MANAGER_ESCALATED' ? '#ea580c' : '#c2410c',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {stats.managerEscalated}
                </span>
              </button>
            )}
          </>
        )}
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
          onSubmit={onSearchSubmit}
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
            <option value="PENDING_CLIENT">Waiting for Client</option>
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
    </>
  );
}
