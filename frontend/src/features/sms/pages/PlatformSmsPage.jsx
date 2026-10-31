/**
 * frontend/src/features/sms/pages/PlatformSmsPage.jsx
 *
 * Super Admin -> Communication -> SMS.
 * Every client company is listed. Companies with the SMS module turned on get
 * one SMS account and the message templates their team can send.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText, Search, AlertCircle, CheckCircle2, PauseCircle, PlayCircle, Loader2, Building2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useSmsSetupStore } from '../store/useSmsSetupStore';
import { SetupStatusPill } from '../components/SmsStatus';
import SmsAccountForm from '../components/SmsAccountForm';
import SmsTemplateManager from '../components/SmsTemplateManager';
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

const SETUP_STEPS = [
  'Turn on SMS for the company in Module Assignment.',
  "Enter the company's auth key and approved sender name, then save. We check the details right away.",
  'Add the approved message templates the team is allowed to send.',
  'The company admin turns on SMS from Settings → Integrations and can send a test message.',
];

export default function PlatformSmsPage() {
  const { tenants, selectedTenantId, setup, isLoadingTenants, isLoadingSetup, isSaving, error, loadPage, selectTenant, setPaused } = useSmsSetupStore();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('account');

  useEffect(() => { loadPage(); }, [loadPage]);

  const visibleTenants = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? tenants.filter((t) => `${t.tenantName} ${t.companyCode}`.toLowerCase().includes(term)) : tenants;
  }, [tenants, search]);

  const config = setup?.config;

  const togglePause = async () => {
    const paused = config.status !== 'suspended';
    const result = await setPaused(paused);
    if (result.success) toast.success(paused ? 'SMS paused for this company.' : 'SMS resumed for this company.');
    else toast.error(result.error);
  };

  return (
    <main className="sms-page">
      <section className="sms-page-head">
        <div>
          <span className="eyebrow">COMMUNICATION</span>
          <h1>SMS</h1>
          <p>Set up text messaging for each company. Every company uses one SMS account and sender name.</p>
        </div>
      </section>

      {error && <div className="sms-notice tone-red"><AlertCircle size={16} /><span>{error}</span></div>}

      {isLoadingTenants ? (
        <section className="card sms-empty"><Loader2 size={22} className="sms-spin" /><span>Loading companies…</span></section>
      ) : tenants.length === 0 ? (
        <section className="card sms-empty">
          <Building2 size={30} />
          <strong>No companies yet</strong>
          <span>Companies you create will appear here.</span>
        </section>
      ) : (
        <div className="sms-setup">
          <aside className="card sms-company-list" aria-label="Companies">
            <header>
              <h2>Companies</h2>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: 11, top: 12, color: '#94a3b8' }} />
                <input className="sms-input" style={{ paddingLeft: 32 }} placeholder="Search companies" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </header>
            <div className="sms-company-items">
              {visibleTenants.map((tenant) => (
                <button type="button" key={tenant.tenantId} className={`sms-company ${tenant.tenantId === selectedTenantId ? 'active' : ''}`} onClick={() => { setTab('account'); selectTenant(tenant.tenantId); }}>
                  <div className="sms-company-row"><strong>{tenant.tenantName}</strong><SetupStatusPill status={tenant.status} /></div>
                  <span className="meta">
                    {!tenant.smsEnabled
                      ? 'SMS not turned on in Module Assignment'
                      : `${tenant.senderId ? `Sender ${tenant.senderId} · ` : ''}${tenant.templateCount} ${tenant.templateCount === 1 ? 'template' : 'templates'}`}
                  </span>
                </button>
              ))}
              {visibleTenants.length === 0 && <div className="sms-empty" style={{ padding: 24 }}>No companies match your search.</div>}
            </div>
          </aside>

          <section className="card sms-panel">
            {isLoadingSetup || !setup ? (
              <div className="sms-empty"><Loader2 size={22} className="sms-spin" /><span>Loading…</span></div>
            ) : !setup.smsEnabled ? (
              <>
                <div className="sms-panel-head">
                  <div><h2>{setup.tenant.tenantName}</h2><p>SMS is not included for this company</p></div>
                  <SetupStatusPill status="not_enabled" />
                </div>
                <div className="sms-notice tone-amber">
                  <AlertCircle size={16} />
                  <span>
                    Turn on <b>Communication → SMS</b> for this company in Module Assignment, then come back here to set it up.
                    {' '}<Link to="/platform/modules?tab=assignment">Open Module Assignment</Link>
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="sms-panel-head">
                  <div>
                    <h2>{setup.tenant.tenantName}</h2>
                    <p>{config ? `${config.providerName} · Sender ${config.senderId}` : 'SMS not set up yet'}</p>
                  </div>
                  <div className="sms-actions">
                    <SetupStatusPill status={config?.status || 'not_set_up'} />
                    {config && config.status === 'validated' && (
                      <button type="button" className="sms-btn sms-btn-primary sms-btn-sm" disabled={isSaving} onClick={async () => {
                        const res = await setPaused(false);
                        if (res.success) toast.success('SMS is now active for this company.');
                        else toast.error(res.error);
                      }}>
                        <PlayCircle size={14} /> Turn on SMS
                      </button>
                    )}
                    {config && ['active', 'suspended'].includes(config.status) && (
                      <button type="button" className="sms-btn sms-btn-light sms-btn-sm" disabled={isSaving} onClick={togglePause}>
                        {config.status === 'suspended' ? <><PlayCircle size={14} /> Resume</> : <><PauseCircle size={14} /> Pause</>}
                      </button>
                    )}
                  </div>
                </div>

                <StatusNotice config={config} />

                <nav className="sms-tabs" role="tablist">
                  <button type="button" role="tab" aria-selected={tab === 'account'} className={tab === 'account' ? 'active' : ''} onClick={() => setTab('account')}>SMS account</button>
                  <button type="button" role="tab" aria-selected={tab === 'templates'} className={tab === 'templates' ? 'active' : ''} onClick={() => setTab('templates')}>
                    Message templates ({(setup.templates || []).length})
                  </button>
                </nav>

                {tab === 'account' ? (
                  <>
                    <SmsAccountForm />
                    <div className="sms-section" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
                      <h3><MessageSquareText size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />How setup works</h3>
                      <ol className="sms-steps">{SETUP_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
                    </div>
                  </>
                ) : (
                  <SmsTemplateManager />
                )}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
