/**
 * frontend/src/features/calling/components/AutoDialerDialog.jsx
 *
 * Leads -> "Auto Dialer": adds the selected leads to an auto dialer campaign
 * (an existing one, or a new one). The phone service then calls them in turn
 * and connects answered calls to team members who are online in the softphone.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, PhoneForwarded, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { useDialerStore } from '../store/useDialerStore';
import '../calling.css';

const NEW = 'new';

export default function AutoDialerDialog({ open, onClose, selectedLeads = [], onSent }) {
  const campaigns = useDialerStore((s) => s.campaigns);
  const refreshCampaigns = useDialerStore((s) => s.refreshCampaigns);
  const addLeads = useDialerStore((s) => s.addLeads);
  const isSaving = useDialerStore((s) => s.isSaving);
  const [target, setTarget] = useState(NEW);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!open) return;
    setTarget(NEW);
    setName('');
    refreshCampaigns();
  }, [open, refreshCampaigns]);
  if (!open) return null;

  const active = campaigns.filter((c) => c.status === 'active');
  const withPhone = selectedLeads.filter((lead) => lead.phone);

  const submit = async (event) => {
    event.preventDefault();
    const res = await addLeads({
      campaignId: target === NEW ? null : target,
      leadIds: withPhone.map((l) => l.lead_id || l.id),
      name: name.trim() || undefined,
    });
    if (!res.success) { toast.error(res.error); return; }
    const { queued = 0, skipped = 0 } = res.result || {};
    toast.success(`${queued} lead${queued === 1 ? '' : 's'} added to the auto dialer.${skipped ? ` ${skipped} skipped (no valid number or already added).` : ''}`);
    onSent?.(res.result);
    onClose();
  };

  return (
    <div className="call-modal-overlay" role="presentation" onClick={() => !isSaving && onClose()}>
      <form className="call-modal" style={{ maxWidth: 500 }} role="dialog" aria-modal="true" aria-labelledby="auto-dialer-title"
        onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="call-modal-head">
          <h3 id="auto-dialer-title"><PhoneForwarded size={18} style={{ color: 'var(--accent, #ea580c)' }} /> Add to auto dialer</h3>
          <button type="button" className="call-modal-close" onClick={onClose} disabled={isSaving} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="call-modal-body" style={{ display: 'grid', gap: 12 }}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            The phone service will call these leads one after another and connect each answered call to a team member who is online.
          </p>
          <div className="call-notice tone-blue" style={{ fontSize: 13 }}>
            <PhoneForwarded size={16} />
            <span><b>{withPhone.length}</b> of {selectedLeads.length} selected lead{selectedLeads.length === 1 ? '' : 's'} have a phone number.</span>
          </div>
          <label className="call-field">
            <span className="call-field-label">Campaign</span>
            <select className="call-input" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value={NEW}>+ New campaign</option>
              {active.map((c) => <option key={c.campaignId} value={c.campaignId}>{c.name} ({c.stats.total} numbers)</option>)}
            </select>
          </label>
          {target === NEW && (
            <label className="call-field">
              <span className="call-field-label">Campaign name <span style={{ fontWeight: 400, color: 'var(--pa-text-4, #94a3b8)' }}>(optional)</span></span>
              <input className="call-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. October admissions" />
            </label>
          )}
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
            Follow progress in <Link to="/module/auto-dialer" onClick={onClose}>Communication → Auto Dialer</Link>.
          </p>
        </div>
        <div className="call-modal-foot">
          <button type="button" className="call-btn call-btn-light" onClick={onClose} disabled={isSaving}>Cancel</button>
          <button type="submit" className="call-btn call-btn-orange" disabled={isSaving || withPhone.length === 0}>
            {isSaving ? <Loader2 size={15} className="call-spin" /> : <PhoneForwarded size={15} />} Start calling
          </button>
        </div>
      </form>
    </div>
  );
}
