/**
 * frontend/src/features/sms/pages/PlatformSmsPage.jsx
 *
 * Super Admin -> Communication -> SMS.
 * Every client company is listed. Companies with the SMS module turned on get
 * one SMS account and the message templates their team can send.
 *
 * Layout: a company switchboard. Directory on the left (search + status
 * filter); on the right the selected company with a four-step setup tracker,
 * its status and the account / templates views.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquareText, Search, AlertCircle, CheckCircle2, PauseCircle, PlayCircle, Loader2, Building2,
  Blocks, KeyRound, FileText, Radio, Check,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useSmsSetupStore } from '../store/useSmsSetupStore';
import { SetupStatusPill } from '../components/SmsStatus';
import SmsAccountForm from '../components/SmsAccountForm';
import SmsTemplateManager from '../components/SmsTemplateManager';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { Avatar } from '../../../components/ui/Avatar';
import '../sms.css';

function StatusNotice({ config }) {
  if (!config) {
    return <div className="sms-notice tone-blue"><AlertCircle size={16} /><span>Enter this company's SMS account details to get started.</span></div>;
  }
  switch (config.status) {
    case 'active':
      return <div className="sms-notice tone-green"><CheckCircle2 size={16} /><span>SMS is on. This company's team can send messages.</span></div>;
    case 'validated':
      return <div className="sms-notice tone-blue"><CheckCircle2 size={16} /><span>Everything works. The company admin can now turn on SMS from Settings → Integrations.</span></div>;
    case 'suspended':
      return <div className="sms-notice tone-amber"><PauseCircle size={16} /><span>SMS is paused. This company cannot send messages until you resume it.</span></div>;
    case 'error':
      return <div className="sms-notice tone-red"><AlertCircle size={16} /><span>{config.lastError || 'The account check failed. Please review the details.'}</span></div>;
    default:
      return <div className="sms-notice tone-amber"><AlertCircle size={16} /><span>The account has not been checked yet. Save it to run a check.</span></div>;
  }
}

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'on', label: 'On' },
  { value: 'attention', label: 'Attention' },
  { value: 'off', label: 'Not included' },
];

const matchesFilter = (tenant, filter) => {
  if (filter === 'on') return tenant.status === 'active';
  if (filter === 'attention') return ['error', 'suspended', 'draft', 'not_set_up'].includes(tenant.status) && tenant.smsEnabled;
  if (filter === 'off') return !tenant.smsEnabled;
  return true;
};

/** The four setup milestones, derived from what the server already reports. */
function setupSteps(setup) {
  const config = setup?.config;
  const activeTemplates = (setup?.templates || []).filter((t) => t.isActive).length;
  return [
    { key: 'module', icon: Blocks, title: 'Module on', hint: 'Module Assignment', done: Boolean(setup?.smsEnabled) },
    { key: 'account', icon: KeyRound, title: 'Account checked', hint: config ? `${config.providerName} · ${config.senderId}` : 'Auth key + sender', done: Boolean(config && ['validated', 'active', 'suspended'].includes(config.status)) },
    { key: 'templates', icon: FileText, title: 'Templates', hint: `${activeTemplates} active`, done: activeTemplates > 0 },
    { key: 'live', icon: Radio, title: 'Live', hint: config?.status === 'suspended' ? 'Paused' : 'Admin turns it on', done: config?.status === 'active' },
  ];
}

