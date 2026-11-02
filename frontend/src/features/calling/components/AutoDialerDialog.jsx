/**
 * frontend/src/features/calling/components/AutoDialerDialog.jsx
 *
 * Leads -> "Auto Dialer": sends the selected leads to TCN, which dials them and
 * connects answered calls to team members who are online in the softphone.
 */

import React, { useEffect, useState } from 'react';
import { Loader2, PhoneForwarded, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { callingService } from '../services/callingService';
import '../calling.css';

export default function AutoDialerDialog({ open, onClose, selectedLeads = [], onSent }) {
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => { if (open) setName(''); }, [open]);
  if (!open) return null;

  const withPhone = selectedLeads.filter((lead) => lead.phone);
  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    try {
      const result = await callingService.pushToDialer(withPhone.map((l) => l.lead_id || l.id), name.trim() || undefined);
      toast.success(`${result.sent} lead${result.sent === 1 ? '' : 's'} sent to the auto dialer.${result.skipped ? ` ${result.skipped} skipped (no valid number).` : ''}`);
      onSent?.(result);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Could not start the auto dialer.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div role="presentation" onClick={() => !sending && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, .45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 16 }}>
      <form role="dialog" aria-modal="true" aria-labelledby="auto-dialer-title" onClick={(e) => e.stopPropagation()} onSubmit={submit}
        style={{ background: '#fff', borderRadius: 14, width: '100%', maxWidth: 480, boxShadow: '0 20px 45px rgba(15, 23, 42, .25)', display: 'grid', gap: 14, padding: 22 }}>
        <div className="call-row">
          <h2 id="auto-dialer-title" style={{ margin: 0, fontSize: 18 }}>Auto dialer</h2>
          <button type="button" className="call-btn call-btn-light call-btn-sm" onClick={onClose} disabled={sending} aria-label="Close"><X size={14} /></button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          The phone service will call these leads one after another and connect each answered call to a team member who is online.
        </p>
        <div className="call-notice tone-blue" style={{ fontSize: 13 }}>
          <PhoneForwarded size={16} />
          <span><b>{withPhone.length}</b> of {selectedLeads.length} selected lead{selectedLeads.length === 1 ? '' : 's'} have a phone number.</span>
        </div>
        <label className="call-field">Campaign name <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span>
          <input className="call-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. October admissions" />
        </label>
        <div className="call-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="call-btn call-btn-light" onClick={onClose} disabled={sending}>Cancel</button>
          <button type="submit" className="call-btn call-btn-primary" disabled={sending || withPhone.length === 0}>
            {sending ? <Loader2 size={15} className="call-spin" /> : <PhoneForwarded size={15} />} Start calling
          </button>
        </div>
      </form>
    </div>
  );
}
