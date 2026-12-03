import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2, Mail, Send, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import './SendBulkMailDialog.css';

const unwrap = (response) => response.data?.data ?? response.data;
const MAIL_KEYS = new Set(['gmail', 'zoho_mail', 'outlook_mail']);

export default function SendBulkMailDialog({ open, onClose, selectedLeads = [], onSent }) {
  const [providers, setProviders] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [templateId, setTemplateId] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [provider, setProvider] = useState('');
  const [includedIds, setIncludedIds] = useState([]);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState(null);

  const eligibleLeads = useMemo(() => selectedLeads.filter((lead) => lead.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(lead.email).trim())), [selectedLeads]);
  const eligibleIdsKey = eligibleLeads.map((lead) => String(lead.lead_id || lead.id)).join('|');
  const included = useMemo(() => eligibleLeads.filter((lead) => includedIds.includes(String(lead.lead_id || lead.id))), [eligibleLeads, includedIds]);
  const visibleLeads = useMemo(() => {
    const query=recipientSearch.trim().toLowerCase();
    return query?eligibleLeads.filter((lead)=>`${lead.name||lead.lead_name||''} ${lead.email||''}`.toLowerCase().includes(query)):eligibleLeads;
  },[eligibleLeads,recipientSearch]);

  const refreshTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try { setTemplates(unwrap(await axiosClient.get('/tenant/integrations/mail/templates')) || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load saved email templates.'); }
    finally { setLoadingTemplates(false); }
  }, []);

  useEffect(() => {
    if (!open) return;
    setIncludedIds((eligibleIdsKey ? eligibleIdsKey.split('|') : []).slice(0,100));
    setRecipientSearch(''); setCampaignName(''); setSubject(''); setBody(''); setTemplateId(''); setConsentConfirmed(false); setResults(null);
    setLoadingProviders(true);
    axiosClient.get('/tenant/integrations').then((response) => {
      const connected = (unwrap(response) || []).filter((item) => MAIL_KEYS.has(item.key) && item.connected === true);
      setProviders(connected);
      setProvider((current) => connected.some((item) => item.key === current) ? current : connected[0]?.key || '');
    }).catch((error) => toast.error(error.response?.data?.error?.message || 'Could not load connected email accounts.'))
      .finally(() => setLoadingProviders(false));
    refreshTemplates();
  }, [open, eligibleIdsKey, refreshTemplates]);

  if (!open) return null;

  const submit = async (event) => {
    event.preventDefault();
    if (!provider || !included.length || !consentConfirmed) return;
    setSending(true);
    try {
      const response = await axiosClient.post(`/tenant/integrations/mail/${provider}/send-bulk`, {
        name: campaignName.trim(), leadIds: included.map((lead) => String(lead.lead_id || lead.id)), subject: subject.trim(), body: body.trim(), consentConfirmed,
      }, { timeout: 0 });
      const result = unwrap(response);
      setResults(result);
      toast.success(`Bulk email completed: ${result.sent} sent, ${result.failed} failed, ${result.suppressed||0} suppressed.`);
      onSent?.(result);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || error.message || 'Could not send bulk email.');
    } finally { setSending(false); }
  };

  return <div className="bulk-mail-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) onClose(); }}>
    <section className="bulk-mail-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-mail-title">
      <header><div><Mail size={19}/><div><span>COMMUNICATION</span><h2 id="bulk-mail-title">Send Bulk Mail</h2></div></div><button type="button" aria-label="Close" disabled={sending} onClick={onClose}><X size={19}/></button></header>
      {results ? <div className="bulk-mail-results">
        <div className="bulk-mail-summary"><b>{results.sent} sent</b><span>{results.failed} failed · {results.suppressed||0} suppressed · {results.total} total</span></div>
        <div className="bulk-mail-result-list">{results.results.map((item) => <article key={item.leadId}><div><b>{item.name || item.email}</b><small>{item.email}</small></div><span className={item.status}>{item.status}</span>{item.error&&<small className="error">{item.error}</small>}</article>)}</div>
        <footer><button type="button" className="primary" onClick={onClose}>Done</button></footer>
      </div> : <form onSubmit={submit}>
        <p className="bulk-mail-description">Choose a connected sender and email selected leads. Each person receives an individual email. You can personalize text with <code>{'{{name}}'}</code> and <code>{'{{email}}'}</code>.</p>
        <label>Send from<select value={provider} onChange={(event) => setProvider(event.target.value)} required disabled={loadingProviders||sending}><option value="">{loadingProviders?'Loading connected accounts…':'Choose email account'}</option>{providers.map((item)=><option key={item.key} value={item.key}>{item.name}{item.email?` · ${item.email}`:''}</option>)}</select></label>
        {!loadingProviders&&providers.length===0&&<div className="bulk-mail-warning"><AlertCircle size={16}/>Connect Gmail, Zoho Mail, or Outlook Mail in Integrations first.</div>}
        <label>Campaign Name<input value={campaignName} onChange={(event)=>setCampaignName(event.target.value)} maxLength={120} required disabled={sending} placeholder="e.g. December product update"/></label>
        <label>Email Template<select value={templateId} onChange={(event)=>{const id=event.target.value;setTemplateId(id);const selected=templates.find((template)=>template.templateId===id);if(selected){setSubject(selected.subject);setBody(selected.body);}else{setSubject('');setBody('');}}} disabled={sending||loadingTemplates}><option value="">{loadingTemplates?'Loading email templates…':templates.length?'Write a new message':'No saved templates found'}</option>{templates.map((template)=><option key={template.templateId} value={template.templateId}>{template.name}</option>)}</select></label>
        <button type="button" className="bulk-mail-template-refresh" onClick={refreshTemplates} disabled={sending||loadingTemplates}>{loadingTemplates?'Loading templates…':'Refresh templates'}</button>
        <label>Subject<input value={subject} onChange={(event)=>setSubject(event.target.value)} maxLength={250} required disabled={sending} placeholder="Email subject"/></label>
        <label>Message<textarea value={body} onChange={(event)=>setBody(event.target.value)} maxLength={100000} rows={6} required disabled={sending} placeholder="Write your message…"/></label>
        <div className="bulk-mail-recipient-head"><b>Recipients ({included.length}/100 · {eligibleLeads.length} eligible)</b><button type="button" onClick={()=>setIncludedIds((current)=>current.length>=Math.min(100,eligibleLeads.length)?[]:eligibleLeads.slice(0,100).map((lead)=>String(lead.lead_id||lead.id)))} disabled={sending||!eligibleLeads.length}>{includedIds.length>=Math.min(100,eligibleLeads.length)?'Clear all':'Select first 100'}</button></div>
        <input className="bulk-mail-recipient-search" value={recipientSearch} onChange={(event)=>setRecipientSearch(event.target.value)} placeholder="Filter selected leads by name or email" disabled={sending}/>
        <div className="bulk-mail-recipients">{visibleLeads.map((lead)=>{const id=String(lead.lead_id||lead.id);const checked=includedIds.includes(id);return <label key={id}><input type="checkbox" checked={checked} onChange={(event)=>setIncludedIds((current)=>event.target.checked?[...current,id]:current.filter((item)=>item!==id))} disabled={sending||(!checked&&included.length>=100)}/><span><b>{lead.name||lead.lead_name||lead.email}</b><small>{lead.email}</small></span></label>;})}{eligibleLeads.length===0&&<p>No selected leads have a valid email address.</p>}{eligibleLeads.length>0&&visibleLeads.length===0&&<p>No matching leads.</p>}</div>
        {included.length>100&&<div className="bulk-mail-warning"><AlertCircle size={16}/>A bulk email can include at most 100 leads.</div>}
        <label className="bulk-mail-consent"><input type="checkbox" checked={consentConfirmed} onChange={(event)=>setConsentConfirmed(event.target.checked)} disabled={sending}/><span>I confirm these recipients may be contacted by email.</span></label>
        <div className="bulk-mail-note">Emails send immediately, one by one. Failed sends are listed in the results. The provider confirms acceptance, not inbox delivery.</div>
        <footer><button type="button" className="secondary" onClick={onClose} disabled={sending}>Cancel</button><button type="submit" className="primary" disabled={sending||loadingProviders||!provider||!campaignName.trim()||!subject.trim()||!body.trim()||!included.length||included.length>100||!consentConfirmed}>{sending?<><Loader2 size={15} className="spin"/>Sending…</>:<><Send size={15}/>Send campaign to {included.length}</>}</button></footer>
      </form>}
    </section>
  </div>;
}