export default function PlatformSmsPage() {
  const { tenants, selectedTenantId, setup, isLoadingTenants, isLoadingSetup, isSaving, error, loadPage, selectTenant, setPaused } = useSmsSetupStore();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [tab, setTab] = useState('account');

  useEffect(() => { loadPage(); }, [loadPage]);

  const counts = useMemo(() => ({
    all: tenants.length,
    on: tenants.filter((t) => matchesFilter(t, 'on')).length,
    attention: tenants.filter((t) => matchesFilter(t, 'attention')).length,
    off: tenants.filter((t) => matchesFilter(t, 'off')).length,
    ready: tenants.filter((t) => t.status === 'validated').length,
  }), [tenants]);

  const visibleTenants = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenants
      .filter((t) => matchesFilter(t, filter))
      .filter((t) => !term || `${t.tenantName} ${t.companyCode}`.toLowerCase().includes(term));
  }, [tenants, search, filter]);

  const config = setup?.config;
  const steps = setupSteps(setup);
  const doneCount = steps.filter((s) => s.done).length;

  const togglePause = async () => {
    const paused = config.status !== 'suspended';
    const result = await setPaused(paused);
    if (result.success) toast.success(paused ? 'SMS paused for this company.' : 'SMS resumed for this company.');
    else toast.error(result.error);
  };

  const turnOn = async () => {
    const res = await setPaused(false);
    if (res.success) toast.success('SMS is now active for this company.');
    else toast.error(res.error);
  };

  return (
    <div className="ui-page sx-page">
      <PageHeader
        variant="split"
        crumbs={['Communication', 'SMS']}
        title="SMS"
        subtitle="Set up text messaging for each company. Every company uses one SMS account and sender name."
        icon={MessageSquareText}
        context={(
          <dl className="sx-figures">
            <div><dt>Companies</dt><dd>{counts.all}</dd></div>
            <div><dt>SMS on</dt><dd className="is-ok">{counts.on}</dd></div>
            <div><dt>Ready</dt><dd className="is-info">{counts.ready}</dd></div>
            <div><dt>Attention</dt><dd className={counts.attention ? 'is-warn' : ''}>{counts.attention}</dd></div>
          </dl>
        )}
      />

      {error && <div className="sms-notice tone-red"><AlertCircle size={16} /><span>{error}</span></div>}

      {isLoadingTenants ? (
        <section className="ui-card sms-empty"><Loader2 size={22} className="sms-spin" /><span>Loading companies…</span></section>
      ) : tenants.length === 0 ? (
        <section className="ui-card sms-empty">
          <Building2 size={30} />
          <strong>No companies yet</strong>
          <span>Companies you create will appear here.</span>
        </section>
      ) : (
        <div className="sx-layout">
          <div className="ui-card ui-card--flush sx-directory" role="region" aria-label="Companies">
            <div className="sx-directory-head">
              <div className="ui-search sx-search">
                <Search size={15} />
                <input placeholder="Search companies" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search companies" />
              </div>
              <div className="sx-filters" role="group" aria-label="Filter companies">
                {FILTERS.map((f) => (
                  <button key={f.value} type="button" className={`sx-filter ${filter === f.value ? 'is-on' : ''}`} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
                    {f.label}<b>{counts[f.value]}</b>
                  </button>
                ))}
              </div>
            </div>
            <ul className="sx-companies">
              {visibleTenants.map((tenant) => {
                const on = tenant.tenantId === selectedTenantId;
                return (
                  <li key={tenant.tenantId}>
                    <button type="button" className={`sx-company ${on ? 'is-active' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => { setTab('account'); selectTenant(tenant.tenantId); }}>
                      <Avatar name={tenant.tenantName} accent={on} />
                      <span className="sx-company-text">
                        <b>{tenant.tenantName}</b>
                        <small>
                          {!tenant.smsEnabled
                            ? 'SMS not turned on'
                            : `${tenant.senderId ? `${tenant.senderId} · ` : ''}${tenant.templateCount} ${tenant.templateCount === 1 ? 'template' : 'templates'}`}
                        </small>
                      </span>
                      <SetupStatusPill status={tenant.status} />
                    </button>
                  </li>
                );
              })}
              {visibleTenants.length === 0 && <li className="sms-empty" style={{ padding: 24 }}>No companies match.</li>}
            </ul>
          </div>

          <section className="sx-panel" aria-live="polite">
            {isLoadingSetup || !setup ? (
              <div className="ui-card sms-empty"><Loader2 size={22} className="sms-spin" /><span>Loading…</span></div>
            ) : (
              <>
                <header className="ui-card sx-hero">
                  <div className="sx-hero-id">
                    <Avatar name={setup.tenant.tenantName} size="lg" accent />
                    <div>
                      <h2>{setup.tenant.tenantName}</h2>
                      <p>
                        {setup.tenant.companyCode ? <code>{setup.tenant.companyCode}</code> : null}
                        {!setup.smsEnabled ? 'SMS is not included for this company' : config ? `${config.providerName} · Sender ${config.senderId}` : 'SMS not set up yet'}
                      </p>
                    </div>
                  </div>
                  <div className="sms-actions">
                    <SetupStatusPill status={!setup.smsEnabled ? 'not_enabled' : config?.status || 'not_set_up'} />
                    {config && config.status === 'validated' && (
                      <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" disabled={isSaving} onClick={turnOn}><PlayCircle size={14} /> Turn on SMS</button>
                    )}
                    {config && ['active', 'suspended'].includes(config.status) && (
                      <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={isSaving} onClick={togglePause}>
                        {config.status === 'suspended' ? <><PlayCircle size={14} /> Resume</> : <><PauseCircle size={14} /> Pause</>}
                      </button>
                    )}
                  </div>

                  <ol className="sx-track" aria-label={`Setup progress: ${doneCount} of ${steps.length} done`}>
                    {steps.map(({ key, icon: Icon, title, hint, done }, i) => {
                      const current = !done && steps.slice(0, i).every((s) => s.done);
                      return (
                        <li key={key} className={`sx-step ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`}>
                          <span className="sx-step-icon">{done ? <Check size={15} strokeWidth={2.6} /> : <Icon size={15} />}</span>
                          <span className="sx-step-text"><b>{title}</b><small>{hint}</small></span>
                        </li>
                      );
                    })}
                  </ol>
                </header>

                {!setup.smsEnabled ? (
                  <div className="sms-notice tone-amber">
                    <AlertCircle size={16} />
                    <span>
                      Turn on <b>Communication → SMS</b> for this company in Module Assignment, then come back here to set it up.
                      {' '}<Link to="/platform/modules?tab=assignment">Open Module Assignment</Link>
                    </span>
                  </div>
                ) : (
                  <>
                    <StatusNotice config={config} />
                    <div className="sx-tabs">
                      <SegmentedTabs
                        label="SMS setup views"
                        value={tab}
                        onChange={setTab}
                        options={[
                          { value: 'account', label: 'SMS account', icon: KeyRound },
                          { value: 'templates', label: 'Message templates', icon: FileText, count: (setup.templates || []).length },
                        ]}
                      />
                    </div>
                    <div className="ui-card sx-body">
                      {tab === 'account' ? <SmsAccountForm /> : <SmsTemplateManager />}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
