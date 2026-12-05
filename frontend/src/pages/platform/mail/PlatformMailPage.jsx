import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CircleHelp, Copy, ExternalLink, Inbox, KeyRound, Mail, MailCheck, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatusChip } from '../../../components/ui/StatusChip';
import '../../../styles/provider-console.css';

const PROVIDERS = [
  { key: 'gmail', name: 'Gmail', icon: Mail, blurb: 'Google Workspace and Gmail mailboxes.', url: 'https://console.cloud.google.com/auth/clients', console: 'Google Cloud Console', scopes: 'openid, email, https://www.googleapis.com/auth/gmail.modify, https://www.googleapis.com/auth/gmail.send', steps: ['Create an OAuth client ID for a Web application.', 'Add the callback URL under Authorized redirect URIs.', 'Enable the Gmail API and configure the OAuth consent screen for the requested scopes.'] },
  { key: 'zoho_mail', name: 'Zoho Mail', icon: Inbox, blurb: 'Zoho Mail accounts in any data center.', url: 'https://api-console.zoho.com/', console: 'Zoho API Console', scopes: 'AaaServer.profile.READ, ZohoMail.accounts.READ, ZohoMail.messages.READ, ZohoMail.messages.CREATE, ZohoMail.messages.UPDATE', steps: ['Create a Server-based Application in the Zoho API Console.', 'Add the callback URL as an Authorized Redirect URI.', 'Choose the Mail scopes listed here and match this page’s data center to the OAuth app.', 'After changing Mail scopes, reconnect existing workspace mailboxes so the user grants the updated permissions.'] },
  { key: 'outlook_mail', name: 'Outlook Mail', icon: MailCheck, blurb: 'Microsoft 365 and Outlook.com mailboxes.', url: 'https://entra.microsoft.com/', console: 'Microsoft Entra admin center', scopes: 'openid, profile, email, offline_access, User.Read, Mail.ReadWrite, Mail.Send', steps: ['Register a single-tenant or multi-tenant application.', 'Add the callback URL as a Web redirect URI.', 'Add delegated permissions for the scopes listed here and grant consent as required.'] },
];
const ZOHO_DATA_CENTERS = [['https://accounts.zoho.com', 'United States (.com)'], ['https://accounts.zoho.in', 'India (.in)'], ['https://accounts.zoho.eu', 'Europe (.eu)'], ['https://accounts.zoho.com.au', 'Australia (.com.au)'], ['https://accounts.zoho.jp', 'Japan (.jp)'], ['https://accounts.zoho.com.cn', 'China (.com.cn)'], ['https://accounts.zohocloud.ca', 'Canada'], ['https://accounts.zoho.sa', 'Saudi Arabia (.sa)'], ['https://accounts.zoho.uk', 'United Kingdom (.uk)']];
const unwrap = (r) => r.data?.data ?? r.data;

function fallbackMailCallbackUrl(provider) {
  const callback = { gmail: 'gmail', zoho_mail: 'zoho-mail', outlook_mail: 'outlook-mail' }[provider];
  let base = import.meta.env.VITE_PUBLIC_API_URL;
  if (!base) {
    const api = import.meta.env.VITE_API_URL;
    if (!api) base = 'http://localhost:5000';
    else {
      try {
        const url = new URL(api, window.location.origin);
        url.pathname = url.pathname.replace(/\/api\/?$/, '').replace(/\/$/, '');
        base = url.toString().replace(/\/$/, '');
      } catch { base = 'http://localhost:5000'; }
    }
  }
  return `${base.replace(/\/$/, '')}/api/platform/mail/${callback}/callback`;
}

