/**
 * frontend/src/features/chat/components/FloatingChatWidget.jsx
 *
 * Global floating chat widget docked in the bottom-right corner.
 * Supports minimize, restore, and close without losing state or conversation thread.
 * Incoming messages update badge without abruptly popping the window open.
 */

import React, { useState, useEffect } from 'react';
import { MessageSquare, Minus, X, Maximize2, Minimize2, ShieldAlert } from 'lucide-react';
import useSupportChatStore from '../store/useSupportChatStore';
import ChatBubbleStream from './ChatBubbleStream';
import ChatInputComposer from './ChatInputComposer';

export default function FloatingChatWidget({ isTenant = true, onExpandFull = null }) {
  const [isMaximized, setIsMaximized] = useState(false);

  const {
    widgetState,
    activeTicketId,
    activeTicket,
    messages,
    unreadCounts,
    typingStatus,
    isSending,
    error,
    isTenantContext,
    initChatSocket,
    minimizeWidget,
    restoreWidget,
    closeWidget,
    sendMessage,
    sendTypingStatus,
    clearError,
  } = useSupportChatStore();

  const effectiveIsTenant =
    typeof isTenant === 'boolean'
      ? isTenant
      : typeof isTenantContext === 'boolean'
        ? isTenantContext
        : true;

  useEffect(() => {
    initChatSocket(effectiveIsTenant);
  }, [initChatSocket, effectiveIsTenant]);

  // Closed widget renders nothing; unread replies turn the ticket row's Chat button red.
  if (widgetState === 'closed') {
    return null;
  }


  const unreadCount = activeTicketId ? unreadCounts[activeTicketId] || 0 : 0;
  const currentTyping = activeTicketId ? typingStatus[activeTicketId] : null;

  // ── Minimized State: Floating Pill/Launcher in Bottom-Right Corner ───────────
  if (widgetState === 'minimized') {
    return (
      <div
        id="floating-chat-minimized-pill"
        onClick={restoreWidget}
        style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 1050,
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '11px 18px',
          background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
          color: '#ffffff',
          borderRadius: '30px',
          boxShadow: '0 8px 24px rgba(234, 88, 12, 0.38)',
          cursor: 'pointer',
          fontWeight: '700',
          fontSize: '13.5px',
          border: '2px solid var(--pa-line-1, #ffffff)',
          transition: 'transform 0.2s ease, box-shadow 0.2s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'translateY(-2px)';
          e.currentTarget.style.boxShadow = '0 12px 28px rgba(234, 88, 12, 0.48)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'translateY(0)';
          e.currentTarget.style.boxShadow = '0 8px 24px rgba(234, 88, 12, 0.38)';
        }}
      >
        <MessageSquare size={18} />
        <span>Support Chat</span>
        {activeTicket?.ticket_number && (
          <span
            style={{
              fontSize: '11px',
              backgroundColor: 'rgba(0, 0, 0, 0.25)',
              padding: '2px 8px',
              borderRadius: '10px',
              fontWeight: '700',
            }}
          >
            {activeTicket.ticket_number}
          </span>
        )}
        {unreadCount > 0 && (
          <span
            id="floating-chat-unread-badge"
            style={{
              backgroundColor: 'var(--pa-ink-solid, #0f172a)',
              color: '#ffffff',
              fontSize: '11px',
              fontWeight: '800',
              padding: '2px 7px',
              borderRadius: '12px',
              minWidth: '18px',
              textAlign: 'center',
              border: '1.5px solid var(--pa-line-1, #ffffff)',
            }}
          >
            {unreadCount}
          </span>
        )}
      </div>
    );
  }

  // ── Expanded State: Floating Card Docked Bottom-Right ───────────────────────
  // Header shows WHO YOU ARE TALKING TO: the client sees support, staff see the client.
  const agentName = effectiveIsTenant
    ? activeTicket?.assigned_to_name || 'Support Team'
    : activeTicket?.requester_name || activeTicket?.client_name || 'Client';
  const departmentName = effectiveIsTenant
    ? `Support · ${activeTicket?.department_name || 'Support Team'}`
    : activeTicket?.client_name || activeTicket?.tenant_name || 'Client';

  return (
    <div
      id="floating-chat-expanded-widget"
      style={{
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: 1050,
        width: isMaximized ? '580px' : '390px',
        height: isMaximized ? '680px' : '540px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: 'calc(100vh - 48px)',
        backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
        borderRadius: '16px',
        boxShadow: '0 16px 44px rgba(15,23,42,0.22), 0 0 0 1px rgba(15,23,42,0.06)',
        border: '1px solid var(--pa-line-2, #e2e8f0)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxSizing: 'border-box',
        transition: 'width 0.2s ease, height 0.2s ease',
        animation: 'slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      {/* Widget Header - Brand Black with Orange Accent */}
      <div
        id="floating-chat-header"
        style={{
          padding: '12px 16px',
          backgroundColor: 'var(--pa-ink-solid, #0f172a)',
          borderTop: '3px solid var(--pa-accent, #ea580c)',
          borderBottom: '1px solid var(--pa-line-3, #1e293b)',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          {/* Avatar circle */}
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: '800',
              fontSize: '14px',
              flexShrink: 0,
              boxShadow: '0 2px 6px rgba(234, 88, 12, 0.35)',
            }}
          >
            {agentName.charAt(0).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: '800',
                color: '#ffffff',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {agentName}
            </div>
            <div
              style={{
                fontSize: '11px',
                color: 'var(--pa-text-4, #cbd5e1)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <span>{departmentName}</span>
              {activeTicket?.status && (
                <span
                  style={{
                    backgroundColor: 'rgba(234, 88, 12, 0.2)',
                    color: 'var(--pa-accent-fg, #fb923c)',
                    border: '1px solid rgba(234, 88, 12, 0.4)',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    fontSize: '9.5px',
                    fontWeight: '700',
                    textTransform: 'uppercase',
                  }}
                >
                  {activeTicket.status.replace('_', ' ')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls: Maximize/Restore, Minimize, Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            id="btn-chat-toggle-size"
            title={isMaximized ? 'Restore standard size' : 'Expand window'}
            onClick={() => setIsMaximized((prev) => !prev)}
            style={{
              padding: '6px',
              color: 'var(--pa-text-4, #cbd5e1)',
              cursor: 'pointer',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.12)';
              e.currentTarget.style.color = '#fb923c';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#cbd5e1';
            }}
          >
            {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>

          <button
            type="button"
            id="btn-chat-minimize-widget"
            title="Minimize"
            onClick={minimizeWidget}
            style={{
              padding: '6px',
              color: 'var(--pa-text-4, #cbd5e1)',
              cursor: 'pointer',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.12)';
              e.currentTarget.style.color = '#fb923c';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#cbd5e1';
            }}
          >
            <Minus size={16} />
          </button>

          <button
            type="button"
            id="btn-chat-close-widget"
            title="Close"
            onClick={closeWidget}
            style={{
              padding: '6px',
              color: 'var(--pa-text-4, #cbd5e1)',
              cursor: 'pointer',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.12)';
              e.currentTarget.style.color = '#ef4444';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#cbd5e1';
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          style={{
            padding: '8px 12px',
            backgroundColor: 'var(--pa-bad-bg, #fef2f2)',
            borderBottom: '1px solid var(--pa-bad-line, #fecaca)',
            color: 'var(--pa-bad, #dc2626)',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldAlert size={14} />
            <span>{error}</span>
          </div>
          <button type="button" onClick={clearError} style={{ color: 'var(--pa-bad, #dc2626)' }}>
            <X size={12} />
          </button>
        </div>
      )}

      {/* Message Stream */}
      <ChatBubbleStream
        messages={messages}
        isTenant={effectiveIsTenant}
        typingStatus={currentTyping}
        activeTicket={activeTicket}
      />

      {/* Composer Footer */}
      <ChatInputComposer
        ticketStatus={activeTicket?.status || 'OPEN'}
        isSending={isSending}
        onSendMessage={(payload) => sendMessage(activeTicketId, payload, effectiveIsTenant)}
        onTyping={(isTyping) => sendTypingStatus(activeTicketId, isTyping)}
      />
    </div>
  );
}
