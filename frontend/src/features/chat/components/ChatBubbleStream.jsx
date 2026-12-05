/**
 * frontend/src/features/chat/components/ChatBubbleStream.jsx
 *
 * Real-time conversation stream renderer with dual bubble styling,
 * delivery/read receipts, attachment cards, and auto-scrolling.
 */

import React, { useEffect, useRef } from 'react';
import { Download, FileText, Check, CheckCheck, Loader2 } from 'lucide-react';
import ticketService from '../../tickets/services/ticketService';

function formatMessageTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function ChatBubbleStream({
  messages = [],
  isTenant = true,
  typingStatus = null,
  activeTicket = null,
}) {
  const scrollRef = useRef(null);

  // Auto-scroll to bottom on messages update
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, typingStatus]);

  const handleDownload = (e, attachment) => {
    e.stopPropagation();
    if (!attachment.attachment_id) return;
    ticketService.downloadAttachment(attachment.attachment_id, attachment.file_name, isTenant);
  };

  return (
    <div
      ref={scrollRef}
      id="chat-bubble-stream-container"
      style={{
        flex: '1 1 0%',
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '16px 16px 20px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        backgroundColor: 'var(--pa-fill-1, #f8fafc)',
        boxSizing: 'border-box',
        scrollbarWidth: 'thin',
        scrollbarColor: '#cbd5e1 transparent',
      }}
    >
      {/* Ticket Context Pill */}
      {activeTicket && (
        <div
          style={{
            alignSelf: 'center',
            padding: '6px 14px',
            backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
            border: '1px solid var(--pa-line-2, #e2e8f0)',
            borderRadius: '16px',
            fontSize: '12px',
            color: 'var(--pa-text-3, #64748b)',
            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            marginBottom: '8px',
            textAlign: 'center',
          }}
        >
          <span style={{ fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>{activeTicket.ticket_number}</span>
          {' · '}
          <span>{activeTicket.subject}</span>
        </div>
      )}

      {messages.length === 0 ? (
        <div
          style={{
            margin: 'auto',
            textAlign: 'center',
            color: 'var(--pa-text-4, #94a3b8)',
            fontSize: '13px',
            padding: '32px 16px',
          }}
        >
          No messages yet. Start the conversation below.
        </div>
      ) : (
        messages.map((msg) => {
          const isMe = isTenant
            ? msg.sender_type === 'client_user'
            : msg.sender_type === 'platform_user';

          const isSystem = msg.sender_type === 'system';

          if (isSystem) {
            return (
              <div
                key={msg.message_id || msg.created_at}
                style={{
                  alignSelf: 'center',
                  padding: '4px 12px',
                  backgroundColor: 'var(--pa-fill-2, #f1f5f9)',
                  borderRadius: '12px',
                  fontSize: '11.5px',
                  color: 'var(--pa-text-3, #64748b)',
                  fontStyle: 'italic',
                }}
              >
                {msg.message}
              </div>
            );
          }

          const hasReadReceipt = Boolean(msg.read_at);
          const isOptimistic = msg.status === 'sending';

          return (
            <div
              key={msg.message_id || msg.created_at}
              id={`chat-bubble-${msg.message_id}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isMe ? 'flex-end' : 'flex-start',
                maxWidth: '82%',
                alignSelf: isMe ? 'flex-end' : 'flex-start',
              }}
            >
              {/* Sender Name & Department Header (for counterpart) */}
              {!isMe && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginBottom: '4px',
                    paddingLeft: '4px',
                  }}
                >
                  <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
                    {msg.sender_name || 'Support Specialist'}
                  </span>
                  {msg.sender_type === 'platform_user' && (
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: '700',
                        color: 'var(--pa-accent-fg, #ea580c)',
                        backgroundColor: 'var(--pa-accent-tint, #fff7ed)',
                        border: '1px solid var(--pa-accent-line, #fed7aa)',
                        padding: '1px 6px',
                        borderRadius: '4px',
                      }}
                    >
                      Support
                    </span>
                  )}
                </div>
              )}

              {/* Speech Bubble */}
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: isMe ? '16px 16px 2px 16px' : '16px 16px 16px 2px',
                  background: isMe ? 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)' : '#ffffff',
                  color: isMe ? '#ffffff' : 'var(--pa-text-1, #0f172a)',
                  border: isMe ? 'none' : '1px solid var(--pa-line-2, #e2e8f0)',
                  boxShadow: isMe
                    ? '0 2px 8px rgba(234, 88, 12, 0.22)'
                    : '0 1px 3px rgba(0,0,0,0.04)',
                  fontSize: '13.5px',
                  lineHeight: '1.45',
                  wordBreak: 'break-word',
                  whiteSpace: 'pre-wrap',
                  maxWidth: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                }}
              >
                {msg.message}

                {/* Attachments Chips */}
                {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                  <div
                    style={{
                      marginTop: msg.message ? '8px' : 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: isMe ? 'flex-end' : 'flex-start',
                      gap: '6px',
                    }}
                  >
                    {msg.attachments.map((att) => (
                      <div
                        key={att.attachment_id || att.file_name}
                        onClick={(e) => handleDownload(e, att)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          width: '240px',
                          maxWidth: '100%',
                          boxSizing: 'border-box',
                          backgroundColor: isMe ? 'rgba(255,255,255,0.18)' : '#fff7ed',
                          border: isMe ? '1px solid rgba(255,255,255,0.3)' : '1px solid #fed7aa',
                          cursor: 'pointer',
                          transition: 'background-color 0.15s ease',
                        }}
                      >
                        <FileText size={15} color={isMe ? '#ffffff' : '#ea580c'} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: '12px',
                              fontWeight: '600',
                              color: isMe ? '#ffffff' : 'var(--pa-text-1, #0f172a)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {att.file_name}
                          </div>
                          {att.file_size && (
                            <div
                              style={{
                                fontSize: '10px',
                                color: isMe ? 'rgba(255,255,255,0.85)' : '#9a3412',
                              }}
                            >
                              {formatFileSize(att.file_size)}
                            </div>
                          )}
                        </div>
                        <Download size={14} color={isMe ? '#ffffff' : '#ea580c'} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Bubble Footer: Timestamp & Read Status */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  marginTop: '3px',
                  paddingRight: isMe ? '2px' : '0',
                  paddingLeft: !isMe ? '2px' : '0',
                }}
              >
                <span style={{ fontSize: '10.5px', color: 'var(--pa-text-4, #94a3b8)' }}>
                  {formatMessageTime(msg.created_at)}
                </span>
                {isMe && (
                  <span style={{ display: 'flex', alignItems: 'center' }}>
                    {isOptimistic ? (
                      <Loader2 size={11} className="animate-spin text-slate-400" />
                    ) : hasReadReceipt ? (
                      <CheckCheck size={13} color="#ea580c" title="Read" />
                    ) : (
                      <Check size={13} color="#94a3b8" title="Delivered" />
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })
      )}

      {/* Typing Indicator */}
      {typingStatus?.isTyping && (
        <div
          style={{
            alignSelf: 'flex-start',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 12px',
            backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
            border: '1px solid var(--pa-line-2, #e2e8f0)',
            borderRadius: '14px',
            fontSize: '12px',
            color: 'var(--pa-text-3, #64748b)',
          }}
        >
          <div style={{ display: 'flex', gap: '3px' }}>
            <span
              style={{
                width: '5px',
                height: '5px',
                backgroundColor: 'var(--pa-accent, #ea580c)',
                borderRadius: '50%',
                animation: 'bounce 1s infinite',
              }}
            />
            <span
              style={{
                width: '5px',
                height: '5px',
                backgroundColor: 'var(--pa-accent, #ea580c)',
                borderRadius: '50%',
                animation: 'bounce 1s infinite 0.2s',
              }}
            />
            <span
              style={{
                width: '5px',
                height: '5px',
                backgroundColor: 'var(--pa-accent, #ea580c)',
                borderRadius: '50%',
                animation: 'bounce 1s infinite 0.4s',
              }}
            />
          </div>
          <span>{typingStatus.senderName || 'Agent'} is typing...</span>
        </div>
      )}
    </div>
  );
}
