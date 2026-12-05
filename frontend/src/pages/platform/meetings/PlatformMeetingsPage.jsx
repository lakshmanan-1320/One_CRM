import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, CircleHelp, Copy, ExternalLink, KeyRound, Link2, Mail, Plus, RefreshCw, Video } from 'lucide-react';
import { toast } from 'react-toastify';
import { useLocation, useNavigate } from 'react-router-dom';
import axiosClient, { refreshSession } from '../../../api/axiosClient';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatusChip } from '../../../components/ui/StatusChip';
import { Modal } from '../../../components/ui/Modal';
import '../../../styles/provider-console.css';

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
  const location = useLocation();
  const navigate = useNavigate();
  const provider = PROVIDERS.find((item) => item.id === activeProvider) || PROVIDERS[0];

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


  const agenda = useMemo(() => {
    const todayKey = new Date().toDateString();
    const days = new Map();
    meetings.forEach((meeting) => {
      const date = meeting.start_time ? new Date(meeting.start_time) : null;
      const key = date ? date.toDateString() : 'unscheduled';
      if (!days.has(key)) days.set(key, { key, date, isToday: key === todayKey, items: [] });
      days.get(key).items.push(meeting);
    });
    return [...days.values()]
      .sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity))
      .map((day) => ({ ...day, items: day.items.sort((a, b) => new Date(a.start_time) - new Date(b.start_time)) }));
  }, [meetings]);
  const setup = PROVIDER_SETUP[activeProvider];
  const providerReady = activeProvider === 'zoom' ? Boolean(status?.configured) : Boolean(providerConfig?.configured);

  return (
    <div className="ui-page pc-page">
      <PageHeader
        crumbs={['Communication', 'Meetings']}
        title="Meetings"
        subtitle="Configure meeting providers for client workspaces and manage the platform Zoom account."
        icon={Video}
        actions={<button type="button" className="ui-btn ui-btn--secondary" onClick={loadPage}><RefreshCw size={15} /> Refresh</button>}
      />

      <div className="pc-layout">
        <div className="pc-rail" role="tablist" aria-label="Meeting providers" aria-orientation="vertical">
          <p className="pc-rail-label">Providers</p>
          {PROVIDERS.map(({ id, label, icon: Icon, description }) => {
            const on = activeProvider === id;
            const ready = id === 'zoom' ? status?.configured : on ? providerConfig?.configured : undefined;
            return (
              <button key={id} type="button" role="tab" aria-selected={on} className={`pc-provider ${on ? 'is-active' : ''}`} onClick={() => setActiveProvider(id)}>
                <span className="pc-provider-icon"><Icon size={18} /></span>
                <span className="pc-provider-text"><b>{label}</b><small>{description}</small></span>
                {ready !== undefined && <i className={`pc-dot ${ready ? 'is-ok' : ''}`} title={ready ? 'Configured' : 'Not configured'} />}
              </button>
            );
          })}
        </div>

        <div className="pc-main" role="tabpanel" aria-label={`${provider.label} setup`}>
          {activeProvider === 'zoom' && tenantScopeIssues.length > 0 && (
            <section className="pc-alert" role="alert">
              <span className="pc-alert-icon"><AlertTriangle size={18} /></span>
              <div>
                <h2>Zoom permissions need an update</h2>
                <p>Add the missing scopes in the Zoom Developer Console, publish the app changes, then ask the affected workspaces to reconnect Zoom.</p>
                <ul className="pc-alert-list">
                  <li><b>Missing scopes:</b> {[...new Set(tenantScopeIssues.flatMap((issue) => issue.missingScopes || []))].map((scope) => <code key={scope} style={{ marginLeft: 6 }}>{scope}</code>)}</li>
                  <li><b>Affected Zoom accounts:</b> {tenantScopeIssues.map((issue) => issue.accountEmail || `Workspace ${issue.tenantId}`).join(', ')}</li>
                </ul>
              </div>
            </section>
          )}
          {activeProvider !== 'zoom' && providerPermissionIssues.length > 0 && (
            <section className="pc-alert" role="alert">
              <span className="pc-alert-icon"><AlertTriangle size={18} /></span>
              <div>
                <h2>{provider.label} connection needs attention</h2>
                <p>{activeProvider === 'google'
                  ? <>Confirm <code>https://www.googleapis.com/auth/calendar.events</code> is enabled in the Google OAuth consent configuration, then ask the affected workspace to reconnect its Google account.</>
                  : activeProvider === 'zoho'
                    ? 'Check the OAuth Client ID, Secret, callback URL, Meeting scopes, and data center. For Multi-DC accounts, use the shared credential option. Ask the workspace to reconnect after the configuration is corrected.'
                    : 'Review this provider’s OAuth configuration, then ask the affected workspace to reconnect.'}</p>
                <ul className="pc-alert-list">
                  {providerPermissionIssues.map((issue) => <li key={`${issue.tenantId}-${issue.accountEmail || ''}`}><b>{issue.accountEmail || `Workspace ${issue.tenantId}`}</b><small>{issue.message}</small></li>)}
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
                    <span className="pc-eyebrow">{provider.label} app</span>
                    {activeProvider === 'zoom' ? <>
                      <h2>Local and production credentials</h2>
                      <p>Local uses Public Client OAuth with PKCE; production uses a Client ID and encrypted Client Secret. Runtime mode: <b>{status?.oauthMode === 'confidential' ? 'Production' : 'Local'}</b>.</p>
                    </> : <>
                      <h2>OAuth credentials</h2>
                      <p>Save the developer app credentials once. Each client workspace authorizes its own account using its subscription.</p>
                    </>}
                  </div>
                  {activeProvider === 'zoom'
                    ? <StatusChip tone={status?.connected ? 'ok' : 'muted'} label={status?.connected ? 'Connected' : 'Not connected'} />
                    : <StatusChip tone={providerReady ? 'ok' : 'muted'} label={providerReady ? 'Ready for workspaces' : 'Not configured'} />}
                </header>

                {activeProvider === 'zoom' ? (
                  <form className="pc-form" onSubmit={saveConfig}>
                    <label className="ui-field"><span className="ui-label">Local development public client ID</span><input className="ui-input" value={localPublicClientId} onChange={(event) => setLocalPublicClientId(event.target.value)} autoComplete="off" placeholder="Paste Development Public Client ID" /></label>
                    <label className="ui-field"><span className="ui-label">Production client ID</span><input className="ui-input" value={productionClientId} onChange={(event) => setProductionClientId(event.target.value)} autoComplete="off" placeholder="Paste Production Client ID" /></label>
                    <label className="ui-field"><span className="ui-label">Production client secret</span><input className="ui-input" type="password" value={productionClientSecret} onChange={(event) => setProductionClientSecret(event.target.value)} autoComplete="new-password" placeholder={status?.productionClientSecretConfigured ? 'Saved securely — enter only to replace' : 'Paste Production Client Secret'} required={Boolean(productionClientId) && !status?.productionClientSecretConfigured} /></label>
                    <div className="pc-form-actions">
                      <button className="ui-btn ui-btn--primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save credentials'}</button>
                      {status?.configured && <button className="ui-btn ui-btn--secondary" type="button" onClick={connectZoom} disabled={connecting}><Link2 size={15} /> {connecting ? 'Opening Zoom…' : status.connected ? 'Reconnect Zoom' : 'Connect Zoom account'}</button>}
                    </div>
                  </form>
                ) : (
                  <form className="pc-form" onSubmit={saveProviderConfig}>
                    <label className="ui-field"><span className="ui-label">Client ID</span><input className="ui-input" required value={providerClientId} onChange={(event) => setProviderClientId(event.target.value)} autoComplete="off" placeholder={`Paste ${provider.label} Client ID`} /></label>
                    <label className="ui-field"><span className="ui-label">Client secret</span><input className="ui-input" type="password" value={providerClientSecret} onChange={(event) => setProviderClientSecret(event.target.value)} autoComplete="new-password" placeholder={providerConfig?.clientSecretConfigured ? 'Saved securely — enter only to replace' : `Paste ${provider.label} Client Secret`} required={!providerConfig?.clientSecretConfigured} /></label>
                    {activeProvider === 'zoho' && <label className="ui-field"><span className="ui-label">Zoho OAuth app data center</span><select className="ui-select" value={providerAccountsServer} onChange={(event) => setProviderAccountsServer(event.target.value)}>{ZOHO_DATA_CENTERS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>}
                    <div className="pc-form-actions"><button className="ui-btn ui-btn--primary" type="submit" disabled={providerSaving}>{providerSaving ? 'Saving…' : 'Save credentials'}</button></div>
                  </form>
                )}

                {activeProvider === 'zoom' && status?.connected && (
                  <div className="pc-connected">
                    <span className="pc-dot is-ok" />
                    <span>Connected Zoom account: <b>{status.zoomEmail || status.zoomUserId || 'Authorized account'}</b></span>
                    <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={disconnect}>Disconnect</button>
                  </div>
                )}
                {activeProvider !== 'zoom' && (
                  <div className="pc-connected">
                    <span className={`pc-dot ${providerReady ? 'is-ok' : ''}`} />
                    <span>{providerReady ? 'Client account connection is completed by each workspace admin under Integrations.' : 'Save credentials to make this provider available to workspaces.'}</span>
                  </div>
                )}
              </section>

              <section className="pc-callback">
                <div className="pc-callback-label"><b>OAuth callback</b><small>Register this exact URL</small></div>
                <code title={activeProvider === 'zoom' ? registeredCallbackUrl : providerCallbackUrl}>
                  {activeProvider === 'zoom'
                    ? (registeredCallbackUrl || 'Loading callback URL…')
                    : (providerCallbackUrl || providerConfig?.redirectUri || fallbackProviderCallbackUrl(activeProvider))}
                </code>
                <button
                  type="button"
                  className="ui-btn ui-btn--secondary ui-btn--sm"
                  aria-label={`Copy ${provider.label} callback URL`}
                  onClick={activeProvider === 'zoom' ? copyCallback : copyProviderCallback}
                  disabled={activeProvider === 'zoom' && !registeredCallbackUrl}
                >
                  <Copy size={14} /> Copy
                </button>
              </section>
            </div>

            <aside className="ui-card pc-guide" aria-label={`${provider.label} setup guide`}>
              <header className="pc-card-head" style={{ marginBottom: 0 }}>
                <span className="pc-card-icon"><CircleHelp size={18} /></span>
                <div><span className="pc-eyebrow">Setup guide</span><h2>Connect {provider.label}{activeProvider === 'zoom' ? ' step by step' : ''}</h2></div>
              </header>
              <a className="ui-btn ui-btn--secondary ui-btn--sm" style={{ marginTop: 14 }} href={activeProvider === 'zoom' ? 'https://marketplace.zoom.us/develop/create' : setup.url} target="_blank" rel="noreferrer">
                Open {activeProvider === 'zoom' ? 'Zoom Developer Console' : setup.label} <ExternalLink size={14} />
              </a>
              {activeProvider === 'zoom' ? (
                <ol className="pc-steps">
                  <li><span>Open the console link above and sign in to the Zoom account you want to connect.</span></li>
                  <li><span>Choose <b>Developer → Build an App → General App → Create</b>.</span></li>
                  <li><span>Name it <b>Unified CRM Meetings</b> and select <b>User-managed</b>.</span></li>
                  <li><span>Enter the Development <b>Public Client ID</b> in the local field; enter the Production <b>Client ID and Client Secret</b> in the production fields.</span></li>
                  <li><span>Copy the callback URL; in <b>Basic Info → OAuth Information</b>, paste it into <b>OAuth Redirect URL</b> and <b>OAuth Allow Lists</b>, then save.</span></li>
                  <li><span>In <b>Scopes → Add Scopes</b>, add <code>meeting:write:meeting</code>, <code>meeting:read:list_meetings</code>, <code>meeting:update:meeting</code>, and <code>user:read:user</code>.</span></li>
                  <li><span>Return here, click <b>Connect Zoom account</b>, sign in, then click <b>Allow</b>.</span></li>
                  <li><span>When status shows <b>Connected</b>, click <b>Create meeting</b> below.</span></li>
                </ol>
              ) : (
                <ol className="pc-steps">
                  <li><span>Create an OAuth app in the provider console and copy its Client ID and Client Secret into this page.</span></li>
                  <li><span>Copy the callback URL into the app’s authorized redirect URI list, then save the app.</span></li>
                  <li><span>{setup.scopes}</span></li>
                  <li><span>Save credentials here, then enable this provider for client plans in Module Assignment.</span></li>
                  <li><span>Each client admin opens <b>Workspace Settings → Integrations</b>, connects their account, then schedules meetings.</span></li>
                </ol>
              )}
              {activeProvider === 'zoom' && <p className="pc-note">In Zoom, enable <b>Use Public Client OAuth</b> for local HTTP. Local mode uses PKCE; production mode uses its Client ID/Secret and an HTTPS callback. The backend selects by NODE_ENV or ZOOM_OAUTH_MODE.</p>}
              {activeProvider === 'google' && <p className="pc-note">If Google shows <b>403 access_denied</b> while the app is in Testing, add each connecting Google account under Google Auth Platform → Audience → Test users. Testing apps only allow listed accounts.</p>}
              {activeProvider === 'outlook' && <p className="pc-note"><b>Microsoft account type:</b> For Outlook.com, Hotmail, or Live accounts, open your Entra App Registration → <b>Authentication</b> and set Supported account types to <b>Accounts in any organizational directory and personal Microsoft accounts</b>. Keep the Client ID from that same registration here. This app uses Microsoft’s <code>/common</code> endpoint. Teams links require a work or school account with Teams enabled; personal calendars must expose an online provider in Microsoft Graph.</p>}
              {activeProvider === 'zoho' && <p className="pc-note"><b>Zoho connection setup:</b> For a single data center, set <code>ZOHO_ACCOUNTS_URL</code> to the region where this Client ID was created (for example, <code>https://accounts.zoho.in</code> for India), and use that region’s Client ID and Secret. For users in multiple regions, enable Multi-DC in Zoho API Console and use shared OAuth credentials across those regions.</p>}
              {activeProvider !== 'zoom' && <p className="pc-note">Client OAuth tokens and app secrets are stored encrypted. The connected workspace account owns the events and meeting links.</p>}
            </aside>
          </div>

          {activeProvider === 'zoom' && (
            <section className="ui-card pc-agenda" aria-label="Zoom meetings">
              <header className="pc-agenda-head">
                <div><span className="pc-eyebrow">Zoom agenda</span><h2 style={{ margin: 0, fontSize: 16, color: 'var(--text-1)' }}>Upcoming meetings</h2></div>
                <div className="pc-form-actions">
                  <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => loadMeetings().catch((error) => toast.error(apiError(error)))} disabled={!status?.connected || loading}><RefreshCw size={14} /> Refresh</button>
                  <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => setShowCreate(true)} disabled={!status?.connected}><Plus size={15} /> Create meeting</button>
                </div>
              </header>
              {!status?.connected ? <div className="pc-empty"><Video size={24} /><p>Save your Zoom app credentials and connect a Zoom account to create and view meetings.</p></div>
                : loading ? <div className="pc-empty">Loading Zoom meetings…</div>
                  : agenda.length === 0 ? <div className="pc-empty"><CalendarDays size={24} /><p>No upcoming Zoom meetings. Create one to get started.</p></div>
                    : agenda.map((day) => (
                      <div className="pc-day" key={day.key}>
                        <div className={`pc-day-date ${day.isToday ? 'is-today' : ''}`}>
                          <b>{day.date ? day.date.getDate() : '—'}</b>
                          <span>{day.date ? (day.isToday ? 'Today' : day.date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).replace(/\s*\d+\s*/, ' ').trim()) : 'Unscheduled'}</span>
                        </div>
                        <ul className="pc-day-list">
                          {day.items.map((meeting) => (
                            <li className="pc-meeting" key={meeting.id}>
                              <div className="pc-meeting-time">
                                <b>{meeting.start_time ? new Date(meeting.start_time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'}</b>
                                <small>{meeting.duration} min</small>
                              </div>
                              <div className="pc-meeting-main"><b>{meeting.topic || 'Zoom meeting'}</b><small>Meeting ID {meeting.id}</small></div>
                              <a className="ui-btn ui-btn--secondary ui-btn--sm" href={meeting.join_url} target="_blank" rel="noreferrer">Join <ExternalLink size={13} /></a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
            </section>
          )}
        </div>
      </div>

      <Modal
        open={showCreate}
        onClose={() => !creating && setShowCreate(false)}
        title="Create Zoom meeting"
        subtitle="The meeting is created on the connected platform Zoom account."
        footer={<>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setShowCreate(false)} disabled={creating}>Cancel</button>
          <button type="submit" form="pc-create-meeting" className="ui-btn ui-btn--primary" disabled={creating}>{creating ? 'Creating…' : 'Create Zoom meeting'}</button>
        </>}
      >
        <form id="pc-create-meeting" className="pc-modal-form" onSubmit={createMeeting}>
          <label className="ui-field pc-wide"><span className="ui-label">Meeting topic</span><input className="ui-input" value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} required maxLength="200" placeholder="e.g. Product demo" /></label>
          <label className="ui-field"><span className="ui-label">Start time</span><input className="ui-input" type="datetime-local" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} required /></label>
          <label className="ui-field"><span className="ui-label">Duration (minutes)</span><input className="ui-input" type="number" min="1" max="1440" value={form.duration} onChange={(event) => setForm({ ...form, duration: event.target.value })} required /></label>
          <label className="ui-field pc-wide"><span className="ui-label">Timezone</span><input className="ui-input" value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} required /></label>
          <label className="ui-field pc-wide"><span className="ui-label">Agenda (optional)</span><textarea className="ui-input" rows={3} value={form.agenda} onChange={(event) => setForm({ ...form, agenda: event.target.value })} maxLength="2000" /></label>
        </form>
      </Modal>
    </div>
  );
}
