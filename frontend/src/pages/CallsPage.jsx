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
  Rows3,
  Table2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { getCallLogs, getCallLogsFilters, bulkDownloadRecordings, getCallTimeline } from '../features/calling/services/callingService';
import CallRecordingPlayer from '../features/calling/components/CallRecordingPlayer';
import CallTimeline from '../features/calling/components/CallTimeline';
import { callStatusLabel, callStatusTone, ENDED_BY_LABEL, transferSummary } from '../features/calling/callStatus';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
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
  const [view, setView] = useState('list');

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

  const TONE = { green: 'ok', blue: 'info', amber: 'warn', red: 'bad', gray: 'muted' };
  const statusOf = (call) => String(call.status || call.outcome || 'missed').toLowerCase();
  const share = (n) => (kpi.total ? Math.round((n / kpi.total) * 100) : 0);
  const scopes = [
    { key: 'all', label: 'All calls', icon: PhoneCall, count: kpi.total, tone: 'accent' },
    { key: 'inbound', label: 'Inbound', icon: ArrowDownLeft, count: kpi.inbound, tone: 'ok' },
    { key: 'outbound', label: 'Outbound', icon: ArrowUpRight, count: kpi.outbound, tone: 'info' },
    { key: 'missed', label: 'Missed', icon: PhoneMissed, count: kpi.missed, tone: 'bad' },
  ];
  const inspected = view === 'list' ? (calls.find((c) => c.id === selectedCall?.id) || calls[0] || null) : null;

  const pager = pagination.total > 0 && (
    <div className="clx-pages">
      <span>{pagination.from}-{pagination.to} of {pagination.total} results</span>
      <div>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={pagination.page <= 1} onClick={() => fetchCalls(pagination.page - 1)}>Previous</button>
        {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
          let pNum = i + 1;
          if (pagination.totalPages > 5 && pagination.page > 3) {
            pNum = pagination.page - 2 + i;
            if (pNum > pagination.totalPages) pNum = pagination.totalPages - (4 - i);
          }
          return <button key={pNum} type="button" aria-current={pNum === pagination.page ? 'page' : undefined} className={`ui-btn ui-btn--sm ${pNum === pagination.page ? 'ui-btn--primary' : 'ui-btn--ghost'}`} onClick={() => fetchCalls(pNum)}>{pNum}</button>;
        })}
        {pagination.totalPages > 5 && pagination.page < pagination.totalPages - 2 && (
          <><span className="clx-ellipsis">…</span><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => fetchCalls(pagination.totalPages)}>{pagination.totalPages}</button></>
        )}
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={pagination.page >= pagination.totalPages} onClick={() => fetchCalls(pagination.page + 1)}>Next</button>
      </div>
    </div>
  );

  const inspector = (call, { compact = false } = {}) => {
    const statusKey = statusOf(call);
    const isOutbound = String(call.type || '').toLowerCase() === 'outbound';
    const { date, time } = formatDateTime(call.started_at || call.created_at);
    const transfer = transferSummary(call.transfer);
    return (
      <div className="clx-inspector">
        {!compact && (
          <header className="clx-insp-head">
            <Avatar name={call.lead_name || 'Unknown Lead'} size="lg" accent />
            <div>
              <h2>{call.lead_name || 'Unknown Lead'}</h2>
              <p>{call.lead_phone || call.call_phone || '—'} · <span className="clx-code">{call.lead_code || call.id}</span></p>
            </div>
          </header>
        )}
        <div className="clx-insp-status">
          <span className={`clx-dir ${isOutbound ? 'is-out' : 'is-in'}`}>{isOutbound ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}{isOutbound ? 'Outbound' : 'Inbound'}</span>
          <StatusChip tone={TONE[callStatusTone(statusKey)] || 'muted'} label={callStatusLabel(statusKey)} dot />
          <span className="clx-duration"><b>{formatSeconds(call.duration_seconds)}</b><small>duration</small></span>
        </div>
        {(transfer || call.end_reason) && (
          <p className="clx-insp-note">
            {transfer && <span className="clx-transfer">{transfer.conferenced ? <Users size={12} /> : <ArrowRightLeft size={12} />} {transfer.text}</span>}
            {call.end_reason && <span>{call.end_reason}</span>}
          </p>
        )}
        <dl className="clx-facts">
          <div><dt>Started</dt><dd>{date} {time}</dd></div>
          <div><dt>Ended by</dt><dd>{ENDED_BY_LABEL[call.ended_by] || '—'}</dd></div>
          <div><dt>Telecaller</dt><dd>{call.telecaller || '—'}</dd></div>
          <div><dt>Reporting manager</dt><dd>{call.manager || '—'}</dd></div>
          <div><dt>Caller ID</dt><dd>{call.caller_id || '—'}</dd></div>
          <div><dt>Dialer campaign</dt><dd>{call.campaign_id ? `Campaign #${call.campaign_id}` : 'None (Manual Call)'}</dd></div>
        </dl>
        {call.has_recording && (
          <div className="clx-recording">
            <span className="clx-label">Call recording</span>
            <CallRecordingPlayer callId={call.id} recordingUrl={call.recording_url} duration={Number(call.duration_seconds || 0)} />
          </div>
        )}
        <div className="clx-timeline">
          <span className="clx-label">Call timeline</span>
          <CallTimeline callId={call.id} loadTimeline={getCallTimeline} />
        </div>
        {call.lead_id && (
          <button type="button" className="ui-btn ui-btn--secondary clx-open-lead" onClick={() => { setSelectedCall(null); navigate(`/module/leads/${call.lead_id}`); }}>
            <ExternalLink size={14} /> Open Full Lead Timeline
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="ui-page clx-page">
      <PageHeader
        crumbs={['Communication', 'Call Logs']}
        title="Call Logs"
        subtitle="Every inbound and outbound call, its outcome, recording and timeline."
        icon={Phone}
        actions={<>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => window.print()} title="Print / Save filtered call list as PDF"><FileText size={14} /> Export PDF</button>
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => setBulkModalOpen(true)} title="Download recordings in bulk"><Download size={15} /> Bulk Download Recordings</button>
        </>}
      />

      <nav className="clx-scopes" aria-label="Call scope">
        {scopes.map(({ key, label, icon: Icon, count, tone }) => (
          <button key={key} type="button" className={`clx-scope is-${tone} ${activeScope === key ? 'is-active' : ''}`} aria-pressed={activeScope === key} onClick={() => setScope(key)}>
            <span className="clx-scope-icon"><Icon size={18} /></span>
            <span className="clx-scope-text"><small>{label}</small><b>{count}</b></span>
            {key !== 'all' && <span className="clx-scope-share"><i style={{ width: `${share(count)}%` }} /><small>{share(count)}%</small></span>}
          </button>
        ))}
      </nav>

      <section className="ui-card clx-filters" aria-label="Filters">
        <div className="ui-search clx-search"><Search size={15} /><input type="text" placeholder="Lead name, phone or code" aria-label="Search calls" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <label className="clx-field"><span>From</span><input type="date" className="ui-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
        <label className="clx-field"><span>To</span><input type="date" className="ui-input" value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
        <select className="ui-select" aria-label="Manager" value={managerId} onChange={(e) => setManagerId(e.target.value)}>
          <option value="">All Managers</option>
          {filterOptions.managers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
        </select>
        <select className="ui-select" aria-label="Telecaller" value={telecallerId} onChange={(e) => setTelecallerId(e.target.value)}>
          <option value="">All Telecallers</option>
          {filterOptions.telecallers.map((t) => <option key={t.user_id} value={t.user_id}>{t.name}</option>)}
        </select>
        <select className="ui-select" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {filterOptions.statuses.map((s) => <option key={s} value={s}>{callStatusLabel(s)}</option>)}
        </select>
        <select className="ui-select" aria-label="Campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
          <option value="">All Campaigns</option>
          {filterOptions.campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.name}</option>)}
        </select>
        {hasActiveFilters && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={handleResetFilters}><RotateCcw size={13} /> Reset</button>}
      </section>

      <section className="ui-card ui-card--flush clx-board">
        <header className="clx-board-head">
          <div><h2>{scopeTitle}</h2><span className="clx-records">{pagination.total} records found</span></div>
          <div className="clx-board-tools">
            <SegmentedTabs size="sm" label="View" value={view} onChange={(v) => { setSelectedCall(null); setView(v); }} options={[{ value: 'list', label: 'Inspector', icon: Rows3 }, { value: 'table', label: 'Table', icon: Table2 }]} />
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" onClick={() => fetchCalls(pagination.page)} disabled={loading} title="Refresh call statuses" aria-label="Refresh call statuses"><RefreshCw size={14} className={loading ? 'call-spin' : ''} /></button>
          </div>
        </header>

        {loading && !calls.length ? (
          <div className="clx-empty"><Loader2 size={24} className="call-spin" /><span>Loading call records…</span></div>
        ) : calls.length === 0 ? (
          <div className="clx-empty"><PhoneCall size={30} /><strong>No calls found</strong><span>Try adjusting your search filters or scope.</span></div>
        ) : view === 'list' ? (
          <div className="clx-split">
            <ul className="clx-history" aria-label="Call history">
              {calls.map((call) => {
                const statusKey = statusOf(call);
                const isOutbound = String(call.type || '').toLowerCase() === 'outbound';
                const { date, time } = formatDateTime(call.started_at || call.created_at);
                const on = inspected?.id === call.id;
                return (
                  <li key={call.id}>
                    <button type="button" className={`clx-call ${on ? 'is-active' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => setSelectedCall(call)}>
                      <span className={`clx-call-dir ${statusKey === 'missed' ? 'is-missed' : isOutbound ? 'is-out' : 'is-in'}`}>{statusKey === 'missed' ? <PhoneMissed size={15} /> : isOutbound ? <ArrowUpRight size={15} /> : <ArrowDownLeft size={15} />}</span>
                      <span className="clx-call-main"><b>{call.lead_name || 'Unknown Lead'}</b><small>{call.telecaller || '—'} · {date}, {time}</small></span>
                      <span className="clx-call-side"><span className={`clx-call-status tone-${TONE[callStatusTone(statusKey)] || 'muted'}`}>{callStatusLabel(statusKey)}</span><small>{Number(call.duration_seconds || 0) > 0 ? formatSeconds(call.duration_seconds) : '—'}</small></span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <aside className="clx-pane" aria-label="Call details">{inspected && inspector(inspected)}</aside>
          </div>
        ) : (
          <div className="ui-table-wrap clx-table">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>#</th><th>Date & Time</th><th>Code</th><th>Lead</th><th>Type</th><th>Status</th><th>Duration</th><th>Ended By</th><th>Recording</th><th>Manager</th><th>Telecaller</th><th>Dialer</th><th>Caller ID</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((call, idx) => {
                  const rowNumber = (pagination.page - 1) * pagination.limit + idx + 1;
                  const { date, time } = formatDateTime(call.started_at || call.created_at);
                  const isOutbound = String(call.type || '').toLowerCase() === 'outbound';
                  const statusKey = statusOf(call);
                  const transfer = transferSummary(call.transfer);
                  const durationSec = Number(call.duration_seconds || 0);
                  return (
                    <tr key={call.id}>
                      <td className="clx-muted">{rowNumber}</td>
                      <td><div className="clx-dt"><b>{date}</b><small>{time}</small></div></td>
                      <td><span className="clx-code">{call.lead_code || `IHCM-${String(call.lead_id || 0).slice(-5).padStart(5, '0')}`}</span></td>
                      <td><div className="clx-dt"><b>{call.lead_name || 'Unknown Lead'}</b><small>{call.lead_phone || call.call_phone || '—'}</small></div></td>
                      <td><span className={`clx-dir ${isOutbound ? 'is-out' : 'is-in'}`}>{isOutbound ? <ArrowUpRight size={12} /> : <ArrowDownLeft size={12} />}{isOutbound ? 'Outbound' : 'Inbound'}</span></td>
                      <td>
                        <div className="clx-status-cell">
                          <StatusChip tone={TONE[callStatusTone(statusKey)] || 'muted'} label={callStatusLabel(statusKey)} dot />
                          {transfer && <span className="clx-transfer" title={transfer.text}>{transfer.conferenced ? <Users size={11} /> : <ArrowRightLeft size={11} />} {transfer.text}</span>}
                          {call.end_reason && !(transfer && (/^Transferred to /i.test(call.end_reason) || /^3-Way Conference/i.test(call.end_reason) || /^3-way call/i.test(call.end_reason))) && <small className="clx-reason" title={call.end_reason}>{call.end_reason}</small>}
                        </div>
                      </td>
                      <td><span className={`clx-pill ${durationSec > 0 ? 'is-on' : ''}`}>{durationSec > 0 ? formatSeconds(durationSec) : '00:00:00'}</span></td>
                      <td className="clx-muted">{ENDED_BY_LABEL[call.ended_by] || '—'}</td>
                      <td>{call.has_recording ? <CallRecordingPlayer callId={call.id} recordingUrl={call.recording_url} duration={durationSec} /> : <span className="clx-muted">—</span>}</td>
                      <td><b className="clx-name">{call.manager || '—'}</b></td>
                      <td><b className="clx-name">{call.telecaller || '—'}</b></td>
                      <td className="clx-muted">{call.campaign_id ? `Campaign #${call.campaign_id}` : '—'}</td>
                      <td className="clx-nowrap">{call.caller_id || '—'}</td>
                      <td>
                        <div className="clx-actions">
                          <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => setSelectedCall(call)} title="View Call Details" aria-label="View Call Details"><Eye size={14} /></button>
                          {call.lead_id && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => navigate(`/module/leads/${call.lead_id}`)} title="Open Lead Timeline" aria-label="Open Lead Timeline"><ExternalLink size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pager}
      </section>

      <Modal
        open={view === 'table' && Boolean(selectedCall)}
        onClose={() => setSelectedCall(null)}
        drawer
        title={selectedCall ? `Call Details • ${selectedCall.lead_code || selectedCall.id}` : ''}
        subtitle={selectedCall ? `${selectedCall.lead_name || 'Unknown Lead'} · ${selectedCall.lead_phone || selectedCall.call_phone || '—'}` : ''}
      >
        {selectedCall && inspector(selectedCall, { compact: true })}
      </Modal>

      <Modal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        size="lg"
        title="Bulk Download Recordings"
        subtitle="Filter and export all call audio recordings for quality assurance or archiving."
        footer={<>
          <button type="button" className="ui-btn ui-btn--ghost" onClick={() => setBulkModalOpen(false)}>Cancel</button>
          <button type="button" className="ui-btn ui-btn--primary" onClick={handleBulkDownload} disabled={bulkLoading}>
            {bulkLoading ? <Loader2 size={14} className="call-spin" /> : <Download size={14} />}
            {bulkLoading ? 'Searching…' : 'Find Recordings'}
          </button>
        </>}
      >
        <div className="clx-bulk-grid">
          <label className="ui-field"><span className="ui-label">From Date</span><input type="date" className="ui-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
          <label className="ui-field"><span className="ui-label">To Date</span><input type="date" className="ui-input" value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
          <label className="ui-field"><span className="ui-label">Telecaller</span><select className="ui-select" value={telecallerId} onChange={(e) => setTelecallerId(e.target.value)}><option value="">All Telecallers</option>{filterOptions.telecallers.map((t) => <option key={t.user_id} value={t.user_id}>{t.name}</option>)}</select></label>
          <label className="ui-field"><span className="ui-label">Manager</span><select className="ui-select" value={managerId} onChange={(e) => setManagerId(e.target.value)}><option value="">All Managers</option>{filterOptions.managers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</select></label>
        </div>
        {bulkResult && (
          <div className="clx-bulk-result">
            <b>{bulkResult.count} Recordings Found</b>
            {bulkResult.count === 0 ? (
              <span className="clx-muted">No call recordings matched the selected date and team filters.</span>
            ) : (
              <ul>
                {bulkResult.recordings.map((rec) => (
                  <li key={rec.id}>
                    <span><b>{rec.leadName || rec.leadCode}</b> <small>({rec.telecaller || 'Agent'})</small></span>
                    <a href={rec.downloadUrl} download target="_blank" rel="noreferrer" className="ui-btn ui-btn--secondary ui-btn--sm"><Download size={12} /> Download</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
