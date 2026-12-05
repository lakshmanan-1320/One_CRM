/**
 * frontend/src/features/chat/components/SupportChatView.jsx
 *
 * Full-page two-column Interactive Support Chat interface.
 * Matches Screenshot 1 with a left ticket conversations sidebar and right live stream.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Search, MessageSquare, Clock, Filter, Inbox } from 'lucide-react';
import useSupportChatStore from '../store/useSupportChatStore';
import ChatBubbleStream from './ChatBubbleStream';
import ChatInputComposer from './ChatInputComposer';

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  const now = new Date();
  const diffMinutes = Math.floor((now - d) / 60000);

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function SupportChatView({
  tickets = [],
  isTenant = true,
  selectedTicketId = null,
  onSelectTicket = null,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'CLOSED'

  const {
    activeTicketId,
    activeTicket,
    messages,
    unreadCounts,
    typingStatus,
    isSending,
    openChat,
    sendMessage,
    sendTypingStatus,
    initChatSocket,
  } = useSupportChatStore();

  useEffect(() => {
    initChatSocket(isTenant);
  }, [initChatSocket, isTenant]);

  // Sync external selectedTicketId if passed
  useEffect(() => {
    const targetId = selectedTicketId || (tickets.length > 0 ? tickets[0].ticket_id : null);
    if (targetId && targetId !== activeTicketId) {
      openChat(targetId, isTenant);
    }
  }, [selectedTicketId, tickets]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      // Tab filter
      if (filterTab === 'ACTIVE' && ['RESOLVED', 'CLOSED'].includes(t.status)) return false;
      if (filterTab === 'CLOSED' && !['RESOLVED', 'CLOSED'].includes(t.status)) return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const num = (t.ticket_number || '').toLowerCase();
        const subj = (t.subject || '').toLowerCase();
        const client = (t.client_name || t.requester_name || '').toLowerCase();
        return num.includes(q) || subj.includes(q) || client.includes(q);
      }
      return true;
    });
  }, [tickets, filterTab, searchQuery]);

  const handleTicketClick = (ticketId) => {
    if (ticketId !== activeTicketId) {
      openChat(ticketId, isTenant);
      if (onSelectTicket) onSelectTicket(ticketId);
    }
  };

  const currentTyping = activeTicketId ? typingStatus[activeTicketId] : null;

  return (
    <div
      id="support-chat-two-column-view"
      style={{
        display: 'flex',
        height: 'calc(100vh - 180px)',
        minHeight: '600px',
        backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
        borderRadius: '12px',
        border: '1px solid var(--pa-line-2, #e2e8f0)',
        overflow: 'hidden',
        boxShadow: '0 4px 12px rgba(15,23,42,0.03)',
      }}
    >
      {/* ── Left Sidebar: Ticket Conversations List ──────────────────────────── */}
      <div
        id="support-chat-sidebar"
        style={{
          width: '340px',
          borderRight: '1px solid var(--pa-line-2, #e2e8f0)',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
          flexShrink: 0,
        }}
      >
        {/* Header & Search */}
        <div style={{ padding: '16px', borderBottom: '1px solid var(--pa-line-2, #e2e8f0)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '12px',
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: '17px',
                fontWeight: '800',
                color: 'var(--pa-text-1, #0f172a)',
                fontFamily: 'Plus Jakarta Sans, sans-serif',
              }}
            >
              Messages
            </h2>
            <span
              style={{
                fontSize: '12px',
                color: 'var(--pa-text-3, #64748b)',
                fontWeight: '600',
                backgroundColor: 'var(--pa-fill-2, #f1f5f9)',
                padding: '2px 8px',
                borderRadius: '12px',
              }}
            >
              {filteredTickets.length}
            </span>
          </div>

          {/* Search Input */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '10px',
                color: 'var(--pa-text-4, #94a3b8)',
              }}
            />
            <input
              id="input-chat-search-tickets"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              style={{
                width: '100%',
                padding: '7px 10px 7px 32px',
                borderRadius: '8px',
                border: '1px solid var(--pa-line-3, #cbd5e1)',
                fontSize: '13px',
                outline: 'none',
                backgroundColor: 'var(--pa-fill-1, #f8fafc)',
                color: 'var(--pa-text-1, #0f172a)',
              }}
            />
          </div>

          {/* Filter Pills */}
          <div
            style={{
              display: 'flex',
              gap: '6px',
              marginTop: '10px',
            }}
          >
            {['ALL', 'ACTIVE', 'CLOSED'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterTab(tab)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: '600',
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: filterTab === tab ? 'var(--pa-accent, #2563eb)' : 'var(--pa-fill-2, #f1f5f9)',
                  color: filterTab === tab ? '#ffffff' : 'var(--pa-text-3, #64748b)',
                  transition: 'background-color 0.15s ease, color 0.15s ease',
                }}
              >
                {tab.charAt(0) + tab.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Tickets Scroll List */}
        <div
          id="support-chat-tickets-list"
          style={{
            flex: 1,
            overflowY: 'auto',
          }}
        >
          {filteredTickets.length === 0 ? (
            <div
              style={{
                padding: '32px 16px',
                textAlign: 'center',
                color: 'var(--pa-text-4, #94a3b8)',
                fontSize: '13px',
              }}
            >
              <Inbox size={28} style={{ margin: '0 auto 8px', color: 'var(--pa-text-4, #cbd5e1)' }} />
              No conversations found
            </div>
          ) : (
            filteredTickets.map((t) => {
              const isSelected = t.ticket_id === activeTicketId;
              const unread = unreadCounts[t.ticket_id] !== undefined ? unreadCounts[t.ticket_id] : (t.unread_count || 0);
              const title = isTenant ? t.department_name || t.assigned_to_name || 'Support Team' : t.requester_name || t.client_name;

              return (
                <div
                  key={t.ticket_id}
                  id={`chat-ticket-item-${t.ticket_id}`}
                  onClick={() => handleTicketClick(t.ticket_id)}
                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--pa-line-1, #f1f5f9)',
                    borderLeft: isSelected ? '3px solid var(--pa-accent, #2563eb)' : '3px solid transparent',
                    backgroundColor: isSelected ? 'var(--pa-accent-tint, #eff6ff)' : 'var(--pa-surface-1-solid, #ffffff)',
                    cursor: 'pointer',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = '#ffffff';
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '4px',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: '700',
                        color: isSelected ? 'var(--pa-accent-fg, #2563eb)' : 'var(--pa-text-1, #0f172a)',
                      }}
                    >
                      {t.ticket_number}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--pa-text-4, #94a3b8)' }}>
                      {formatRelativeTime(t.updated_at || t.created_at)}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: isSelected ? '700' : '600',
                      color: 'var(--pa-text-1, #0f172a)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginBottom: '4px',
                    }}
                  >
                    {t.subject}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '11.5px',
                        color: 'var(--pa-text-3, #64748b)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '200px',
                      }}
                    >
                      {title}
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {unread > 0 && (
                        <span
                          style={{
                            backgroundColor: '#ef4444',
                            color: '#ffffff',
                            fontSize: '10.5px',
                            fontWeight: '800',
                            padding: '1px 6px',
                            borderRadius: '10px',
                            boxShadow: '0 0 6px rgba(239,68,68,0.4)',
                          }}
                        >
                          {unread}
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: '600',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          backgroundColor:
                            t.status === 'RESOLVED'
                              ? '#dcfce7'
                              : t.status === 'PENDING_CLIENT'
                              ? '#f3e8ff'
                              : t.status === 'IN_PROGRESS'
                              ? '#fef3c7'
                              : '#eff6ff',
                          color:
                            t.status === 'RESOLVED'
                              ? '#16a34a'
                              : t.status === 'PENDING_CLIENT'
                              ? '#7c3aed'
                              : t.status === 'IN_PROGRESS'
                              ? '#d97706'
                              : '#2563eb',
                        }}
                      >
                        {t.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ── Right Panel: Live Conversation Stream & Composer ─────────────────── */}
      <div
        id="support-chat-main-stream"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--pa-fill-1, #f8fafc)',
          minWidth: 0,
        }}
      >
        {activeTicket ? (
          <>
            {/* Conversation Header */}
            <div
              style={{
                padding: '14px 20px',
                backgroundColor: 'var(--pa-surface-1-solid, #ffffff)',
                borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--pa-accent, #2563eb)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: '800',
                    fontSize: '16px',
                  }}
                >
                  {((isTenant ? activeTicket.assigned_to_name : activeTicket.requester_name) || 'S')
                    .charAt(0)
                    .toUpperCase()}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '15px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>
                      {isTenant
                        ? activeTicket.assigned_to_name || 'Support Specialist'
                        : activeTicket.requester_name || activeTicket.client_name}
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: '700',
                        backgroundColor: 'var(--pa-accent-tint, #eff6ff)',
                        color: 'var(--pa-accent-fg, #2563eb)',
                        padding: '2px 8px',
                        borderRadius: '6px',
                      }}
                    >
                      {activeTicket.ticket_number}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)', marginTop: '2px' }}>
                    {activeTicket.department_name || 'Technical Support'}
                    {' · '}
                    <span style={{ fontWeight: '600' }}>{activeTicket.subject}</span>
                  </div>
                </div>
              </div>

              {/* Status Pill */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: '700',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    textTransform: 'uppercase',
                    backgroundColor:
                      activeTicket.status === 'RESOLVED'
                        ? '#dcfce7'
                        : activeTicket.status === 'PENDING_CLIENT'
                        ? '#f3e8ff'
                        : activeTicket.status === 'IN_PROGRESS'
                        ? '#fef3c7'
                        : '#eff6ff',
                    color:
                      activeTicket.status === 'RESOLVED'
                        ? '#16a34a'
                        : activeTicket.status === 'PENDING_CLIENT'
                        ? '#7c3aed'
                        : activeTicket.status === 'IN_PROGRESS'
                        ? '#d97706'
                        : '#2563eb',
                  }}
                >
                  {activeTicket.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            {/* Bubble Stream */}
            <ChatBubbleStream
              messages={messages}
              isTenant={isTenant}
              typingStatus={currentTyping}
              activeTicket={activeTicket}
            />

            {/* Composer */}
            <ChatInputComposer
              ticketStatus={activeTicket.status}
              isSending={isSending}
              onSendMessage={(payload) => sendMessage(activeTicketId, payload, isTenant)}
              onTyping={(isTyping) => sendTypingStatus(activeTicketId, isTyping)}
            />
          </>
        ) : (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              color: 'var(--pa-text-4, #94a3b8)',
              padding: '32px',
            }}
          >
            <MessageSquare size={42} style={{ margin: '0 auto 12px', color: 'var(--pa-text-4, #cbd5e1)' }} />
            <h3 style={{ margin: '0 0 6px', color: 'var(--pa-text-2, #475569)', fontSize: '16px' }}>
              Select a conversation
            </h3>
            <p style={{ margin: 0, fontSize: '13px' }}>
              Choose a ticket from the left sidebar to view message history and reply in real time.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
