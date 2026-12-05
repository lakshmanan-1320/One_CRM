import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, PlugZap, Video, RefreshCw, Mail, MessageCircle } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import SmsIntegrationCard from '../features/sms/components/SmsIntegrationCard';
import CallingIntegrationCard from '../features/calling/components/CallingIntegrationCard';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusChip } from '../components/ui/StatusChip';
import '../styles/settings-pages.css';

const PROVIDER_ICONS = { zoom: Video, google_meet: Video, zoho_meeting: Video, microsoft_teams: Video, gmail: Mail, zoho_mail: Mail, outlook_mail: Mail, whatsapp: MessageCircle };
const PROVIDER_NAMES = { zoom: 'Zoom', google_meet: 'Google Meet', zoho_meeting: 'Zoho Meeting', microsoft_teams: 'Outlook / Microsoft Teams', gmail:'Gmail', zoho_mail:'Zoho Mail', outlook_mail:'Outlook Mail' };

export default function TenantIntegrationsPage() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [facebookReady, setFacebookReady] = useState(false);
  const [whatsappPin, setWhatsappPin] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await axiosClient.get('/tenant/integrations'); setProviders(data?.data || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load workspace integrations.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const whatsapp = providers.find((provider) => provider.key === 'whatsapp' && provider.configured);
    if (!whatsapp) return undefined;
    const initialize = () => { if (!window.FB) return; window.FB.init({ appId: whatsapp.appId, xfbml: false, version: whatsapp.graphVersion }); setFacebookReady(true); };
    if (window.FB) initialize();
    else {
      let script = document.getElementById('facebook-jssdk');
      if (!script) { script = document.createElement('script'); script.id = 'facebook-jssdk'; script.src = 'https://connect.facebook.net/en_US/sdk.js'; script.async = true; document.body.appendChild(script); }
      script.addEventListener('load', initialize);
      return () => script.removeEventListener('load', initialize);
    }
    return undefined;
  }, [providers]);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const key = ['zoom', 'google_meet', 'zoho_meeting', 'outlook', 'gmail', 'zoho_mail', 'outlook_mail'].find((name) => query.has(name));
    if (!key) return;
    if (query.get(key) === 'connected') toast.success(`${PROVIDER_NAMES[key]} is connected to this workspace.`);
    else toast.error(query.get('message') || `Could not connect ${PROVIDER_NAMES[key]}.`);
    window.history.replaceState({}, '', location.pathname); load();
  }, [location.pathname, location.search, load]);

  const connect = async (provider) => {
    if (provider.key === 'whatsapp') {
      if (!/^\d{6}$/.test(whatsappPin)) { toast.error('Enter the six-digit WhatsApp registration PIN first.'); return; }
      if (!window.FB || !facebookReady) { toast.error('Meta signup is still loading. Please try again in a moment.'); return; }
      setBusy(provider.key);
      let code = null; let metadata = null; let finished = false;
      const finish = async () => {
        if (finished || !code || !metadata?.waba_id || !metadata?.phone_number_id) return;
        finished = true; window.removeEventListener('message', onMetaMessage);
        try { await axiosClient.post('/tenant/integrations/whatsapp/connect', { code, wabaId: metadata.waba_id, phoneNumberId: metadata.phone_number_id, pin: whatsappPin }); setWhatsappPin(''); toast.success('WhatsApp Business number connected.'); navigate('/module/whatsapp'); }
        catch (error) { toast.error(error.response?.data?.error?.message || 'Could not finish WhatsApp signup.'); }
        finally { setBusy(''); }
      };
      const onMetaMessage = (event) => {
        if (!['https://www.facebook.com', 'https://web.facebook.com'].includes(event.origin)) return;
        let data = event.data; if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
        if (data?.type === 'WA_EMBEDDED_SIGNUP' && ['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(data.event)) { metadata = data.data; finish(); }
      };
      window.addEventListener('message', onMetaMessage);
      window.FB.login((response) => { code = response.authResponse?.code || null; if (!code) { window.removeEventListener('message', onMetaMessage); setBusy(''); toast.error('Meta signup was cancelled or did not return an authorization code.'); return; } finish(); }, { config_id: provider.signupConfigId, response_type: 'code', override_default_response_type: true, extras: { setup: {}, version: 'v4' } });
      return;
    }
    setBusy(provider.key);
    try {
      const path = ['gmail','zoho_mail','outlook_mail'].includes(provider.key) ? `/tenant/integrations/mail/${provider.key}/connect` : provider.key === 'zoom' ? '/tenant/integrations/zoom/connect' : `/tenant/integrations/${provider.key}/connect`;
      const { data } = await axiosClient.post(path); window.location.assign(data.data.authorizationUrl);
    } catch (error) {
      const message = error.response?.data?.error?.message || '';
      toast.error(/super.?admin|client.?secret|client.?id|scope|redirect.?uri|oauth app/i.test(message)
        ? `${provider.name} is currently unavailable. Please try again later.`
        : message || `Could not start ${provider.name} connection.`);
      setBusy('');
    }
  };
  const disconnect = async (provider) => {
    setBusy(provider.key);
    try {
      const path = ['gmail','zoho_mail','outlook_mail'].includes(provider.key) ? `/tenant/integrations/mail/${provider.key}/connection` : provider.key === 'zoom' ? '/tenant/integrations/zoom/connection' : `/tenant/integrations/${provider.key}/connection`;
      await axiosClient.delete(path); toast.success(`${provider.name} disconnected from this workspace.`); await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || `Could not disconnect ${provider.name}.`); }
    finally { setBusy(''); }
  };

  const GROUPS = [
    { id: 'meetings', label: 'Meetings', hint: 'Schedule video calls from leads and the calendar', keys: ['zoom', 'google_meet', 'zoho_meeting', 'microsoft_teams', 'outlook'] },
    { id: 'mail', label: 'Mail', hint: 'Send and sync email from a shared inbox', keys: ['gmail', 'zoho_mail', 'outlook_mail'] },
    { id: 'messaging', label: 'Messaging & voice', hint: 'WhatsApp, SMS and calling providers', keys: ['whatsapp', 'sms', 'calling'] },
  ];
  const grouped = GROUPS.map((group) => ({ ...group, items: providers.filter((provider) => group.keys.includes(provider.key)) }));
  const others = providers.filter((provider) => !GROUPS.some((group) => group.keys.includes(provider.key)));
  if (others.length) grouped.push({ id: 'other', label: 'Other', hint: 'Additional providers', items: others });
  const connectedCount = providers.filter((provider) => provider.connected).length;

  const renderProvider = (provider) => {
    if (provider.key === 'sms') return <div className="ti-embed" key="sms"><SmsIntegrationCard /></div>;
    if (provider.key === 'calling') return <div className="ti-embed" key="calling"><CallingIntegrationCard /></div>;
    const Icon = PROVIDER_ICONS[provider.key] || PlugZap;
    const tone = provider.connectionIssue ? 'warn' : provider.connected ? 'ok' : 'muted';
    return <article className={`ui-card ti-card ${provider.connected ? 'is-connected' : ''}`} key={provider.code || provider.key}>
      <header>
        <span className="ti-icon"><Icon size={20} /></span>
        <div><h3>{provider.name}</h3><StatusChip tone={tone} label={provider.connectionIssue ? 'Needs attention' : provider.connected ? 'Connected' : 'Not connected'} dot /></div>
      </header>
      {provider.connected && (provider.accountEmail || provider.zoomEmail) && <p className="ti-account"><CheckCircle2 size={14} /> {provider.accountEmail || provider.zoomEmail}</p>}
      {provider.connectionIssue && <p role="alert" className="ti-issue">{provider.connectionIssue.message}</p>}
      {provider.key === 'whatsapp' && <label className="ui-field ti-pin"><span>WhatsApp registration PIN</span>
        <input className="ui-input" type="text" inputMode="numeric" autoComplete="off" maxLength={6} value={whatsappPin} onChange={(event) => setWhatsappPin(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Six digits" aria-label="WhatsApp registration PIN" />
        <small>Use this number’s existing two-step PIN, or choose a new PIN if you have not set one.</small></label>}
      {provider.supported ? <>
        {!provider.configured && <p className="ti-muted">This integration is currently unavailable.</p>}
        <footer>
          <button className={`ui-btn ui-btn--sm ${provider.connected ? 'ui-btn--secondary' : 'ui-btn--primary'}`} type="button" disabled={!provider.configured || busy === provider.key || (provider.key === 'whatsapp' && (!facebookReady || whatsappPin.length !== 6))} onClick={() => connect(provider)}>
            {busy === provider.key ? 'Opening…' : provider.connected ? (provider.key === 'whatsapp' ? 'Connect new number' : 'Reconnect') : `Connect ${provider.name}`} <ExternalLink size={13} />
          </button>
          {provider.connected && <button className="ui-btn ui-btn--ghost ui-btn--sm ti-danger" type="button" disabled={busy === provider.key} onClick={() => disconnect(provider)}>Disconnect</button>}
        </footer>
      </> : <p className="ti-muted">This integration is currently unavailable.</p>}
    </article>;
  };

  return <main className="ui-page ti-page">
    <PageHeader crumbs={['Settings', 'Integrations']} title="Integrations" icon={PlugZap} variant="split"
      subtitle="Connect communication providers enabled for your workspace. Connections are shared with your workspace administrators."
      context={!loading && providers.length > 0 && <div className="ti-progress" aria-label={`${connectedCount} of ${providers.length} connected`}>
        <div><b>{connectedCount}</b><small>of {providers.length} connected</small></div>
        <span>{providers.map((provider) => <i key={provider.key} className={provider.connected ? 'is-on' : ''} title={provider.name} />)}</span>
      </div>}
      actions={<button type="button" className="ui-btn ui-btn--secondary" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh status</button>} />
    {loading ? <div className="ui-card st-loading">Loading enabled integrations…</div> : providers.length === 0 ? <div className="ui-card st-loading">No integrations are currently available for this workspace.</div> :
      grouped.filter((group) => group.items.length).map((group) => <section key={group.id} className="ti-group" aria-label={group.label}>
        <header><h2>{group.label}</h2><p>{group.hint}</p><span>{group.items.filter((item) => item.connected).length}/{group.items.length}</span></header>
        <div className="ti-grid">{group.items.map(renderProvider)}</div>
      </section>)}
  </main>;
}
