import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, PlugZap, Video, RefreshCw, Mail } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import SmsIntegrationCard from '../features/sms/components/SmsIntegrationCard';

const PROVIDER_ICONS = { zoom: Video, google_meet: Video, zoho_meeting: Video, microsoft_teams: Video, gmail: Mail, zoho_mail: Mail, outlook_mail: Mail };
const PROVIDER_NAMES = { zoom: 'Zoom', google_meet: 'Google Meet', zoho_meeting: 'Zoho Meeting', microsoft_teams: 'Outlook / Microsoft Teams', gmail:'Gmail', zoho_mail:'Zoho Mail', outlook_mail:'Outlook Mail' };

export default function TenantIntegrationsPage() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const location = useLocation();
  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await axiosClient.get('/tenant/integrations'); setProviders(data?.data || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load workspace integrations.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const key = ['zoom', 'google_meet', 'zoho_meeting', 'outlook', 'gmail', 'zoho_mail', 'outlook_mail'].find((name) => query.has(name));
    if (!key) return;
    if (query.get(key) === 'connected') toast.success(`${PROVIDER_NAMES[key]} is connected to this workspace.`);
    else toast.error(query.get('message') || `Could not connect ${PROVIDER_NAMES[key]}.`);
    window.history.replaceState({}, '', location.pathname); load();
  }, [location.pathname, location.search, load]);

  const connect = async (provider) => {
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
    <header className="card" style={{ padding: 22 }}><span className="eyebrow">WORKSPACE SETTINGS</span><h1 style={{ margin: '5px 0 8px' }}>Integrations</h1><p className="muted" style={{ margin: 0 }}>Connect the mail, meeting and SMS services enabled for your workspace. Connections are shared with your workspace administrators.</p></header>
    {loading ? <div className="card" style={{ padding: 24 }}>Loading enabled integrations…</div> : providers.length === 0 ? <div className="card" style={{ padding: 24 }}>No integrations are currently available for this workspace.</div> :
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
        {providers.map((provider) => {
          if (provider.key === 'sms') return <SmsIntegrationCard key="sms" />;
          const Icon = PROVIDER_ICONS[provider.key] || PlugZap;
          return <article className="card" key={provider.code} style={{ padding: 20, display: 'grid', gap: 13, alignContent: 'start' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon size={22} /><h2 style={{ margin: 0, fontSize: 18 }}>{provider.name}</h2></div>
            <div style={{ color: provider.connectionIssue ? '#9a5b00' : provider.connected ? '#087443' : '#64748b', fontSize: 13 }}>{provider.connectionIssue ? 'Connection needs attention' : provider.connected ? <><CheckCircle2 size={15} style={{ verticalAlign: '-3px', marginRight: 5 }} />Connected{(provider.accountEmail || provider.zoomEmail) ? ` as ${provider.accountEmail || provider.zoomEmail}` : ''}</> : 'Enabled for this workspace'}</div>
            {provider.connectionIssue && <p role="alert" style={{ margin: 0, color: '#8a4b00', fontSize: 12 }}>{provider.connectionIssue.message}</p>}
            {provider.supported ? <>
              {!provider.configured && <p className="muted" style={{ margin: 0, fontSize: 13 }}>This integration is currently unavailable.</p>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="primary" type="button" disabled={!provider.configured || busy === provider.key} onClick={() => connect(provider)}>{busy === provider.key ? 'Opening…' : provider.connected ? 'Reconnect' : `Connect ${provider.name}`} <ExternalLink size={14} /></button>{provider.connected && <button className="ghost" type="button" disabled={busy === provider.key} onClick={() => disconnect(provider)}>Disconnect</button>}</div>
            </> : <p className="muted" style={{ margin: 0, fontSize: 13 }}>This integration is currently unavailable.</p>}
          </article>;
        })}
      </div>}
    {!loading && providers.length > 0 && <button type="button" className="ghost" onClick={load} style={{ justifySelf: 'start' }}><RefreshCw size={15} /> Refresh connection status</button>}
  </section>;
}
