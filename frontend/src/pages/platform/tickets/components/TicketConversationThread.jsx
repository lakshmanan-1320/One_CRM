/**
 * frontend/src/pages/platform/tickets/components/TicketConversationThread.jsx
 *
 * Reusable, persistent conversation thread for Support Tickets.
 * Used by both Platform (Super Admin / Staff) and Tenant (Client Admin).
 *
 * Supports:
 * - Public replies (Client <-> Support Staff)
 * - Internal staff notes (strictly platform-only, with lock icon)
 * - File attachments per message with inline preview & download
 * - "Mark Waiting for Client" toggle for agents in IN_PROGRESS
 * - "Waiting for Client" status prompt banner with reply composer
 */

import React, { useState, useRef } from 'react';
import {
  Send,
  Lock,
  Paperclip,
  X,
  FileText,
  AlertCircle,
  HelpCircle,
  User,
  ShieldCheck,
  Clock,
  Loader2,
  CheckCircle,
} from 'lucide-react';
import TicketAttachments from './TicketAttachments';

export default function TicketConversationThread({
  ticketId,
  ticketStatus,
  messages = [],
  isPlatform = false,
  onSendMessage,
  isSubmitting = false,
}) {
  const [messageText, setMessageText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [markWaitingForClient, setMarkWaitingForClient] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const fileInputRef = useRef(null);

  // File picker handler (max 3 files, 5MB each)
  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (pendingAttachments.length + files.length > 3) {
      alert('You can only attach up to 3 files per message.');
      return;
    }

    const newAttachments = [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        alert(`"${file.name}" exceeds the 5MB size limit.`);
        continue;
      }

      const reader = new FileReader();
      const base64Promise = new Promise((resolve) => {
        reader.onload = () => resolve(reader.result);
      });
      reader.readAsDataURL(file);
      const file_content_base64 = await base64Promise;

      newAttachments.push({
        file_name: file.name,
        file_size: file.size,
        file_type: file.type || 'application/octet-stream',
        file_content_base64,
      });
    }

    setPendingAttachments((prev) => [...prev, ...newAttachments].slice(0, 3));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveAttachment = (idx) => {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!messageText.trim() && pendingAttachments.length === 0) return;

    const payload = isPlatform
      ? {
          message: messageText.trim(),
          is_internal: isInternal,
          mark_waiting_for_client: !isInternal && markWaitingForClient,
          attachments: pendingAttachments,
        }
      : {
          message: messageText.trim(),
          attachments: pendingAttachments,
        };

    try {
      await onSendMessage(payload);
      setMessageText('');
      setPendingAttachments([]);
      setMarkWaitingForClient(false);
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  const isClosed = ticketStatus === 'CLOSED';
  const isWaiting = ticketStatus === 'PENDING_CLIENT';

  return (
    <div style={{ marginTop: '24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
        <h4 style={{ margin: 0, fontSize: '13px', fontWeight: '700', color: '#475569', textTransform: 'uppercase' }}>
          Conversation & Messages ({messages.length})
        </h4>
        {isWaiting && (
          <span
            style={{
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: '700',
              color: '#7c3aed',
              background: '#f5f3ff',
              border: '1px solid #ddd6fe',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Clock size={12} />
            Waiting for Client
          </span>
        )}
      </div>

      {/* Waiting for Client Prompt Banner for Client View */}
      {!isPlatform && isWaiting && (
        <div
          style={{
            background: '#faf5ff',
            border: '1px solid #e9d5ff',
            borderRadius: '10px',
            padding: '14px 16px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <HelpCircle size={20} color="#9333ea" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <div style={{ fontSize: '13px', fontWeight: '700', color: '#7e22ce' }}>
              Support is waiting for information from you
            </div>
            <div style={{ fontSize: '12px', color: '#6b21a8', marginTop: '2px', lineHeight: 1.5 }}>
              Our support team has requested additional details or verification. Please write a reply below or attach requested files. Submitting your reply will automatically resume your ticket to <strong>In Progress</strong>.
            </div>
          </div>
        </div>
      )}

      {/* Messages Stream */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          maxHeight: '400px',
          overflowY: 'auto',
          padding: '4px',
          marginBottom: '16px',
        }}
      >
        {messages.length === 0 ? (
          <div
            style={{
              padding: '30px 16px',
              textAlign: 'center',
              background: '#f8fafc',
              borderRadius: '10px',
              border: '1px dashed #cbd5e1',
              color: '#64748b',
              fontSize: '13px',
            }}
          >
            No messages yet. Start the conversation using the box below.
          </div>
        ) : (
          messages.map((msg) => {
            const isStaff = msg.sender_type === 'platform_user';
            const isInternalNote = Boolean(msg.is_internal);

            // If internal note and viewer is client, hide it completely
            if (!isPlatform && isInternalNote) return null;

            return (
              <div
                key={msg.message_id}
                style={{
                  background: isInternalNote
                    ? '#fffbeb'
                    : isStaff
                    ? '#eff6ff'
                    : '#ffffff',
                  border: `1px solid ${
                    isInternalNote
                      ? '#fde68a'
                      : isStaff
                      ? '#bfdbfe'
                      : '#e2e8f0'
                  }`,
                  borderRadius: '12px',
                  padding: '12px 16px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                }}
              >
                {/* Message Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                    flexWrap: 'wrap',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '50%',
                        background: isInternalNote
                          ? '#fef3c7'
                          : isStaff
                          ? '#dbeafe'
                          : '#f1f5f9',
                        color: isInternalNote
                          ? '#d97706'
                          : isStaff
                          ? '#1d4ed8'
                          : '#475569',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '12px',
                        fontWeight: '700',
                      }}
                    >
                      {isInternalNote ? (
                        <Lock size={13} />
                      ) : isStaff ? (
                        <ShieldCheck size={14} />
                      ) : (
                        <User size={14} />
                      )}
                    </div>
                    <div>
                      <span style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a' }}>
                        {msg.sender_name}
                      </span>
                      {isInternalNote ? (
                        <span
                          style={{
                            marginLeft: '6px',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10px',
                            fontWeight: '700',
                            background: '#fef3c7',
                            color: '#92400e',
                            border: '1px solid #fde68a',
                          }}
                        >
                          INTERNAL NOTE
                        </span>
                      ) : (
                        <span
                          style={{
                            marginLeft: '6px',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10px',
                            fontWeight: '600',
                            background: isStaff ? '#dbeafe' : '#f1f5f9',
                            color: isStaff ? '#1e40af' : '#475569',
                          }}
                        >
                          {isStaff ? 'Support' : 'Client'}
                        </span>
                      )}
                    </div>
                  </div>

                  <span style={{ fontSize: '11px', color: '#64748b' }}>
                    {msg.created_at ? new Date(msg.created_at).toLocaleString() : ''}
                  </span>
                </div>

                {/* Message Content */}
                <div
                  style={{
                    fontSize: '13px',
                    color: '#1e293b',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {msg.message}
                </div>

                {/* Message Attachments */}
                {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                  <div style={{ marginTop: '10px' }}>
                    <TicketAttachments
                      attachments={msg.attachments}
                      isTenant={!isPlatform}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Message Composer */}
      {isClosed ? (
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 16px',
            textAlign: 'center',
            fontSize: '13px',
            color: '#64748b',
          }}
        >
          This ticket is closed. Reopen the ticket to continue the conversation.
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '12px',
            padding: '14px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
          }}
        >
          {/* Platform Tab Toggles: Reply to Client vs Internal Note */}
          {isPlatform && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '10px',
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: '8px',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  id="tab-composer-reply"
                  onClick={() => setIsInternal(false)}
                  style={{
                    padding: '4px 12px',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    background: !isInternal ? '#2563eb' : '#f1f5f9',
                    color: !isInternal ? '#ffffff' : '#64748b',
                    transition: 'all 0.15s ease',
                  }}
                >
                  Reply to Client
                </button>
                <button
                  type="button"
                  id="tab-composer-internal"
                  onClick={() => {
                    setIsInternal(true);
                    setMarkWaitingForClient(false);
                  }}
                  style={{
                    padding: '4px 12px',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    background: isInternal ? '#d97706' : '#f1f5f9',
                    color: isInternal ? '#ffffff' : '#64748b',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Lock size={12} />
                  Internal Note
                </button>
              </div>

              {!isInternal && ticketStatus === 'IN_PROGRESS' && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12px',
                    fontWeight: '600',
                    color: '#7c3aed',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    id="checkbox-mark-waiting"
                    checked={markWaitingForClient}
                    onChange={(e) => setMarkWaitingForClient(e.target.checked)}
                    style={{ accentColor: '#7c3aed', cursor: 'pointer' }}
                  />
                  Mark Waiting for Client
                </label>
              )}
            </div>
          )}

          {/* Textarea */}
          <textarea
            id="input-ticket-message"
            rows={3}
            placeholder={
              isPlatform
                ? isInternal
                  ? 'Write an internal staff note (never visible to customer)...'
                  : markWaitingForClient
                  ? 'Explain what information or action is needed from the client...'
                  : 'Write a public reply to the customer...'
                : 'Write your reply or provide requested information...'
            }
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            disabled={isSubmitting}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              border: 'none',
              outline: 'none',
              resize: 'vertical',
              fontSize: '13px',
              lineHeight: 1.5,
              color: '#0f172a',
              minHeight: '70px',
              fontFamily: 'inherit',
            }}
          />

          {/* Pending Attachments List */}
          {pendingAttachments.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
              {pendingAttachments.map((att, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 10px',
                    background: '#f1f5f9',
                    borderRadius: '6px',
                    fontSize: '11px',
                    color: '#334155',
                    border: '1px solid #cbd5e1',
                  }}
                >
                  <FileText size={12} color="#64748b" />
                  <span style={{ maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {att.file_name}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(idx)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      padding: 0,
                      color: '#ef4444',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Action Row: Attach Button & Send Button */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: '8px',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                id="file-ticket-composer"
                onChange={handleFileChange}
                style={{ display: 'none' }}
                accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.doc,.docx"
              />
              <button
                type="button"
                id="btn-composer-attach"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSubmitting || pendingAttachments.length >= 3}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: pendingAttachments.length >= 3 ? 'not-allowed' : 'pointer',
                  opacity: pendingAttachments.length >= 3 ? 0.6 : 1,
                }}
              >
                <Paperclip size={13} />
                <span>Attach Files {pendingAttachments.length > 0 ? `(${pendingAttachments.length}/3)` : ''}</span>
              </button>
            </div>

            <button
              type="submit"
              id="btn-composer-send"
              disabled={isSubmitting || (!messageText.trim() && pendingAttachments.length === 0)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 16px',
                borderRadius: '6px',
                border: 'none',
                background: isInternal
                  ? '#d97706'
                  : markWaitingForClient
                  ? '#7c3aed'
                  : '#2563eb',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: '700',
                cursor: isSubmitting || (!messageText.trim() && pendingAttachments.length === 0) ? 'not-allowed' : 'pointer',
                opacity: isSubmitting || (!messageText.trim() && pendingAttachments.length === 0) ? 0.6 : 1,
                transition: 'all 0.15s ease',
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={13} className="spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send size={13} />
                  <span>
                    {isPlatform
                      ? isInternal
                        ? 'Add Internal Note'
                        : markWaitingForClient
                        ? 'Send & Wait for Client'
                        : 'Send Reply'
                      : 'Send Reply'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
