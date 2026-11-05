/**
 * frontend/src/features/calling/pages/AutoDialerPage.jsx
 *
 * Communication -> Auto Dialer. Upload a list (or add leads) to a campaign and
 * the phone service calls each number in turn, moving on when nobody answers.
 * Answered calls ring a team member who is online in the softphone.
 *   - Campaign list with progress
 *   - Campaign details: progress, uploads, every number and its last result
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, Download, Info, Loader2, PhoneForwarded, Plus, RefreshCw, Search, Upload, X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import Pagination from '../../../components/ui/Pagination';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useDialerStore } from '../store/useDialerStore';
import DialerUploadDialog from '../components/DialerUploadDialog';
import {
  DIALER_CAMPAIGN_STATUS, DIALER_CONTACT_FILTERS, DIALER_CONTACT_STATUS, DIALER_UPLOAD_STATUS,
} from '../callStatus';
import '../calling.css';

const REFRESH_MS = 15000;

const formatDate = (value) => (value
  ? new Date(value).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  : '—');

function Pill({ map, value }) {
  const meta = map[value] || { label: value || '—', tone: 'gray' };
  return <span className={`call-pill tone-${meta.tone}`}>{meta.label}</span>;
}

/** Stacked bar: connected / no answer / busy / failed / waiting. */
function ProgressBar({ stats }) {
  const total = stats.total || 0;
  if (!total) return <div className="dialer-bar empty" />;
  const parts = [
    ['connected', stats.connected],
    ['no-answer', stats.noAnswer + stats.busy],
    ['failed', stats.failed + stats.blocked + stats.notSent],
  ];
  return (
    <div className="dialer-bar" title={`${stats.connected} connected of ${total}`}>
      {parts.map(([key, count]) => (count > 0
        ? <span key={key} className={`part ${key}`} style={{ width: `${(count / total) * 100}%` }} />
        : null))}
    </div>
  );
}

function NewCampaignDialog({ open, onClose, onCreated }) {
  const createCampaign = useDialerStore((s) => s.createCampaign);
  const isSaving = useDialerStore((s) => s.isSaving);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  useEffect(() => { if (open) { setName(''); setDescription(''); } }, [open]);
  if (!open) return null;

  const submit = async (event) => {
    event.preventDefault();
    const res = await createCampaign({ name: name.trim(), description: description.trim() || undefined });
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Campaign created. Now add the numbers to call.');
    onCreated(res.campaign);
  };

  return (
    <div className="call-modal-overlay" role="presentation" onClick={() => !isSaving && onClose()}>
      <form className="call-modal" style={{ maxWidth: 480 }} role="dialog" aria-modal="true" aria-labelledby="new-campaign-title"
        onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="call-modal-head">
          <h3 id="new-campaign-title"><PhoneForwarded size={18} style={{ color: 'var(--accent, #ea580c)' }} /> New campaign</h3>
          <button type="button" className="call-modal-close" onClick={onClose} disabled={isSaving} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="call-modal-body" style={{ display: 'grid', gap: 12 }}>
          <label className="call-field">
            <span className="call-field-label">Campaign name *</span>
            <input className="call-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={160}
              placeholder="e.g. November admissions follow-up" required autoFocus />
          </label>
          <label className="call-field">
            <span className="call-field-label">Notes <span style={{ fontWeight: 400, color: '#94a3b8' }}>(optional)</span></span>
            <input className="call-input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500}
              placeholder="Who this list is for" />
          </label>
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
            You can add numbers from several files or from Leads to the same campaign.
          </p>
        </div>
        <div className="call-modal-foot">
          <button type="button" className="call-btn call-btn-light" onClick={onClose} disabled={isSaving}>Cancel</button>
          <button type="submit" className="call-btn call-btn-orange" disabled={isSaving || name.trim().length < 2}>
            {isSaving ? <Loader2 size={15} className="call-spin" /> : <Plus size={15} />} Create campaign
          </button>
        </div>
      </form>
    </div>
  );
}

