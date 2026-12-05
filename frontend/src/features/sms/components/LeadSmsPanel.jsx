/**
 * frontend/src/features/sms/components/LeadSmsPanel.jsx
 *
 * "SMS" tab on the lead page: messages sent to this lead and a Send button.
 * Delivery updates arrive live over Socket.IO.
 */

import React, { useEffect, useState } from 'react';
import { MessageSquareText, Send, AlertCircle } from 'lucide-react';
import { useSmsStore } from '../store/useSmsStore';
import { subscribeSmsStatus } from '../../../realtime/socketClient';
import SendSmsDialog from './SendSmsDialog';
import { MessageStatusPill, formatDateTime } from './SmsStatus';
import '../sms.css';

export default function LeadSmsPanel({ leadId, lead }) {
  const { status, messages, isLoadingMessages, fetchMessages, applyStatusUpdate } = useSmsStore();
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => { fetchMessages({ leadId, limit: 100 }); }, [leadId, fetchMessages]);
  useEffect(() => subscribeSmsStatus(applyStatusUpdate), [applyStatusUpdate]);

  return (
    <section className="lead-detail-panel lead-detail-tab-panel" role="tabpanel">
      <div className="lead-detail-panel-heading">
        <div><span className="lead-detail-eyebrow">MESSAGES</span><h2>SMS</h2></div>
        {status?.access?.send && (
          <button type="button" className="sms-btn sms-btn-primary" disabled={!status.canSend} onClick={() => setDialogOpen(true)}>
            <Send size={14} /> Send SMS
          </button>
        )}
      </div>

      {!status?.canSend && status?.message && (
        <div className="sms-notice tone-amber" style={{ marginBottom: 14 }}><AlertCircle size={16} /><span>{status.message}</span></div>
      )}

      {isLoadingMessages ? (
        <div className="sms-empty">Loading messages…</div>
      ) : messages.length === 0 ? (
        <div className="sms-empty"><MessageSquareText size={28} /><strong>No messages yet</strong><span>Messages you send to this lead will appear here.</span></div>
      ) : (
        <div className="sms-thread">
          {messages.map((message) => (
            <div className="sms-bubble" key={message.message_id}>
              <div className="sms-preview">{message.body}</div>
              <footer>
                <span>{message.sent_by_name ? `${message.sent_by_name} · ` : ''}{formatDateTime(message.sent_at)}</span>
                <MessageStatusPill status={message.status} />
              </footer>
              {message.error_message && ['failed', 'rejected'].includes(message.status) && (
                <footer><span style={{ color: 'var(--pa-bad, #b42318)' }}>{message.error_message}</span></footer>
              )}
            </div>
          ))}
        </div>
      )}

      <SendSmsDialog open={dialogOpen} onClose={() => setDialogOpen(false)} leadId={leadId} lead={lead} />
    </section>
  );
}
