/**
 * frontend/src/pages/platform/tickets/components/LiveDutyRosterDrawer.jsx
 *
 * Slide-out drawer providing Super Admin and Operations with an instant,
 * real-time view of agent duty statuses, active shifts, and department coverage.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  Users,
  Clock,
  Search,
  RefreshCw,
  Building2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { ticketService } from '../../../../features/tickets/services/ticketService';

export default function LiveDutyRosterDrawer({
  isOpen,
  onClose,
  departments = [],
}) {
  const [roster, setRoster] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState('ALL');
  const [dutyFilter, setDutyFilter] = useState('ALL'); // 'ALL' | 'ON_DUTY' | 'OFF_DUTY'
  const [currentTime, setCurrentTime] = useState(new Date());

  // Keep a live local clock updated every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const loadRoster = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await ticketService.getLiveDutyRoster();
      setRoster(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load duty roster:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadRoster();
    }
  }, [isOpen, loadRoster]);

  // Overall counts
  const stats = useMemo(() => {
    const total = roster.length;
    const onDuty = roster.filter((r) => r.is_on_duty).length;
    const offDuty = total - onDuty;
    return { total, onDuty, offDuty };
  }, [roster]);

  // Filtered members
  const filteredRoster = useMemo(() => {
    return roster.filter((item) => {
      // Department filter
      if (selectedDeptId !== 'ALL') {
        const matchesDept = Array.isArray(item.departments)
          ? item.departments.some((d) => d.department_id === selectedDeptId)
          : (item.department_names || '').toLowerCase().includes(
              (departments.find((d) => d.department_id === selectedDeptId)?.department_name || '').toLowerCase()
            );
        if (!matchesDept) return false;
      }

      // Duty status filter
      if (dutyFilter === 'ON_DUTY' && !item.is_on_duty) return false;
      if (dutyFilter === 'OFF_DUTY' && item.is_on_duty) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const name = (item.name || '').toLowerCase();
        const email = (item.email || '').toLowerCase();
        const depts = (item.department_names || '').toLowerCase();
        const shift = (item.shift_name || '').toLowerCase();
        return name.includes(q) || email.includes(q) || depts.includes(q) || shift.includes(q);
      }

      return true;
    });
  }, [roster, selectedDeptId, dutyFilter, searchQuery, departments]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        backgroundColor: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '540px',
          height: '100%',
          background: 'var(--pa-surface-1, #ffffff)',
          boxShadow: '-8px 0 30px rgba(0,0,0,0.15)',
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideInRight 0.22s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            background: 'var(--pa-fill-1, #f8fafc)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <Clock size={20} color="#2563eb" />
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                Live Agent Duty & Shifts
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
              Real-time shift schedules and working availability across departments.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
              <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--pa-text-2, #334155)' }}>Current Time:</span>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: '700',
                  color: 'var(--pa-accent-fg, #2563eb)',
                  background: 'var(--pa-accent-tint, #eff6ff)',
                  padding: '1px 7px',
                  borderRadius: '5px',
                  fontFamily: 'monospace',
                }}
              >
                {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--pa-text-4, #94a3b8)' }}>
                ({currentTime.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--pa-text-3, #64748b)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Quick KPI Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '10px',
            padding: '14px 24px',
            borderBottom: '1px solid var(--pa-line-1, #f1f5f9)',
            background: 'var(--pa-surface-1, #ffffff)',
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--pa-fill-1, #f8fafc)',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600', textTransform: 'uppercase' }}>
              Total Agents
            </div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>{stats.total}</div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--pa-ok-bg, #ecfdf5)',
              border: '1px solid var(--pa-ok-line, #a7f3d0)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '11.5px', color: 'var(--pa-ok, #059669)', fontWeight: '600', textTransform: 'uppercase' }}>
              On Duty
            </div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-ok, #047857)' }}>
              ● {stats.onDuty}
            </div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--pa-fill-1, #f8fafc)',
              border: '1px solid var(--pa-line-2, #e2e8f0)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '11.5px', color: 'var(--pa-text-3, #64748b)', fontWeight: '600', textTransform: 'uppercase' }}>
              Off Duty
            </div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-3, #64748b)' }}>
              ○ {stats.offDuty}
            </div>
          </div>
        </div>

        {/* Filters Bar */}
        <div
          style={{
            padding: '14px 24px',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            background: 'var(--pa-surface-1, #ffffff)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {/* Search Box */}
          <div style={{ position: 'relative', width: '100%' }}>
            <Search
              size={15}
              color="#94a3b8"
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, email, department, shift..."
              style={{
                width: '100%',
                height: '36px',
                borderRadius: '8px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                padding: '0 12px 0 34px',
                fontSize: '13px',
                outline: 'none',
                background: 'var(--pa-fill-1, #f8fafc)',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--pa-text-4, #94a3b8)',
                  cursor: 'pointer',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Department & Status Filters */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <select
              value={selectedDeptId}
              onChange={(e) => setSelectedDeptId(e.target.value)}
              style={{
                height: '32px',
                borderRadius: '6px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                padding: '0 8px',
                fontSize: '12.5px',
                fontWeight: '600',
                color: 'var(--pa-text-2, #334155)',
                background: 'var(--pa-surface-1, #ffffff)',
                cursor: 'pointer',
                flex: 1,
              }}
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.department_id} value={d.department_id}>
                  {d.department_name}
                </option>
              ))}
            </select>

            {/* Duty Status Segmented Filter */}
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--pa-fill-2, #f1f5f9)',
                padding: '2px',
                borderRadius: '7px',
                gap: '2px',
              }}
            >
              {[
                { key: 'ALL', label: 'All' },
                { key: 'ON_DUTY', label: 'On Duty' },
                { key: 'OFF_DUTY', label: 'Off Duty' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setDutyFilter(tab.key)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '5px',
                    fontSize: '12px',
                    fontWeight: dutyFilter === tab.key ? '700' : '500',
                    background: dutyFilter === tab.key ? 'var(--pa-surface-1, #ffffff)' : 'transparent',
                    color: dutyFilter === tab.key ? 'var(--pa-text-1, #0f172a)' : 'var(--pa-text-3, #64748b)',
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: dutyFilter === tab.key ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadRoster}
              disabled={isLoading}
              title="Refresh Duty Status"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '32px',
                height: '32px',
                borderRadius: '6px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                background: 'var(--pa-surface-1, #ffffff)',
                color: 'var(--pa-text-2, #475569)',
                cursor: isLoading ? 'not-allowed' : 'pointer',
              }}
            >
              <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
            </button>
          </div>
        </div>

        {/* Member Cards List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            background: 'var(--pa-fill-1, #f8fafc)',
          }}
        >
          {isLoading && roster.length === 0 ? (
            <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--pa-text-3, #64748b)' }}>
              <Loader2 size={28} className="spin" style={{ margin: '0 auto 10px', color: 'var(--pa-accent-fg, #2563eb)' }} />
              <p style={{ margin: 0, fontSize: '13.5px' }}>Loading live duty roster...</p>
            </div>
          ) : filteredRoster.length === 0 ? (
            <div
              style={{
                padding: '48px 20px',
                textAlign: 'center',
                background: 'var(--pa-surface-1, #ffffff)',
                borderRadius: '10px',
                border: '1px solid var(--pa-line-2, #e2e8f0)',
              }}
            >
              <Users size={36} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
              <h4 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
                No agents match filters
              </h4>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
                Try adjusting your department, duty status, or search query.
              </p>
            </div>
          ) : (
            filteredRoster.map((agent) => {
              const isOnDuty = Boolean(agent.is_on_duty);
              const isManager = agent.role === 'manager';

              return (
                <div
                  key={agent.platform_user_id}
                  style={{
                    background: 'var(--pa-surface-1, #ffffff)',
                    borderRadius: '10px',
                    border: isOnDuty ? '1px solid var(--pa-ok-line, #a7f3d0)' : '1px solid var(--pa-line-2, #e2e8f0)',
                    padding: '14px 16px',
                    boxShadow: isOnDuty ? '0 2px 8px rgba(16, 185, 129, 0.08)' : '0 1px 3px rgba(0,0,0,0.02)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  {/* Top Row: User Avatar, Name, Role, & Duty Status Badge */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '50%',
                          background: isOnDuty ? 'var(--pa-ok-bg, #ecfdf5)' : 'var(--pa-fill-2, #f1f5f9)',
                          color: isOnDuty ? 'var(--pa-ok, #059669)' : 'var(--pa-text-3, #64748b)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: '800',
                          fontSize: '13px',
                          border: isOnDuty ? '1px solid var(--pa-ok-line, #a7f3d0)' : '1px solid var(--pa-line-3, #cbd5e1)',
                          flexShrink: 0,
                        }}
                      >
                        {(agent.name || agent.platform_user_name || 'U').charAt(0).toUpperCase()}
                      </div>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '14px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                            {agent.name || agent.platform_user_name}
                          </span>
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: '700',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              background: isManager ? 'var(--pa-warn-bg, #fef3c7)' : 'var(--pa-accent-tint, #eff6ff)',
                              color: isManager ? 'var(--pa-warn, #b45309)' : 'var(--pa-accent-fg, #2563eb)',
                              border: isManager ? '1px solid var(--pa-warn-line, #fde68a)' : '1px solid var(--pa-accent-line, #bfdbfe)',
                              textTransform: 'uppercase',
                            }}
                          >
                            {agent.role}
                          </span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                          {agent.email || agent.platform_user_email}
                        </div>
                      </div>
                    </div>

                    {/* Duty Badge */}
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '11.5px',
                        fontWeight: '800',
                        backgroundColor: isOnDuty ? 'var(--pa-ok-bg, #ecfdf5)' : 'var(--pa-fill-2, #f1f5f9)',
                        color: isOnDuty ? 'var(--pa-ok, #047857)' : 'var(--pa-text-3, #64748b)',
                        border: isOnDuty ? '1px solid var(--pa-ok-line, #a7f3d0)' : '1px solid var(--pa-line-3, #cbd5e1)',
                        letterSpacing: '0.02em',
                      }}
                    >
                      <span
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          backgroundColor: isOnDuty ? '#10b981' : 'var(--pa-fill-3, #94a3b8)',
                          boxShadow: isOnDuty ? '0 0 5px rgba(16, 185, 129, 0.7)' : 'none',
                        }}
                      />
                      {isOnDuty ? 'ON DUTY' : 'OFF DUTY'}
                    </span>
                  </div>

                  {/* Bottom Row: Shift Info & Department */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--pa-line-1, #f1f5f9)',
                      fontSize: '12px',
                    }}
                  >
                    {/* Shift Pill */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--pa-text-2, #334155)' }}>
                      <Clock size={13} color="#64748b" />
                      {agent.shift_name ? (
                        <span>
                          <strong style={{ color: 'var(--pa-text-1, #0f172a)' }}>{agent.shift_name}</strong>
                          {agent.start_time && agent.end_time ? (
                            <span style={{ color: 'var(--pa-text-3, #64748b)' }}>
                              {' '}
                              ({agent.start_time.slice(0, 5)} – {agent.end_time.slice(0, 5)})
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--pa-text-4, #94a3b8)', fontStyle: 'italic' }}>No shift assigned</span>
                      )}
                    </div>

                    {/* Department Tag */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--pa-text-3, #64748b)' }}>
                      <Building2 size={13} color="#94a3b8" />
                      <span style={{ fontWeight: '600' }}>{agent.department_names || 'General'}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