function CampaignList({ campaigns, onOpen }) {
  if (!campaigns.length) {
    return (
      <div className="call-empty">
        <PhoneForwarded size={30} />
        <strong>No campaigns yet</strong>
        <span>Create a campaign, then upload an Excel or CSV list of numbers to call.</span>
      </div>
    );
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="call-table dialer-table">
        <thead>
          <tr><th>Campaign</th><th>Numbers</th><th style={{ minWidth: 180 }}>Progress</th><th>Connected</th><th>Status</th><th>Created</th><th /></tr>
        </thead>
        <tbody>
          {campaigns.map((c) => (
            <tr key={c.campaignId} className="clickable" onClick={() => onOpen(c.campaignId)}>
              <td><b>{c.name}</b>{c.description && <div className="muted" style={{ fontSize: 12 }}>{c.description}</div>}</td>
              <td>{c.stats.total.toLocaleString()}</td>
              <td><ProgressBar stats={c.stats} /></td>
              <td>{c.stats.connected.toLocaleString()}</td>
              <td><Pill map={DIALER_CAMPAIGN_STATUS} value={c.status} /></td>
              <td>{formatDate(c.createdAt)}{c.createdBy && <div className="muted" style={{ fontSize: 12 }}>{c.createdBy}</div>}</td>
              <td><button type="button" className="call-btn call-btn-light call-btn-sm">Open</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatTile({ label, value, tone }) {
  return (
    <div className={`dialer-stat tone-${tone || 'gray'}`}>
      <span>{label}</span>
      <b>{(value || 0).toLocaleString()}</b>
    </div>
  );
}

function CampaignDetail({ setup, onBack }) {
  const {
    campaign, contacts, contactsPagination, contactQuery, isLoadingContacts, isSaving,
    setContactQuery, refreshCampaign, archiveCampaign, downloadResults,
  } = useDialerStore();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [search, setSearch] = useState(contactQuery.search);

  // Keep progress fresh while numbers are being sent or waiting for calls.
  const busy = campaign && (campaign.stats.queued > 0 || campaign.stats.waiting > 0
    || campaign.uploads.some((u) => ['queued', 'sending'].includes(u.status)));
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(() => refreshCampaign(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [busy, refreshCampaign]);

  useEffect(() => {
    const timer = setTimeout(() => { if (search !== contactQuery.search) setContactQuery({ search }); }, 400);
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!campaign) return null;
  const { stats } = campaign;
  const active = campaign.status === 'active';

  return (
    <div className="call-page" style={{ gap: 14 }}>
      <div className="dialer-detail-head">
        <div>
          <button type="button" className="dialer-back" onClick={onBack}><ArrowLeft size={14} /> All campaigns</button>
          <h2>{campaign.name} <Pill map={DIALER_CAMPAIGN_STATUS} value={campaign.status} /></h2>
          <p className="muted">
            Created {formatDate(campaign.createdAt)}{campaign.createdBy ? ` by ${campaign.createdBy}` : ''}
            {campaign.lastPushedAt ? ` · last list sent ${formatDate(campaign.lastPushedAt)}` : ''}
          </p>
        </div>
        <div className="call-actions">
          <button type="button" className="call-btn call-btn-light" onClick={() => refreshCampaign()}><RefreshCw size={14} /> Refresh</button>
          <button type="button" className="call-btn call-btn-light" disabled={!stats.total}
            onClick={async () => { const r = await downloadResults(campaign); if (!r.success) toast.error(r.error); }}>
            <Download size={14} /> Download results
          </button>
          {active && (
            <>
              <button type="button" className="call-btn call-btn-light" onClick={() => setConfirmClose(true)}>Close campaign</button>
              <button type="button" className="call-btn call-btn-orange" onClick={() => setUploadOpen(true)} disabled={!setup?.ready}>
                <Upload size={14} /> Add numbers
              </button>
            </>
          )}
        </div>
      </div>

      <div className="dialer-stats">
        <StatTile label="Numbers" value={stats.total} />
        <StatTile label="Waiting" value={stats.queued + stats.waiting} tone="blue" />
        <StatTile label="Connected" value={stats.connected} tone="green" />
        <StatTile label="No answer" value={stats.noAnswer} tone="amber" />
        <StatTile label="Busy" value={stats.busy} tone="amber" />
        <StatTile label="Failed / invalid" value={stats.failed + stats.notSent} tone="red" />
        <StatTile label="Blocked (DNC)" value={stats.blocked} tone="red" />
      </div>

      <div className="call-notice tone-blue">
        <Info size={16} />
        <span>
          The phone service calls each number in turn and moves on when nobody answers; how often it retries is set in its calling
          schedule. Answered calls ring a team member who is <b>online and Ready</b> in the softphone. Results appear here as each call ends.
        </span>
      </div>

      {campaign.uploads.length > 0 && (
        <section className="card" style={{ padding: 16, display: 'grid', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 14 }}>Lists added</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="call-table">
              <thead><tr><th>List</th><th>Status</th><th>Added</th><th>Sent</th><th>Skipped</th><th>New leads</th><th>When</th></tr></thead>
              <tbody>
                {campaign.uploads.map((u) => (
                  <tr key={u.uploadId}>
                    <td>{u.source === 'leads' ? 'Leads picked on the Leads page' : u.fileName}</td>
                    <td>
                      <Pill map={DIALER_UPLOAD_STATUS} value={u.status} />
                      {u.error && <div className="dialer-error-text">{u.error}</div>}
                    </td>
                    <td>{u.validRows.toLocaleString()} of {u.totalRows.toLocaleString()}</td>
                    <td>{u.sentRows.toLocaleString()}</td>
                    <td>{(u.invalidRows + u.duplicateRows).toLocaleString()}</td>
                    <td>{u.leadsCreated.toLocaleString()}</td>
                    <td>{formatDate(u.createdAt)}{u.createdBy && <div className="muted" style={{ fontSize: 12 }}>{u.createdBy}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card" style={{ padding: 16, display: 'grid', gap: 12 }}>
        <div className="dialer-contacts-head">
          <div className="call-tabs" style={{ borderBottom: 0 }}>
            {DIALER_CONTACT_FILTERS.map((f) => (
              <button key={f.value || 'all'} type="button" className={contactQuery.status === f.value ? 'active' : ''}
                onClick={() => setContactQuery({ status: f.value })}>{f.label}</button>
            ))}
          </div>
          <label className="dialer-search">
            <Search size={14} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search number or name" />
          </label>
        </div>

        {isLoadingContacts && !contacts.length ? (
          <div className="call-empty"><Loader2 size={20} className="call-spin" /> Loading numbers…</div>
        ) : contacts.length === 0 ? (
          <div className="call-empty">
            <strong>No numbers here</strong>
            <span>{stats.total ? 'Try another filter.' : 'Add numbers from an Excel or CSV file to start calling.'}</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="call-table">
              <thead><tr><th>Number</th><th>Name</th><th>Result</th><th>Attempts</th><th>Last call</th><th>Details</th></tr></thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.contactId}>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{c.phone}</td>
                    <td>{c.leadId ? <Link to={`/module/leads/${c.leadId}`}>{c.name || c.leadName || 'Open lead'}</Link> : (c.name || '—')}</td>
                    <td><Pill map={DIALER_CONTACT_STATUS} value={c.status} /></td>
                    <td>{c.attempts}</td>
                    <td>{formatDate(c.lastCalledAt)}</td>
                    <td className="muted" style={{ fontSize: 12 }}>{c.error || c.lastResult || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {contactsPagination.total > 0 && (
          <Pagination
            currentPage={contactsPagination.page}
            totalPages={contactsPagination.totalPages}
            totalItems={contactsPagination.total}
            limit={contactsPagination.limit}
            limitOptions={[25, 50, 100]}
            onPageChange={(page) => setContactQuery({ page })}
            onLimitChange={(limit) => setContactQuery({ limit })}
            isLoading={isLoadingContacts}
          />
        )}
      </section>

      <DialerUploadDialog open={uploadOpen} campaign={campaign} setup={setup} onClose={() => setUploadOpen(false)} />
      <ConfirmDialog open={confirmClose} title="Close this campaign?" confirmLabel="Close campaign" loading={isSaving}
        onCancel={() => setConfirmClose(false)}
        onConfirm={async () => {
          const r = await archiveCampaign(campaign.campaignId);
          setConfirmClose(false);
          if (r.success) toast.success('Campaign closed. No more numbers can be added.');
          else toast.error(r.error);
        }}>
        No more numbers can be added to it. Numbers already sent to the phone service may still be called;
        to stop those right away, ask your phone service administrator to stop the campaign.
      </ConfirmDialog>
    </div>
  );
}

export default function AutoDialerPage() {
  const {
    setup, campaigns, campaign, isLoadingCampaigns, isLoadingCampaign, error,
    loadPage, openCampaign, closeCampaign, refreshCampaigns,
  } = useDialerStore();
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => { loadPage(); return () => closeCampaign(); }, [loadPage, closeCampaign]);

  const totals = useMemo(() => campaigns.reduce((sum, c) => ({
    numbers: sum.numbers + c.stats.total, connected: sum.connected + c.stats.connected,
  }), { numbers: 0, connected: 0 }), [campaigns]);

  return (
    <main className="call-page">
      <section className="call-page-head dialer-page-head">
        <div>
          <span className="eyebrow">COMMUNICATION</span>
          <h1>Auto Dialer</h1>
          <p>Upload a list and the phone service calls each number in turn. Answered calls ring a team member who is online.</p>
        </div>
        {!campaign && (
          <div className="call-actions">
            <button type="button" className="call-btn call-btn-light" onClick={() => refreshCampaigns()}><RefreshCw size={14} /> Refresh</button>
            <button type="button" className="call-btn call-btn-orange" onClick={() => setNewOpen(true)} disabled={!setup?.ready}>
              <Plus size={14} /> New campaign
            </button>
          </div>
        )}
      </section>

      {setup && !setup.ready && (
        <div className="call-notice tone-amber"><AlertCircle size={16} /><span>{setup.message}</span></div>
      )}
      {error && <div className="call-notice tone-red"><AlertCircle size={16} /><span>{error}</span></div>}

      {isLoadingCampaign ? (
        <div className="call-empty"><Loader2 size={20} className="call-spin" /> Opening campaign…</div>
      ) : campaign ? (
        <CampaignDetail setup={setup} onBack={() => { closeCampaign(); refreshCampaigns(); }} />
      ) : (
        <section className="card" style={{ padding: 16, display: 'grid', gap: 12 }}>
          {campaigns.length > 0 && (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {campaigns.length} campaign{campaigns.length === 1 ? '' : 's'} · {totals.numbers.toLocaleString()} numbers ·{' '}
              {totals.connected.toLocaleString()} connected
            </p>
          )}
          {isLoadingCampaigns ? (
            <div className="call-empty"><Loader2 size={20} className="call-spin" /> Loading campaigns…</div>
          ) : (
            <CampaignList campaigns={campaigns} onOpen={openCampaign} />
          )}
        </section>
      )}

      <NewCampaignDialog open={newOpen} onClose={() => setNewOpen(false)}
        onCreated={(created) => { setNewOpen(false); openCampaign(created.campaignId); }} />
    </main>
  );
}
