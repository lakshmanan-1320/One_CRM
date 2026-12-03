import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import './CampaignPerformancePanel.css';

const unwrap = (response) => response.data?.data ?? response.data;
const stamp = (value) => value ? new Date(value).toLocaleString() : '—';
const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

export default function CampaignPerformancePanel({ title = 'Campaign Performance', report = false }) {
  const [data, setData] = useState({ summary: {}, emailCampaigns: [], whatsappCampaigns: [] });
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setData(unwrap(await axiosClient.get('/tenant/integrations/mail/campaign-performance')) || { summary: {}, emailCampaigns: [], whatsappCampaigns: [] }); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load campaign performance.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const campaigns = useMemo(() => [
    ...(data.emailCampaigns || []).map((item) => ({ ...item, channel: 'Email', recipientCount: item.total, result: `${item.sent} sent · ${item.opened} recipients opened (${item.opens} opens) · ${item.clicked} recipients clicked (${item.clicks} clicks) · ${item.bounced} bounced · ${item.unsubscribed} unsubscribed` })),
    ...(data.whatsappCampaigns || []).map((item) => ({ ...item, channel: 'WhatsApp', recipientCount: item.totalRecipients, result: `${item.delivered} delivered · ${item.read} read · ${item.failed} failed`, createdAt: item.createdAt })),
  ].filter((campaign) => {
    const date = campaign.createdAt ? new Date(campaign.createdAt) : null;
    return (!from || (date && date >= new Date(`${from}T00:00:00`))) && (!to || (date && date <= new Date(`${to}T23:59:59.999`)));
  }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), [data, from, to]);
  const summary = campaigns.reduce((totals,item)=>{
    if(item.channel==='Email'){totals.emailSent+=Number(item.sent||0);totals.emailOpened+=Number(item.opened||0);totals.emailClicks+=Number(item.clicked||0);totals.emailBounced+=Number(item.bounced||0);totals.emailUnsubscribed+=Number(item.unsubscribed||0);}
    else{totals.whatsappDelivered+=Number(item.delivered||0);totals.whatsappRead+=Number(item.read||0);}
    return totals;
  },{emailSent:0,emailOpened:0,emailClicks:0,emailBounced:0,emailUnsubscribed:0,whatsappDelivered:0,whatsappRead:0});
  const metrics = [
    ['Campaigns', campaigns.length], ['Email sent', summary.emailSent || 0], ['Recipients opened', summary.emailOpened || 0],
    ['Recipients clicked', summary.emailClicks || 0], ['Email bounces', summary.emailBounced || 0], ['Unsubscribed', summary.emailUnsubscribed || 0],
    ['WhatsApp delivered', summary.whatsappDelivered || 0], ['WhatsApp read', summary.whatsappRead || 0],
  ];
  const exportCsv = () => {
    const rows = [['Channel', 'Campaign', 'Sender / Template', 'Status', 'Recipients', 'Results', 'Created'], ...campaigns.map((item) => [item.channel,item.name,item.provider||item.templateName,item.status,item.recipientCount,item.result,stamp(item.createdAt)])];
    const blob = new Blob([rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'campaign-report.csv'; link.click(); URL.revokeObjectURL(url);
  };

  return <section className="card campaign-performance-panel">
    <header><div><span className="eyebrow">CAMPAIGNS · EMAIL + WHATSAPP</span><h2>{title}</h2><p>Email open tracking depends on recipient mail-client privacy settings. Bounces appear after a delivery-status email is synced.</p></div><div className="campaign-performance-actions">{report&&<button type="button" className="ghost" onClick={exportCsv} disabled={!campaigns.length}><Download size={15}/> Export CSV</button>}<button type="button" className="ghost" onClick={refresh} disabled={loading}><RefreshCw size={15}/> Refresh</button></div></header>
    {report&&<div className="campaign-performance-filters"><label>From<input type="date" value={from} onChange={(event)=>setFrom(event.target.value)}/></label><label>To<input type="date" value={to} onChange={(event)=>setTo(event.target.value)}/></label></div>}
    <div className="campaign-performance-metrics">{metrics.map(([label,value])=><article key={label}><small>{label}</small><b>{loading?'…':Number(value).toLocaleString()}</b></article>)}</div>
    <div className="campaign-performance-table-wrap"><table><thead><tr><th>Channel</th><th>Campaign</th><th>Sender / Template</th><th>Status</th><th>Recipients</th><th>Results</th><th>Created</th></tr></thead><tbody>{campaigns.map((item)=><tr key={`${item.channel}-${item.campaignId}`}><td>{item.channel}</td><td>{item.name}</td><td>{item.provider||item.templateName}</td><td>{String(item.status||'').replaceAll('_',' ')}</td><td>{item.recipientCount||0}</td><td>{item.result}</td><td>{stamp(item.createdAt)}</td></tr>)}{!loading&&!campaigns.length&&<tr><td colSpan="7">No campaign records match this date range.</td></tr>}</tbody></table></div>
    <small className="campaign-performance-footnote">Opens and clicks are tracked per recipient. Email clients may block open pixels or automatically scan links, so these are engagement signals, not guaranteed human actions.</small>
  </section>;
}
