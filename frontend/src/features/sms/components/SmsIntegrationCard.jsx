/**
 * frontend/src/features/sms/components/SmsIntegrationCard.jsx
 *
 * SMS card on Settings -> Integrations (Client Admin). The Super Admin sets the
 * account up; here the company turns SMS on/off and sends a test message.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText, CheckCircle2, Loader2, Send, FileText } from 'lucide-react';
import { toast } from 'react-toastify';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { useSmsStore } from '../store/useSmsStore';
import SendSmsDialog from './SendSmsDialog';
import '../sms.css';

export default function SmsIntegrationCard() {
  const { status, fetchStatus, setActive, isUpdatingStatus } = useSmsStore();
  const [testOpen, setTestOpen] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  useEffect(() => { fetchStatus({ force: true }); }, [fetchStatus]);

  if (!status || !status.enabled) return null;

  const isOn = status.status === 'active';
  const toggle = async (active) => {
    const result = await setActive(active);
    setConfirmOff(false);
    if (result.success) toast.success(active ? 'SMS is now on for your company.' : 'SMS has been turned off.');
    else toast.error(result.error);
  };

  return (
    <article className="card" style={{ padding: 20, display: 'grid', gap: 13, alignContent: 'start' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <MessageSquareText size={22} />
        <h2 style={{ margin: 0, fontSize: 18 }}>SMS</h2>
      </div>

      <div style={{ color: isOn ? 'var(--pa-ok, #087443)' : 'var(--pa-text-3, #64748b)', fontSize: 13 }}>
        {isOn
          ? <><CheckCircle2 size={15} style={{ verticalAlign: '-3px', marginRight: 5 }} />On{status.senderId ? ` · Sender ${status.senderId}` : ''}</>
          : status.canActivate
            ? `Ready${status.senderId ? ` · Sender ${status.senderId}` : ''}`
            : status.status === 'suspended' ? 'Paused' : 'Waiting for setup'}
      </div>

      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {isOn
          ? 'Your team can send text messages to leads from the lead page.'
          : status.canActivate
            ? 'Your SMS account is ready. Turn it on to let your team send text messages.'
            : status.message}
      </p>

      {(isOn || status.canActivate) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!isOn && (
            <button type="button" className="primary" disabled={isUpdatingStatus} onClick={() => toggle(true)}>
              {isUpdatingStatus ? <Loader2 size={14} className="sms-spin" /> : null} Turn on SMS
            </button>
          )}
          <button type="button" className="ghost" onClick={() => setTestOpen(true)} disabled={!status.templateCount}>
            <Send size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />Send test message
          </button>
          <Link to="/module/sms?tab=templates" className="ghost" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
            <FileText size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />Manage Templates
          </Link>
          {isOn && <button type="button" className="ghost" disabled={isUpdatingStatus} onClick={() => setConfirmOff(true)}>Turn off</button>}
        </div>
      )}

      <SendSmsDialog open={testOpen} onClose={() => setTestOpen(false)} test />
      <ConfirmDialog
        open={confirmOff}
        title="Turn off SMS?"
        confirmLabel="Turn off"
        loading={isUpdatingStatus}
        onConfirm={() => toggle(false)}
        onCancel={() => setConfirmOff(false)}
      >
        Your team will not be able to send text messages until SMS is turned on again. Past messages stay available.
      </ConfirmDialog>
    </article>
  );
}
