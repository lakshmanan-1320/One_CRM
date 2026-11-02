/**
 * frontend/src/features/calling/pages/PlatformCallingPage.jsx
 *
 * Super Admin -> Communication -> Calling.
 * Per company: the TCN phone account (Client ID / Secret, region), the caller
 * lines customers see, and who in the company has connected their phone login.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, Building2, CheckCircle2, Copy, Loader2, PauseCircle, Phone, PlayCircle, Plus, Save, Search, Trash2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useCallingStore } from '../store/useCallingStore';
import { SetupStatusPill } from '../components/CallingIntegrationCard';
import '../calling.css';

const emptyAccount = (config, defaults) => ({
  clientId: config?.clientId || '',
  clientSecret: '',
  defaultCountryCode: config?.defaultCountryCode || '91',
  countrySid: config?.countrySid || '10',
  authUrl: config?.authUrl || defaults?.authUrl || '',
  tokenUrl: config?.tokenUrl || defaults?.tokenUrl || '',
  apiBaseUrl: config?.apiBaseUrl || defaults?.apiBaseUrl || '',
  sipDomain: config?.sipDomain || defaults?.sipDomain || '',
  audience: config?.audience || '',
  redirectUri: config?.redirectUri || '',
});

function StatusNotice({ setup }) {
  const config = setup.config;
  if (!config) return <div className="call-notice tone-blue"><AlertCircle size={16} /><span>Enter this company's TCN phone account to get started.</span></div>;
  switch (config.status) {
    case 'active':
      return <div className="call-notice tone-green"><CheckCircle2 size={16} /><span>Calling is on. Team members connect their own phone login from My Profile.</span></div>;
    case 'ready':
      return <div className="call-notice tone-blue"><CheckCircle2 size={16} /><span>Ready. The company admin can turn on Calling from Settings → Integrations.</span></div>;
    case 'suspended':
      return <div className="call-notice tone-amber"><PauseCircle size={16} /><span>Calling is paused. This company cannot make calls until you resume it.</span></div>;
    default:
      return <div className="call-notice tone-amber"><AlertCircle size={16} /><span>Add at least one caller line to finish setup.</span></div>;
  }
}

function AccountTab() {
  const { setup, isSaving, saveConfig, removeConfig } = useCallingStore();
  const [form, setForm] = useState(() => emptyAccount(setup.config, setup.defaults));
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => { setForm(emptyAccount(setup.config, setup.defaults)); }, [setup.tenant.tenantId, setup.config?.updatedAt]);

  const update = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const result = await saveConfig({ ...form, clientSecret: form.clientSecret.trim() });
    if (result.success) toast.success('Phone account saved.');
    else toast.error(result.error);
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(setup.appCallbackUrl); toast.success('Address copied.'); } catch { toast.error('Could not copy.'); }
  };
  const usesOtherSite = Boolean(form.redirectUri) && form.redirectUri !== setup.appCallbackUrl;

  const remove = async () => {
    const result = await removeConfig();
    setConfirmRemove(false);
    if (result.success) toast.success('Phone account removed.');
    else toast.error(result.error);
  };

  return (
    <form className="call-section" onSubmit={submit}>
      <div className="call-grid">
        <label className="call-field">
          Client ID
          <input className="call-input" value={form.clientId} onChange={update('clientId')} required placeholder="From Cleartouch / TCN" autoComplete="off" />
        </label>
        <label className="call-field">
          Client Secret
          <input className="call-input" type="password" value={form.clientSecret} onChange={update('clientSecret')} autoComplete="new-password"
            required={!setup.config?.hasClientSecret}
            placeholder={setup.config?.hasClientSecret ? 'Saved securely — enter only to replace' : 'From Cleartouch / TCN'} />
        </label>
        <label className="call-field">
          Country code
          <input className="call-input" value={form.defaultCountryCode} onChange={update('defaultCountryCode')} maxLength={4} required />
          <small>91 for India.</small>
        </label>
        <label className="call-field">
          TCN country ID
          <input className="call-input" value={form.countrySid} onChange={update('countrySid')} maxLength={6} required />
          <small>10 for India. Ask TCN for other countries.</small>
        </label>

        <label className="call-field full">
          Sign-in return address (redirect URL registered with TCN)
          <input className="call-input" value={form.redirectUri} onChange={update('redirectUri')} placeholder={setup.appCallbackUrl} />
          <small>Enter exactly the redirect URL TCN registered for this Client ID. Leave blank to use this app's own address below. TCN does not accept localhost addresses.</small>
        </label>
        <div className="call-field full">
          This app's own sign-in address
          <div className="call-copy"><code>{setup.appCallbackUrl}</code><button type="button" className="call-btn call-btn-light call-btn-sm" onClick={copy}><Copy size={13} /> Copy</button></div>
          {usesOtherSite && <small>The redirect URL above belongs to another site. That site must forward TCN's answer to this address (an Insight CRM "relay"), or the sign-in will end there instead of here.</small>}
        </div>

        <details className="call-advanced full">
          <summary>Region settings (change only if TCN tells you to)</summary>
          <div className="call-grid" style={{ marginTop: 12 }}>
            <label className="call-field">Sign-in page<input className="call-input" value={form.authUrl} onChange={update('authUrl')} /></label>
            <label className="call-field">Token address<input className="call-input" value={form.tokenUrl} onChange={update('tokenUrl')} /></label>
            <label className="call-field">API address<input className="call-input" value={form.apiBaseUrl} onChange={update('apiBaseUrl')} /></label>
            <label className="call-field">Voice server<input className="call-input" value={form.sipDomain} onChange={update('sipDomain')} /></label>
            <label className="call-field full">Audience <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span>
              <input className="call-input" value={form.audience} onChange={update('audience')} placeholder="e.g. https://api.bom.tcn.com/" />
              <small>Only if TCN asks for it during sign-in.</small>
            </label>
          </div>
        </details>
      </div>

      <div className="call-actions">
        <button type="submit" className="call-btn call-btn-primary" disabled={isSaving}>
          {isSaving ? <Loader2 size={15} className="call-spin" /> : <Save size={15} />} Save
        </button>
        {setup.config && (
          <button type="button" className="call-btn call-btn-danger" style={{ marginLeft: 'auto' }} disabled={isSaving} onClick={() => setConfirmRemove(true)}>
            <Trash2 size={14} /> Remove
          </button>
        )}
      </div>

      <ConfirmDialog open={confirmRemove} tone="danger" title="Remove the phone account?" confirmLabel="Remove" loading={isSaving}
        onConfirm={remove} onCancel={() => setConfirmRemove(false)}>
        This company will stop making calls. Caller lines and past calls are kept.
      </ConfirmDialog>
    </form>
  );
}

function LineEditor({ line }) {
  const { busyLineId, updateLine, removeLine } = useCallingStore();
  const [draft, setDraft] = useState({ name: line.name, callerId: line.callerId, clientSid: line.clientSid, webhookSecret: '' });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const busy = busyLineId === line.lineId;
  useEffect(() => { setDraft({ name: line.name, callerId: line.callerId, clientSid: line.clientSid, webhookSecret: '' }); }, [line]);

  const dirty = draft.name !== line.name || draft.callerId !== line.callerId || draft.clientSid !== line.clientSid || draft.webhookSecret;
  const run = async (changes, message) => {
    const result = await updateLine(line.lineId, changes);
    if (result.success) toast.success(message); else toast.error(result.error);
  };

  return (
    <article className={`call-item ${line.isActive ? '' : 'inactive'}`}>
      <div className="call-row">
        <strong>{line.name}</strong>
        <div className="call-actions">
          {line.isDefault ? <span className="call-pill tone-blue">Default</span>
            : <button type="button" className="call-btn call-btn-light call-btn-sm" disabled={busy} onClick={() => run({ isDefault: true }, 'Default line changed.')}>Make default</button>}
          <span className={`call-pill ${line.isActive ? 'tone-green' : 'tone-gray'}`}>{line.isActive ? 'In use' : 'Not in use'}</span>
        </div>
      </div>
      <div className="call-grid">
        <label className="call-field">Line name<input className="call-input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        <label className="call-field">Caller ID (number customers see)<input className="call-input" value={draft.callerId} onChange={(e) => setDraft({ ...draft, callerId: e.target.value })} /></label>
        <label className="call-field">Client SID<input className="call-input" value={draft.clientSid} onChange={(e) => setDraft({ ...draft, clientSid: e.target.value })} /></label>
        <label className="call-field">Webhook secret <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span>
          <input className="call-input" type="password" value={draft.webhookSecret} autoComplete="new-password"
            placeholder={line.hasWebhookSecret ? 'Saved securely — enter only to replace' : 'From TCN, for call results'}
            onChange={(e) => setDraft({ ...draft, webhookSecret: e.target.value })} />
        </label>
      </div>
      <div className="call-actions">
        <button type="button" className="call-btn call-btn-primary call-btn-sm" disabled={!dirty || busy}
          onClick={() => run({ name: draft.name, callerId: draft.callerId, clientSid: draft.clientSid, ...(draft.webhookSecret ? { webhookSecret: draft.webhookSecret } : {}) }, 'Line saved.')}>
          {busy ? <Loader2 size={14} className="call-spin" /> : <Save size={14} />} Save
        </button>
        <button type="button" className="call-btn call-btn-light call-btn-sm" disabled={busy}
          onClick={() => run({ isActive: !line.isActive }, line.isActive ? 'Line taken out of use.' : 'Line back in use.')}>
          {line.isActive ? 'Stop using' : 'Use again'}
        </button>
        <button type="button" className="call-btn call-btn-danger call-btn-sm" style={{ marginLeft: 'auto' }} disabled={busy} onClick={() => setConfirmRemove(true)}>
          <Trash2 size={14} /> Remove
        </button>
      </div>
      <ConfirmDialog open={confirmRemove} tone="danger" title="Remove this caller line?" confirmLabel="Remove" loading={busy}
        onConfirm={async () => { const r = await removeLine(line.lineId); setConfirmRemove(false); if (r.success) toast.success('Line removed.'); else toast.error(r.error); }}
        onCancel={() => setConfirmRemove(false)}>
        Team members connected to this line will need to connect to another one.
      </ConfirmDialog>
    </article>
  );
}

function LinesTab() {
  const { setup, busyLineId, addLine } = useCallingStore();
  const [form, setForm] = useState({ name: '', callerId: '', clientSid: '', webhookSecret: '' });

  if (!setup.config) {
    return <div className="call-notice tone-blue"><AlertCircle size={16} /><span>Save the phone account first, then add caller lines.</span></div>;
  }

  const submit = async (event) => {
    event.preventDefault();
    const result = await addLine({
      name: form.name.trim(), callerId: form.callerId.trim(), clientSid: form.clientSid.trim(),
      ...(form.webhookSecret.trim() ? { webhookSecret: form.webhookSecret.trim() } : {}),
    });
    if (result.success) { toast.success('Caller line added.'); setForm({ name: '', callerId: '', clientSid: '', webhookSecret: '' }); }
    else toast.error(result.error);
  };

  const copy = async (value) => {
    try { await navigator.clipboard.writeText(value); toast.success('Address copied.'); } catch { toast.error('Could not copy.'); }
  };

  return (
    <div className="call-section">
      <div className="call-item" style={{ background: '#fcfcfd' }}>
        <h3>Addresses to give TCN</h3>
        <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>TCN sends call results and recordings here, and asks which team member a returning caller should reach. Each line's webhook secret proves the message came from TCN.</p>
        <div className="call-field">Call results
          <div className="call-copy"><code>{setup.webhookUrls?.callResult}</code><button type="button" className="call-btn call-btn-light call-btn-sm" onClick={() => copy(setup.webhookUrls?.callResult)}><Copy size={13} /> Copy</button></div>
        </div>
        <div className="call-field">Call-back routing
          <div className="call-copy"><code>{setup.webhookUrls?.callbackRoute}</code><button type="button" className="call-btn call-btn-light call-btn-sm" onClick={() => copy(setup.webhookUrls?.callbackRoute)}><Copy size={13} /> Copy</button></div>
        </div>
      </div>
      <form className="call-item" onSubmit={submit} style={{ background: '#fcfcfd' }}>
        <h3>Add a caller line</h3>
        <div className="call-grid">
          <label className="call-field">Line name<input className="call-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sales line" required /></label>
          <label className="call-field">Caller ID (number customers see)<input className="call-input" value={form.callerId} onChange={(e) => setForm({ ...form, callerId: e.target.value })} placeholder="e.g. 8037738156" required /></label>
          <label className="call-field">Client SID<input className="call-input" value={form.clientSid} onChange={(e) => setForm({ ...form, clientSid: e.target.value })} placeholder="e.g. 478" required /></label>
          <label className="call-field">Webhook secret <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span>
            <input className="call-input" type="password" value={form.webhookSecret} onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })} autoComplete="new-password" />
          </label>
        </div>
        <div className="call-actions">
          <button type="submit" className="call-btn call-btn-primary" disabled={busyLineId === 'new'}>
            {busyLineId === 'new' ? <Loader2 size={15} className="call-spin" /> : <Plus size={15} />} Add line
          </button>
        </div>
      </form>
      {setup.lines.length === 0
        ? <div className="call-empty"><Phone size={26} /><strong>No caller lines yet</strong><span>Add the number customers will see when your team calls.</span></div>
        : setup.lines.map((line) => <LineEditor key={line.lineId} line={line} />)}
    </div>
  );
}

function DialerTab() {
  const { setup, isSaving, saveDialerSettings } = useCallingStore();
  const d = setup.dialer || {};
  const [form, setForm] = useState({ token: '', importTemplate: '', scheduleTemplate: '', country: '', columns: '', backofficeUrl: '' });
  useEffect(() => {
    setForm({ token: '', importTemplate: d.importTemplate || '', scheduleTemplate: d.scheduleTemplate || '', country: d.country || '',
      columns: d.columns || 'Phone Number,Customer Name,Lead Code', backofficeUrl: d.backofficeUrl || 'https://sg.tcnp3.com/backoffice' });
  }, [setup.tenant.tenantId, d.importTemplate, d.scheduleTemplate, d.country, d.columns, d.backofficeUrl]);

  if (!setup.config) {
    return <div className="call-notice tone-blue"><AlertCircle size={16} /><span>Save the phone account first.</span></div>;
  }
  const update = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    const result = await saveDialerSettings({ ...form, token: form.token.trim() });
    if (result.success) toast.success('Auto dialer settings saved.'); else toast.error(result.error);
  };

  return (
    <form className="call-section" onSubmit={submit}>
      <div className="call-notice tone-blue"><AlertCircle size={16} /><span>The auto dialer calls a list of leads for the team and connects answered calls to whoever is online. It uses its own long-lived token from Cleartouch (the agent sign-in does not work for it).</span></div>
      <div className="call-grid">
        <label className="call-field full">Auto dialer token
          <input className="call-input" type="password" value={form.token} onChange={update('token')} autoComplete="new-password"
            placeholder={d.hasToken ? 'Saved securely — enter only to replace' : 'Lead Drip access token from Cleartouch'} />
        </label>
        <label className="call-field">Import template number<input className="call-input" value={form.importTemplate} onChange={update('importTemplate')} placeholder="From TCN" /></label>
        <label className="call-field">Schedule template number<input className="call-input" value={form.scheduleTemplate} onChange={update('scheduleTemplate')} placeholder="From TCN" /></label>
        <label className="call-field">Country<input className="call-input" value={form.country} onChange={update('country')} placeholder="As TCN expects, e.g. India" /></label>
        <label className="call-field">Columns in the import template
          <input className="call-input" value={form.columns} onChange={update('columns')} />
          <small>Must match the template exactly, in order.</small>
        </label>
        <label className="call-field full">Back office address<input className="call-input" value={form.backofficeUrl} onChange={update('backofficeUrl')} /></label>
      </div>
      <div className="call-actions">
        <button type="submit" className="call-btn call-btn-primary" disabled={isSaving}>{isSaving ? <Loader2 size={15} className="call-spin" /> : <Save size={15} />} Save</button>
      </div>
    </form>
  );
}

function TeamTab() {
  const { setup } = useCallingStore();
  const lineNames = Object.fromEntries(setup.lines.map((l) => [l.lineId, l.name]));
  if (!setup.agents.length) {
    return <div className="call-empty"><Phone size={26} /><strong>Nobody has connected yet</strong><span>Team members connect their own TCN login from My Profile once Calling is on.</span></div>;
  }
  return (
    <table className="call-table">
      <thead><tr><th>Team member</th><th>Line</th><th>TCN agent</th><th>Status</th></tr></thead>
      <tbody>
        {setup.agents.map((a) => (
          <tr key={`${a.userId}-${a.lineId}`}>
            <td>{a.name}<br /><small style={{ color: '#94a3b8' }}>{a.email}</small></td>
            <td>{lineNames[a.lineId] || '—'}</td>
            <td>{a.agentSid || '—'}</td>
            <td>{a.needsReconnect ? <span className="call-pill tone-amber">Needs reconnect</span> : <span className="call-pill tone-green">Connected</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const STEPS = [
  'Turn on Communication → Calling and TCN for the company in Module Assignment.',
  'Enter the company\'s TCN Client ID and Secret, and ask TCN to register the sign-in return address.',
  'Add the caller line(s): the number customers see, its Client SID and webhook secret. Give TCN the two addresses shown there.',
  'The company admin turns on Calling from Settings → Integrations.',
  'Each team member who makes calls connects their own TCN login from My Profile, then goes online from the phone button at the top.',
];

export default function PlatformCallingPage() {
  const { tenants, selectedTenantId, setup, isLoadingTenants, isLoadingSetup, isSaving, setupError, loadSetupPage, selectTenant, setPaused } = useCallingStore();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('account');

  useEffect(() => { loadSetupPage(); }, [loadSetupPage]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? tenants.filter((t) => `${t.tenantName} ${t.companyCode}`.toLowerCase().includes(term)) : tenants;
  }, [tenants, search]);

  const togglePause = async () => {
    const paused = setup.config.status !== 'suspended';
    const result = await setPaused(paused);
    if (result.success) toast.success(paused ? 'Calling paused for this company.' : 'Calling resumed.');
    else toast.error(result.error);
  };

  return (
    <main className="call-page">
      <section className="call-page-head">
        <span className="eyebrow">COMMUNICATION</span>
        <h1>Calling</h1>
        <p>Set up calling for each company. A company has one TCN account; each team member who calls connects their own TCN login.</p>
      </section>

      {setupError && <div className="call-notice tone-red"><AlertCircle size={16} /><span>{setupError}</span></div>}

      {isLoadingTenants ? (
        <section className="card call-empty"><Loader2 size={22} className="call-spin" /><span>Loading companies…</span></section>
      ) : tenants.length === 0 ? (
        <section className="card call-empty"><Building2 size={28} /><strong>No companies yet</strong></section>
      ) : (
        <div className="call-setup">
          <aside className="card call-company-list" aria-label="Companies">
            <header>
              <h2>Companies</h2>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: 11, top: 12, color: '#94a3b8' }} />
                <input className="call-input" style={{ paddingLeft: 32 }} placeholder="Search companies" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </header>
            {visible.map((t) => (
              <button key={t.tenantId} type="button" className={`call-company ${t.tenantId === selectedTenantId ? 'active' : ''}`}
                onClick={() => { setTab('account'); selectTenant(t.tenantId); }}>
                <div className="call-row"><strong>{t.tenantName}</strong><SetupStatusPill status={t.status} /></div>
                <span className="meta">
                  {!t.callingEnabled ? 'Calling not turned on in Module Assignment'
                    : `${t.lineCount} ${t.lineCount === 1 ? 'line' : 'lines'} · ${t.agentCount} connected`}
                </span>
              </button>
            ))}
          </aside>

          <section className="card call-panel">
            {isLoadingSetup || !setup ? (
              <div className="call-empty"><Loader2 size={22} className="call-spin" /><span>Loading…</span></div>
            ) : !setup.callingEnabled ? (
              <>
                <div className="call-panel-head"><div><h2>{setup.tenant.tenantName}</h2><p>Calling is not included for this company</p></div><SetupStatusPill status="not_enabled" /></div>
                <div className="call-notice tone-amber"><AlertCircle size={16} /><span>Turn on <b>Communication → Calling</b> and <b>TCN</b> for this company in Module Assignment, then come back here. <Link to="/platform/modules?tab=assignment">Open Module Assignment</Link></span></div>
              </>
            ) : (
              <>
                <div className="call-panel-head">
                  <div><h2>{setup.tenant.tenantName}</h2><p>{setup.lines.length} caller {setup.lines.length === 1 ? 'line' : 'lines'} · {setup.agents.length} connected</p></div>
                  <div className="call-actions">
                    <SetupStatusPill status={setup.config?.status || 'not_set_up'} />
                    {setup.config && ['active', 'ready', 'suspended'].includes(setup.config.status) && (
                      <button type="button" className="call-btn call-btn-light call-btn-sm" disabled={isSaving} onClick={togglePause}>
                        {setup.config.status === 'suspended' ? <><PlayCircle size={14} /> Resume</> : <><PauseCircle size={14} /> Pause</>}
                      </button>
                    )}
                  </div>
                </div>
                <StatusNotice setup={setup} />
                <nav className="call-tabs" role="tablist">
                  {[['account', 'Phone account'], ['lines', `Caller lines (${setup.lines.length})`], ['dialer', 'Auto dialer'], ['team', `Connected team (${setup.agents.length})`]].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
                  ))}
                </nav>
                {tab === 'account' && (
                  <>
                    <AccountTab />
                    <div className="call-section" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
                      <h3>How setup works</h3>
                      <ol className="call-steps">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
                    </div>
                  </>
                )}
                {tab === 'lines' && <LinesTab />}
                {tab === 'dialer' && <DialerTab />}
                {tab === 'team' && <TeamTab />}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
