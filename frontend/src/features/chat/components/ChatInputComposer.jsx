/**
 * frontend/src/features/chat/components/ChatInputComposer.jsx
 *
 * Real-time message composer supporting attachments (drag & drop / picker),
 * typing indicators, Shift+Enter multi-line, and instant send.
 */

import React, { useState, useRef, useEffect } from 'react';
import { Paperclip, Send, X, FileText, Loader2 } from 'lucide-react';

export default function ChatInputComposer({
  onSendMessage,
  onTyping,
  disabled = false,
  ticketStatus = 'OPEN',
  isSending = false,
}) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const fileInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const isClosed = ticketStatus === 'CLOSED';

  // Handle typing debounce
  const handleTextChange = (e) => {
    const val = e.target.value;
    setText(val);

    if (onTyping) {
      onTyping(true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        onTyping(false);
      }, 2000);
    }
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    files.forEach((file) => {
      // 10MB limit per file
      if (file.size > 10 * 1024 * 1024) {
        alert(`File "${file.name}" exceeds the 10MB limit.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        setAttachments((prev) => [
          ...prev,
          {
            file_name: file.name,
            file_size: file.size,
            file_type: file.type || 'application/octet-stream',
            file_content_base64: reader.result,
          },
        ]);
      };
      reader.readAsDataURL(file);
    });

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (index) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (disabled || isClosed || isSending) return;
    if (!text.trim() && attachments.length === 0) return;

    if (onTyping) onTyping(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    onSendMessage({
      message: text.trim(),
      attachments,
    });

    setText('');
    setAttachments([]);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  if (isClosed) {
    return (
      <div
        id="chat-composer-closed-notice"
        style={{
          padding: '12px 16px',
          backgroundColor: 'var(--pa-fill-2, #f1f5f9)',
          borderTop: '1px solid var(--pa-line-2, #e2e8f0)',
          textAlign: 'center',
          fontSize: '12.5px',
          color: 'var(--pa-text-3, #64748b)',
          fontStyle: 'italic',
        }}
      >
        This ticket is closed. Reopen the ticket to continue messaging.
      </div>
    );
  }

  return (
    <div
      id="chat-composer-container"
      style={{
        padding: '12px 16px',
        backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
        borderTop: '1px solid var(--pa-line-2, #e2e8f0)',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        flexShrink: 0,
        boxSizing: 'border-box',
        position: 'relative',
        zIndex: 10,
      }}
    >
      {/* Selected Attachments Preview */}
      {attachments.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
          }}
        >
          {attachments.map((att, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 8px',
                borderRadius: '6px',
                backgroundColor: 'var(--pa-accent-tint, #fff7ed)',
                border: '1px solid var(--pa-accent-line, #fed7aa)',
                fontSize: '11.5px',
                color: 'var(--pa-accent-fg, #ea580c)',
                fontWeight: '600',
              }}
            >
              <FileText size={13} color="#ea580c" />
              <span
                style={{
                  maxWidth: '140px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {att.file_name}
              </span>
              <button
                type="button"
                onClick={() => removeAttachment(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '2px',
                  color: 'var(--pa-accent-fg, #9a3412)',
                  cursor: 'pointer',
                }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Input Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: '8px',
          width: '100%',
        }}
      >
        {/* Hidden File Picker */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleFileSelect}
          style={{ display: 'none' }}
          disabled={disabled || isSending}
        />

        {/* Attachment Trigger Button */}
        <button
          type="button"
          id="btn-chat-attach-file"
          title="Attach files (images, pdfs, docs)"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isSending}
          style={{
            padding: '8px',
            borderRadius: '8px',
            color: 'var(--pa-text-3, #64748b)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'background-color 0.15s ease, color 0.15s ease',
            flexShrink: 0,
            height: '38px',
            width: '38px',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = '#fff7ed';
            e.currentTarget.style.color = '#ea580c';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = '#64748b';
          }}
        >
          <Paperclip size={18} />
        </button>

        {/* Auto-growing Text Area */}
        <textarea
          id="chat-message-textarea"
          value={text}
          onChange={handleTextChange}
          onKeyDown={handleKeyDown}
          placeholder="Type your message..."
          disabled={disabled || isSending}
          rows={1}
          style={{
            flex: '1 1 0%',
            minWidth: 0,
            minHeight: '38px',
            maxHeight: '100px',
            resize: 'none',
            padding: '9px 12px',
            borderRadius: '10px',
            border: '1.5px solid var(--pa-line-3, #cbd5e1)',
            backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
            fontSize: '13.5px',
            lineHeight: '1.4',
            color: 'var(--pa-text-1, #0f172a)',
            outline: 'none',
            fontFamily: 'inherit',
            overflowY: text.includes('\n') || text.length > 80 ? 'auto' : 'hidden',
            overflowX: 'hidden',
            scrollbarWidth: 'thin',
            boxSizing: 'border-box',
            transition: 'border-color 0.15s ease',
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#ea580c';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#cbd5e1';
          }}
        />

        {/* Send Action Button */}
        <button
          type="button"
          id="btn-chat-send-message"
          onClick={handleSubmit}
          disabled={disabled || isSending || (!text.trim() && attachments.length === 0)}
          style={{
            width: '38px',
            height: '38px',
            borderRadius: '10px',
            background:
              disabled || isSending || (!text.trim() && attachments.length === 0)
                ? '#f1f5f9'
                : 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
            color:
              disabled || isSending || (!text.trim() && attachments.length === 0)
                ? '#94a3b8'
                : '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor:
              disabled || isSending || (!text.trim() && attachments.length === 0)
                ? 'not-allowed'
                : 'pointer',
            transition: 'all 0.15s ease',
            flexShrink: 0,
            border: 'none',
            boxShadow:
              !disabled && !isSending && (text.trim() || attachments.length > 0)
                ? '0 2px 8px rgba(234, 88, 12, 0.35)'
                : 'none',
          }}
          onMouseEnter={(e) => {
            if (!disabled && !isSending && (text.trim() || attachments.length > 0)) {
              e.currentTarget.style.filter = 'brightness(0.92)';
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.filter = 'none';
          }}
        >
          {isSending ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Send size={16} style={{ marginLeft: '2px' }} />
          )}
        </button>
      </div>
    </div>
  );
}
