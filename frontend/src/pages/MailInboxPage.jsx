import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Inbox, Mail, Paperclip, RefreshCw, Search, Send, UserRound, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import SendBulkMailDialog from '../features/mail/SendBulkMailDialog';
import CampaignPerformancePanel from '../features/mail/CampaignPerformancePanel';
import EmailSuppressionManager from '../features/mail/EmailSuppressionManager';
import { usePermissions } from '../hooks/usePermissions';
import './MailInboxPage.css';
import './MailComposeModal.css';

const MAIL_KEYS = new Set(['gmail', 'zoho_mail', 'outlook_mail']);
const prettyDate = (value) => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
const fileAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve({ name: file.name, contentType: file.type || 'application/octet-stream', contentBase64: String(reader.result).split(',')[1] });
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

export default function MailInboxPage({ leadId = null, leadEmail = '', leadName = '', embedded = false }) {
  const { isClientAdmin } = usePermissions();
  const [searchParams] = useSearchParams();
  const routeLeadId = leadId || searchParams.get('leadId');
  const [providers, setProviders] = useState([]);
  const [providerKey, setProviderKey] = useState(searchParams.get('provider') || 'all');
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('conversation') || '');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [composeNew, setComposeNew] = useState(false);
  const [mailSection, setMailSection] = useState('inbox');
  const [bulkCampaignOpen, setBulkCampaignOpen] = useState(false);
  const [campaignLeadsLoading, setCampaignLeadsLoading] = useState(false);
  const [campaignHistory, setCampaignHistory] = useState([]);
  const [composeProviderKey, setComposeProviderKey] = useState('');
  const [leadOptions, setLeadOptions] = useState([]);
  const [composeLeadId, setComposeLeadId] = useState(leadId || '');
  const [leadSearch, setLeadSearch] = useState('');
  const [leadDropdownOpen, setLeadDropdownOpen] = useState(false);
  const leadSearchRef = useRef(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const shownConversations = useMemo(() => conversations.filter((item) => !routeLeadId || providerKey === 'all' || item.provider === providerKey), [conversations, providerKey, routeLeadId]);
  const selected = shownConversations.find((item) => item.id === selectedId) || shownConversations[0];
  const selectedLead = leadOptions.find((item) => String(item.id || item.lead_id) === String(composeLeadId));
  const filteredLeadOptions = useMemo(() => {
    const query = leadSearch.trim().toLowerCase();
    if (!query) return leadOptions;
    return leadOptions.filter((lead) => `${lead.name || ''} ${lead.email || ''} ${lead.phone || lead.phone_number || ''}`.toLowerCase().includes(query));
  }, [leadOptions, leadSearch]);

  useEffect(() => {
    if (!leadDropdownOpen) return undefined;
    const closeOnOutsideClick = (event) => { if (!leadSearchRef.current?.contains(event.target)) setLeadDropdownOpen(false); };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [leadDropdownOpen]);

  const load = useCallback(async (preferred = providerKey) => {
    setLoading(true);
    try {
      const integrationResult = await axiosClient.get('/tenant/integrations');
      const connected = (integrationResult.data?.data || []).filter((item) => MAIL_KEYS.has(item.key) && item.connected === true);
      setProviders(connected);
      const activeKey = routeLeadId
        ? (connected.some((item) => item.key === preferred) ? preferred : connected[0]?.key || '')
        : preferred === 'all' ? 'all' : connected.some((item) => item.key === preferred) ? preferred : connected[0]?.key || '';
      setProviderKey(activeKey);
      if (routeLeadId) {
        const result = await axiosClient.get(`/tenant/integrations/mail/lead/${routeLeadId}`);
        setConversations(result.data?.data?.conversations || []);
        const accountProviders = (result.data?.data?.providers || []).filter((item) => MAIL_KEYS.has(item.key));
        setProviders(accountProviders);
        const selectedConversation = (result.data?.data?.conversations || []).find((item) => item.id === selectedId);
        const next = selectedConversation || (result.data?.data?.conversations || []).find((item) => item.provider === activeKey) || (result.data?.data?.conversations || [])[0];
        if (next) { setSelectedId(next.id); setSubject((next.subject || '').toLowerCase().startsWith('re:') ? next.subject : `Re: ${next.subject || ''}`); }
        else if (accountProviders.length) {
          setComposeProviderKey(activeKey || accountProviders[0].key);
          setSelectedId('');
        }
      } else if (activeKey) {
        const result = await axiosClient.get(`/tenant/integrations/mail/inbox${activeKey === 'all' ? '' : `?provider=${encodeURIComponent(activeKey)}`}`);
        const items = result.data?.data?.conversations || [];
        setConversations(items);
        const next = items.find((item) => item.id === selectedId) || items[0];
        if (next) { setSelectedId(next.id); setSubject((next.subject || '').toLowerCase().startsWith('re:') ? next.subject : `Re: ${next.subject || ''}`); } else setSelectedId('');
      } else {
        setConversations([]); setSelectedId('');
      }
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not load the mailbox.');
      setConversations([]);
    } finally { setLoading(false); }
  }, [providerKey, routeLeadId, selectedId]);

  useEffect(() => { load(searchParams.get('provider') || (routeLeadId ? '' : 'all')); }, [routeLeadId]);
  useEffect(() => {
    const refreshTimer = window.setInterval(() => load(), 90_000);
    return () => window.clearInterval(refreshTimer);
  }, [load]);

  const chooseConversation = async (conversation) => {
    setComposeNew(false);
    setSelectedId(conversation.id);
    setSubject((conversation.subject || '').toLowerCase().startsWith('re:') ? conversation.subject : `Re: ${conversation.subject || ''}`);
    if (!conversation.unreadCount) return;
    try {
      await axiosClient.patch(`/tenant/integrations/mail/${conversation.provider}/conversations/${encodeURIComponent(conversation.threadId)}/read`, { leadId: conversation.leadId, threadIds: conversation.threadIds });
      setConversations((current) => current.map((item) => item.id === conversation.id ? { ...item, unreadCount: 0, messages: item.messages.map((message) => ({ ...message, unread: false })) } : item));
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not mark this conversation as read.'); }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const targetLeadId = composeNew ? (routeLeadId || composeLeadId) : selected?.leadId;
    const sendProvider = composeNew ? (composeProviderKey || activeProvider?.key) : selected?.provider;
    if (!targetLeadId || !sendProvider || !subject.trim() || !body.trim()) { toast.error('Choose a lead and enter a subject and message.'); return; }
    setSending(true);
    try {
      const attachments = await Promise.all(files.map(fileAsBase64));
      const replyTo = selected?.messages?.slice().reverse().find((message) => !message.outbound) || null;
      const result = await axiosClient.post(`/tenant/integrations/mail/${sendProvider}/send`, {
        leadId: targetLeadId, subject: subject.trim(), body: body.trim(), ...(!composeNew && selected ? { threadId: replyTo?.threadId || selected.threadId, replyTo } : {}), attachments,
      });
      const sent = result.data?.data;
      if (sent && selected && !composeNew) setConversations((current) => current.map((item) => item.id === selected.id ? {
        ...item, subject: sent.subject, preview: sent.body, latestAt: sent.sentAt,
        messages: [...item.messages, { id: sent.externalId || `pending-${Date.now()}`, from: sent.from, to: selected.leadEmail, subject: sent.subject, body: sent.body, sentAt: sent.sentAt, unread: false, outbound: true, attachments: sent.attachments || [] }],
      } : item));
      setBody(''); setFiles([]); setComposeNew(false);
      toast.success(`Mail provider accepted the email to ${sent?.to || sent?.leadEmail || 'the lead email'}. Delivery to the recipient inbox is not confirmed by the provider.`);
      await load(providerKey);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not send email.'); }
    finally { setSending(false); }
  };

  const startNewMessage = async () => {
    setComposeNew(true); setSelectedId(''); setSubject(''); setBody(''); setFiles([]); setComposeLeadId(routeLeadId || ''); setLeadSearch(''); setLeadDropdownOpen(false);
    setComposeProviderKey(activeProvider?.key || providers[0]?.key || '');
    if (!routeLeadId && !leadOptions.length) {
      try { const result = await axiosClient.get('/crm/leads'); const leads = result.data?.data ?? result.data; setLeadOptions(Array.isArray(leads) ? leads.filter((lead) => lead.email) : []); }
      catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load leads.'); }
    }
  };

  const startBulkCampaign = async () => {
    if (!providers.length) { toast.info('Connect Gmail, Zoho Mail, or Outlook before creating a campaign.'); return; }
    setCampaignLeadsLoading(true);
    try {
      if (!leadOptions.length) {
        const result = await axiosClient.get('/crm/leads');
        const leads = result.data?.data ?? result.data;
        setLeadOptions(Array.isArray(leads) ? leads.filter((lead) => lead.email) : []);
      }
      setBulkCampaignOpen(true);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load CRM leads.'); }
    finally { setCampaignLeadsLoading(false); }
  };

  const refreshCampaignHistory = useCallback(async () => {
    try { const result=await axiosClient.get('/tenant/integrations/mail/campaigns'); setCampaignHistory(result.data?.data||[]); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load email campaign history.'); }
  }, []);
  useEffect(() => { if (mailSection === 'campaigns' && !embedded && !routeLeadId) refreshCampaignHistory(); }, [mailSection, embedded, routeLeadId, refreshCampaignHistory]);

  const activeProvider = providers.find((item) => item.key === providerKey);
  const conversationsForView = routeLeadId ? shownConversations : conversations;
  const activeConversation = conversationsForView.find((item) => item.id === selectedId) || conversationsForView[0];

  return <section className={`mail-inbox ${embedded ? 'mail-inbox-embedded' : ''}`}>
    {!embedded && <header className="mail-inbox-heading"><div><span className="eyebrow">COMMUNICATION</span><h1>Mail Inbox</h1><p>Lead conversations from connected mailboxes.</p></div><div className="mail-inbox-toolbar">
      {mailSection==='inbox' && !routeLeadId && providers.length > 1 && <select aria-label="Connected mailbox filter" value={providerKey} onChange={(event) => { setSelectedId(''); load(event.target.value); }}>
        <option value="all">All connected mailboxes</option>{providers.map((provider) => <option key={provider.key} value={provider.key}>{provider.name}{provider.accountEmail ? ` · ${provider.accountEmail}` : ''}</option>)}
      </select>}
      {mailSection==='inbox' && <button type="button" className="ghost" onClick={startNewMessage} disabled={!providers.length}><Mail size={15} /> New Mail</button>}<button type="button" className="ghost" onClick={() => load(providerKey)} disabled={loading}><RefreshCw size={15} /> Refresh</button>
    </div></header>}
    {!embedded && !routeLeadId && <nav className="mail-page-tabs" aria-label="Mail sections"><button type="button" className={mailSection==='inbox'?'active':''} onClick={()=>setMailSection('inbox')}>Inbox</button><button type="button" className={mailSection==='campaigns'?'active':''} onClick={()=>setMailSection('campaigns')}>Email Campaigns</button></nav>}
    {providers.filter((provider) => provider.connectionIssue).map((provider) => <div key={`${provider.key}-sync-issue`} role="alert" className="card" style={{ padding: 14, borderColor: '#f2c078', background: '#fffaf0', color: '#8a4b00', fontSize: 13 }}><strong>{provider.name} sync needs attention.</strong> {provider.connectionIssue.message} <Link to="/module/settings/integrations" style={{ color: '#245fa6', fontWeight: 700 }}>Open Integrations</Link></div>)}
    {(routeLeadId && providers.length > 1 || embedded && providers.length > 0) && <div className="mail-inbox-provider-tabs">{providers.map((provider) => <button type="button" key={provider.key} className={provider.key === providerKey ? 'active' : ''} onClick={() => { setProviderKey(provider.key); setComposeProviderKey(provider.key); const first = conversations.find((item) => item.provider === provider.key); if (first) setSelectedId(first.id); }}>{provider.name}{provider.accountEmail ? ` · ${provider.accountEmail}` : ''}</button>)}{embedded && <button type="button" className="mail-compose-new" onClick={startNewMessage}><Mail size={14} /> New Mail</button>}</div>}
    {mailSection==='campaigns' && !embedded && !routeLeadId ? <section className="mail-campaign-page">
      <div className="mail-campaign-intro card"><div><span className="eyebrow">EMAIL MARKETING</span><h2>Email Campaigns</h2><p>Create a campaign, select CRM leads, choose a saved email template, then select Gmail, Zoho Mail, or Outlook as the sender.</p></div><button type="button" className="primary" onClick={startBulkCampaign} disabled={campaignLeadsLoading||!providers.length}><Send size={15}/>{campaignLeadsLoading?'Loading leads…':'Create Campaign'}</button></div>
      <CampaignPerformancePanel title="Unified campaign performance"/>
      {isClientAdmin&&<EmailSuppressionManager/>}
      {!providers.length&&<div className="card mail-campaign-connect"><Inbox size={22}/><b>No connected email account</b><span>Connect Gmail, Zoho Mail, or Outlook in Workspace Settings → Integrations before sending a campaign.</span><Link to="/module/settings/integrations">Open Integrations</Link></div>}
      {campaignHistory.length>0&&<section className="card mail-campaign-history"><div><span className="eyebrow">HISTORY</span><h3>Email campaign results</h3></div>{campaignHistory.map((campaign)=><article key={campaign.campaignId}><div><b>{campaign.name}</b><small>{campaign.provider==='gmail'?'Gmail':campaign.provider==='zoho_mail'?'Zoho Mail':'Outlook'} · {campaign.total} recipients · {new Date(campaign.createdAt).toLocaleString()}</small></div><span className={campaign.failed?'partial':'completed'}>{campaign.sent} sent · {campaign.opened||0} opened · {campaign.clicked||0} clicked · {campaign.bounced||0} bounced · {campaign.failed} failed</span></article>)}</section>}
    </section> : loading ? <div className="mail-inbox-empty">Loading connected mail…</div> : providers.length === 0 ? <div className="mail-inbox-empty"><Inbox size={28} /><strong>No connected mailboxes</strong><span>Connect Gmail, Zoho Mail, or Outlook in Workspace Settings → Integrations.</span><Link to="/module/settings/integrations">Open Integrations</Link></div> : <div className="mail-inbox-layout">
      <aside className="mail-inbox-list" aria-label="Email conversations">{conversationsForView.length ? conversationsForView.map((item) => <button type="button" key={item.id} className={`mail-conversation ${item.id === activeConversation?.id ? 'active' : ''}`} onClick={() => chooseConversation(item)}>
        <span className="mail-conversation-avatar"><UserRound size={17} /></span><span className="mail-conversation-content"><strong>{item.leadName || item.leadEmail}</strong><b>{item.subject}</b><small>{item.preview}</small><time>{prettyDate(item.latestAt)}</time></span>{item.unreadCount > 0 && <span className="mail-unread-count">{item.unreadCount}</span>}
      </button>) : <div className="mail-inbox-list-empty">No lead emails in this mailbox yet.</div>}</aside>
      <main className="mail-chat-panel">{activeConversation ? <>
        <header className="mail-chat-header"><div><strong>{activeConversation.leadName || activeConversation.leadEmail}</strong><span>{`${activeConversation.leadEmail} · ${activeProvider?.name || providers.find((item) => item.key === activeConversation.provider)?.name}`}</span></div><h2>{activeConversation.subject}</h2></header>
        <div className="mail-chat-messages">{activeConversation.messages.map((message) => <article key={message.id} className={`mail-chat-message ${message.outbound ? 'outbound' : ''}`}><div className="mail-chat-message-meta"><strong>{message.outbound ? 'You' : message.from}</strong><time>{prettyDate(message.sentAt)}</time></div><div className="mail-chat-message-body">{message.body}</div>{message.attachments?.length > 0 && <div className="mail-chat-attachments">{message.attachments.map((file,index) => <span key={`${file.name}-${index}`}><Paperclip size={13} /> {file.name}</span>)}</div>}</article>)}</div>
        <form className="mail-chat-compose" onSubmit={sendMessage}><label>Subject<input required maxLength="250" value={subject} onChange={(event) => setSubject(event.target.value)} /></label><textarea required maxLength="100000" placeholder="Write your reply…" value={body} onChange={(event) => setBody(event.target.value)} rows="4" /><div className="mail-chat-compose-footer"><label className="mail-attach-button"><Paperclip size={16} /> Attach files<input type="file" multiple onChange={(event) => { const selectedFiles = Array.from(event.target.files || []); if (selectedFiles.length > 5 || selectedFiles.some((file) => file.size > 2 * 1024 * 1024)) toast.error('Attach up to five files, each 2 MB or smaller.'); else setFiles(selectedFiles); event.target.value = ''; }} /></label><span>{files.map((file) => file.name).join(', ')}</span><button className="primary" type="submit" disabled={sending || !body.trim() || !subject.trim()}><Send size={15} /> {sending ? 'Sending…' : 'Send reply'}</button></div></form>
      </> : <div className="mail-inbox-empty"><Mail size={28} /><strong>Select a conversation</strong><span>Emails sent to or received from leads appear here.</span></div>}</main>
    </div>}
    {composeNew && <div className="mail-compose-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) setComposeNew(false); }}>
      <section className="mail-compose-modal" role="dialog" aria-modal="true" aria-labelledby="mail-compose-modal-title">
        <header><div><span className="eyebrow">COMMUNICATION</span><h2 id="mail-compose-modal-title">New Mail</h2></div><button type="button" aria-label="Close" onClick={() => !sending && setComposeNew(false)}><X size={19} /></button></header>
        <form onSubmit={sendMessage}>
          {providers.length > 1 && <label>Send from<select required value={composeProviderKey} onChange={(event) => setComposeProviderKey(event.target.value)}>{providers.map((provider) => <option key={provider.key} value={provider.key}>{provider.name} · {provider.accountEmail}</option>)}</select></label>}
          {!routeLeadId ? <label>Choose a Lead<div className="mail-lead-select-wrap" ref={leadSearchRef}><div className="mail-lead-search"><Search size={16} /><input type="search" role="combobox" aria-haspopup="listbox" aria-expanded={leadDropdownOpen} aria-label="Search leads by name, email, or phone" autoComplete="off" value={leadDropdownOpen ? leadSearch : selectedLead ? `${selectedLead.name} · ${selectedLead.email}` : leadSearch} placeholder="Search by name, email, or phone" onFocus={() => { setLeadSearch(''); setLeadDropdownOpen(true); }} onChange={(event) => { setLeadSearch(event.target.value); setComposeLeadId(''); setLeadDropdownOpen(true); }} /></div>{leadDropdownOpen && <div className="mail-lead-search-menu" role="listbox">{filteredLeadOptions.length ? filteredLeadOptions.map((lead) => { const id = lead.id || lead.lead_id; return <button type="button" role="option" aria-selected={composeLeadId === id} key={id} onClick={() => { setComposeLeadId(id); setLeadSearch(''); setLeadDropdownOpen(false); }}><strong>{lead.name}</strong><small>{[lead.email, lead.phone || lead.phone_number].filter(Boolean).join(' · ')}</small></button>; }) : <p>No matching leads found.</p>}</div>}</div></label> : <label>To<input disabled value={leadEmail} /></label>}
          <label>Subject<input required maxLength="250" value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
          <label>Message<textarea required maxLength="100000" placeholder="Write your email message…" value={body} onChange={(event) => setBody(event.target.value)} rows="6" /></label>
          <div className="mail-chat-compose-footer"><label className="mail-attach-button"><Paperclip size={16} /> Attach files<input type="file" multiple onChange={(event) => { const selectedFiles = Array.from(event.target.files || []); if (selectedFiles.length > 5 || selectedFiles.some((file) => file.size > 2 * 1024 * 1024)) toast.error('Attach up to five files, each 2 MB or smaller.'); else setFiles(selectedFiles); event.target.value = ''; }} /></label><span>{files.map((file) => file.name).join(', ')}</span><button className="primary" type="submit" disabled={sending || !body.trim() || !subject.trim() || (!routeLeadId && !composeLeadId)}><Send size={15} /> {sending ? 'Sending…' : 'Send Mail'}</button></div>
        </form>
      </section>
    </div>}
    <SendBulkMailDialog open={bulkCampaignOpen} onClose={()=>setBulkCampaignOpen(false)} selectedLeads={leadOptions} onSent={refreshCampaignHistory}/>
  </section>;
}
