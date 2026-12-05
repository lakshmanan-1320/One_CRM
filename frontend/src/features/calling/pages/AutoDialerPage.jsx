/**
 * frontend/src/features/calling/pages/AutoDialerPage.jsx
 *
 * Communication -> Auto Dialer. Upload a list (or add leads) to a campaign and
 * the phone service calls each number in turn, moving on when nobody answers.
 * Answered calls ring a team member who is online in the softphone.
 *   - Campaign console: totals + campaign rows with outcome bars
 *   - Campaign details: outcome breakdown, lists added, every number and its last result
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, ChevronRight, Download, FileSpreadsheet, Info, Loader2, PhoneForwarded, Plus, RefreshCw, Search, Upload, Users,
} from 'lucide-react';
import { toast } from 'react-toastify';
import Pagination from '../../../components/ui/Pagination';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Modal } from '../../../components/ui/Modal';
import { StatusChip } from '../../../components/ui/StatusChip';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { useDialerStore } from '../store/useDialerStore';
import DialerUploadDialog from '../components/DialerUploadDialog';
import {
  DIALER_CAMPAIGN_STATUS, DIALER_CONTACT_FILTERS, DIALER_CONTACT_STATUS, DIALER_UPLOAD_STATUS,
} from '../callStatus';
import '../calling.css';

const REFRESH_MS = 15000;
const TONE = { green: 'ok', blue: 'info', amber: 'warn', red: 'bad', gray: 'muted' };

const formatDate = (value) => (value
  ? new Date(value).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  : '—');

function Pill({ map, value }) {
  const meta = map[value] || { label: value || '—', tone: 'gray' };
  return <StatusChip tone={TONE[meta.tone] || 'muted'} label={meta.label} dot />;
}

/** Outcome groups shared by the bar, the legend and the detail breakdown. */
const outcomes = (stats) => [
  { key: 'connected', label: 'Connected', value: stats.connected, tone: 'ok' },
  { key: 'no-answer', label: 'No answer / busy', value: stats.noAnswer + stats.busy, tone: 'warn' },
  { key: 'failed', label: 'Failed / blocked', value: stats.failed + stats.blocked + stats.notSent, tone: 'bad' },
  { key: 'waiting', label: 'Waiting', value: stats.queued + stats.waiting, tone: 'info' },
];

