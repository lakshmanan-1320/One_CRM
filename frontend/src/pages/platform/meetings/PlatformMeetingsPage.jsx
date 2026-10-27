import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, Copy, ExternalLink, Mail, Plus, RefreshCw, Video } from 'lucide-react';
import { toast } from 'react-toastify';
import { useLocation, useNavigate } from 'react-router-dom';
import axiosClient, { refreshSession } from '../../../api/axiosClient';
import './PlatformMeetingsPage.css';

const BASE = '/platform/meetings/zoom';
const PROVIDERS = [
  { id: 'zoom', label: 'Zoom', icon: Video, description: 'Create and manage Zoom meetings from the CRM.' },
  { id: 'google', label: 'Google Meet', icon: CalendarDays, description: 'Create Google Calendar events with Google Meet links.' },
  { id: 'zoho', label: 'Zoho Meeting', icon: CalendarDays, description: 'Create and list meetings in each workspace Zoho account.' },
  { id: 'outlook', label: 'Outlook / Teams', icon: Mail, description: 'Create Outlook calendar events with Microsoft Teams links.' },
];
const EMPTY_FORM = { topic: '', startTime: '', duration: '30', timezone: 'Asia/Kolkata', agenda: '' };
const PROVIDER_SETUP = {
  google: { url: 'https://console.cloud.google.com/apis/credentials', label: 'Google Cloud Console', scopes: 'Enable Google Calendar API. Requests calendar.events, openid, and email.' },
  zoho: { url: 'https://api-console.zoho.com/', label: 'Zoho API Console', scopes: 'ZohoMeeting.meeting.READ, ZohoMeeting.meeting.CREATE, ZohoMeeting.meeting.UPDATE, and ZohoMeeting.manageOrg.READ.' },
  outlook: { url: 'https://entra.microsoft.com/', label: 'Microsoft Entra admin center', scopes: 'Delegated User.Read and Calendars.ReadWrite with offline_access. Teams online meetings need a work or school account whose Outlook calendar allows Teams.' },
};
const ZOHO_DATA_CENTERS = [
  ['https://accounts.zoho.com', 'United States (.com)'], ['https://accounts.zoho.in', 'India (.in)'],
  ['https://accounts.zoho.eu', 'Europe (.eu)'], ['https://accounts.zoho.com.au', 'Australia (.com.au)'],
  ['https://accounts.zoho.jp', 'Japan (.jp)'], ['https://accounts.zoho.com.cn', 'China (.com.cn)'],
  ['https://accounts.zohocloud.ca', 'Canada'], ['https://accounts.zoho.sa', 'Saudi Arabia (.sa)'],
  ['https://accounts.zoho.uk', 'United Kingdom (.uk)'],
];

function responseData(response) { return response.data?.data ?? response.data; }
function apiError(error) { return error.response?.data?.error?.message || error.message || 'Request failed.'; }
function localDate(value) { return value ? new Date(value).toLocaleString() : '—'; }
function fallbackProviderCallbackUrl(provider) {
  const callback = { google: 'google-meet', zoho: 'zoho-meeting', outlook: 'outlook' }[provider];
  if (!callback) return '';

  let apiBase = import.meta.env.VITE_PUBLIC_API_URL;
  if (!apiBase) {
    const configuredApi = import.meta.env.VITE_API_URL;
    if (!configuredApi) apiBase = 'http://localhost:5000';
    else {
      try {
        const parsed = new URL(configuredApi, window.location.origin);
        parsed.pathname = parsed.pathname.replace(/\/api\/?$/, '').replace(/\/$/, '');
        apiBase = parsed.toString().replace(/\/$/, '');
      } catch {
        apiBase = 'http://localhost:5000';
      }
    }
  }

  return `${apiBase.replace(/\/$/, '')}/api/platform/meetings/providers/${callback}/callback`;
}

