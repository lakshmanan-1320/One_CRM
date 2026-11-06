/**
 * frontend/src/pages/CallsPage.jsx
 *
 * Enterprise Call Logs page matching the reference CRM design:
 * - 4 Top KPI Summary Cards (Total, Inbound, Outbound, Missed)
 * - Left Pane: Scope toggles & live search / date / team filters
 * - 13-column live calls table with inline audio player and badges
 * - Call Details Modal & Bulk Download Recordings view
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Loader2,
  Phone,
  PhoneCall,
  PhoneMissed,
  RotateCcw,
  Search,
  X,
  ArrowRightLeft,
  Users,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { getCallLogs, getCallLogsFilters, bulkDownloadRecordings, getCallTimeline } from '../features/calling/services/callingService';
import CallRecordingPlayer from '../features/calling/components/CallRecordingPlayer';
import CallTimeline from '../features/calling/components/CallTimeline';
import { callStatusLabel, callStatusTone, ENDED_BY_LABEL, transferSummary } from '../features/calling/callStatus';
import './CallsPage.css';

const formatSeconds = (sec) => {
  if (!sec || isNaN(sec) || sec <= 0) return '00:00:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const formatDateTime = (isoString) => {
  if (!isoString) return { date: '—', time: '' };
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return { date: '—', time: '' };

  const date = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return { date, time };
};

export default function CallsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const activeScope = searchParams.get('scope') || 'all';

  const [calls, setCalls] = useState([]);
  const [kpi, setKpi] = useState({ total: 0, inbound: 0, outbound: 0, missed: 0 });
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 15, totalPages: 1, from: 0, to: 0 });
  const [filterOptions, setFilterOptions] = useState({ managers: [], telecallers: [], statuses: [], campaigns: [] });
  const [loading, setLoading] = useState(true);

  // Filter drafts
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [managerId, setManagerId] = useState('');
  const [telecallerId, setTelecallerId] = useState('');
  const [status, setStatus] = useState('');
  const [campaignId, setCampaignId] = useState('');

  // Modals
  const [selectedCall, setSelectedCall] = useState(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(activeScope === 'bulk-download');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);

  // Sync bulk modal state with URL
  useEffect(() => {
    if (activeScope === 'bulk-download') {
      setBulkModalOpen(true);
    }
  }, [activeScope]);

  // Load filter options once on mount
  useEffect(() => {
    getCallLogsFilters()
      .then((opts) => setFilterOptions(opts))
      .catch((err) => console.warn('Could not load call log filters:', err));
  }, []);

  // Fetch calls whenever scope, filters or page changes
  const fetchCalls = async (pageToFetch = pagination.page) => {
    setLoading(true);
    try {
      const params = {
        scope: activeScope === 'bulk-download' ? 'all' : activeScope,
        search: search.trim() || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        managerId: managerId || undefined,
        telecallerId: telecallerId || undefined,
        status: status || undefined,
        campaignId: campaignId || undefined,
        page: pageToFetch,
        limit: 15,
      };

      const res = await getCallLogs(params);
      setCalls(res.calls || []);
      setKpi(res.kpi || { total: 0, inbound: 0, outbound: 0, missed: 0 });
      setPagination(res.pagination || { total: 0, page: 1, limit: 15, totalPages: 1, from: 0, to: 0 });
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to load call logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCalls(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScope, search, fromDate, toDate, managerId, telecallerId, status, campaignId]);

  // Dynamically refresh call statuses on softphone events & poll periodically
  useEffect(() => {
    const handleStatusChanged = () => {
      fetchCalls(pagination.page);
    };
    window.addEventListener('calling:status-changed', handleStatusChanged);

    // Dynamic 15s polling so live call progress & outcome show up in real-time
    const pollInterval = setInterval(() => {
      fetchCalls(pagination.page);
    }, 15000);

    return () => {
      window.removeEventListener('calling:status-changed', handleStatusChanged);
      clearInterval(pollInterval);
    };
  }, [pagination.page]);

  const setScope = (scope) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('scope', scope);
    setSearchParams(nextParams);
  };

  const handleResetFilters = () => {
    setSearch('');
    setFromDate('');
    setToDate('');
    setManagerId('');
    setTelecallerId('');
    setStatus('');
    setCampaignId('');
  };

  const hasActiveFilters = Boolean(
    search || fromDate || toDate || managerId || telecallerId || status || campaignId
  );

  const scopeTitle = useMemo(() => {
    switch (activeScope) {
      case 'inbound':
        return 'Inbound Calls List';
      case 'outbound':
        return 'Outbound Calls List';
      case 'missed':
        return 'Missed Calls List';
      default:
        return 'All Calls List';
    }
  }, [activeScope]);

  // Bulk download handler
  const handleBulkDownload = async () => {
    setBulkLoading(true);
    try {
      const res = await bulkDownloadRecordings({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        managerId: managerId || undefined,
        telecallerId: telecallerId || undefined,
      });
      setBulkResult(res);
      toast.success(`Found ${res.count} recordings ready for download.`);
    } catch (err) {
      toast.error('Failed to prepare recordings for bulk download.');
    } finally {
      setBulkLoading(false);
    }
  };

  return (
    <div className="cl-page">
      {/* 1. Header with Breadcrumb & Bulk Action */}
      <div className="cl-header">
        <div className="cl-header-title">
          <Phone size={20} style={{ color: '#FF5C00' }} />
          <h1>Call Logs</h1>
        </div>
        <button
          type="button"
          className="cl-btn-bulk"
          onClick={() => setBulkModalOpen(true)}
          title="Download recordings in bulk"
        >
          <Download size={15} />
          <span>Bulk Download Recordings</span>
        </button>
      </div>

      {/* 2. Top 4 KPI Summary Cards */}
      <div className="cl-kpis">
        {/* TOTAL CALLS */}
        <div
          className={`cl-kpi-card ${activeScope === 'all' ? 'active-orange' : ''}`}
          onClick={() => setScope('all')}
        >
          <div className="cl-kpi-icon-box">
            <PhoneCall size={20} />
          </div>
          <div className="cl-kpi-info">
            <span className="cl-kpi-title">TOTAL CALLS</span>
            <span className="cl-kpi-count">{kpi.total}</span>
          </div>
        </div>

        {/* INBOUND */}
        <div
          className={`cl-kpi-card ${activeScope === 'inbound' ? 'active-green' : ''}`}
          onClick={() => setScope('inbound')}
        >
          <div className="cl-kpi-icon-box" style={{ color: '#059669', background: '#ecfdf5' }}>
            <ArrowDownLeft size={20} />
          </div>
          <div className="cl-kpi-info">
            <span className="cl-kpi-title">INBOUND</span>
            <span className="cl-kpi-count">{kpi.inbound}</span>
          </div>
        </div>

        {/* OUTBOUND */}
        <div
          className={`cl-kpi-card ${activeScope === 'outbound' ? 'active-orange' : ''}`}
          onClick={() => setScope('outbound')}
        >
          <div className="cl-kpi-icon-box" style={{ color: '#ea580c', background: '#fff7ed' }}>
            <ArrowUpRight size={20} />
          </div>
          <div className="cl-kpi-info">
            <span className="cl-kpi-title">OUTBOUND</span>
            <span className="cl-kpi-count">{kpi.outbound}</span>
          </div>
        </div>

        {/* MISSED */}
        <div
          className={`cl-kpi-card ${activeScope === 'missed' ? 'active-red' : ''}`}
          onClick={() => setScope('missed')}
        >
          <div className="cl-kpi-icon-box" style={{ color: '#dc2626', background: '#fef2f2' }}>
            <PhoneMissed size={20} />
          </div>
          <div className="cl-kpi-info">
            <span className="cl-kpi-title">MISSED</span>
            <span className="cl-kpi-count">{kpi.missed}</span>
          </div>
        </div>
      </div>

      {/* 3. Main Two-Column Layout */}
      <div className="cl-layout">
        {/* Left Column: Scope Nav & Filters */}
        <aside className="cl-sidebar">
          {/* Scope Selectors */}
          <div className="cl-scope-list">
            <button
              type="button"
              className={`cl-scope-item ${activeScope === 'all' ? 'active-dark' : ''}`}
              onClick={() => setScope('all')}
            >
              <div className="cl-scope-left">
                <Phone size={15} />
                <span>All Calls</span>
              </div>
              <span className="cl-scope-count">{kpi.total} calls</span>
            </button>

            <button
              type="button"
              className={`cl-scope-item ${activeScope === 'inbound' ? 'active-green' : ''}`}
              onClick={() => setScope('inbound')}
            >
              <div className="cl-scope-left">
                <ArrowDownLeft size={15} style={{ color: '#059669' }} />
                <span>Inbound</span>
              </div>
              <span className="cl-scope-count">{kpi.inbound} calls</span>
            </button>

            <button
              type="button"
              className={`cl-scope-item ${activeScope === 'outbound' ? 'active-orange' : ''}`}
              onClick={() => setScope('outbound')}
            >
              <div className="cl-scope-left">
                <ArrowUpRight size={15} style={{ color: '#ea580c' }} />
                <span>Outbound</span>
              </div>
              <span className="cl-scope-count">{kpi.outbound} calls</span>
            </button>

            <button
              type="button"
              className={`cl-scope-item ${activeScope === 'missed' ? 'active-red' : ''}`}
              onClick={() => setScope('missed')}
            >
              <div className="cl-scope-left">
                <PhoneMissed size={15} style={{ color: '#dc2626' }} />
                <span>Missed</span>
              </div>
              <span className="cl-scope-count">{kpi.missed} calls</span>
            </button>
          </div>

          {/* Filters Card */}
          <div className="cl-filters-card">
            <div className="cl-filters-head">
              <Filter size={14} style={{ color: '#FF5C00' }} />
              <span>Filters</span>
            </div>

            {/* SEARCH */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">Search</label>
              <input
                type="text"
                className="cl-filter-input"
                placeholder="Lead name, phone or code"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {/* FROM DATE */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">From Date</label>
              <input
                type="date"
                className="cl-filter-input"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>

            {/* TO DATE */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">To Date</label>
              <input
                type="date"
                className="cl-filter-input"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>

            {/* MANAGER */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">Manager</label>
              <select
                className="cl-filter-select"
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
              >
                <option value="">All Managers</option>
                {filterOptions.managers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {/* TELECALLER */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">Telecaller</label>
              <select
                className="cl-filter-select"
                value={telecallerId}
                onChange={(e) => setTelecallerId(e.target.value)}
              >
                <option value="">All Telecallers</option>
                {filterOptions.telecallers.map((t) => (
                  <option key={t.user_id} value={t.user_id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {/* STATUS */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">Status</label>
              <select
                className="cl-filter-select"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All Statuses</option>
                {filterOptions.statuses.map((s) => (
                  <option key={s} value={s}>
                    {callStatusLabel(s)}
                  </option>
                ))}
              </select>
            </div>

            {/* CAMPAIGN */}
            <div className="cl-filter-group">
              <label className="cl-filter-label">Campaign</label>
              <select
                className="cl-filter-select"
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
              >
                <option value="">All Campaigns</option>
                {filterOptions.campaigns.map((c) => (
                  <option key={c.campaign_id} value={c.campaign_id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Reset Filters */}
            {hasActiveFilters && (
              <button
                type="button"
                className="cl-filter-reset"
                onClick={handleResetFilters}
              >
                <RotateCcw size={12} />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </aside>

        {/* Right Column: Calls Table & Pagination */}
        <section className="cl-content-card">
          {/* Card Header */}
          <div className="cl-content-header">
            <div className="cl-content-header-left">
              <h2 className="cl-content-title">{scopeTitle}</h2>
              <span className="cl-badge-records">{pagination.total} records found</span>
              <button
                type="button"
                className="cl-btn-refresh-logs"
                onClick={() => fetchCalls(pagination.page)}
                disabled={loading}
                title="Refresh call statuses"
              >
                <RefreshCw size={12} className={loading ? 'call-spin' : ''} />
                <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
              </button>
            </div>
            <button
              type="button"
              className="cl-btn-pdf"
              onClick={() => window.print()}
              title="Print / Save filtered call list as PDF"
            >
              <FileText size={14} style={{ color: '#059669' }} />
              <span>Export PDF</span>
            </button>
          </div>

          {/* 13 Columns Table */}
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead>
                <tr>
                  <th className="cl-col-num">#</th>
                  <th>Date & Time</th>
                  <th>Code</th>
                  <th>Lead</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Duration</th>
                  <th>Ended By</th>
                  <th>Recording</th>
                  <th>Manager</th>
                  <th>Telecaller</th>
                  <th>Dialer</th>
                  <th>Caller ID</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={14} style={{ textAlign: 'center', padding: '40px 0' }}>
                      <Loader2 size={24} className="call-spin" style={{ margin: '0 auto', color: '#ff5c00' }} />
                      <div style={{ marginTop: 8, fontSize: 13, color: '#64748b' }}>Loading call records…</div>
                    </td>
                  </tr>
                ) : calls.length === 0 ? (
                  <tr>
                    <td colSpan={14} style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
                      <PhoneCall size={32} style={{ margin: '0 auto 8px', color: '#cbd5e1' }} />
                      <div style={{ fontWeight: 700, fontSize: 14 }}>No calls found</div>
                      <div style={{ fontSize: 12 }}>Try adjusting your search filters or scope.</div>
                    </td>
                  </tr>
                ) : (
                  calls.map((call, idx) => {
                    const rowNumber = (pagination.page - 1) * pagination.limit + idx + 1;
                    const { date, time } = formatDateTime(call.started_at || call.created_at);
                    const isOutbound = String(call.type || '').toLowerCase() === 'outbound';
                    const statusKey = String(call.status || call.outcome || 'missed').toLowerCase();
                    const transfer = transferSummary(call.transfer);
                    const durationSec = Number(call.duration_seconds || 0);

                    return (
                      <tr key={call.id}>
                        {/* 1. Row Index */}
                        <td className="cl-col-num">{rowNumber}</td>

                        {/* 2. Date & Time */}
                        <td>
                          <div className="cl-col-datetime">
                            <span className="cl-dt-date">{date}</span>
                            <span className="cl-dt-time">{time}</span>
                          </div>
                        </td>

                        {/* 3. Code */}
                        <td>
                          <span className="cl-badge-code">
                            {call.lead_code || `IHCM-${String(call.lead_id || 0).slice(-5).padStart(5, '0')}`}
                          </span>
                        </td>

                        {/* 4. Lead */}
                        <td>
                          <div className="cl-col-lead">
                            <span className="cl-lead-name">{call.lead_name || 'Unknown Lead'}</span>
                            <span className="cl-lead-phone">
                              <Phone size={10} style={{ color: '#94a3b8' }} />
                              {call.lead_phone || call.call_phone || '—'}
                            </span>
                          </div>
                        </td>

                        {/* 5. Type */}
                        <td>
                          <span className={`cl-badge-type ${isOutbound ? 'outbound' : 'inbound'}`}>
                            {isOutbound ? (
                              <>
                                <ArrowUpRight size={12} /> Outbound
                              </>
                            ) : (
                              <>
                                <ArrowDownLeft size={12} /> Inbound
                              </>
                            )}
                          </span>
                        </td>

                        {/* 6. Status */}
                        <td>
                          <div className="cl-col-status">
                            <span className={`cl-badge-status tone-${callStatusTone(statusKey)}`}>
                              {callStatusLabel(statusKey)}
                            </span>
                            {transfer && (
                              <span className={`cl-transfer-chip tone-${transfer.tone}`} title={transfer.text}>
                                {transfer.conferenced ? <Users size={11} /> : <ArrowRightLeft size={11} />} {transfer.text}
                              </span>
                            )}
                            {call.end_reason && !(transfer && (/^Transferred to /i.test(call.end_reason) || /^3-Way Conference/i.test(call.end_reason) || /^3-way call/i.test(call.end_reason))) && (
                              <span className="cl-status-reason" title={call.end_reason}>{call.end_reason}</span>
                            )}
                          </div>
                        </td>

                        {/* 7. Duration */}
                        <td>
                          {durationSec > 0 ? (
                            <span className="cl-pill-duration active">
                              {formatSeconds(durationSec)}
                            </span>
                          ) : (
                            <span className="cl-pill-duration zero">
                              00:00:00
                            </span>
                          )}
                        </td>

                        {/* Ended By */}
                        <td>
                          <span style={{ color: '#475569', fontSize: 12 }}>
                            {ENDED_BY_LABEL[call.ended_by] || '—'}
                          </span>
                        </td>

                        {/* 8. Recording */}
                        <td>
                          {call.has_recording ? (
                            <CallRecordingPlayer
                              callId={call.id}
                              recordingUrl={call.recording_url}
                              duration={durationSec}
                            />
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>

                        {/* 9. Manager */}
                        <td>
                          <span className="cl-bold-name">{call.manager || '—'}</span>
                        </td>

                        {/* 10. Telecaller */}
                        <td>
                          <span className="cl-bold-name">{call.telecaller || '—'}</span>
                        </td>

                        {/* 11. Dialer */}
                        <td>
                          <span style={{ color: '#64748b', fontSize: 11.5 }}>
                            {call.campaign_id ? `Campaign #${call.campaign_id}` : '—'}
                          </span>
                        </td>

                        {/* 12. Caller ID */}
                        <td>
                          <span style={{ fontFamily: 'inherit', fontWeight: 600, color: '#334155' }}>
                            {call.caller_id || '—'}
                          </span>
                        </td>

                        {/* 13. Actions */}
                        <td>
                          <div className="cl-col-actions">
                            <button
                              type="button"
                              className="cl-action-btn"
                              onClick={() => setSelectedCall(call)}
                              title="View Call Details"
                            >
                              <Eye size={14} />
                            </button>
                            {call.lead_id && (
                              <button
                                type="button"
                                className="cl-action-btn"
                                onClick={() => navigate(`/module/leads/${call.lead_id}`)}
                                title="Open Lead Timeline"
                              >
                                <ExternalLink size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {pagination.total > 0 && (
            <div className="cl-pagination">
              <span className="cl-pagination-info">
                {pagination.from}-{pagination.to} of {pagination.total} results
              </span>

              <div className="cl-pagination-controls">
                <button
                  type="button"
                  className="cl-page-nav"
                  disabled={pagination.page <= 1}
                  onClick={() => fetchCalls(pagination.page - 1)}
                >
                  &lt; Previous
                </button>

                {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                  let pNum = i + 1;
                  if (pagination.totalPages > 5 && pagination.page > 3) {
                    pNum = pagination.page - 2 + i;
                    if (pNum > pagination.totalPages) pNum = pagination.totalPages - (4 - i);
                  }
                  return (
                    <button
                      key={pNum}
                      type="button"
                      className={`cl-page-num ${pNum === pagination.page ? 'active' : ''}`}
                      onClick={() => fetchCalls(pNum)}
                    >
                      {pNum}
                    </button>
                  );
                })}

                {pagination.totalPages > 5 && pagination.page < pagination.totalPages - 2 && (
                  <>
                    <span style={{ color: '#94a3b8' }}>…</span>
                    <button
                      type="button"
                      className="cl-page-num"
                      onClick={() => fetchCalls(pagination.totalPages)}
                    >
                      {pagination.totalPages}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className="cl-page-nav"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => fetchCalls(pagination.page + 1)}
                >
                  Next &gt;
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 4. Details Modal (Eye Button) */}
      {selectedCall && (
        <div className="cl-modal-overlay" onClick={() => setSelectedCall(null)}>
          <div className="cl-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="cl-modal-header">
              <h3>Call Details • {selectedCall.lead_code || selectedCall.id}</h3>
              <button
                type="button"
                className="cl-modal-close"
                onClick={() => setSelectedCall(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="cl-modal-body">
              <div className="cl-detail-grid">
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Lead Name</span>
                  <span className="cl-detail-value">{selectedCall.lead_name || '—'}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Phone Number</span>
                  <span className="cl-detail-value">{selectedCall.lead_phone || selectedCall.call_phone || '—'}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Call Type</span>
                  <span className="cl-detail-value" style={{ textTransform: 'capitalize' }}>
                    {selectedCall.type}
                  </span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Call Status</span>
                  <span className="cl-detail-value">
                    {callStatusLabel(String(selectedCall.status || selectedCall.outcome || 'missed').toLowerCase())}
                    {selectedCall.end_reason ? ` · ${selectedCall.end_reason}` : ''}
                  </span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Ended By</span>
                  <span className="cl-detail-value">{ENDED_BY_LABEL[selectedCall.ended_by] || '—'}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Duration</span>
                  <span className="cl-detail-value">{formatSeconds(selectedCall.duration_seconds)}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Caller ID</span>
                  <span className="cl-detail-value">{selectedCall.caller_id || '—'}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Telecaller</span>
                  <span className="cl-detail-value">{selectedCall.telecaller || '—'}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Reporting Manager</span>
                  <span className="cl-detail-value">{selectedCall.manager || '—'}</span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Started At</span>
                  <span className="cl-detail-value">
                    {formatDateTime(selectedCall.started_at || selectedCall.created_at).date}{' '}
                    {formatDateTime(selectedCall.started_at || selectedCall.created_at).time}
                  </span>
                </div>
                <div className="cl-detail-item">
                  <span className="cl-detail-label">Dialer Campaign</span>
                  <span className="cl-detail-value">{selectedCall.campaign_id ? `Campaign #${selectedCall.campaign_id}` : 'None (Manual Call)'}</span>
                </div>
              </div>

              <CallTimeline callId={selectedCall.id} loadTimeline={getCallTimeline} />

              {selectedCall.has_recording && (
                <div style={{ marginTop: 12, padding: 14, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span className="cl-detail-label" style={{ display: 'block', marginBottom: 8 }}>Call Recording</span>
                  <CallRecordingPlayer
                    callId={selectedCall.id}
                    recordingUrl={selectedCall.recording_url}
                    duration={Number(selectedCall.duration_seconds || 0)}
                  />
                </div>
              )}

              {selectedCall.lead_id && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                  <button
                    type="button"
                    className="cl-btn-bulk"
                    onClick={() => {
                      setSelectedCall(null);
                      navigate(`/module/leads/${selectedCall.lead_id}`);
                    }}
                  >
                    <ExternalLink size={14} /> Open Full Lead Timeline
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. Bulk Download Recordings Modal */}
      {bulkModalOpen && (
        <div className="cl-modal-overlay" onClick={() => setBulkModalOpen(false)}>
          <div className="cl-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="cl-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Download size={18} style={{ color: '#FF5C00' }} />
                <h3>Bulk Download Recordings</h3>
              </div>
              <button
                type="button"
                className="cl-modal-close"
                onClick={() => setBulkModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="cl-modal-body">
              <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                Filter and export all call audio recordings for quality assurance or archiving.
              </p>

              <div className="cl-detail-grid">
                <div className="cl-filter-group">
                  <label className="cl-filter-label">From Date</label>
                  <input
                    type="date"
                    className="cl-filter-input"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </div>
                <div className="cl-filter-group">
                  <label className="cl-filter-label">To Date</label>
                  <input
                    type="date"
                    className="cl-filter-input"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </div>
                <div className="cl-filter-group">
                  <label className="cl-filter-label">Telecaller</label>
                  <select
                    className="cl-filter-select"
                    value={telecallerId}
                    onChange={(e) => setTelecallerId(e.target.value)}
                  >
                    <option value="">All Telecallers</option>
                    {filterOptions.telecallers.map((t) => (
                      <option key={t.user_id} value={t.user_id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="cl-filter-group">
                  <label className="cl-filter-label">Manager</label>
                  <select
                    className="cl-filter-select"
                    value={managerId}
                    onChange={(e) => setManagerId(e.target.value)}
                  >
                    <option value="">All Managers</option>
                    {filterOptions.managers.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="cl-btn-pdf"
                  onClick={() => setBulkModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="cl-btn-bulk"
                  onClick={handleBulkDownload}
                  disabled={bulkLoading}
                  style={{ background: '#FF5C00', color: '#fff', borderColor: '#FF5C00' }}
                >
                  {bulkLoading ? <Loader2 size={14} className="call-spin" /> : <Download size={14} />}
                  <span>{bulkLoading ? 'Searching…' : 'Find Recordings'}</span>
                </button>
              </div>

              {bulkResult && (
                <div style={{ marginTop: 16, padding: 14, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a', marginBottom: 8 }}>
                    {bulkResult.count} Recordings Found
                  </div>
                  {bulkResult.count === 0 ? (
                    <div style={{ fontSize: 12, color: '#64748b' }}>No call recordings matched the selected date and team filters.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                      {bulkResult.recordings.map((rec) => (
                        <div
                          key={rec.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '6px 10px',
                            background: '#fff',
                            borderRadius: 6,
                            border: '1px solid #e2e8f0',
                            fontSize: 12,
                          }}
                        >
                          <div>
                            <span style={{ fontWeight: 700 }}>{rec.leadName || rec.leadCode}</span>
                            <span style={{ color: '#64748b', marginLeft: 8 }}>({rec.telecaller || 'Agent'})</span>
                          </div>
                          <a
                            href={rec.downloadUrl}
                            download
                            target="_blank"
                            rel="noreferrer"
                            className="cl-btn-pdf"
                            style={{ padding: '2px 8px', fontSize: 11 }}
                          >
                            <Download size={11} /> Download
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