/** Stacked bar: connected / no answer / failed / waiting. */
function ProgressBar({ stats, large = false }) {
  const total = stats.total || 0;
  if (!total) return <div className={`adx-bar is-empty ${large ? 'is-large' : ''}`} />;
  return (
    <div className={`adx-bar ${large ? 'is-large' : ''}`} role="img" aria-label={`${stats.connected} connected of ${total}`} title={`${stats.connected} connected of ${total}`}>
      {outcomes(stats).map(({ key, value, tone }) => (value > 0
        ? <span key={key} className={`is-${tone}`} style={{ width: `${(value / total) * 100}%` }} />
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

  const submit = async (event) => {
    event.preventDefault();
    const res = await createCampaign({ name: name.trim(), description: description.trim() || undefined });
    if (!res.success) { toast.error(res.error); return; }
    toast.success('Campaign created. Now add the numbers to call.');
    onCreated(res.campaign);
  };

  return (
    <Modal
      open={open}
      onClose={() => !isSaving && onClose()}
      closeOnBackdrop={!isSaving}
      title="New campaign"
      subtitle="You can add numbers from several files or from Leads to the same campaign."
      footer={<>
        <button type="button" className="ui-btn ui-btn--ghost" onClick={onClose} disabled={isSaving}>Cancel</button>
        <button type="submit" form="adx-new-campaign" className="ui-btn ui-btn--primary" disabled={isSaving || name.trim().length < 2}>
          {isSaving ? <Loader2 size={15} className="call-spin" /> : <Plus size={15} />} Create campaign
        </button>
      </>}
    >
      <form id="adx-new-campaign" className="adx-form" onSubmit={submit}>
        <label className="ui-field">
          <span className="ui-label">Campaign name *</span>
          <input className="ui-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={160}
            placeholder="e.g. November admissions follow-up" required />
        </label>
        <label className="ui-field">
          <span className="ui-label">Notes <em>(optional)</em></span>
          <input className="ui-input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500}
            placeholder="Who this list is for" />
        </label>
      </form>
    </Modal>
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
    <ul className="adx-campaigns">
      {campaigns.map((c) => {
        const rate = c.stats.total ? Math.round((c.stats.connected / c.stats.total) * 100) : 0;
        return (
          <li key={c.campaignId}>
            <button type="button" className={`adx-campaign ${c.status !== 'active' ? 'is-closed' : ''}`} onClick={() => onOpen(c.campaignId)}>
              <span className="adx-campaign-name">
                <b>{c.name}</b>
                <small>{c.description || `Created ${formatDate(c.createdAt)}${c.createdBy ? ` by ${c.createdBy}` : ''}`}</small>
              </span>
              <span className="adx-campaign-progress">
                <ProgressBar stats={c.stats} />
                <small>{c.stats.total.toLocaleString()} numbers · {c.stats.connected.toLocaleString()} connected</small>
              </span>
              <span className="adx-campaign-rate"><b>{rate}%</b><small>connect rate</small></span>
              <Pill map={DIALER_CAMPAIGN_STATUS} value={c.status} />
              <ChevronRight size={17} className="adx-chevron" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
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
  const detail = [
    { label: 'Connected', value: stats.connected, tone: 'ok' },
    { label: 'No answer', value: stats.noAnswer, tone: 'warn' },
    { label: 'Busy', value: stats.busy, tone: 'warn' },
    { label: 'Waiting', value: stats.queued + stats.waiting, tone: 'info' },
    { label: 'Failed / invalid', value: stats.failed + stats.notSent, tone: 'bad' },
    { label: 'Blocked (DNC)', value: stats.blocked, tone: 'bad' },
  ];

  return (
    <div className="adx-detail">
      <section className="ui-card adx-hero">
        <div className="adx-hero-top">
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm adx-back" onClick={onBack}><ArrowLeft size={14} /> All campaigns</button>
          <div className="adx-hero-actions">
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => refreshCampaign()}><RefreshCw size={14} /> Refresh</button>
            <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={!stats.total}
              onClick={async () => { const r = await downloadResults(campaign); if (!r.success) toast.error(r.error); }}>
              <Download size={14} /> Download results
            </button>
            {active && (
              <>
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setConfirmClose(true)}>Close campaign</button>
                <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => setUploadOpen(true)} disabled={!setup?.ready}>
                  <Upload size={14} /> Add numbers
                </button>
              </>
            )}
          </div>
        </div>
        <div className="adx-hero-title">
          <h2>{campaign.name}</h2>
          <Pill map={DIALER_CAMPAIGN_STATUS} value={campaign.status} />
        </div>
        <p className="adx-hero-sub">
          Created {formatDate(campaign.createdAt)}{campaign.createdBy ? ` by ${campaign.createdBy}` : ''}
          {campaign.lastPushedAt ? ` · last list sent ${formatDate(campaign.lastPushedAt)}` : ''}
        </p>
        <div className="adx-hero-meter">
          <div className="adx-hero-total"><b>{(stats.total || 0).toLocaleString()}</b><small>numbers</small></div>
          <div className="adx-hero-bar"><ProgressBar stats={stats} large /></div>
        </div>
        <dl className="adx-breakdown">
          {detail.map((d) => (
            <div key={d.label} className={`is-${d.tone}`}><dt><span />{d.label}</dt><dd>{(d.value || 0).toLocaleString()}</dd></div>
          ))}
        </dl>
      </section>

      <div className="call-notice tone-blue">
        <Info size={16} />
        <span>
          The phone service calls each number in turn and moves on when nobody answers; how often it retries is set in its calling
          schedule. Answered calls ring a team member who is <b>online and Ready</b> in the softphone. Results appear here as each call ends.
        </span>
      </div>

      {campaign.uploads.length > 0 && (
        <section className="ui-card adx-lists" aria-labelledby="adx-lists-title">
          <h3 id="adx-lists-title">Lists added</h3>
          <ol className="adx-uploads">
            {campaign.uploads.map((u) => (
              <li key={u.uploadId}>
                <span className="adx-upload-icon">{u.source === 'leads' ? <Users size={16} /> : <FileSpreadsheet size={16} />}</span>
                <span className="adx-upload-main">
                  <b>{u.source === 'leads' ? 'Leads picked on the Leads page' : u.fileName}</b>
                  <small>{formatDate(u.createdAt)}{u.createdBy ? ` · ${u.createdBy}` : ''}</small>
                  {u.error && <small className="dialer-error-text">{u.error}</small>}
                </span>
                <dl className="adx-upload-figures">
                  <div><dt>Added</dt><dd>{u.validRows.toLocaleString()}<small> / {u.totalRows.toLocaleString()}</small></dd></div>
                  <div><dt>Sent</dt><dd>{u.sentRows.toLocaleString()}</dd></div>
                  <div><dt>Skipped</dt><dd>{(u.invalidRows + u.duplicateRows).toLocaleString()}</dd></div>
                  <div><dt>New leads</dt><dd>{u.leadsCreated.toLocaleString()}</dd></div>
                </dl>
                <Pill map={DIALER_UPLOAD_STATUS} value={u.status} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="ui-card ui-card--flush adx-numbers" aria-label="Numbers">
        <div className="adx-numbers-head">
          <SegmentedTabs size="sm" label="Filter numbers" value={contactQuery.status} onChange={(value) => setContactQuery({ status: value })}
            options={DIALER_CONTACT_FILTERS.map((f) => ({ value: f.value, label: f.label }))} />
          <div className="ui-search adx-search">
            <Search size={14} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search number or name" aria-label="Search number or name" />
          </div>
        </div>

        {isLoadingContacts && !contacts.length ? (
          <div className="call-empty"><Loader2 size={20} className="call-spin" /> Loading numbers…</div>
        ) : contacts.length === 0 ? (
          <div className="call-empty">
            <strong>No numbers here</strong>
            <span>{stats.total ? 'Try another filter.' : 'Add numbers from an Excel or CSV file to start calling.'}</span>
          </div>
        ) : (
          <div className="ui-table-wrap adx-table">
            <table className="ui-table">
              <thead><tr><th>Number</th><th>Name</th><th>Result</th><th>Attempts</th><th>Last call</th><th>Details</th></tr></thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.contactId}>
                    <td className="adx-phone">{c.phone}</td>
                    <td>{c.leadId ? <Link to={`/module/leads/${c.leadId}`}>{c.name || c.leadName || 'Open lead'}</Link> : (c.name || '—')}</td>
                    <td><Pill map={DIALER_CONTACT_STATUS} value={c.status} /></td>
                    <td><span className="adx-attempts">{c.attempts}</span></td>
                    <td className="adx-muted">{formatDate(c.lastCalledAt)}</td>
                    <td className="adx-muted">{c.error || c.lastResult || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {contactsPagination.total > 0 && (
          <div className="adx-pages">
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
          </div>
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
    waiting: sum.waiting + c.stats.queued + c.stats.waiting, active: sum.active + (c.status === 'active' ? 1 : 0),
  }), { numbers: 0, connected: 0, waiting: 0, active: 0 }), [campaigns]);

  return (
    <div className="ui-page adx-page">
      <PageHeader
        variant="split"
        crumbs={['Communication', 'Auto Dialer']}
        title="Auto Dialer"
        subtitle="Upload a list and the phone service calls each number in turn. Answered calls ring a team member who is online."
        icon={PhoneForwarded}
        actions={!campaign ? <>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => refreshCampaigns()}><RefreshCw size={14} /> Refresh</button>
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => setNewOpen(true)} disabled={!setup?.ready}>
            <Plus size={14} /> New campaign
          </button>
        </> : null}
        context={!campaign && campaigns.length > 0 ? (
          <dl className="adx-figures">
            <div><dt>Active</dt><dd>{totals.active}<small>/{campaigns.length}</small></dd></div>
            <div><dt>Numbers</dt><dd>{totals.numbers.toLocaleString()}</dd></div>
            <div><dt>Connected</dt><dd className="is-ok">{totals.connected.toLocaleString()}</dd></div>
            <div><dt>Waiting</dt><dd className="is-info">{totals.waiting.toLocaleString()}</dd></div>
          </dl>
        ) : null}
      />

      {setup && !setup.ready && (
        <div className="call-notice tone-amber"><AlertCircle size={16} /><span>{setup.message}</span></div>
      )}
      {error && <div className="call-notice tone-red"><AlertCircle size={16} /><span>{error}</span></div>}

      {isLoadingCampaign ? (
        <div className="ui-card call-empty"><Loader2 size={20} className="call-spin" /> Opening campaign…</div>
      ) : campaign ? (
        <CampaignDetail setup={setup} onBack={() => { closeCampaign(); refreshCampaigns(); }} />
      ) : (
        <section className="ui-card ui-card--flush adx-console" aria-label="Campaigns">
          <header className="adx-console-head">
            <h2>Campaigns</h2>
            <div className="adx-legend" aria-hidden="true">
              <span><i className="is-ok" />Connected</span><span><i className="is-warn" />No answer / busy</span><span><i className="is-bad" />Failed</span><span><i className="is-info" />Waiting</span>
            </div>
          </header>
          {isLoadingCampaigns ? (
            <div className="call-empty"><Loader2 size={20} className="call-spin" /> Loading campaigns…</div>
          ) : (
            <CampaignList campaigns={campaigns} onOpen={openCampaign} />
          )}
        </section>
      )}

      <NewCampaignDialog open={newOpen} onClose={() => setNewOpen(false)}
        onCreated={(created) => { setNewOpen(false); openCampaign(created.campaignId); }} />
    </div>
  );
}
