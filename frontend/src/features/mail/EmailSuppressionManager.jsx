import React, { useCallback, useEffect, useState } from 'react';
import { MailX, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import './SendBulkMailDialog.css';

const unwrap = (response) => response.data?.data ?? response.data;

export default function EmailSuppressionManager() {
  const [items, setItems] = useState([]);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('Do not email');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setItems(unwrap(await axiosClient.get('/tenant/integrations/mail/suppressions')) || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load the Do-not-email list.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const add = async (event) => {
    event.preventDefault(); setSaving(true);
    try { await axiosClient.post('/tenant/integrations/mail/suppressions',{email,reason}); setEmail(''); setReason('Do not email'); toast.success('Address added to the Do-not-email list.'); await refresh(); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not add this address.'); }
    finally { setSaving(false); }
  };
  const remove = async (item) => {
    if(item.source==='unsubscribe'&&!window.confirm(`Remove ${item.email} from Do-not-email? Only do this after the person explicitly asks to receive your marketing emails again.`))return;
    const value=item.email;
    try { await axiosClient.delete(`/tenant/integrations/mail/suppressions/${encodeURIComponent(value)}`); setItems((current)=>current.filter((item)=>item.email!==value)); toast.success('Address removed from the Do-not-email list.'); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Could not remove this address.'); }
  };
  return <section className="ui-card email-suppression-manager" aria-labelledby="esm-title">
    <header><span className="esm-icon"><MailX size={18}/></span><div><span className="cpp-eyebrow">Email preferences</span><h3 id="esm-title">Unsubscribe / Do-not-email</h3><p>Unsubscribed and manually suppressed addresses are automatically skipped in future bulk email campaigns.</p></div><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={refresh} disabled={loading}><RefreshCw size={14}/> Refresh</button></header>
    <form className="email-suppression-form" onSubmit={add}><label className="ui-field"><span className="ui-label">Email address</span><input className="ui-input" type="email" required value={email} onChange={(event)=>setEmail(event.target.value)} placeholder="name@example.com" disabled={saving}/></label><label className="ui-field"><span className="ui-label">Reason</span><input className="ui-input" value={reason} onChange={(event)=>setReason(event.target.value)} maxLength={500} disabled={saving}/></label><button className="ui-btn ui-btn--primary" type="submit" disabled={saving||!email.trim()}><Plus size={15}/> Add suppression</button></form>
    <div className="email-suppression-list">{items.map((item)=><article key={item.email}><span className="esm-dot" aria-hidden="true"/><div><b>{item.email}</b><small>{[item.reason, item.source, item.createdAt ? new Date(item.createdAt).toLocaleDateString() : null].filter(Boolean).join(' · ')}</small></div><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" aria-label={`Remove ${item.email}`} onClick={()=>remove(item)}><Trash2 size={15}/> Remove</button></article>)}{!loading&&!items.length&&<p>No email opt-outs have been recorded.</p>}{loading&&!items.length&&<p>Loading opt-outs…</p>}</div>
  </section>;
}