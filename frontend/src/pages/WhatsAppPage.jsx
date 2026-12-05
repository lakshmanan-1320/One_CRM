/**
 * WhatsApp (Meta Cloud API).
 *
 * Super Admin panel: readiness checks, Meta app credentials + webhook callback,
 * a setup guide and a workspace access board with per-company switches.
 * Workspace panel: a chat studio (threads / conversation / lead details) and
 * a campaigns view with delivery meters.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Copy, ExternalLink, Globe, KeyRound, Link2, Loader2, Megaphone, MessageCircle,
  MessagesSquare, Paperclip, Phone, Plus, RefreshCw, Search, Send, ShieldCheck, Users, X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
import '../styles/provider-console.css';
import './WhatsAppPage.css';

const unwrap = (r) => r.data?.data ?? r.data;

const GUIDE = [
  ['Create and prepare your Meta app.', 'In Meta for Developers, create a Business app, add WhatsApp, and make sure your business portfolio and app roles are set up.'],
  ['Configure Embedded Signup v4.', 'Create a v4 configuration in Meta for onboarding a new WhatsApp Cloud API number, then save its Configuration ID here.'],
  ['Save the app credentials here.', 'Enter the Meta App ID, App Secret, Configuration ID, and the Graph API version used by your app. Save the credentials.'],
  ['Set up the webhook.', <>Set <code>WHATSAPP_WEBHOOK_VERIFY_TOKEN</code> in <code>backend/.env</code>. In Meta’s WhatsApp webhook settings, enter the callback URL shown here and that same Verify Token, complete verification, and subscribe to <code>messages</code>.</>],
  ['Connect client workspaces.', 'Enable WhatsApp for each client below. A workspace admin can then open Workspace Settings → Integrations and connect that client’s own WhatsApp Business account.'],
  ['Prepare for production.', 'Use your deployed HTTPS backend URL and complete Meta’s required app review and business verification before onboarding customers outside your app roles.'],
];

function PlatformWhatsApp() {
  const [config, setConfig] = useState(null); const [tenants, setTenants] = useState([]);
  const [form, setForm] = useState({ appId: '', appSecret: '', signupConfigId: '', graphVersion: 'v26.0' });
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const load = useCallback(async () => { setLoading(true); try { const [c,t]=await Promise.all([axiosClient.get('/platform/whatsapp/status'),axiosClient.get('/platform/whatsapp/tenants')]); const data=unwrap(c);setConfig(data);setForm(x=>({...x,appId:data.appId||'',signupConfigId:data.signupConfigId||'',graphVersion:data.graphVersion||'v26.0'}));setTenants(unwrap(t)||[]); } catch(e) { toast.error(e.response?.data?.error?.message||'Could not load WhatsApp configuration.'); } finally { setLoading(false); } }, []);
  useEffect(()=>{load();},[load]);
  const save=async(e)=>{e.preventDefault();setSaving(true);try{const next=unwrap(await axiosClient.put('/platform/whatsapp/config',form));setConfig(next);setForm(x=>({...x,appSecret:''}));toast.success('WhatsApp credentials saved securely.');}catch(e){toast.error(e.response?.data?.error?.message||'Could not save credentials.');}finally{setSaving(false);}};
  const enable=async(t)=>{try{await axiosClient.patch(`/platform/whatsapp/tenants/${t.tenantId}`,{enabled:!t.enabled});setTenants(rows=>rows.map(x=>x.tenantId===t.tenantId?{...x,enabled:!x.enabled}:x));toast.success(`WhatsApp ${t.enabled?'disabled':'enabled'} for ${t.tenantName}.`);}catch(e){toast.error(e.response?.data?.error?.message||'Could not update workspace access.');}};
  const copy=async()=>{try{await navigator.clipboard.writeText(config.webhookUrl);toast.success('Webhook URL copied.');}catch{toast.error('Could not copy webhook URL.');}};

  const canToggle = Boolean(config?.configured && config?.verifyTokenConfigured);
  const checks = config ? [
    { key: 'app', icon: KeyRound, label: 'Meta app credentials', ok: Boolean(config.configured), hint: config.configured ? `App ${config.appId || '—'} · Graph ${config.graphVersion || '—'}` : 'Meta app credentials not configured' },
    { key: 'token', icon: ShieldCheck, label: 'Webhook Verify Token', ok: Boolean(config.verifyTokenConfigured), hint: config.verifyTokenConfigured ? 'Configured in backend environment.' : 'Set WHATSAPP_WEBHOOK_VERIFY_TOKEN in backend/.env, then restart the backend.' },
    { key: 'public', icon: Globe, label: 'Public HTTPS callback', ok: Boolean(config.webhookPublic), hint: config.webhookPublic ? 'Meta can reach the webhook.' : 'Set backend PUBLIC_API_URL to a public HTTPS URL.' },
  ] : [];

  return (
    <div className="ui-page wa-page">
      <PageHeader
        variant="split"
        crumbs={['Communication', 'WhatsApp']}
        title="WhatsApp"
        subtitle="Configure Embedded Signup once, then enable WhatsApp for each client workspace."
        icon={MessageCircle}
        context={(
          <dl className="wa-figures">
            <div><dt>Workspaces</dt><dd>{tenants.length}</dd></div>
            <div><dt>Enabled</dt><dd>{tenants.filter((t) => t.enabled).length}</dd></div>
            <div><dt>Numbers live</dt><dd className="is-ok">{tenants.filter((t) => t.connected).length}</dd></div>
          </dl>
        )}
      />

      {loading ? (
        <div className="ui-card pc-empty"><Loader2 size={22} className="wa-spin" /><span>Loading WhatsApp settings…</span></div>
      ) : (
        <>
          <ul className="wa-checks" aria-label="Readiness">
            {checks.map(({ key, icon: Icon, label, ok, hint }) => (
              <li key={key} className={`wa-check ${ok ? 'is-ok' : 'is-warn'}`}>
                <span className="wa-check-icon"><Icon size={17} /></span>
                <span className="wa-check-text"><b>{label}</b><small>{hint}</small></span>
                {ok ? <CheckCircle2 size={18} className="wa-check-mark" aria-label="Ready" /> : <AlertTriangle size={18} className="wa-check-mark" aria-label="Needs attention" />}
              </li>
            ))}
          </ul>

          <div className="pc-grid">
            <div className="pc-stack">
              <form className="ui-card pc-card" onSubmit={save}>
                <div className="pc-card-head">
                  <span className="pc-card-icon"><KeyRound size={18} /></span>
                  <div>
                    <span className="pc-eyebrow">Meta Cloud API</span>
                    <h2>Meta app credentials</h2>
                    <p>Client tokens are encrypted in the CRM master database.</p>
                  </div>
                </div>
                <div className="pc-form">
                  <label className="ui-field"><span className="ui-label">Meta App ID</span><input className="ui-input" value={form.appId} onChange={e=>setForm({...form,appId:e.target.value})} required /></label>
                  <label className="ui-field"><span className="ui-label">Meta App Secret</span><input className="ui-input" type="password" autoComplete="new-password" value={form.appSecret} onChange={e=>setForm({...form,appSecret:e.target.value})} placeholder={config?.appSecretConfigured?'Saved securely · enter to replace':'Paste App Secret'} required={!config?.appSecretConfigured}/></label>
                  <div className="wa-form-pair">
                    <label className="ui-field"><span className="ui-label">Embedded Signup Configuration ID</span><input className="ui-input" value={form.signupConfigId} onChange={e=>setForm({...form,signupConfigId:e.target.value})} required /></label>
                    <label className="ui-field"><span className="ui-label">Graph API Version</span><input className="ui-input" value={form.graphVersion} onChange={e=>setForm({...form,graphVersion:e.target.value})} required /></label>
                  </div>
                  <div className="pc-form-actions">
                    <button className="ui-btn ui-btn--primary" disabled={saving}>{saving?'Saving…':'Save credentials'}</button>
                    <button className="ui-btn ui-btn--secondary" type="button" onClick={load}><RefreshCw size={14}/> Refresh status</button>
                  </div>
                </div>
              </form>

              <div className="pc-callback">
                <div className="pc-callback-label"><b>Webhook callback</b><small>Paste into Meta webhook settings</small></div>
                <code title={config?.webhookUrl}>{config?.webhookUrl}</code>
                <button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={copy}><Copy size={14}/> Copy</button>
              </div>
              <p className="pc-note">
                Add this callback URL and the Verify Token from backend <code>.env</code> to your Meta app webhook settings. Subscribe to <code>messages</code>; also subscribe to <code>smb_message_echoes</code> to show messages sent from a connected Business App.
                {!config?.webhookPublic && <> For Meta to reach it during local development, set backend <code>PUBLIC_API_URL</code> to your public HTTPS tunnel URL. In production, use your deployed HTTPS URL.</>}
              </p>

              <section className="ui-card pc-card" aria-labelledby="wa-access-title">
                <div className="pc-card-head">
                  <span className="pc-card-icon"><Users size={18} /></span>
                  <div>
                    <h2 id="wa-access-title">Workspace access</h2>
                    <p>Enable the integration for each client. Their administrator can then connect that client’s own WhatsApp Business number.</p>
                  </div>
                </div>
                {!canToggle && <p className="wa-hint-warn"><AlertTriangle size={14}/> Save the Meta app credentials and the Verify Token before enabling workspaces.</p>}
                {tenants.length === 0 ? <p className="pc-note">No workspaces found.</p> : (
                  <ul className="wa-access">
                    {tenants.map((t) => (
                      <li key={t.tenantId} className={t.enabled ? 'is-on' : ''}>
                        <Avatar name={t.tenantName} accent={t.enabled} />
                        <span className="wa-access-text">
                          <b>{t.tenantName}</b>
                          <small>{t.connected ? <><span className="wa-live-dot" />{t.phoneNumber || 'WhatsApp number'}</> : 'Not connected'}</small>
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(t.enabled)}
                          aria-label={`WhatsApp for ${t.tenantName}`}
                          className={`wa-switch ${t.enabled ? 'is-on' : ''}`}
                          disabled={!canToggle}
                          onClick={() => enable(t)}
                        ><span /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <aside className="ui-card pc-guide wa-guide">
              <div className="pc-card-head">
                <span className="pc-card-icon"><MessageCircle size={18} /></span>
                <div><span className="pc-eyebrow">Setup guide</span><h2>Connect WhatsApp Cloud API</h2></div>
              </div>
              <a className="ui-btn ui-btn--secondary ui-btn--sm" href="https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider" target="_blank" rel="noreferrer">Open Meta Embedded Signup guide <ExternalLink size={14}/></a>
              <ol className="pc-steps">
                {GUIDE.map(([title, body]) => <li key={title}><div><b>{title}</b><span>{body}</span></div></li>)}
              </ol>
              <p className="pc-note"><b>Local Embedded Signup test:</b> Keep the backend on port <code>5000</code> and frontend on <code>5173</code>. Run your HTTPS tunnel to frontend port <code>5173</code>; Vite forwards <code>/api</code> to the local backend, including the webhook. Set backend <code>PUBLIC_API_URL</code> to this same tunnel URL and use the webhook callback shown above in Meta. Open the HTTPS tunnel URL for Facebook signup; plain HTTP localhost cannot complete Meta login. For a local test workspace, register that tunnel hostname as its Workspace Domain, then restore the client’s normal domain after testing.</p>
              <p className="pc-note">Keep <code>VITE_API_URL=/api</code>. Add the tunnel hostname to Meta App Domains and JavaScript SDK allowed domains, and add the full CRM page URL to Valid OAuth Redirect URIs. Do not replace the app’s existing Website URL.</p>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function WorkspaceWhatsApp() {
  const attachmentInput = useRef(null);
  const [info, setInfo] = useState(null);
  const [messages, setMessages] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [leadId, setLeadId] = useState('');
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showLeadPicker, setShowLeadPicker] = useState(false);
  const [leadSearch, setLeadSearch] = useState('');
  const [templates, setTemplates] = useState([]);
  const [templateStatuses, setTemplateStatuses] = useState([]);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [composeMode, setComposeMode] = useState('reply');
  const [templateKey, setTemplateKey] = useState('');
  const [templateValues, setTemplateValues] = useState([]);
  const [optInConfirmed, setOptInConfirmed] = useState(false);
  const [registrationPin, setRegistrationPin] = useState('');
  const [waSection, setWaSection] = useState('inbox');
  const [campaigns, setCampaigns] = useState([]);
  const [campaignDetails, setCampaignDetails] = useState({});
  const [campaignDetailsBusy, setCampaignDetailsBusy] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [campaignLeadIds, setCampaignLeadIds] = useState([]);
  const [campaignSaving, setCampaignSaving] = useState(false);
  const [campaignOptIn, setCampaignOptIn] = useState(false);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);

  useEffect(() => {
    setAttachment(null);
    if (attachmentInput.current) attachmentInput.current.value = '';
  }, [leadId]);

  const load = useCallback(async (silent = false) => {
    try {
      const [connectionResult, inboxResult, recipientResult] = await Promise.all([
        axiosClient.get('/tenant/integrations/whatsapp/connection'),
        axiosClient.get('/tenant/integrations/whatsapp/inbox'),
        axiosClient.get('/tenant/integrations/whatsapp/recipients')
      ]);
      setInfo(unwrap(connectionResult));
      setMessages(unwrap(inboxResult) || []);
      const people = unwrap(recipientResult) || [];
      setRecipients(people);
      setLeadId(current => people.some(person => person.leadId === current) ? current : (people[0]?.leadId || ''));
    } catch (error) {
      if (!silent) toast.error(error.response?.data?.error?.message || 'Could not load WhatsApp.');
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 7000);
    return () => clearInterval(timer);
  }, [load]);

  const refreshTemplates = useCallback(async () => {
    setTemplateBusy(true);
    try {
      const approved = unwrap(await axiosClient.get('/tenant/integrations/whatsapp/templates')) || [];
      setTemplates(approved);
      try { setTemplateStatuses(unwrap(await axiosClient.get('/tenant/integrations/whatsapp/templates/manage')) || []); }
      catch { setTemplateStatuses([]); }
    }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load approved WhatsApp templates.'); }
    finally { setTemplateBusy(false); }
  }, []);
  useEffect(() => { if (info?.connected) refreshTemplates(); }, [info?.connected, refreshTemplates]);
  const refreshCampaigns = useCallback(async () => {
    try { setCampaigns(unwrap(await axiosClient.get('/tenant/integrations/whatsapp/campaigns')) || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load WhatsApp campaigns.'); }
  }, []);
  const toggleCampaignDetails = useCallback(async (campaignId) => {
    if (campaignDetails[campaignId]) { setCampaignDetails(current => { const next={...current}; delete next[campaignId]; return next; }); return; }
    setCampaignDetailsBusy(campaignId);
    try { const details=unwrap(await axiosClient.get(`/tenant/integrations/whatsapp/campaigns/${campaignId}`)); setCampaignDetails(current=>({...current,[campaignId]:details})); }
    catch(error) { toast.error(error.response?.data?.error?.message||'Could not load recipient delivery statuses.'); }
    finally { setCampaignDetailsBusy(''); }
  }, [campaignDetails]);
  useEffect(() => { if (info?.connected) refreshCampaigns(); }, [info?.connected, refreshCampaigns]);
  useEffect(() => {
    if (waSection !== 'campaigns' || !campaigns.some(campaign => ['queued','sending'].includes(campaign.status))) return undefined;
    const timer = setInterval(refreshCampaigns, 2500);
    return () => clearInterval(timer);
  }, [waSection, campaigns, refreshCampaigns]);

  const finishSignup = useCallback(async (code, metadata) => {
    if (!code || !metadata?.waba_id || !metadata?.phone_number_id) return;
    window.__waSignupCode = null;
    window.__waSignupMetadata = null;
    setBusy(true);
    try {
      await axiosClient.post('/tenant/integrations/whatsapp/connect', {
        code, wabaId: metadata.waba_id, phoneNumberId: metadata.phone_number_id, pin: registrationPin
      });
      setRegistrationPin('');
      toast.success('WhatsApp Business number connected.');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not finish WhatsApp signup.');
    } finally {
      setBusy(false);
    }
  }, [load, registrationPin]);

  useEffect(() => {
    const handler = event => {
      if (!['https://www.facebook.com', 'https://web.facebook.com'].includes(event.origin)) return;
      let data = event.data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
      if (data?.type === 'WA_EMBEDDED_SIGNUP' && ['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(data.event)) {
        window.__waSignupMetadata = data.data;
        if (window.__waSignupCode) finishSignup(window.__waSignupCode, data.data);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [finishSignup]);

  const connect = () => {
    if (!/^\d{6}$/.test(registrationPin)) { toast.error('Enter the six-digit WhatsApp registration PIN before connecting.'); return; }
    if (!window.FB) { toast.error('Meta signup could not load. Please refresh and try again.'); return; }
    window.__waSignupMetadata = null;
    window.__waSignupCode = null;
    const extras = { setup: {}, version: 'v4' };
    window.FB.login(response => {
      const code = response.authResponse?.code;
      if (!code) { toast.error('Meta signup was cancelled or did not return an authorization code.'); return; }
      window.__waSignupCode = code;
      if (window.__waSignupMetadata) finishSignup(code, window.__waSignupMetadata);
    }, { config_id: info.signupConfigId, response_type: 'code', override_default_response_type: true, extras });
  };

  useEffect(() => {
    if (!info?.appId) return;
    if (!document.getElementById('facebook-jssdk')) {
      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.onload = () => window.FB?.init({ appId: info.appId, xfbml: false, version: info.graphVersion });
      document.body.appendChild(script);
    } else if (window.FB) window.FB.init({ appId: info.appId, xfbml: false, version: info.graphVersion });
  }, [info]);

  const send = async event => {
    event.preventDefault();
    if (!leadId || (!text.trim() && !attachment)) return;
    if (!replyWindowOpen) { toast.info('Free-text messages are available within 24 hours after the customer messages this WhatsApp number. Use an approved template to start the conversation.'); return; }
    setBusy(true);
    try {
      if (attachment) {
        await axiosClient.post('/tenant/integrations/whatsapp/send-file', attachment, {
          params: { leadId, filename: attachment.name, caption: text.trim() },
          headers: { 'Content-Type': 'application/octet-stream' },
          timeout: 120000,
        });
      } else {
        await axiosClient.post('/tenant/integrations/whatsapp/send', { leadId, text: text.trim() });
      }
      setText('');
      setAttachment(null);
      if (attachmentInput.current) attachmentInput.current.value = '';
      await load(true);
      toast.success(attachment ? 'WhatsApp accepted the document. Delivery status will update shortly.' : 'WhatsApp accepted the message. Delivery status will update shortly.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not send WhatsApp message.');
    } finally {
      setBusy(false);
    }
  };

  const sendTemplate = async event => {
    event.preventDefault();
    if (!leadId || !selectedTemplate || !optInConfirmed) return;
    setBusy(true);
    try {
      await axiosClient.post('/tenant/integrations/whatsapp/send-template', {
        leadId, templateName: selectedTemplate.name, language: selectedTemplate.language,
        parameters: templateValues, optInConfirmed
      });
      setTemplateValues([]);
      setOptInConfirmed(false);
      await load(true);
      toast.success('Meta accepted the template message. Delivery status will update shortly.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not send the WhatsApp template.');
    } finally { setBusy(false); }
  };

  const sendCampaign = async event => {
    event.preventDefault();
    if (!campaignName.trim() || !selectedTemplate || !campaignLeadIds.length || !campaignOptIn) return;
    setCampaignSaving(true);
    try {
      const result = unwrap(await axiosClient.post('/tenant/integrations/whatsapp/campaigns', {
        name: campaignName.trim(), templateName: selectedTemplate.name, language: selectedTemplate.language,
        parameters: templateValues, leadIds: campaignLeadIds, optInConfirmed: campaignOptIn
      }));
      toast.success(`Campaign queued for ${result.totalRecipients} leads. Delivery status will update here.`);
      setCampaignName(''); setCampaignLeadIds([]); setCampaignOptIn(false); setTemplateValues([]); setTemplateKey('');
      await refreshCampaigns();
      setCampaignModalOpen(false);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not send WhatsApp campaign.'); }
    finally { setCampaignSaving(false); }
  };
  const openCampaignModal = () => {
    setCampaignName(''); setCampaignLeadIds(recipients.slice(0,100).map(person=>person.leadId)); setCampaignOptIn(false); setTemplateKey(''); setTemplateValues([]);
    setCampaignModalOpen(true);
  };

  const selectedLead = recipients.find(person => person.leadId === leadId);
  const selectedTemplate = templates.find(template => `${template.name}|${template.language}` === templateKey);
  const templateBody = selectedTemplate?.components?.find(component => component.type === 'BODY')?.text || '';
  const templateVariableCount = Math.max(0, ...[...templateBody.matchAll(/\{\{(\d+)\}\}/g)].map(match => Number(match[1])));
  const templatePreview = templateBody.replace(/\{\{(\d+)\}\}/g, (_, number) => templateValues[Number(number) - 1]?.trim() || `{{${number}}}`);
  const thread = messages.filter(message => String(message.lead_id) === String(leadId)).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  const latestInbound = [...thread].reverse().find(message => message.direction === 'inbound');
  const replyWindowOpen = !!latestInbound && Date.now() - new Date(latestInbound.timestamp).getTime() < 24 * 60 * 60 * 1000;
  const visibleRecipients = recipients.filter(person => `${person.personName} ${person.leadName} ${person.email || ''} ${person.phone}`.toLowerCase().includes(leadSearch.toLowerCase()));

  const pickTemplate = (nextKey) => {
    setTemplateKey(nextKey);
    const next = templates.find(template => `${template.name}|${template.language}` === nextKey);
    const body = next?.components?.find(component => component.type === 'BODY')?.text || '';
    const count = Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map(match => Number(match[1])));
    setTemplateValues(Array(count).fill(''));
  };
  const leadLabel = person => person?.personName || person?.leadName || '?';
  const windowLeftMs = replyWindowOpen ? 24 * 60 * 60 * 1000 - (Date.now() - new Date(latestInbound.timestamp).getTime()) : 0;
  const windowLeft = `${Math.floor(windowLeftMs / 3600000)}h ${Math.floor((windowLeftMs % 3600000) / 60000)}m`;
  const campaignTone = status => ({ completed: 'ok', sending: 'info', queued: 'info', completed_with_errors: 'warn', failed: 'bad' }[status] || 'muted');
  const campaignTotals = campaigns.reduce((sum, c) => ({ recipients: sum.recipients + (c.totalRecipients || 0), delivered: sum.delivered + (c.delivered || 0), read: sum.read + (c.read || 0) }), { recipients: 0, delivered: 0, read: 0 });
  const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
  const pinInput = (props) => <input className="ui-input" type="text" inputMode="numeric" autoComplete="off" maxLength={6} value={registrationPin} onChange={event=>setRegistrationPin(event.target.value.replace(/\D/g,'').slice(0,6))} aria-label="WhatsApp registration PIN" {...props}/>;

  if (!info) return <div className="ui-page"><div className="ui-card pc-empty"><Loader2 size={22} className="wa-spin"/><span>Loading WhatsApp…</span></div></div>;

  return <div className="ui-page wa-page">
    <PageHeader
      crumbs={['Communication', 'WhatsApp']}
      title="WhatsApp"
      subtitle="Connect your business number and message CRM leads from your workspace."
      icon={MessageCircle}
      actions={info.connected ? <SegmentedTabs label="WhatsApp views" value={waSection} onChange={value => { setWaSection(value); if (value === 'campaigns') refreshCampaigns(); }} options={[{ value: 'inbox', label: 'Inbox', icon: MessagesSquare, count: recipients.length }, { value: 'campaigns', label: 'Campaigns', icon: Megaphone, count: campaigns.length }]}/> : null}
    />

    {!info.connected ? <section className="ui-card wa-connect">
      <span className="wa-connect-art" aria-hidden="true"><MessageCircle size={30}/></span>
      <div className="wa-connect-copy">
        <h2>{info.configured ? 'Connect your WhatsApp Business number' : 'WhatsApp setup is unavailable'}</h2>
        <p>{info.configured ? 'Connect a new number to this workspace to start messaging.' : 'Ask your Super Admin to configure WhatsApp for this workspace.'}</p>
        {info.configured && <>
          <ol className="wa-connect-steps"><li>Enter the registration PIN</li><li>Sign in with Meta</li><li>Choose the business number</li></ol>
          <label className="ui-field wa-pin-field"><span className="ui-label">WhatsApp registration PIN</span>{pinInput({ placeholder: 'Type six digits here', className: 'ui-input wa-pin' })}<small>Use the number’s existing two-step PIN, or choose a new six digit PIN if you have not set one.</small></label>
          <button className="ui-btn ui-btn--primary" type="button" disabled={busy||registrationPin.length!==6} onClick={connect}>{busy ? 'Connecting…' : 'Connect new number'}</button>
        </>}
      </div>
    </section> : <>
      <section className="ui-card wa-number" aria-label="Connected number">
        <span className="wa-number-icon"><Phone size={18}/></span>
        <div className="wa-number-id"><b>{info.businessName || 'WhatsApp Business'}</b><small><span className="wa-live-dot"/>{info.phoneNumber} · Connected</small></div>
        <label className="wa-number-pin"><span>Registration PIN</span>{pinInput({ placeholder: '6 digits', title: 'Choose a new PIN, or enter the number’s existing two-step PIN.' })}</label>
        <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={busy||registrationPin.length!==6} onClick={connect}>{busy ? 'Connecting…' : 'Connect new number'}</button>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={busy} onClick={async () => { await axiosClient.delete('/tenant/integrations/whatsapp/connection'); toast.success('WhatsApp disconnected.'); load(); }}>Disconnect</button>
      </section>

      {waSection==='campaigns' ? <section className="wa-campaigns">
        <div className="ui-card wa-camp-hero">
          <div className="wa-camp-hero-copy"><span className="pc-eyebrow">WhatsApp marketing</span><h2>WhatsApp Campaigns</h2><p>Create a campaign, select CRM leads, choose an approved Meta template, then send using your connected WhatsApp Business number.</p></div>
          <dl className="wa-figures">
            <div><dt>Campaigns</dt><dd>{campaigns.length}</dd></div>
            <div><dt>Recipients</dt><dd>{campaignTotals.recipients}</dd></div>
            <div><dt>Delivered</dt><dd className="is-ok">{pct(campaignTotals.delivered, campaignTotals.recipients)}%</dd></div>
            <div><dt>Read</dt><dd className="is-info">{pct(campaignTotals.read, campaignTotals.recipients)}%</dd></div>
          </dl>
          <button type="button" className="ui-btn ui-btn--primary" onClick={openCampaignModal} disabled={!templates.length}><Send size={15}/>{templates.length?'Create Campaign':templateBusy?'Loading templates…':'No approved templates'}</button>
        </div>
        {!templates.length&&!templateBusy&&<div className="wa-hint-warn"><MessageCircle size={16}/><span><b>No approved WhatsApp templates.</b> Create a template in Settings → Master Data and wait for Meta approval before creating a campaign.</span></div>}
        <section className="ui-card ui-card--flush wa-camp-list">
          <header className="wa-camp-list-head"><div><h3>Campaign results</h3><p>Accepted means Meta received the request; delivered and read are confirmed by WhatsApp status updates.</p></div><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={()=>{setCampaignDetails({});refreshCampaigns();}}><RefreshCw size={14}/> Refresh status</button></header>
          {campaigns.length===0 ? <div className="pc-empty"><Megaphone size={22}/><span>No campaigns yet.</span></div> : campaigns.map(campaign => {
            const deliveredPct = pct(campaign.delivered || 0, campaign.totalRecipients);
            const readPct = pct(campaign.read || 0, campaign.totalRecipients);
            return <article key={campaign.campaignId} className="wa-camp">
              <div className="wa-camp-main"><b>{campaign.name}</b><small>{campaign.templateName} · {new Date(campaign.createdAt).toLocaleString()}</small></div>
              <StatusChip tone={campaignTone(campaign.status)} label={campaign.status.replaceAll('_',' ')} dot/>
              <div className="wa-camp-meter">
                <div className="wa-meter" role="img" aria-label={`${deliveredPct}% delivered, ${readPct}% read`}><span className="is-delivered" style={{ width: `${deliveredPct}%` }}/><span className="is-read" style={{ width: `${readPct}%` }}/></div>
                <small>{campaign.delivered||0}/{campaign.totalRecipients} delivered · {campaign.read||0} read · {campaign.accepted||0} accepted{campaign.failed?<> · <em>{campaign.failed} failed</em></>:''}</small>
              </div>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={campaignDetailsBusy===campaign.campaignId} aria-expanded={Boolean(campaignDetails[campaign.campaignId])} onClick={()=>toggleCampaignDetails(campaign.campaignId)}>{campaignDetailsBusy===campaign.campaignId?'Loading…':campaignDetails[campaign.campaignId]?'Hide recipients':'Recipient status'}</button>
              {campaignDetails[campaign.campaignId]?.recipients && <ul className="wa-camp-recipients">{campaignDetails[campaign.campaignId].recipients.map(recipient => <li key={recipient.leadId}><Avatar name={recipient.name || recipient.phone}/><span><b>{recipient.name||recipient.phone}</b><small>{recipient.phone}{recipient.error?` · ${recipient.error}`:''}</small></span><StatusChip tone={{ read: 'ok', delivered: 'info', failed: 'bad' }[recipient.status] || 'muted'} label={recipient.status}/></li>)}</ul>}
            </article>;
          })}
        </section>
      </section> : <section className="ui-card ui-card--flush wa-studio">
        <aside className="wa-threads" aria-label="Chats">
          <div className="wa-threads-head"><div><b>Chats</b><small>{recipients.length} CRM lead{recipients.length === 1 ? '' : 's'}</small></div><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" aria-label="Add lead to chats" aria-expanded={showLeadPicker} onClick={() => { setLeadSearch(''); setShowLeadPicker(value => !value); }}>{showLeadPicker ? <X size={15}/> : <Plus size={15}/>}{showLeadPicker ? 'Close' : 'Add lead'}</button></div>
          <div className="ui-search wa-search"><Search size={15}/><input autoFocus={showLeadPicker} value={leadSearch} onChange={event => setLeadSearch(event.target.value)} placeholder={showLeadPicker ? 'Search by name, email, or phone' : 'Search chats'} aria-label={showLeadPicker ? 'Search leads by name, email, or phone' : 'Search chats'}/></div>
          {showLeadPicker ? <div className="wa-picker" role="listbox" aria-label="CRM leads">{visibleRecipients.map(person => <button key={person.leadId} type="button" role="option" aria-selected={leadId === person.leadId} onClick={() => { setLeadId(person.leadId); setShowLeadPicker(false); setLeadSearch(''); }}><Avatar name={leadLabel(person)}/><span><b>{leadLabel(person)}</b><small>{[person.email, person.phone].filter(Boolean).join(' · ')}</small></span></button>)}{visibleRecipients.length === 0 && <p className="wa-muted">{recipients.length ? 'No matching leads.' : 'No CRM leads with phone numbers. Add a lead in CRM first.'}</p>}</div>
          : <div className="wa-thread-list">{visibleRecipients.map(person => {
            const last = messages.find(message => String(message.lead_id) === String(person.leadId));
            const on = leadId === person.leadId;
            return <button type="button" className={`wa-thread${on ? ' is-active' : ''}`} aria-current={on ? 'true' : undefined} key={person.leadId} onClick={() => setLeadId(person.leadId)}><Avatar name={leadLabel(person)} accent={on}/><span className="wa-thread-text"><b>{leadLabel(person)}</b><small>{last ? `${last.direction === 'outbound' ? 'You: ' : ''}${last.body || `[${last.message_type}]`}` : person.phone}</small></span>{last && <span className="wa-thread-meta"><time>{new Date(last.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{last.direction === 'inbound' && <i className="wa-unread" aria-label="Customer replied"/>}</span>}</button>;
          })}</div>}
          {recipients.length === 0 && !showLeadPicker && <div className="pc-empty"><MessageCircle size={23}/><b>No CRM leads with phone numbers</b><span>Create a lead with a phone number in the CRM Leads page. Then click Add lead here to search and select it.</span></div>}
        </aside>

        <div className="wa-chat">
          {selectedLead ? <>
            <header className="wa-chat-head"><Avatar name={leadLabel(selectedLead)} accent/><div><b>{leadLabel(selectedLead)}</b><small>{selectedLead.phone} · {selectedLead.leadName}</small></div><StatusChip tone={replyWindowOpen ? 'ok' : 'warn'} label={replyWindowOpen ? `Reply window · ${windowLeft}` : 'Template only'} dot/><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => load()} title="Refresh messages" aria-label="Refresh messages"><RefreshCw size={15}/></button></header>
            <div className="wa-messages">{thread.length === 0 ? <div className="pc-empty"><MessageCircle size={27}/><b>Start the conversation</b><span>Choose an approved template to start a WhatsApp conversation, or send a free-text reply during an open 24-hour window.</span></div> : thread.map(message => {const errors=Array.isArray(message.error_details)?message.error_details.map(error=>error.error_data?.details||error.message||error.title).filter(Boolean):[];return <article key={message.message_id} className={`wa-bubble ${message.direction === 'outbound' ? 'is-out' : 'is-in'}`}><div>{message.body || `[${message.message_type}]`}</div><small>{message.direction === 'outbound' ? 'You' : 'Customer'} · {new Date(message.timestamp).toLocaleString()} · {message.status}</small>{errors.length>0&&<div className="wa-delivery-error">Delivery failed: {errors.join(' · ')}</div>}</article>;})}</div>
            <div className="wa-compose">
              <SegmentedTabs size="sm" label="Message type" value={composeMode} onChange={setComposeMode} options={[{ value: 'reply', label: 'Free-text reply' }, { value: 'template', label: 'Start with approved template' }]}/>
              {composeMode==='reply' ? <><form className="wa-composer" onSubmit={send}><input ref={attachmentInput} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf" onChange={event => { const file=event.target.files?.[0]||null; if(file&&file.size>100*1024*1024){toast.error('WhatsApp documents must be 100 MB or smaller.');event.target.value='';return;} setAttachment(file); }}/><input className="ui-input" value={text} onChange={event => setText(event.target.value)} placeholder={`Message ${leadLabel(selectedLead)}…`} aria-label="Message"/><button type="button" className="ui-btn ui-btn--secondary" onClick={() => attachmentInput.current?.click()} disabled={busy || !replyWindowOpen} title="Choose a document from your computer"><Paperclip size={16}/><span>Fetch File</span></button><button className="ui-btn ui-btn--primary" disabled={busy || (!text.trim() && !attachment) || !replyWindowOpen}><Send size={16}/>{busy ? 'Sending…' : 'Send'}</button></form>{attachment && <div className="wa-attachment-chip"><Paperclip size={14}/><span>{attachment.name}</span><small>{(attachment.size/1024/1024).toFixed(1)} MB</small><button type="button" aria-label="Remove attachment" onClick={() => { setAttachment(null); if (attachmentInput.current) attachmentInput.current.value = ''; }}><X size={14}/></button></div>}<p className="wa-message-hint">{replyWindowOpen ? 'Send text or choose a document from your computer during the 24-hour reply window. WhatsApp document limit: 100 MB.' : 'Normal messages and files are available for 24 hours after the customer messages this WhatsApp number. Until then, start with an approved template.'}</p></> : <form className="wa-template-composer" onSubmit={sendTemplate}>
                <label className="ui-field"><span className="ui-label">Approved message template</span><select className="ui-select" value={templateKey} onChange={event=>pickTemplate(event.target.value)} required><option value="">{templateBusy?'Loading templates…':'Choose an approved template'}</option>{templates.map(template=><option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{template.name} · {template.language} · {template.category}</option>)}</select></label>
                {!templateBusy&&templates.length===0&&<div className="wa-template-note">{templateStatuses.some(template=>template.status==='PENDING') ? <>Waiting for Meta to approve: {templateStatuses.filter(template=>template.status==='PENDING').map(template=>template.name).join(', ')}. Check its review status in Meta Business Suite → WhatsApp Manager → Message templates.</> : templateStatuses.some(template=>template.status==='REJECTED') ? <>Meta rejected: {templateStatuses.filter(template=>template.status==='REJECTED').map(template=>`${template.name}${template.rejected_reason?` (${template.rejected_reason})`:''}`).join(', ')}. Review the reason in Meta Business Suite → WhatsApp Manager → Message templates, edit, and resubmit.</> : templateStatuses.some(template=>template.status==='APPROVED') ? 'Meta has approved templates, but this sender currently supports body-only text templates without header or button variables.' : 'No approved templates found. Create a template in Master Data, then wait for Meta review.'}<button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={refreshTemplates}>Reload templates</button></div>}
                {selectedTemplate&&templateVariableCount>0&&<div className="wa-template-params">{Array.from({length:templateVariableCount},(_,index)=><label key={index} className="ui-field"><span className="ui-label">Message value {index+1}</span><input className="ui-input" value={templateValues[index]||''} onChange={event=>setTemplateValues(current=>current.map((value,i)=>i===index?event.target.value:value))} placeholder={`Value for {{${index+1}}}`} required/></label>)}</div>}
                {selectedTemplate&&<div className="wa-template-preview"><b>Preview</b><span>{templatePreview}</span></div>}
                <label className="wa-optin-confirm"><input type="checkbox" checked={optInConfirmed} onChange={event=>setOptInConfirmed(event.target.checked)}/><span>I confirm this lead agreed to receive WhatsApp messages from this business.</span></label>
                <button className="ui-btn ui-btn--primary" disabled={busy||!selectedTemplate||!optInConfirmed||templateValues.some(value=>!value.trim())}><Send size={16}/>{busy?'Sending…':'Send template'}</button>
              </form>}
              <p className="wa-message-hint">Use an approved template to contact a lead first or outside the 24-hour reply window. Send only to people who agreed to receive WhatsApp messages from this business.</p>
            </div>
          </> : <div className="pc-empty"><MessageCircle size={28}/><b>Select a CRM lead to chat</b><span>Click Add lead, search by name, email, or phone, then select the CRM lead.</span></div>}
        </div>

        {selectedLead && <aside className="wa-contact" aria-label="Lead details">
          <Avatar name={leadLabel(selectedLead)} size="lg" accent/>
          <h3>{leadLabel(selectedLead)}</h3>
          <p>{selectedLead.leadName}</p>
          <dl className="wa-contact-facts">
            <div><dt>Phone</dt><dd>{selectedLead.phone}</dd></div>
            <div><dt>Email</dt><dd>{selectedLead.email || '—'}</dd></div>
            <div><dt>Messages</dt><dd>{thread.length}</dd></div>
            <div><dt>Customer replies</dt><dd>{thread.filter(message => message.direction === 'inbound').length}</dd></div>
          </dl>
          <div className={`wa-window ${replyWindowOpen ? 'is-open' : 'is-closed'}`}>
            <b>{replyWindowOpen ? '24-hour reply window open' : 'Reply window closed'}</b>
            <span>{replyWindowOpen ? `${windowLeft} left for free-text replies and files.` : 'Start or resume with an approved template.'}</span>
          </div>
          <div className="wa-contact-foot"><span>Approved templates</span><b>{templates.length}</b></div>
        </aside>}
      </section>}

      <Modal
        open={campaignModalOpen}
        onClose={() => { if (!campaignSaving) setCampaignModalOpen(false); }}
        closeOnBackdrop={!campaignSaving}
        size="lg"
        title="Create Campaign"
        subtitle="Choose an approved template and CRM recipients. Messages are sent sequentially; each recipient must have opted in."
        footer={<><button type="button" className="ui-btn ui-btn--ghost" disabled={campaignSaving} onClick={()=>setCampaignModalOpen(false)}>Cancel</button><button type="submit" form="wa-campaign-form" className="ui-btn ui-btn--primary" disabled={campaignSaving||!selectedTemplate||!campaignName.trim()||!campaignLeadIds.length||!campaignOptIn||templateValues.some(value=>!value.trim())}><Send size={16}/>{campaignSaving?'Queueing campaign…':`Send campaign to ${campaignLeadIds.length}`}</button></>}
      >
        <form id="wa-campaign-form" className="wa-campaign-form" onSubmit={sendCampaign}>
          <label className="ui-field"><span className="ui-label">Campaign name</span><input className="ui-input" value={campaignName} onChange={event=>setCampaignName(event.target.value)} maxLength={120} required placeholder="e.g. December product update" disabled={campaignSaving}/></label>
          <label className="ui-field"><span className="ui-label">Approved message template</span><select className="ui-select" value={templateKey} onChange={event=>pickTemplate(event.target.value)} required disabled={campaignSaving}><option value="">{templateBusy?'Loading templates…':'Choose an approved template'}</option>{templates.map(template=><option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{template.name} · {template.language}</option>)}</select></label>
          {selectedTemplate&&templateVariableCount>0&&<div className="wa-template-params">{Array.from({length:templateVariableCount},(_,index)=><label key={index} className="ui-field"><span className="ui-label">Message value {index+1}</span><input className="ui-input" value={templateValues[index]||''} onChange={event=>setTemplateValues(current=>current.map((value,i)=>i===index?event.target.value:value))} required placeholder={`Value for {{${index+1}}}`} disabled={campaignSaving}/></label>)}</div>}
          {selectedTemplate&&<div className="wa-template-preview"><b>Preview</b><span>{templatePreview}</span></div>}
          <fieldset className="wa-campaign-leads"><legend>Select recipients ({campaignLeadIds.length}/100)</legend>{recipients.map(person=><label key={person.leadId}><input type="checkbox" checked={campaignLeadIds.includes(person.leadId)} disabled={campaignSaving||(!campaignLeadIds.includes(person.leadId)&&campaignLeadIds.length>=100)} onChange={event=>setCampaignLeadIds(ids=>event.target.checked?[...ids,person.leadId]:ids.filter(id=>id!==person.leadId))}/><span><b>{leadLabel(person)}</b><small>{person.phone}</small></span></label>)}{recipients.length===0&&<small>No CRM leads with phone numbers.</small>}</fieldset>
          <label className="wa-optin-confirm"><input type="checkbox" checked={campaignOptIn} onChange={event=>setCampaignOptIn(event.target.checked)} disabled={campaignSaving}/><span>I confirm every selected lead agreed to receive WhatsApp messages from this business.</span></label>
          <div className="wa-campaign-note">Campaigns start immediately. Maximum 100 leads per campaign. A failed recipient does not stop other messages.</div>
        </form>
      </Modal>
    </>}
  </div>;
}
class WhatsAppPageErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('[WhatsAppPage] Render failed:', error); }
  render() {
    if (this.state.error) return <section className="ui-card" role="alert" style={{ margin: 24, padding: 20 }}><b>WhatsApp page could not load</b><p style={{ margin: '8px 0', color: 'var(--bad)' }}>{this.state.error.message || 'Unexpected page error'}</p><button type="button" className="ui-btn ui-btn--secondary" onClick={() => window.location.reload()}>Reload page</button></section>;
    return this.props.children;
  }
}

export default function WhatsAppPage({panel='workspace'}) { return <WhatsAppPageErrorBoundary>{panel==='platform'?<PlatformWhatsApp/>:<WorkspaceWhatsApp/>}</WhatsAppPageErrorBoundary>; }