export default function PlatformMeetingsPage() {
  const [activeProvider, setActiveProvider] = useState('zoom');
  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const [status, setStatus] = useState(null);
  const [tenantScopeIssues, setTenantScopeIssues] = useState([]);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [localPublicClientId, setLocalPublicClientId] = useState('');
  const [productionClientId, setProductionClientId] = useState('');
  const [productionClientSecret, setProductionClientSecret] = useState('');
  const [providerConfig, setProviderConfig] = useState(null);
  const [providerCallbackUrl, setProviderCallbackUrl] = useState('');
  const [providerPermissionIssues, setProviderPermissionIssues] = useState([]);
  const [providerClientId, setProviderClientId] = useState('');
  const [providerClientSecret, setProviderClientSecret] = useState('');
  const [providerAccountsServer, setProviderAccountsServer] = useState('https://accounts.zoho.com');
  const [providerSaving, setProviderSaving] = useState(false);
  const [meetings, setMeetings] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const scrollerRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const provider = PROVIDERS.find((item) => item.id === activeProvider) || PROVIDERS[0];

  const updateScrollState = useCallback(() => {
    const element = scrollerRef.current;
    if (!element) return;
    setScrollState({ left: element.scrollLeft > 2, right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2 });
  }, []);

  const loadStatus = useCallback(async () => {
    const result = responseData(await axiosClient.get(`${BASE}/status`));
    setStatus(result);
    setLocalPublicClientId(result.localPublicClientId || '');
    setProductionClientId(result.productionClientId || '');
    return result;
  }, []);

  const loadMeetings = useCallback(async () => {
    const result = responseData(await axiosClient.get(`${BASE}/meetings`));
    setMeetings(Array.isArray(result) ? result : []);
  }, []);

  const loadPage = useCallback(async () => {
    setLoading(true);
    try {
      const [callbackResult, statusResult, scopeIssuesResult] = await Promise.allSettled([
        axiosClient.get(`${BASE}/callback-url`),
        loadStatus(),
        axiosClient.get(`${BASE}/tenant-scope-issues`),
      ]);
      if (scopeIssuesResult.status === 'fulfilled') setTenantScopeIssues(responseData(scopeIssuesResult.value) || []);
      if (callbackResult.status === 'fulfilled') {
        const callbackData = responseData(callbackResult.value);
        setCallbackUrl(callbackData.registeredRedirectUri || callbackData.redirectUri || '');
      } else setCallbackUrl(`http://127.0.0.1${BASE}/callback`);

      if (statusResult.status === 'fulfilled') {
        if (statusResult.value.connected) await loadMeetings();
        else setMeetings([]);
      } else {
        setMeetings([]);
        toast.error(apiError(statusResult.reason));
      }
    } catch (error) {
      toast.error(apiError(error));
    } finally { setLoading(false); }
  }, [loadMeetings, loadStatus]);

  useEffect(() => { loadPage(); }, [loadPage]);
  useEffect(() => {
    if (activeProvider === 'zoom') { setProviderConfig(null); return; }
    setProviderConfig(null); setProviderCallbackUrl(fallbackProviderCallbackUrl(activeProvider)); setProviderClientSecret('');
    let active = true;
    axiosClient.get(`/platform/meetings/providers/${activeProvider}/callback-url`)
      .then((response) => {
        if (active) setProviderCallbackUrl(responseData(response)?.redirectUri || '');
      })
      .catch(() => {});
    Promise.all([
      axiosClient.get(`/platform/meetings/providers/${activeProvider}/status`),
      axiosClient.get(`/platform/meetings/providers/${activeProvider}/permission-issues`).catch(() => ({ data: { data: [] } })),
    ]).then(([response, issuesResponse]) => {
      if (!active) return;
      const data = responseData(response); setProviderConfig(data); setProviderClientId(data.clientId || '');
      setProviderAccountsServer(data.accountsServer || 'https://accounts.zoho.com');
      setProviderPermissionIssues(responseData(issuesResponse) || []);
    }).catch((error) => { if (active) toast.error(apiError(error)); });
    return () => { active = false; };
  }, [activeProvider]);
  useEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [updateScrollState]);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const result = query.get('zoom');
    if (!result) return;
    if (result === 'connected') toast.success('Zoom account connected. You can create meetings now.');
    else toast.error(query.get('message') || 'Unable to connect Zoom.');
    navigate(location.pathname, { replace: true });
    loadPage();
  }, [location.pathname, location.search, loadPage, navigate]);

  const saveConfig = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const data = responseData(await axiosClient.put(`${BASE}/config`, { localPublicClientId, productionClientId, productionClientSecret }));
      setStatus(data);
      setProductionClientSecret('');
      toast.success('Local and production Zoom credentials saved securely.');
    } catch (error) { toast.error(apiError(error)); }
    finally { setSaving(false); }
  };

  const connectZoom = async () => {
    setConnecting(true);
    try {
      const result = responseData(await axiosClient.post(`${BASE}/connect`));
      window.location.assign(result.authorizationUrl);
    } catch (error) { toast.error(apiError(error)); setConnecting(false); }
  };

  const saveProviderConfig = async (event) => {
    event.preventDefault(); setProviderSaving(true);
    try {
      await refreshSession();
      const data = responseData(await axiosClient.put(`/platform/meetings/providers/${activeProvider}/config`, { clientId: providerClientId, clientSecret: providerClientSecret, ...(activeProvider === 'zoho' ? { accountsServer: providerAccountsServer } : {}) }));
      setProviderConfig(data); setProviderClientSecret(''); toast.success(`${provider.label} credentials saved securely.`);
    } catch (error) { toast.error(apiError(error)); }
    finally { setProviderSaving(false); }
  };

  const copyProviderCallback = async () => {
    try { await navigator.clipboard.writeText(providerCallbackUrl || providerConfig?.redirectUri || fallbackProviderCallbackUrl(activeProvider)); toast.success(`${provider.label} callback URL copied.`); }
    catch { toast.error('Could not copy the callback URL. Select and copy it manually.'); }
  };

  const createMeeting = async (event) => {
    event.preventDefault();
    setCreating(true);
    try {
      const result = responseData(await axiosClient.post(`${BASE}/meetings`, form));
      setMeetings((current) => [result, ...current]);
      setForm(EMPTY_FORM);
      setShowCreate(false);
      toast.success('Zoom meeting created.');
    } catch (error) { toast.error(apiError(error)); }
    finally { setCreating(false); }
  };

  const disconnect = async () => {
    try {
      await axiosClient.delete(`${BASE}/connection`);
      setStatus((current) => ({ ...current, connected: false, zoomEmail: null }));
      setMeetings([]);
      toast.success('Zoom account disconnected.');
    } catch (error) { toast.error(apiError(error)); }
  };

  const registeredCallbackUrl = status?.registeredRedirectUri || callbackUrl;
  const copyCallback = async () => {
    try { await navigator.clipboard.writeText(registeredCallbackUrl); toast.success('Zoom registration URL copied.'); }
    catch { toast.error('Could not copy the callback URL. Select and copy it manually.'); }
  };

  return (
    <main className="platform-meetings-page">
      <section className="page-head platform-meetings-heading">
        <div><span className="eyebrow">COMMUNICATION</span><h1>Meetings</h1><p>Configure meeting providers for client workspaces and manage the platform Zoom account.</p></div>
      </section>

      <div className="platform-meetings-tabbar">
        <button type="button" className="platform-meetings-scroll" aria-label="Scroll providers left" disabled={!scrollState.left} onClick={() => scrollerRef.current?.scrollBy({ left: -220, behavior: 'smooth' })}><ChevronLeft size={17} /></button>
        <nav ref={scrollerRef} className="platform-meetings-tabs" aria-label="Meeting providers" onScroll={updateScrollState}>
          {PROVIDERS.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={activeProvider === id} className={activeProvider === id ? 'active' : ''} onClick={() => setActiveProvider(id)}><Icon size={16} /><span>{label}</span></button>)}
        </nav>
        <button type="button" className="platform-meetings-scroll" aria-label="Scroll providers right" disabled={!scrollState.right} onClick={() => scrollerRef.current?.scrollBy({ left: 220, behavior: 'smooth' })}><ChevronRight size={17} /></button>
      </div>

      {activeProvider === 'zoom' ? <>
        {tenantScopeIssues.length > 0 && <section className="card" role="alert" style={{ padding: 18, border: '1px solid #f2d49a', background: '#fff9eb', color: '#785318', display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Zoom permissions need an update</h2>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>Add the missing scopes in the Zoom Developer Console, publish the app changes, then ask the affected workspaces to reconnect Zoom.</p>
          <div style={{ fontSize: 13 }}><b>Missing scopes:</b> {[...new Set(tenantScopeIssues.flatMap((issue) => issue.missingScopes))].map((scope) => <code key={scope} style={{ marginLeft: 6 }}>{scope}</code>)}</div>
          <div style={{ fontSize: 13 }}><b>Affected Zoom accounts:</b> {tenantScopeIssues.map((issue) => issue.accountEmail || `Workspace ${issue.tenantId}`).join(', ')}</div>
          <a className="zoom-console-link" href="https://marketplace.zoom.us/develop/create" target="_blank" rel="noreferrer">Open Zoom Developer Console <ExternalLink size={15} /></a>
        </section>}
        <div className="zoom-setup-grid">
          <div className="zoom-setup-left">
            <section className="zoom-config-card card">
              <header className="zoom-card-heading"><div><span className="eyebrow">ZOOM APP</span><h2>Local and production credentials</h2><p>Local uses Public Client OAuth with PKCE; production uses a Client ID and encrypted Client Secret. Runtime mode: <b>{status?.oauthMode === 'confidential' ? 'Production' : 'Local'}</b>.</p></div><div className={`zoom-connection-pill ${status?.connected ? 'connected' : ''}`}>{status?.connected ? <><Check size={14} /> Connected</> : 'Not connected'}</div></header>
              <form className="zoom-credentials-form" onSubmit={saveConfig}>
                <label>Local Development Public Client ID<input value={localPublicClientId} onChange={(event) => setLocalPublicClientId(event.target.value)} autoComplete="off" placeholder="Paste Development Public Client ID" /></label>
                <label>Production Client ID<input value={productionClientId} onChange={(event) => setProductionClientId(event.target.value)} autoComplete="off" placeholder="Paste Production Client ID" /></label>
                <label>Production Client Secret<input type="password" value={productionClientSecret} onChange={(event) => setProductionClientSecret(event.target.value)} autoComplete="new-password" placeholder={status?.productionClientSecretConfigured ? 'Saved securely — enter only to replace' : 'Paste Production Client Secret'} required={Boolean(productionClientId) && !status?.productionClientSecretConfigured} /></label>
                <div className="zoom-credentials-actions"><button className="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save credentials'}</button>{status?.configured && <button className="zoom-connect-button" type="button" onClick={connectZoom} disabled={connecting}>{connecting ? 'Opening Zoom…' : status.connected ? 'Reconnect Zoom' : 'Connect Zoom account'}</button>}</div>
              </form>
              {status?.connected && <div className="zoom-connected-user">Connected Zoom account: <strong>{status.zoomEmail || status.zoomUserId || 'Authorized account'}</strong><button type="button" onClick={disconnect}>Disconnect</button></div>}
            </section>

            <section className="zoom-callback-card card">
              <div><span className="eyebrow">OAUTH CALLBACK</span><h2>Register redirect URL</h2><p>Copy this exact URL into your Zoom app’s OAuth Redirect URL and OAuth Allow List.</p></div>
              <div className="zoom-callback-value"><code>{registeredCallbackUrl || 'Loading callback URL…'}</code><button type="button" aria-label="Copy Zoom registration URL" onClick={copyCallback} disabled={!registeredCallbackUrl}><Copy size={16} /> Copy</button></div>
            </section>
          </div>

          <aside className="zoom-guide-card card">
            <div className="zoom-guide-title"><CircleHelp size={19} /><div><span className="eyebrow">SETUP GUIDE</span><h2>Connect Zoom step by step</h2></div></div>
            <a className="zoom-console-link" href="https://marketplace.zoom.us/develop/create" target="_blank" rel="noreferrer">Open Zoom Developer Console <ExternalLink size={15} /></a>
            <ol className="zoom-guide-steps">
              <li><span>Open the console link above and sign in to the Zoom account you want to connect.</span></li>
              <li><span>Choose <b>Developer → Build an App → General App → Create</b>.</span></li>
              <li><span>Name it <b>Unified CRM Meetings</b> and select <b>User-managed</b>.</span></li>
              <li><span>Enter the Development <b>Public Client ID</b> in the local field; enter the Production <b>Client ID and Client Secret</b> in the production fields.</span></li>
              <li><span>Copy the Callback URL here; in <b>Basic Info → OAuth Information</b>, paste it into <b>OAuth Redirect URL</b> and <b>OAuth Allow Lists</b>, then save.</span></li>
              <li><span>In <b>Scopes → Add Scopes</b>, add <code>meeting:write:meeting</code>, <code>meeting:read:list_meetings</code>, <code>meeting:update:meeting</code>, and <code>user:read:user</code>; click <b>Done</b>.</span></li>
              <li><span>Return here, click <b>Connect Zoom account</b>, sign in, then click <b>Allow</b>.</span></li>
              <li><span>When status shows <b>Connected</b>, click <b>Create meeting</b> below and save your meeting.</span></li>
            </ol>
            <p className="zoom-guide-note">In Zoom, enable <b>Use Public Client OAuth</b> for local HTTP. Local mode uses PKCE; production mode uses its Client ID/Secret and an HTTPS callback. The backend selects by NODE_ENV or ZOOM_OAUTH_MODE.</p>
          </aside>
        </div>

        <section className="zoom-meetings-card card">
          <header className="zoom-meetings-heading"><div><span className="eyebrow">ZOOM</span><h2>Meetings</h2><p>Create a Zoom meeting and share its join link.</p></div><div className="zoom-meetings-actions"><button type="button" className="zoom-refresh-button" onClick={() => loadMeetings().catch((error) => toast.error(apiError(error)))} disabled={!status?.connected || loading}><RefreshCw size={15} /> Refresh</button><button type="button" className="primary" onClick={() => setShowCreate((value) => !value)} disabled={!status?.connected}><Plus size={16} /> Create meeting</button></div></header>
          {showCreate && <form className="zoom-create-form" onSubmit={createMeeting}>
            <label>Meeting topic<input value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} required maxLength="200" placeholder="e.g. Product demo" /></label>
            <label>Start time<input type="datetime-local" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} required /></label>
            <label>Duration (minutes)<input type="number" min="1" max="1440" value={form.duration} onChange={(event) => setForm({ ...form, duration: event.target.value })} required /></label>
            <label>Timezone<input value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} required /></label>
            <label className="zoom-agenda-field">Agenda (optional)<input value={form.agenda} onChange={(event) => setForm({ ...form, agenda: event.target.value })} maxLength="2000" /></label>
            <div className="zoom-form-actions"><button type="button" onClick={() => setShowCreate(false)}>Cancel</button><button className="primary" type="submit" disabled={creating}>{creating ? 'Creating…' : 'Create Zoom meeting'}</button></div>
          </form>}
          {!status?.connected ? <div className="zoom-meetings-message"><Video size={23} /><p>Save your Zoom app credentials and connect a Zoom account to create and view meetings.</p></div>
            : loading ? <div className="zoom-meetings-message">Loading Zoom meetings…</div>
              : meetings.length === 0 ? <div className="zoom-meetings-message"><CalendarDays size={23} /><p>No upcoming Zoom meetings. Create one to get started.</p></div>
                : <div className="zoom-meetings-table-wrap"><table className="zoom-meetings-table"><thead><tr><th>Meeting</th><th>Start time</th><th>Duration</th><th>Join</th></tr></thead><tbody>{meetings.map((meeting) => <tr key={meeting.id}><td><strong>{meeting.topic || 'Zoom meeting'}</strong><span>ID: {meeting.id}</span></td><td>{localDate(meeting.start_time)}</td><td>{meeting.duration} min</td><td><a href={meeting.join_url} target="_blank" rel="noreferrer">Join meeting <ExternalLink size={13} /></a></td></tr>)}</tbody></table></div>}
        </section>
      </> : <>
        {providerPermissionIssues.length > 0 && <section className="card" role="alert" style={{ padding: 18, border: '1px solid #f2d49a', background: '#fff9eb', color: '#785318', display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{provider.label} connection needs attention</h2>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>{activeProvider === 'google'
            ? <>Confirm <code>https://www.googleapis.com/auth/calendar.events</code> is enabled in the Google OAuth consent configuration, then ask the affected workspace to reconnect its Google account.</>
            : activeProvider === 'zoho'
              ? <>Check the OAuth Client ID, Secret, callback URL, Meeting scopes, and data center. For Multi-DC accounts, use the shared credential option. Ask the workspace to reconnect after the configuration is corrected.</>
              : 'Review this provider’s OAuth configuration, then ask the affected workspace to reconnect.'}</p>
          <div style={{ display: 'grid', gap: 5, fontSize: 13 }}><b>Affected workspace connections:</b>{providerPermissionIssues.map((issue) => <div key={issue.tenantId}><strong>{issue.accountEmail || `Workspace ${issue.tenantId}`}:</strong> {issue.message}</div>)}</div>
        </section>}
        <div className="zoom-setup-grid" role="tabpanel" aria-label={`${provider.label} setup`}>
          <div className="zoom-setup-left">
            <section className="zoom-config-card card">
              <header className="zoom-card-heading"><div><span className="eyebrow">{provider.label.toUpperCase()} APP</span><h2>OAuth credentials</h2><p>Save the developer app credentials once. Each client workspace authorizes its own account using its subscription.</p></div><div className={`zoom-connection-pill ${providerConfig?.configured ? 'connected' : ''}`}>{providerConfig?.configured ? <><Check size={14} /> Ready for workspaces</> : 'Not configured'}</div></header>
              <form className="zoom-credentials-form" onSubmit={saveProviderConfig}>
                <label>Client ID<input required value={providerClientId} onChange={(event) => setProviderClientId(event.target.value)} autoComplete="off" placeholder={`Paste ${provider.label} Client ID`} /></label>
                <label>Client Secret<input type="password" value={providerClientSecret} onChange={(event) => setProviderClientSecret(event.target.value)} autoComplete="new-password" placeholder={providerConfig?.clientSecretConfigured ? 'Saved securely — enter only to replace' : `Paste ${provider.label} Client Secret`} required={!providerConfig?.clientSecretConfigured} /></label>
                {activeProvider === 'zoho' && <label>Zoho OAuth app data center<select value={providerAccountsServer} onChange={(event) => setProviderAccountsServer(event.target.value)}>{ZOHO_DATA_CENTERS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>}
                <div className="zoom-credentials-actions"><button className="primary" type="submit" disabled={providerSaving}>{providerSaving ? 'Saving…' : 'Save credentials'}</button></div>
              </form>
              <div className="zoom-connected-user">{providerConfig?.configured ? 'Client account connection is completed by each workspace admin under Integrations.' : 'Save credentials to make this provider available to workspaces.'}</div>
            </section>

            <section className="zoom-callback-card card">
              <div><span className="eyebrow">OAUTH CALLBACK</span><h2>Register redirect URL</h2><p>Copy this exact URL into your {provider.label} OAuth app’s authorized redirect URLs.</p></div>
              <div className="zoom-callback-value"><code>{providerCallbackUrl || providerConfig?.redirectUri || fallbackProviderCallbackUrl(activeProvider)}</code><button type="button" aria-label={`Copy ${provider.label} callback URL`} onClick={copyProviderCallback}><Copy size={16} /> Copy</button></div>
            </section>
          </div>

          <aside className="zoom-guide-card card">
            <div className="zoom-guide-title"><CircleHelp size={19} /><div><span className="eyebrow">SETUP GUIDE</span><h2>Connect {provider.label}</h2></div></div>
            <a className="zoom-console-link" href={PROVIDER_SETUP[activeProvider].url} target="_blank" rel="noreferrer">Open {PROVIDER_SETUP[activeProvider].label} <ExternalLink size={15} /></a>
            <ol className="zoom-guide-steps">
              <li><span>Create an OAuth app in the provider console and copy its Client ID and Client Secret into this page.</span></li>
              <li><span>Copy the callback URL below into the app’s authorized redirect URI list, then save the app.</span></li>
              <li><span>{PROVIDER_SETUP[activeProvider].scopes}</span></li>
              <li><span>Save credentials here, then enable this provider for client plans in Module Assignment.</span></li>
              <li><span>Each client admin opens Workspace Settings → Integrations, connects their account, then schedules meetings from Meetings.</span></li>
            </ol>
            {activeProvider === 'google' && <p className="zoom-guide-note">If Google shows <b>403 access_denied</b> while the app is in Testing, add each connecting Google account under Google Auth Platform → Audience → Test users. Testing apps only allow listed accounts.</p>}
            {activeProvider === 'outlook' && <p className="zoom-guide-note"><b>Microsoft account type:</b> For Outlook.com, Hotmail, or Live accounts, open your Entra App Registration → <b>Authentication</b> and set Supported account types to <b>Accounts in any organizational directory and personal Microsoft accounts</b>. Keep the Client ID from that same registration here. This app uses Microsoft’s <code>/common</code> endpoint. The integration checks each connected calendar for its available online meeting provider. Teams links require a work or school account with Teams enabled; personal calendars must expose an online provider in Microsoft Graph.</p>}
            <p className="zoom-guide-note">Client OAuth tokens and app secrets are stored encrypted. The connected workspace account owns the events and meeting links.</p>
            {activeProvider === 'zoho' && <p className="zoom-guide-note"><b>Zoho connection setup:</b> For a single data center, set <code>ZOHO_ACCOUNTS_URL</code> to the region where this Client ID was created (for example, <code>https://accounts.zoho.in</code> for India), and use that region’s Client ID and Secret. For users in multiple regions, enable Multi-DC in Zoho API Console and use shared OAuth credentials across those regions. The callback uses Zoho’s returned accounts server when exchanging and refreshing tokens.</p>}
          </aside>
        </div>
        <section className="zoom-meetings-card card provider-workspace-status">
          <header className="zoom-meetings-heading"><div><span className="eyebrow">WORKSPACE CONNECTIONS</span><h2>{provider.label} availability</h2><p>{providerConfig?.configured ? 'The OAuth app is configured. Workspace admins can connect their own provider account and create meetings.' : 'Configure OAuth credentials to allow workspaces to connect this provider.'}</p></div><div className={`zoom-connection-pill ${providerConfig?.configured ? 'connected' : ''}`}>{providerConfig?.configured ? 'Configured' : 'Setup required'}</div></header>
        </section>
      </>}
    </main>
  );
}
