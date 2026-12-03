import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2, MessageSquareText, Send, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import './SendBulkMailDialog.css';

const unwrap = (response) => response.data?.data ?? response.data;

export default function SendBulkWhatsAppDialog({ open, onClose, selectedLeads = [], onSent }) {
  const [templates, setTemplates] = useState([]);
  const [templateKey, setTemplateKey] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [includedIds, setIncludedIds] = useState([]);
  const [parameters, setParameters] = useState([]);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const eligibleLeads = useMemo(() => selectedLeads.filter((lead) => String(lead.phone || lead.mobile || '').replace(/\D/g, '').length >= 10), [selectedLeads]);
  const eligibleIdsKey = eligibleLeads.map((lead) => String(lead.lead_id || lead.id)).join('|');
  const included = useMemo(() => eligibleLeads.filter((lead) => includedIds.includes(String(lead.lead_id || lead.id))), [eligibleLeads, includedIds]);
  const selectedTemplate = templates.find((template) => `${template.name}|${template.language}` === templateKey);
  const templateBody = selectedTemplate?.components?.find((component) => component.type === 'BODY')?.text || '';
  const variableCount = Math.max(0, ...[...templateBody.matchAll(/\{\{(\d+)\}\}/g)].map((match) => Number(match[1])));

  useEffect(() => {
    if (!open) return;
    setCampaignName(''); setConsentConfirmed(false); setTemplateKey(''); setParameters([]);
    setIncludedIds((eligibleIdsKey ? eligibleIdsKey.split('|') : []).slice(0, 100));
    setLoading(true);
    axiosClient.get('/tenant/integrations/whatsapp/templates')
      .then((response) => setTemplates(unwrap(response) || []))
      .catch((error) => { setTemplates([]); toast.error(error.response?.data?.error?.message || 'Could not load approved WhatsApp templates.'); })
      .finally(() => setLoading(false));
  }, [open, eligibleIdsKey]);

  if (!open) return null;

  const submit = async (event) => {
    event.preventDefault();
    if (!selectedTemplate || !included.length || !consentConfirmed) return;
    setSending(true);
    try {
      const response = await axiosClient.post('/tenant/integrations/whatsapp/campaigns', {
        name: campaignName.trim(), templateName: selectedTemplate.name, language: selectedTemplate.language,
        parameters: parameters.map((value) => value.trim()), leadIds: included.map((lead) => String(lead.lead_id || lead.id)), optInConfirmed: consentConfirmed,
      });
      const result = unwrap(response);
      toast.success(`WhatsApp campaign queued for ${result.totalRecipients} leads. Check Campaigns for delivery status.`);
      onSent?.(result);
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not queue the WhatsApp campaign.');
    } finally { setSending(false); }
  };

  return <div className="bulk-mail-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) onClose(); }}>
    <section className="bulk-mail-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-wa-title">
      <header><div><MessageSquareText size={19}/><div><span>COMMUNICATION</span><h2 id="bulk-wa-title">Send Bulk WhatsApp</h2></div></div><button type="button" aria-label="Close" disabled={sending} onClick={onClose}><X size={19}/></button></header>
      <form onSubmit={submit}>
        <p className="bulk-mail-description">Choose an approved WhatsApp template and send it to selected CRM leads. Only opted-in recipients can be contacted.</p>
        <label>Campaign Name<input value={campaignName} onChange={(event) => setCampaignName(event.target.value)} maxLength={120} required disabled={sending} placeholder="e.g. December product update"/></label>
        <label>Approved Message Template<select value={templateKey} onChange={(event) => { const nextKey=event.target.value; setTemplateKey(nextKey); const template=templates.find((item)=>`${item.name}|${item.language}`===nextKey); const text=template?.components?.find((item)=>item.type==='BODY')?.text||''; const count=Math.max(0,...[...text.matchAll(/\{\{(\d+)\}\}/g)].map((match)=>Number(match[1]))); setParameters(Array(count).fill('')); }} required disabled={loading||sending}><option value="">{loading?'Loading templates…':templates.length?'Choose an approved template':'No approved templates available'}</option>{templates.map((template)=><option key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{template.name} · {template.language}</option>)}</select></label>
        {selectedTemplate&&variableCount>0&&<div className="wa-template-params">{Array.from({length:variableCount},(_,index)=><label key={index}>Message value {index+1}<input value={parameters[index]||''} onChange={(event)=>setParameters((current)=>current.map((value,i)=>i===index?event.target.value:value))} required disabled={sending} placeholder={`Value for {{${index+1}}}`}/></label>)}</div>}
        {selectedTemplate&&<div className="wa-template-preview"><b>Preview</b><span>{templateBody.replace(/\{\{(\d+)\}\}/g,(_,number)=>parameters[Number(number)-1]?.trim()||`{{${number}}}`)}</span></div>}
        <div className="bulk-mail-recipient-head"><b>Recipients ({included.length}/100 · {eligibleLeads.length} with phone numbers)</b><button type="button" onClick={()=>setIncludedIds((current)=>current.length>=Math.min(100,eligibleLeads.length)?[]:eligibleLeads.slice(0,100).map((lead)=>String(lead.lead_id||lead.id)))} disabled={sending||!eligibleLeads.length}>{includedIds.length>=Math.min(100,eligibleLeads.length)?'Clear all':'Select first 100'}</button></div>
        <div className="bulk-mail-recipients">{eligibleLeads.map((lead)=>{const id=String(lead.lead_id||lead.id);const checked=includedIds.includes(id);return <label key={id}><input type="checkbox" checked={checked} onChange={(event)=>setIncludedIds((current)=>event.target.checked?[...current,id]:current.filter((item)=>item!==id))} disabled={sending||(!checked&&included.length>=100)}/><span><b>{lead.name||lead.lead_name||lead.phone}</b><small>{lead.phone||lead.mobile}</small></span></label>;})}{eligibleLeads.length===0&&<p>No selected leads have a phone number.</p>}</div>
        {!templates.length&&!loading&&<div className="bulk-mail-warning"><AlertCircle size={16}/>Create and get Meta approval for a WhatsApp template in Settings first.</div>}
        <label className="bulk-mail-consent"><input type="checkbox" checked={consentConfirmed} onChange={(event)=>setConsentConfirmed(event.target.checked)} disabled={sending}/><span>I confirm every selected lead agreed to receive WhatsApp messages from this business.</span></label>
        <div className="bulk-mail-note">Campaigns are queued immediately, one recipient at a time. Delivery status appears in WhatsApp → Campaigns.</div>
        <footer><button type="button" className="secondary" onClick={onClose} disabled={sending}>Cancel</button><button type="submit" className="primary" disabled={sending||loading||!selectedTemplate||!campaignName.trim()||!included.length||included.length>100||!consentConfirmed||parameters.some((value)=>!value.trim())}>{sending?<><Loader2 size={15} className="spin"/>Queueing…</>:<><Send size={15}/>Send campaign to {included.length}</>}</button></footer>
      </form>
    </section>
  </div>;
}