export default function PlatformMailPage() {
  const [active, setActive] = useState('gmail');
  const [info, setInfo] = useState(null);
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [accountsServer, setAccountsServer] = useState('https://accounts.zoho.com');
  const [syncIssues, setSyncIssues] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const item = PROVIDERS.find((p) => p.key === active) || PROVIDERS[0];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statusResponse, issuesResponse] = await Promise.all([
        axiosClient.get(`/platform/mail/${active}/status`),
        axiosClient.get(`/platform/mail/${active}/sync-issues`).catch(() => null),
      ]);
      const d = unwrap(statusResponse);
      setInfo(d);
      setId(d.clientId || '');
      if (d.accountsServer) setAccountsServer(d.accountsServer);
      setSyncIssues(issuesResponse ? unwrap(issuesResponse) || [] : []);
    } catch (e) {
      toast.error(e.response?.data?.error?.message || 'Could not load mail provider settings.');
      setSyncIssues([]);
    } finally { setLoading(false); }
  }, [active]);

  useEffect(() => { setSecret(''); load(); }, [active, load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      setInfo(unwrap(await axiosClient.put(`/platform/mail/${active}/config`, { clientId: id, clientSecret: secret, ...(active === 'zoho_mail' ? { accountsServer } : {}) })));
      setSecret('');
      toast.success(`${item.name} credentials saved securely.`);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Could not save credentials.');
    } finally { setSaving(false); }
  };

  const callbackUrl = info?.redirectUri || fallbackMailCallbackUrl(active);
  const copy = async () => {
    try { await navigator.clipboard.writeText(callbackUrl); toast.success('Callback URL copied.'); }
    catch { toast.error('Could not copy callback URL.'); }
  };

  return (
    <div className="ui-page pc-page">
      <PageHeader
        crumbs={['Communication', 'Mail']}
        title="Mail"
        subtitle="Configure mail providers for client workspaces."
        icon={Mail}
        actions={<button type="button" className="ui-btn ui-btn--secondary" onClick={load}><RefreshCw size={15} /> Refresh status</button>}
      />

      <div className="pc-layout">
        <div className="pc-rail" role="tablist" aria-label="Mail providers" aria-orientation="vertical">
          <p className="pc-rail-label">Providers</p>
          {PROVIDERS.map(({ key, name, icon: Icon, blurb }) => {
            const on = active === key;
            return (
              <button key={key} type="button" role="tab" aria-selected={on} className={`pc-provider ${on ? 'is-active' : ''}`} onClick={() => setActive(key)}>
                <span className="pc-provider-icon"><Icon size={18} /></span>
                <span className="pc-provider-text"><b>{name}</b><small>{blurb}</small></span>
                {on && !loading && <i className={`pc-dot ${info?.configured ? 'is-ok' : ''}`} title={info?.configured ? 'Configured' : 'Not configured'} />}
              </button>
            );
          })}
        </div>

        <div className="pc-main" role="tabpanel" aria-label={`${item.name} setup`}>
          {loading ? (
            <section className="ui-card pc-card"><div className="pc-empty">Loading {item.name} settings…</div></section>
          ) : <>
            {syncIssues.length > 0 && (
              <section className="pc-alert" role="alert">
                <span className="pc-alert-icon"><AlertTriangle size={18} /></span>
                <div>
                  <h2>Workspace mailbox sync needs attention</h2>
                  <p>{syncIssues.length} connected {syncIssues.length === 1 ? 'mailbox has' : 'mailboxes have'} stopped syncing. Ask the workspace to reconnect after fixing the cause.</p>
                  <ul className="pc-alert-list">
                    {syncIssues.map((issue) => (
                      <li key={`${issue.tenantId}-${issue.provider}`}>
                        <b>{issue.tenantName || 'Workspace'}{issue.accountEmail ? ` · ${issue.accountEmail}` : ''}</b>
                        <small><code>{issue.issueCode}</code>{issue.issueMessage ? ` ${issue.issueMessage}` : ''} · Last seen {issue.occurredAt ? new Date(issue.occurredAt).toLocaleString() : 'unknown'}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            <div className="pc-grid">
              <div className="pc-stack">
                <section className="ui-card pc-card">
                  <header className="pc-card-head">
                    <span className="pc-card-icon"><KeyRound size={18} /></span>
                    <div>
                      <span className="pc-eyebrow">{item.name} app</span>
                      <h2>Client credentials</h2>
                      <p>Save the shared OAuth app credentials for client workspaces. Each workspace authorizes its own mailbox.</p>
                    </div>
                    <StatusChip tone={info?.configured ? 'ok' : 'muted'} label={info?.configured ? 'Configured' : 'Not configured'} />
                  </header>
                  <form className="pc-form" onSubmit={save}>
                    <label className="ui-field"><span className="ui-label">Client ID</span><input className="ui-input" value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" required placeholder={`Paste ${item.name} Client ID`} /></label>
                    {active === 'zoho_mail' && (
                      <label className="ui-field"><span className="ui-label">Zoho Accounts data center</span>
                        <select className="ui-select" value={accountsServer} onChange={(e) => setAccountsServer(e.target.value)}>{ZOHO_DATA_CENTERS.map(([url, label]) => <option key={url} value={url}>{label}</option>)}</select>
                      </label>
                    )}
                    <label className="ui-field"><span className="ui-label">Client secret</span><input className="ui-input" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" placeholder={info?.secretConfigured ? 'Saved securely — enter only to replace' : 'Paste Client Secret'} required={!info?.secretConfigured} /></label>
                    <div className="pc-form-actions"><button className="ui-btn ui-btn--primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save credentials'}</button></div>
                  </form>
                </section>

                <section className="pc-callback">
                  <div className="pc-callback-label"><b>OAuth callback</b><small>Register this exact URL</small></div>
                  <code title={callbackUrl}>{callbackUrl}</code>
                  <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={copy}><Copy size={14} /> Copy</button>
                </section>
              </div>

              <aside className="ui-card pc-guide" aria-label={`${item.name} setup guide`}>
                <header className="pc-card-head" style={{ marginBottom: 0 }}>
                  <span className="pc-card-icon"><CircleHelp size={18} /></span>
                  <div><span className="pc-eyebrow">Setup guide</span><h2>Connect {item.name} step by step</h2></div>
                </header>
                <a className="ui-btn ui-btn--secondary ui-btn--sm" style={{ marginTop: 14 }} href={item.url} target="_blank" rel="noreferrer">Open {item.console} <ExternalLink size={14} /></a>
                <ol className="pc-steps">
                  {item.steps.map((step) => <li key={step}><span>{step}</span></li>)}
                  <li><span>Copy the callback URL and register it with your OAuth app.</span></li>
                  <li><span>Enter the Client ID and Client Secret, then click <b>Save credentials</b>.</span></li>
                  <li><span>Enable this mail provider for a client workspace. Its administrator can then connect from <b>Workspace Settings → Integrations</b>.</span></li>
                </ol>
                <p className="pc-note"><b>Requested scopes:</b> {item.scopes}</p>
              </aside>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
