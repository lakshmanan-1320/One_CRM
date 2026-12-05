import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Inbox, Layers, Mail, Megaphone, Paperclip, RefreshCw, Search, Send } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import SendBulkMailDialog from '../features/mail/SendBulkMailDialog';
import CampaignPerformancePanel from '../features/mail/CampaignPerformancePanel';
import EmailSuppressionManager from '../features/mail/EmailSuppressionManager';
import { usePermissions } from '../hooks/usePermissions';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
import './MailInboxPage.css';

/*
 * Mail inbox. Full page: a three-pane mail client (mailbox rail, conversation
 * list, reading pane with reply) plus an Email Campaigns view. Embedded in a
 * lead's timeline: provider chips + list + reading pane.
 */
const MAIL_KEYS = new Set(['gmail', 'zoho_mail', 'outlook_mail']);
const prettyDate = (value) => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
const listDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const providerLabel = (key) => (key === 'gmail' ? 'Gmail' : key === 'zoho_mail' ? 'Zoho Mail' : 'Outlook');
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
  const [listQuery, setListQuery] = useState('');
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

  const term = listQuery.trim().toLowerCase();
  const listItems = term ? conversationsForView.filter((item) => `${item.leadName || ''} ${item.leadEmail || ''} ${item.subject || ''} ${item.preview || ''}`.toLowerCase().includes(term)) : conversationsForView;
  const unreadFor = (key) => conversations.filter((item) => key === 'all' || item.provider === key).reduce((sum, item) => sum + (item.unreadCount || 0), 0);
  const showRail = !embedded && !routeLeadId;
  const pickFiles = (event) => { const selectedFiles = Array.from(event.target.files || []); if (selectedFiles.length > 5 || selectedFiles.some((file) => file.size > 2 * 1024 * 1024)) toast.error('Attach up to five files, each 2 MB or smaller.'); else setFiles(selectedFiles); event.target.value = ''; };
  const attachButton = <label className="ui-btn ui-btn--ghost ui-btn--sm mx-attach"><Paperclip size={15} /> Attach files<input type="file" multiple onChange={pickFiles} /></label>;

  return <div className={`${embedded ? 'mx-embedded' : 'ui-page'} mx-page`}>
    {!embedded && <PageHeader
      crumbs={['Communication', 'Mail Inbox']}
      title="Mail Inbox"
      subtitle="Lead conversations from connected mailboxes."
      icon={Mail}
      actions={<>
        {!routeLeadId && <SegmentedTabs label="Mail sections" value={mailSection} onChange={setMailSection} options={[{ value: 'inbox', label: 'Inbox', icon: Inbox, count: unreadFor('all') || undefined }, { value: 'campaigns', label: 'Email Campaigns', icon: Megaphone }]} />}
        {mailSection === 'inbox' && <button type="button" className="ui-btn ui-btn--primary" onClick={startNewMessage} disabled={!providers.length}><Mail size={15} /> New Mail</button>}
        <button type="button" className="ui-btn ui-btn--secondary ui-btn--icon" onClick={() => load(providerKey)} disabled={loading} aria-label="Refresh" title="Refresh"><RefreshCw size={15} className={loading ? 'mx-spin' : ''} /></button>
      </>}
    />}

    {providers.filter((provider) => provider.connectionIssue).map((provider) => <div key={`${provider.key}-sync-issue`} role="alert" className="mx-alert"><AlertTriangle size={16} /><span><strong>{provider.name} sync needs attention.</strong> {provider.connectionIssue.message} <Link to="/module/settings/integrations">Open Integrations</Link></span></div>)}

    {(routeLeadId && providers.length > 1 || embedded && providers.length > 0) && <div className="mx-chips" role="group" aria-label="Mailboxes">
      {providers.map((provider) => <button type="button" key={provider.key} className={`mx-chip ${provider.key === providerKey ? 'is-active' : ''}`} aria-pressed={provider.key === providerKey} onClick={() => { setProviderKey(provider.key); setComposeProviderKey(provider.key); const first = conversations.find((item) => item.provider === provider.key); if (first) setSelectedId(first.id); }}>{provider.name}{provider.accountEmail ? <small>{provider.accountEmail}</small> : null}</button>)}
      {embedded && <button type="button" className="ui-btn ui-btn--primary ui-btn--sm mx-chips-new" onClick={startNewMessage}><Mail size={14} /> New Mail</button>}
    </div>}

    {mailSection === 'campaigns' && !embedded && !routeLeadId ? <section className="mx-campaigns">
      <div className="ui-card mx-camp-hero">
        <span className="mx-camp-icon"><Megaphone size={22} /></span>
        <div><span className="mx-eyebrow">Email marketing</span><h2>Email Campaigns</h2><p>Create a campaign, select CRM leads, choose a saved email template, then select Gmail, Zoho Mail, or Outlook as the sender.</p></div>
        <button type="button" className="ui-btn ui-btn--primary" onClick={startBulkCampaign} disabled={campaignLeadsLoading || !providers.length}><Send size={15} />{campaignLeadsLoading ? 'Loading leads…' : 'Create Campaign'}</button>
      </div>
      {!providers.length && <div className="ui-card mx-empty"><Inbox size={22} /><b>No connected email account</b><span>Connect Gmail, Zoho Mail, or Outlook in Workspace Settings → Integrations before sending a campaign.</span><Link to="/module/settings/integrations">Open Integrations</Link></div>}
      {campaignHistory.length > 0 && <section className="ui-card ui-card--flush mx-history" aria-labelledby="mx-history-title">
        <header><h3 id="mx-history-title">Email campaign results</h3><small>{campaignHistory.length} campaign{campaignHistory.length === 1 ? '' : 's'}</small></header>
        {campaignHistory.map((campaign) => <article key={campaign.campaignId}>
          <div className="mx-history-name"><b>{campaign.name}</b><small>{providerLabel(campaign.provider)} · {campaign.total} recipients · {new Date(campaign.createdAt).toLocaleString()}</small></div>
          <dl className="mx-history-figures">
            <div><dt>Sent</dt><dd>{campaign.sent}</dd></div>
            <div><dt>Opened</dt><dd className="is-ok">{campaign.opened || 0}</dd></div>
            <div><dt>Clicked</dt><dd className="is-info">{campaign.clicked || 0}</dd></div>
            <div><dt>Bounced</dt><dd>{campaign.bounced || 0}</dd></div>
            <div><dt>Failed</dt><dd className={campaign.failed ? 'is-bad' : ''}>{campaign.failed}</dd></div>
          </dl>
        </article>)}
      </section>}
      <CampaignPerformancePanel title="Unified campaign performance" />
      {isClientAdmin && <EmailSuppressionManager />}
    </section> : loading && !conversations.length ? <div className="ui-card mx-empty"><RefreshCw size={22} className="mx-spin" /><span>Loading connected mail…</span></div> : providers.length === 0 ? <div className="ui-card mx-empty"><Inbox size={28} /><strong>No connected mailboxes</strong><span>Connect Gmail, Zoho Mail, or Outlook in Workspace Settings → Integrations.</span><Link to="/module/settings/integrations" className="ui-btn ui-btn--secondary ui-btn--sm">Open Integrations</Link></div> : <div className={`ui-card ui-card--flush mx-client ${showRail ? 'has-rail' : ''}`}>
      {showRail && <nav className="mx-rail" aria-label="Mailboxes">
        <span className="mx-rail-label">Mailboxes</span>
        {[{ key: 'all', name: 'All mailboxes', accountEmail: `${providers.length} connected` }, ...providers].map((provider) => {
          const on = providerKey === provider.key;
          const unread = unreadFor(provider.key);
          return <button key={provider.key} type="button" className={`mx-box ${on ? 'is-active' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => { if (on) return; setSelectedId(''); load(provider.key); }}>
            <span className="mx-box-icon">{provider.key === 'all' ? <Layers size={16} /> : <Mail size={16} />}</span>
            <span className="mx-box-text"><b>{provider.name}</b>{provider.accountEmail && <small>{provider.accountEmail}</small>}</span>
            {unread > 0 && <span className="mx-count">{unread}</span>}
          </button>;
        })}
      </nav>}

      <aside className="mx-list" aria-label="Email conversations">
        <div className="mx-list-head">
          <div className="ui-search mx-search"><Search size={15} /><input value={listQuery} onChange={(event) => setListQuery(event.target.value)} placeholder="Search mail" aria-label="Search conversations" /></div>
          <small>{listItems.length} conversation{listItems.length === 1 ? '' : 's'}</small>
        </div>
        <div className="mx-list-items">
          {listItems.length ? listItems.map((item) => {
            const on = item.id === activeConversation?.id;
            return <button type="button" key={item.id} className={`mx-item ${on ? 'is-active' : ''} ${item.unreadCount > 0 ? 'is-unread' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => chooseConversation(item)}>
              <Avatar name={item.leadName || item.leadEmail} accent={on} />
              <span className="mx-item-text">
                <span className="mx-item-top"><strong>{item.leadName || item.leadEmail}</strong><time dateTime={item.latestAt} title={prettyDate(item.latestAt)}>{listDate(item.latestAt)}</time></span>
                <b>{item.subject}</b>
                <small>{item.preview}</small>
              </span>
              {item.unreadCount > 0 && <span className="mx-count" aria-label={`${item.unreadCount} unread`}>{item.unreadCount}</span>}
            </button>;
          }) : <div className="mx-list-empty">{term ? 'No conversations match this search.' : 'No lead emails in this mailbox yet.'}</div>}
        </div>
      </aside>

      <main className="mx-read">{activeConversation ? <>
        <header className="mx-read-head">
          <h2>{activeConversation.subject}</h2>
          <div className="mx-read-who">
            <Avatar name={activeConversation.leadName || activeConversation.leadEmail} />
            <div><strong>{activeConversation.leadName || activeConversation.leadEmail}</strong><span>{`${activeConversation.leadEmail} · ${activeProvider?.name || providers.find((item) => item.key === activeConversation.provider)?.name}`}</span></div>
            <small>{activeConversation.messages.length} message{activeConversation.messages.length === 1 ? '' : 's'}</small>
          </div>
        </header>
        <div className="mx-letters">{activeConversation.messages.map((message) => <article key={message.id} className={`mx-letter ${message.outbound ? 'is-out' : ''}`}>
          <div className="mx-letter-meta"><strong>{message.outbound ? 'You' : message.from}</strong><time>{prettyDate(message.sentAt)}</time></div>
          <div className="mx-letter-body">{message.body}</div>
          {message.attachments?.length > 0 && <div className="mx-files">{message.attachments.map((file, index) => <span key={`${file.name}-${index}`}><Paperclip size={13} /> {file.name}</span>)}</div>}
        </article>)}</div>
        <form className="mx-reply" onSubmit={sendMessage}>
          <label className="mx-reply-subject"><span>Subject</span><input className="ui-input" required maxLength="250" value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
          <textarea className="ui-input" required maxLength="100000" placeholder="Write your reply…" value={body} onChange={(event) => setBody(event.target.value)} rows="4" aria-label="Reply" />
          <div className="mx-reply-foot">{attachButton}<span>{files.map((file) => file.name).join(', ')}</span><button className="ui-btn ui-btn--primary" type="submit" disabled={sending || !body.trim() || !subject.trim()}><Send size={15} /> {sending ? 'Sending…' : 'Send reply'}</button></div>
        </form>
      </> : <div className="mx-empty"><Mail size={28} /><strong>Select a conversation</strong><span>Emails sent to or received from leads appear here.</span></div>}</main>
    </div>}

    <Modal
      open={composeNew}
      onClose={() => { if (!sending) setComposeNew(false); }}
      closeOnBackdrop={!sending}
      title="New Mail"
      subtitle={routeLeadId ? `To ${leadName || leadEmail}` : 'Choose a lead with an email address.'}
      footer={<>{attachButton}<span className="mx-modal-files">{files.map((file) => file.name).join(', ')}</span><button type="button" className="ui-btn ui-btn--ghost" onClick={() => !sending && setComposeNew(false)}>Cancel</button><button className="ui-btn ui-btn--primary" type="submit" form="mx-compose" disabled={sending || !body.trim() || !subject.trim() || (!routeLeadId && !composeLeadId)}><Send size={15} /> {sending ? 'Sending…' : 'Send Mail'}</button></>}
    >
      <form id="mx-compose" className="mx-compose" onSubmit={sendMessage}>
        {providers.length > 1 && <label className="ui-field"><span className="ui-label">Send from</span><select className="ui-select" required value={composeProviderKey} onChange={(event) => setComposeProviderKey(event.target.value)}>{providers.map((provider) => <option key={provider.key} value={provider.key}>{provider.name} · {provider.accountEmail}</option>)}</select></label>}
        {!routeLeadId ? <div className="ui-field"><span className="ui-label" id="mx-lead-label">Choose a Lead</span><div className="mx-lead" ref={leadSearchRef}>
          <div className="ui-search"><Search size={15} /><input type="search" role="combobox" aria-haspopup="listbox" aria-expanded={leadDropdownOpen} aria-labelledby="mx-lead-label" autoComplete="off" value={leadDropdownOpen ? leadSearch : selectedLead ? `${selectedLead.name} · ${selectedLead.email}` : leadSearch} placeholder="Search by name, email, or phone" onFocus={() => { setLeadSearch(''); setLeadDropdownOpen(true); }} onChange={(event) => { setLeadSearch(event.target.value); setComposeLeadId(''); setLeadDropdownOpen(true); }} /></div>
          {leadDropdownOpen && <div className="mx-lead-menu" role="listbox">{filteredLeadOptions.length ? filteredLeadOptions.map((lead) => { const id = lead.id || lead.lead_id; return <button type="button" role="option" aria-selected={composeLeadId === id} key={id} onClick={() => { setComposeLeadId(id); setLeadSearch(''); setLeadDropdownOpen(false); }}><Avatar name={lead.name} /><span><strong>{lead.name}</strong><small>{[lead.email, lead.phone || lead.phone_number].filter(Boolean).join(' · ')}</small></span></button>; }) : <p>No matching leads found.</p>}</div>}
        </div></div> : <label className="ui-field"><span className="ui-label">To</span><input className="ui-input" disabled value={leadEmail} /></label>}
        <label className="ui-field"><span className="ui-label">Subject</span><input className="ui-input" required maxLength="250" value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
        <label className="ui-field"><span className="ui-label">Message</span><textarea className="ui-input" required maxLength="100000" placeholder="Write your email message…" value={body} onChange={(event) => setBody(event.target.value)} rows="7" /></label>
      </form>
    </Modal>
    <SendBulkMailDialog open={bulkCampaignOpen} onClose={() => setBulkCampaignOpen(false)} selectedLeads={leadOptions} onSent={refreshCampaignHistory} />
  </div>;
}
