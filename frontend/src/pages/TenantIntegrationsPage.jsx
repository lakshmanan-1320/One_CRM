import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, PlugZap, Video, RefreshCw, Mail, MessageCircle } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import SmsIntegrationCard from '../features/sms/components/SmsIntegrationCard';
import CallingIntegrationCard from '../features/calling/components/CallingIntegrationCard';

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

  return <section style={{ display: 'grid', gap: 20 }}>
    <header className="card" style={{ padding: 22 }}><span className="eyebrow">WORKSPACE SETTINGS</span><h1 style={{ margin: '5px 0 8px' }}>Integrations</h1><p className="muted" style={{ margin: 0 }}>Connect communication providers enabled for your workspace. Connections are shared with your workspace administrators.</p></header>
    {loading ? <div className="card" style={{ padding: 24 }}>Loading enabled integrations…</div> : providers.length === 0 ? <div className="card" style={{ padding: 24 }}>No integrations are currently available for this workspace.</div> :
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
        {providers.map((provider) => {
          if (provider.key === 'sms') return <SmsIntegrationCard key="sms" />;
          if (provider.key === 'calling') return <CallingIntegrationCard key="calling" />;
          const Icon = PROVIDER_ICONS[provider.key] || PlugZap;
          return <article className="card" key={provider.code} style={{ padding: 20, display: 'grid', gap: 13, alignContent: 'start' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon size={22} /><h2 style={{ margin: 0, fontSize: 18 }}>{provider.name}</h2></div>
            <div style={{ color: provider.connectionIssue ? '#9a5b00' : provider.connected ? '#087443' : '#64748b', fontSize: 13 }}>{provider.connectionIssue ? 'Connection needs attention' : provider.connected ? <><CheckCircle2 size={15} style={{ verticalAlign: '-3px', marginRight: 5 }} />Connected{(provider.accountEmail || provider.zoomEmail) ? ` as ${provider.accountEmail || provider.zoomEmail}` : ''}</> : 'Enabled for this workspace'}</div>
            {provider.connectionIssue && <p role="alert" style={{ margin: 0, color: '#8a4b00', fontSize: 12 }}>{provider.connectionIssue.message}</p>}
            {provider.key === 'whatsapp' && <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600 }}>WhatsApp registration PIN<input type="text" inputMode="numeric" autoComplete="off" maxLength={6} value={whatsappPin} onChange={event => setWhatsappPin(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Type six digits here" aria-label="WhatsApp registration PIN" style={{ width: 240, height: 44, padding: '8px 12px', border: '2px solid #64748b', borderRadius: 8, background: '#fff', color: '#172033', fontSize: 16, letterSpacing: 3 }} /><span className="muted" style={{ fontWeight: 400 }}>Use this number’s existing two-step PIN, or choose a new PIN if you have not set one.</span></label>}
            {provider.supported ? <>
              {!provider.configured && <p className="muted" style={{ margin: 0, fontSize: 13 }}>This integration is currently unavailable.</p>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="primary" type="button" disabled={!provider.configured || busy === provider.key || (provider.key === 'whatsapp' && (!facebookReady || whatsappPin.length !== 6))} onClick={() => connect(provider)}>{busy === provider.key ? 'Opening…' : provider.connected ? (provider.key === 'whatsapp' ? 'Connect new number' : 'Reconnect') : `Connect ${provider.name}`} <ExternalLink size={14} /></button>{provider.connected && <button className="ghost" type="button" disabled={busy === provider.key} onClick={() => disconnect(provider)}>Disconnect</button>}</div>
            </> : <p className="muted" style={{ margin: 0, fontSize: 13 }}>This integration is currently unavailable.</p>}
          </article>;
        })}
      </div>}
    {!loading && providers.length > 0 && <button type="button" className="ghost" onClick={load} style={{ justifySelf: 'start' }}><RefreshCw size={15} /> Refresh connection status</button>}
  </section>;
}
