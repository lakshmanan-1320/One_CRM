import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, MessageCircle, Phone, Plus, RefreshCw, Search, Send, Paperclip, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import './WhatsAppPage.css';

const unwrap = (r) => r.data?.data ?? r.data;
const inputStyle = { width: '100%', minHeight: 40, padding: '8px 10px', border: '1px solid #dbe2ea', borderRadius: 8, font: 'inherit' };

function PlatformWhatsApp() {
  const [config, setConfig] = useState(null); const [tenants, setTenants] = useState([]);
  const [form, setForm] = useState({ appId: '', appSecret: '', signupConfigId: '', graphVersion: 'v26.0' });
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const load = useCallback(async () => { setLoading(true); try { const [c,t]=await Promise.all([axiosClient.get('/platform/whatsapp/status'),axiosClient.get('/platform/whatsapp/tenants')]); const data=unwrap(c);setConfig(data);setForm(x=>({...x,appId:data.appId||'',signupConfigId:data.signupConfigId||'',graphVersion:data.graphVersion||'v26.0'}));setTenants(unwrap(t)||[]); } catch(e) { toast.error(e.response?.data?.error?.message||'Could not load WhatsApp configuration.'); } finally { setLoading(false); } }, []);
  useEffect(()=>{load();},[load]);
  const save=async(e)=>{e.preventDefault();setSaving(true);try{const next=unwrap(await axiosClient.put('/platform/whatsapp/config',form));setConfig(next);setForm(x=>({...x,appSecret:''}));toast.success('WhatsApp credentials saved securely.');}catch(e){toast.error(e.response?.data?.error?.message||'Could not save credentials.');}finally{setSaving(false);}};
  const enable=async(t)=>{try{await axiosClient.patch(`/platform/whatsapp/tenants/${t.tenantId}`,{enabled:!t.enabled});setTenants(rows=>rows.map(x=>x.tenantId===t.tenantId?{...x,enabled:!x.enabled}:x));toast.success(`WhatsApp ${t.enabled?'disabled':'enabled'} for ${t.tenantName}.`);}catch(e){toast.error(e.response?.data?.error?.message||'Could not update workspace access.');}};
  const copy=async()=>{try{await navigator.clipboard.writeText(config.webhookUrl);toast.success('Webhook URL copied.');}catch{toast.error('Could not copy webhook URL.');}};
  return <section style={{display:'grid',gap:16}}><header className="card" style={{padding:22}}><span className="eyebrow">COMMUNICATION · META CLOUD API</span><h1 style={{margin:'5px 0 8px'}}>WhatsApp</h1><p className="muted" style={{margin:0}}>Configure Embedded Signup once, then enable WhatsApp for each client workspace.</p></header>
    {loading?<div className="card" style={{padding:24}}>Loading WhatsApp settings…</div>:<>
    <div className="wa-platform-layout"><div className="wa-platform-left">
      <form className="card" onSubmit={save} style={{padding:20,display:'grid',gap:12}}><div><b>Meta app credentials</b><p className="muted" style={{margin:'4px 0'}}>Client tokens are encrypted in the CRM master database.</p></div>
        <label>Meta App ID<input style={inputStyle} value={form.appId} onChange={e=>setForm({...form,appId:e.target.value})} required /></label>
        <label>Meta App Secret<input type="password" autoComplete="new-password" style={inputStyle} value={form.appSecret} onChange={e=>setForm({...form,appSecret:e.target.value})} placeholder={config?.appSecretConfigured?'Saved securely · enter to replace':'Paste App Secret'} required={!config?.appSecretConfigured}/></label>
        <label>Embedded Signup Configuration ID<input style={inputStyle} value={form.signupConfigId} onChange={e=>setForm({...form,signupConfigId:e.target.value})} required /></label>
        <label>Graph API Version<input style={inputStyle} value={form.graphVersion} onChange={e=>setForm({...form,graphVersion:e.target.value})} required /></label>
        <button className="primary" disabled={saving}>{saving?'Saving…':'Save credentials'}</button>
      </form>
      <section className="card" style={{padding:20,display:'grid',alignContent:'start',gap:12}}><div><b>Webhook callback</b><p className="muted" style={{margin:'4px 0'}}>Add this callback URL and the Verify Token from backend <code>.env</code> to your Meta app webhook settings. Subscribe to <code>messages</code>; also subscribe to <code>smb_message_echoes</code> to show messages sent from a connected Business App.</p></div><div style={{display:'flex',gap:8,alignItems:'center',overflowWrap:'anywhere'}}><code style={{fontSize:12}}>{config?.webhookUrl}</code><button className="ghost" type="button" onClick={copy}><Copy size={15}/> Copy</button></div>{!config?.webhookPublic&&<p className="muted" style={{margin:0,fontSize:12}}>For Meta to reach it during local development, set backend <code>PUBLIC_API_URL</code> to your public HTTPS tunnel URL. In production, use your deployed HTTPS URL.</p>}<div style={{color:config?.verifyTokenConfigured?'#087443':'#9a5b00',fontSize:13}}>{config?.verifyTokenConfigured?'Webhook Verify Token is configured in backend environment.':'Set WHATSAPP_WEBHOOK_VERIFY_TOKEN in backend/.env, then restart the backend.'}</div><div style={{color:config?.configured?'#087443':'#64748b'}}>{config?.configured?<><CheckCircle2 size={15}/> Meta app credentials saved</>:'Meta app credentials not configured'}</div><button className="ghost" type="button" onClick={load}><RefreshCw size={14}/> Refresh status</button></section>
    </div><aside className="card wa-setup-guide"><div className="wa-guide-heading"><MessageCircle size={20}/><div><span className="eyebrow">SETUP GUIDE</span><h2>Connect WhatsApp Cloud API</h2></div></div><a className="wa-guide-link" href="https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-customers-as-a-tech-provider" target="_blank" rel="noreferrer">Open Meta Embedded Signup guide <ExternalLink size={14}/></a><ol className="wa-guide-steps"><li><b>Create and prepare your Meta app.</b><span>In Meta for Developers, create a Business app, add WhatsApp, and make sure your business portfolio and app roles are set up.</span></li><li><b>Configure Embedded Signup v4.</b><span>Create a v4 configuration in Meta for onboarding a new WhatsApp Cloud API number, then save its Configuration ID here.</span></li><li><b>Save the app credentials here.</b><span>Enter the Meta App ID, App Secret, Configuration ID, and the Graph API version used by your app. Save the credentials.</span></li><li><b>Set up the webhook.</b><span>Set <code>WHATSAPP_WEBHOOK_VERIFY_TOKEN</code> in <code>backend/.env</code>. In Meta’s WhatsApp webhook settings, enter the callback URL shown here and that same Verify Token, complete verification, and subscribe to <code>messages</code>.</span></li><li><b>Connect client workspaces.</b><span>Enable WhatsApp for each client below. A workspace admin can then open Workspace Settings → Integrations and connect that client’s own WhatsApp Business account.</span></li><li><b>Prepare for production.</b><span>Use your deployed HTTPS backend URL and complete Meta’s required app review and business verification before onboarding customers outside your app roles.</span></li></ol><p className="wa-guide-note"><b>Local Embedded Signup test:</b> Keep the backend on port <code>5000</code> and frontend on <code>5173</code>. Run your HTTPS tunnel to frontend port <code>5173</code>; Vite forwards <code>/api</code> to the local backend, including the webhook. Set backend <code>PUBLIC_API_URL</code> to this same tunnel URL and use the webhook callback shown above in Meta. Open the HTTPS tunnel URL for Facebook signup; plain HTTP localhost cannot complete Meta login. For a local test workspace, register that tunnel hostname as its Workspace Domain, then restore the client’s normal domain after testing.</p><p className="wa-guide-note">Keep <code>VITE_API_URL=/api</code>. Add the tunnel hostname to Meta App Domains and JavaScript SDK allowed domains, and add the full CRM page URL to Valid OAuth Redirect URIs. Do not replace the app’s existing Website URL.</p></aside>
    </div>
    <section className="card" style={{padding:20,display:'grid',gap:12}}><div><b>Workspace access</b><p className="muted" style={{margin:'4px 0'}}>Enable the integration for each client. Their administrator can then connect that client’s own WhatsApp Business number.</p></div>{tenants.length===0?<span className="muted">No workspaces found.</span>:tenants.map(t=><div key={t.tenantId} style={{display:'flex',alignItems:'center',gap:12,borderTop:'1px solid #edf0f4',paddingTop:10}}><div style={{flex:1}}><b>{t.tenantName}</b><div className="muted" style={{fontSize:12}}>{t.connected?`Connected · ${t.phoneNumber||'WhatsApp number'}`:'Not connected'}</div></div><button type="button" className={t.enabled?'ghost':'primary'} disabled={!config?.configured||!config?.verifyTokenConfigured} onClick={()=>enable(t)}>{t.enabled?'Disable':'Enable'}</button></div>)}</section>
    </>}
  </section>;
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

  if (!info) return <div className="card" style={{ padding: 24 }}>Loading WhatsApp…</div>;
  return <section style={{ display: 'grid', gap: 16 }}>
    <header className="card" style={{ padding: 22 }}><span className="eyebrow">COMMUNICATION</span><h1 style={{ margin: '5px 0 8px' }}>WhatsApp</h1><p className="muted" style={{ margin: 0 }}>Connect your business number and message CRM leads from your workspace.</p></header>
    {!info.connected ? <section className="card" style={{ padding: 24, display: 'grid', justifyItems: 'start', gap: 10 }}><MessageCircle size={28}/><b>{info.configured ? 'Connect your WhatsApp Business number' : 'WhatsApp setup is unavailable'}</b><p className="muted" style={{ margin: 0 }}>{info.configured ? 'Connect a new number to this workspace to start messaging.' : 'Ask your Super Admin to configure WhatsApp for this workspace.'}</p>{info.configured && <><label style={{display:'grid',gap:6,fontSize:13,fontWeight:600}}>WhatsApp registration PIN<input type="text" inputMode="numeric" autoComplete="off" maxLength={6} value={registrationPin} onChange={event=>setRegistrationPin(event.target.value.replace(/\D/g,'').slice(0,6))} placeholder="Type six digits here" aria-label="WhatsApp registration PIN" style={{width:240,height:44,padding:'8px 12px',border:'2px solid #64748b',borderRadius:8,background:'#fff',color:'#172033',fontSize:16,letterSpacing:3}}/><span className="muted" style={{fontWeight:400}}>Use the number’s existing two-step PIN, or choose a new six digit PIN if you have not set one.</span></label><button className="primary" type="button" disabled={busy||registrationPin.length!==6} onClick={connect}>{busy ? 'Connecting…' : 'Connect new number'}</button></>}</section> : <>
      <section className="card" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><Phone size={18}/><b>{info.businessName || 'WhatsApp Business'}</b><span className="muted">{info.phoneNumber}</span><label style={{display:'grid',gap:4,fontSize:12}}>WhatsApp registration PIN<input inputMode="numeric" autoComplete="off" maxLength={6} value={registrationPin} onChange={event=>setRegistrationPin(event.target.value.replace(/\D/g,'').slice(0,6))} placeholder="6 digits" aria-label="WhatsApp registration PIN" style={{...inputStyle,minHeight:36,width:120}}/><span className="muted">Choose a new PIN, or enter the number’s existing two-step PIN.</span></label><button type="button" className="primary" style={{ marginLeft: 'auto' }} disabled={busy||registrationPin.length!==6} onClick={connect}>{busy ? 'Connecting…' : 'Connect new number'}</button><button type="button" className="ghost" disabled={busy} onClick={async () => { await axiosClient.delete('/tenant/integrations/whatsapp/connection'); toast.success('WhatsApp disconnected.'); load(); }}>Disconnect</button></section>
      <nav className="wa-campaign-tabs"><button type="button" className={waSection==='inbox'?'active':''} onClick={()=>setWaSection('inbox')}>Inbox</button><button type="button" className={waSection==='campaigns'?'active':''} onClick={()=>{setWaSection('campaigns');refreshCampaigns();}}>Campaigns</button></nav>
      {waSection==='campaigns' ? <section className="wa-campaign-page">
        <div className="card wa-campaign-intro"><div><span className="eyebrow">WHATSAPP MARKETING</span><h2>WhatsApp Campaigns</h2><p>Create a campaign, select CRM leads, choose an approved Meta template, then send using your connected WhatsApp Business number.</p></div><button type="button" className="primary" onClick={openCampaignModal} disabled={!templates.length}><Send size={15}/>{templates.length?'Create Campaign':templateBusy?'Loading templates…':'No approved templates'}</button></div>
        {!templates.length&&!templateBusy&&<div className="card wa-campaign-connect"><MessageCircle size={22}/><b>No approved WhatsApp templates</b><span>Create a template in Settings → Master Data and wait for Meta approval before creating a campaign.</span></div>}
        <section className="card wa-campaign-history"><div className="wa-campaign-history-head"><div><span className="eyebrow">HISTORY</span><h3>Campaign results</h3><p className="muted">Accepted means Meta received the request; delivered and read are confirmed by WhatsApp status updates.</p></div><button type="button" className="ghost" onClick={()=>{setCampaignDetails({});refreshCampaigns();}}><RefreshCw size={14}/> Refresh status</button></div>{campaigns.length===0?<p className="muted">No campaigns yet.</p>:campaigns.map(campaign=><article key={campaign.campaignId}><div><b>{campaign.name}</b><small>{campaign.templateName} · {new Date(campaign.createdAt).toLocaleString()}</small></div><span className={`wa-campaign-status ${campaign.status}`}>{campaign.status.replaceAll('_',' ')}</span><small>{campaign.delivered||0}/{campaign.totalRecipients} delivered · {campaign.read||0} read · {campaign.accepted||0} accepted{campaign.failed?` · ${campaign.failed} failed`:''}</small><button type="button" className="ghost" disabled={campaignDetailsBusy===campaign.campaignId} onClick={()=>toggleCampaignDetails(campaign.campaignId)}>{campaignDetailsBusy===campaign.campaignId?'Loading…':campaignDetails[campaign.campaignId]?'Hide recipients':'Recipient status'}</button>{campaignDetails[campaign.campaignId]?.recipients?.map(recipient=><div key={recipient.leadId} className="wa-campaign-recipient"><b>{recipient.name||recipient.phone}</b><small>{recipient.phone} · {recipient.status}{recipient.error?` · ${recipient.error}`:''}</small></div>)}</article>)}</section>
      </section> : <section className="wa-inbox card">
        <aside className="wa-chat-list">
          <div className="wa-chat-list-head"><div><b>Chats</b><span>{recipients.length} CRM lead{recipients.length === 1 ? '' : 's'}</span></div><button type="button" className="ghost wa-add-lead-button" aria-label="Add lead to chats" onClick={() => { setLeadSearch(''); setShowLeadPicker(value => !value); }}><Plus size={16}/>Add lead</button></div>
          {showLeadPicker && <div className="wa-picker"><label className="wa-chat-search"><Search size={15}/><input autoFocus value={leadSearch} onChange={event => setLeadSearch(event.target.value)} placeholder="Search by name, email, or phone" aria-label="Search leads by name, email, or phone"/></label><div className="wa-picker-options" role="listbox">{visibleRecipients.map(person => <button key={person.leadId} type="button" role="option" aria-selected={leadId === person.leadId} onClick={() => { setLeadId(person.leadId); setShowLeadPicker(false); setLeadSearch(''); }}><b>{person.personName || person.leadName}</b><small>{[person.email, person.phone].filter(Boolean).join(' · ')}</small></button>)}{visibleRecipients.length === 0 && <p>{recipients.length ? 'No matching leads.' : 'No CRM leads with phone numbers. Add a lead in CRM first.'}</p>}</div></div>}
          {!showLeadPicker && <label className="wa-chat-search"><Search size={15}/><input value={leadSearch} onChange={event => setLeadSearch(event.target.value)} placeholder="Search chats" aria-label="Search chats"/></label>}
          <div className="wa-chat-items">{visibleRecipients.map(person => {
            const last = messages.find(message => String(message.lead_id) === String(person.leadId));
            return <button type="button" className={`wa-chat-item${leadId === person.leadId ? ' active' : ''}`} key={person.leadId} onClick={() => setLeadId(person.leadId)}><span className="wa-avatar">{(person.personName || person.leadName || '?').slice(0, 1).toUpperCase()}</span><span className="wa-chat-item-copy"><b>{person.personName || person.leadName}</b><small>{last?.body || person.phone}</small></span>{last && <time>{new Date(last.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}</button>;
          })}</div>
          {recipients.length === 0 && !showLeadPicker && <div className="wa-chat-empty"><MessageCircle size={23}/><b>No CRM leads with phone numbers</b><span>Create a lead with a phone number in the CRM Leads page. Then click Add lead here to search and select it.</span></div>}
        </aside>
        <div className="wa-conversation">
          {selectedLead ? <>
            <header className="wa-conversation-head"><span className="wa-avatar">{(selectedLead.personName || selectedLead.leadName || '?').slice(0, 1).toUpperCase()}</span><div><b>{selectedLead.personName || selectedLead.leadName}</b><small>{selectedLead.phone} · {selectedLead.leadName}</small></div><button type="button" className="ghost wa-icon-button" onClick={() => load()} title="Refresh messages" aria-label="Refresh messages"><RefreshCw size={15}/></button></header>
            <div className="wa-message-list">{thread.length === 0 ? <div className="wa-thread-empty"><MessageCircle size={27}/><b>Start the conversation</b><span>Choose an approved template to start a WhatsApp conversation, or send a free-text reply during an open 24-hour window.</span></div> : thread.map(message => {const errors=Array.isArray(message.error_details)?message.error_details.map(error=>error.error_data?.details||error.message||error.title).filter(Boolean):[];return <article key={message.message_id} className={`wa-bubble ${message.direction === 'outbound' ? 'outbound' : 'inbound'}`}><div>{message.body || `[${message.message_type}]`}</div><small>{message.direction === 'outbound' ? 'You' : 'Customer'} · {new Date(message.timestamp).toLocaleString()} · {message.status}</small>{errors.length>0&&<div className="wa-delivery-error">Delivery failed: {errors.join(' · ')}</div>}</article>;})}</div>
            <div className="wa-compose-modes"><button type="button" className={composeMode==='reply'?'active':''} title={!replyWindowOpen?'Free-text sending is available after this customer messages you.':''} onClick={()=>setComposeMode('reply')}>Free-text reply</button><button type="button" className={composeMode==='template'?'active':''} onClick={()=>setComposeMode('template')}>Start with approved template</button></div>
            {composeMode==='reply' ? <><form className="wa-composer" onSubmit={send}><input ref={attachmentInput} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf" onChange={event => { const file=event.target.files?.[0]||null; if(file&&file.size>100*1024*1024){toast.error('WhatsApp documents must be 100 MB or smaller.');event.target.value='';return;} setAttachment(file); }}/><input style={inputStyle} value={text} onChange={event => setText(event.target.value)} placeholder={`Message ${selectedLead.personName || selectedLead.leadName}…`}/><button type="button" className="ghost wa-attach-button" onClick={() => attachmentInput.current?.click()} disabled={busy || !replyWindowOpen} title="Choose a document from your computer"><Paperclip size={16}/><span>Fetch File</span></button><button className="primary" disabled={busy || (!text.trim() && !attachment) || !replyWindowOpen}><Send size={16}/>{busy ? 'Sending…' : 'Send'}</button></form>{attachment && <div className="wa-attachment-chip"><Paperclip size={14}/><span>{attachment.name}</span><small>{(attachment.size/1024/1024).toFixed(1)} MB</small><button type="button" aria-label="Remove attachment" onClick={() => { setAttachment(null); if (attachmentInput.current) attachmentInput.current.value = ''; }}><X size={14}/></button></div>}<p className="wa-message-hint">{replyWindowOpen ? 'Send text or choose a document from your computer during the 24-hour reply window. WhatsApp document limit: 100 MB.' : 'Normal messages and files are available for 24 hours after the customer messages this WhatsApp number. Until then, start with an approved template.'}</p></> : <form className="wa-template-composer" onSubmit={sendTemplate}>
              <label>Approved message template<select style={inputStyle} value={templateKey} onChange={event=>{const nextKey=event.target.value;setTemplateKey(nextKey);const next=templates.find(template=>`${template.name}|${template.language}`===nextKey);const body=next?.components?.find(component=>component.type==='BODY')?.text||'';const count=Math.max(0,...[...body.matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1])));setTemplateValues(Array(count).fill(''));}} required><option value="">{templateBusy?'Loading templates…':'Choose an approved template'}</option>{templates.map(template=><option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{template.name} · {template.language} · {template.category}</option>)}</select></label>
              {!templateBusy&&templates.length===0&&<div className="wa-template-note">{templateStatuses.some(template=>template.status==='PENDING') ? <>Waiting for Meta to approve: {templateStatuses.filter(template=>template.status==='PENDING').map(template=>template.name).join(', ')}. Check its review status in Meta Business Suite → WhatsApp Manager → Message templates.</> : templateStatuses.some(template=>template.status==='REJECTED') ? <>Meta rejected: {templateStatuses.filter(template=>template.status==='REJECTED').map(template=>`${template.name}${template.rejected_reason?` (${template.rejected_reason})`:''}`).join(', ')}. Review the reason in Meta Business Suite → WhatsApp Manager → Message templates, edit, and resubmit.</> : templateStatuses.some(template=>template.status==='APPROVED') ? 'Meta has approved templates, but this sender currently supports body-only text templates without header or button variables.' : 'No approved templates found. Create a template in Master Data, then wait for Meta review.'}<button type="button" className="ghost" onClick={refreshTemplates}>Reload templates</button></div>}
              {selectedTemplate&&templateVariableCount>0&&<div className="wa-template-params">{Array.from({length:templateVariableCount},(_,index)=><label key={index}>Message value {index+1}<input style={inputStyle} value={templateValues[index]||''} onChange={event=>setTemplateValues(current=>current.map((value,i)=>i===index?event.target.value:value))} placeholder={`Value for {{${index+1}}}`} required/></label>)}</div>}
              {selectedTemplate&&<div className="wa-template-preview"><b>Preview</b><span>{templatePreview}</span></div>}
              <label className="wa-optin-confirm"><input type="checkbox" checked={optInConfirmed} onChange={event=>setOptInConfirmed(event.target.checked)}/><span>I confirm this lead agreed to receive WhatsApp messages from this business.</span></label>
              <button className="primary" disabled={busy||!selectedTemplate||!optInConfirmed||templateValues.some(value=>!value.trim())}><Send size={16}/>{busy?'Sending…':'Send template'}</button>
            </form>}
            <p className="wa-message-hint">Use an approved template to contact a lead first or outside the 24-hour reply window. Send only to people who agreed to receive WhatsApp messages from this business.</p>
          </> : <div className="wa-thread-empty"><MessageCircle size={28}/><b>Select a CRM lead to chat</b><span>Click Add lead, search by name, email, or phone, then select the CRM lead.</span></div>}
        </div>
      </section>}
      {campaignModalOpen&&<div className="wa-campaign-modal-overlay" onMouseDown={event=>{if(event.target===event.currentTarget&&!campaignSaving)setCampaignModalOpen(false);}}><section className="wa-campaign-modal card" role="dialog" aria-modal="true" aria-labelledby="wa-campaign-modal-title"><header><div><span className="eyebrow">WHATSAPP CAMPAIGN</span><h2 id="wa-campaign-modal-title">Create Campaign</h2></div><button type="button" aria-label="Close" disabled={campaignSaving} onClick={()=>setCampaignModalOpen(false)}><X size={19}/></button></header>
        <form className="wa-campaign-form" onSubmit={sendCampaign}>
          <p className="muted">Choose an approved template and CRM recipients. Messages are sent sequentially; each recipient must have opted in.</p>
          <label>Campaign name<input style={inputStyle} value={campaignName} onChange={event=>setCampaignName(event.target.value)} maxLength={120} required placeholder="e.g. December product update" disabled={campaignSaving}/></label>
          <label>Approved message template<select style={inputStyle} value={templateKey} onChange={event=>{const nextKey=event.target.value;setTemplateKey(nextKey);const next=templates.find(template=>`${template.name}|${template.language}`===nextKey);const body=next?.components?.find(component=>component.type==='BODY')?.text||'';const count=Math.max(0,...[...body.matchAll(/\{\{(\d+)\}\}/g)].map(match=>Number(match[1])));setTemplateValues(Array(count).fill(''));}} required disabled={campaignSaving}><option value="">{templateBusy?'Loading templates…':'Choose an approved template'}</option>{templates.map(template=><option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{template.name} · {template.language}</option>)}</select></label>
          {selectedTemplate&&templateVariableCount>0&&<div className="wa-template-params">{Array.from({length:templateVariableCount},(_,index)=><label key={index}>Message value {index+1}<input style={inputStyle} value={templateValues[index]||''} onChange={event=>setTemplateValues(current=>current.map((value,i)=>i===index?event.target.value:value))} required placeholder={`Value for {{${index+1}}}`} disabled={campaignSaving}/></label>)}</div>}
          {selectedTemplate&&<div className="wa-template-preview"><b>Preview</b><span>{templatePreview}</span></div>}
          <div className="wa-campaign-leads"><b>Select recipients ({campaignLeadIds.length}/100)</b>{recipients.map(person=><label key={person.leadId}><input type="checkbox" checked={campaignLeadIds.includes(person.leadId)} disabled={campaignSaving||(!campaignLeadIds.includes(person.leadId)&&campaignLeadIds.length>=100)} onChange={event=>setCampaignLeadIds(ids=>event.target.checked?[...ids,person.leadId]:ids.filter(id=>id!==person.leadId))}/><span><b>{person.personName||person.leadName}</b><small>{person.phone}</small></span></label>)}{recipients.length===0&&<small>No CRM leads with phone numbers.</small>}</div>
          <label className="wa-optin-confirm"><input type="checkbox" checked={campaignOptIn} onChange={event=>setCampaignOptIn(event.target.checked)} disabled={campaignSaving}/><span>I confirm every selected lead agreed to receive WhatsApp messages from this business.</span></label>
          <div className="wa-campaign-note">Campaigns start immediately. Maximum 100 leads per campaign. A failed recipient does not stop other messages.</div>
          <footer><button type="button" className="ghost" disabled={campaignSaving} onClick={()=>setCampaignModalOpen(false)}>Cancel</button><button className="primary" disabled={campaignSaving||!selectedTemplate||!campaignName.trim()||!campaignLeadIds.length||!campaignOptIn||templateValues.some(value=>!value.trim())}><Send size={16}/>{campaignSaving?'Queueing campaign…':`Send campaign to ${campaignLeadIds.length}`}</button></footer>
        </form></section></div>}
    </>}
  </section>;
}
class WhatsAppPageErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('[WhatsAppPage] Render failed:', error); }
  render() {
    if (this.state.error) return <section className="card" role="alert" style={{ margin: 24, padding: 20, borderColor: '#efb4b4' }}><b>WhatsApp page could not load</b><p style={{ margin: '8px 0', color: '#8d3333' }}>{this.state.error.message || 'Unexpected page error'}</p><button type="button" className="ghost" onClick={() => window.location.reload()}>Reload page</button></section>;
    return this.props.children;
  }
}

export default function WhatsAppPage({panel='workspace'}) { return <WhatsAppPageErrorBoundary>{panel==='platform'?<PlatformWhatsApp/>:<WorkspaceWhatsApp/>}</WhatsAppPageErrorBoundary>; }
