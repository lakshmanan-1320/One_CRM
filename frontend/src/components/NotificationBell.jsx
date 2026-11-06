/**
 * frontend/src/components/NotificationBell.jsx
 *
 * Real-time notification bell component for top navigation.
 * Renders unread count badge, interactive dropdown stream, and one-click ticket navigation.
 */

import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  UserCheck,
  AlertCircle,
  MessageSquare,
  MessageSquareText,
  Clock,
  CheckCircle2,
  RotateCcw,
  Archive,
  Inbox,
  Loader2,
  PhoneCall,
  PhoneMissed,
  PhoneForwarded,
  Users,
} from 'lucide-react';
import useNotificationStore from '../store/useNotificationStore';
import useAuthStore from '../store/useAuthStore';

function getRelativeTime(timestamp) {
  if (!timestamp) return '';
  const now = new Date();
  const date = new Date(timestamp);
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function getNotificationIcon(type) {
  switch (type) {
    case 'TICKET_ASSIGNED':
    case 'TICKET_REASSIGNED':
    case 'TICKET_CLASSIFIED_AND_ASSIGNED':
      return <UserCheck size={16} color="#2563eb" />;
    case 'TICKET_NEEDS_REVIEW':
      return <AlertCircle size={16} color="#ea580c" />;
    case 'TICKET_CLIENT_REPLIED':
      return <MessageSquare size={16} color="#4f46e5" />;
    case 'TICKET_AGENT_REPLIED':
      return <MessageSquareText size={16} color="#16a34a" />;
    case 'TICKET_WAITING_FOR_CLIENT':
      return <Clock size={16} color="#d97706" />;
    case 'TICKET_RESOLVED':
      return <CheckCircle2 size={16} color="#16a34a" />;
    case 'TICKET_REOPENED':
      return <RotateCcw size={16} color="#9333ea" />;
    case 'TICKET_CLOSED':
      return <Archive size={16} color="#64748b" />;
    case 'CALL_MISSED':
      return <PhoneMissed size={16} color="#ef4444" />;
    case 'CALL_TRANSFERRED':
      return <PhoneForwarded size={16} color="#2563eb" />;
    case 'CALL_CONFERENCE_INVITED':
      return <Users size={16} color="#16a34a" />;
    case 'CALL_SYSTEM_ALERT':
      return <AlertCircle size={16} color="#dc2626" />;
    default:
      return <Bell size={16} color="#64748b" />;
  }
}

export function NotificationBell({ isPlatform = false }) {
  const navigate = useNavigate();
  const dropdownRef = useRef(null);
  const token = useAuthStore((state) => state.accessToken);

  const {
    notifications,
    unreadCount,
    isOpen,
    isLoading,
    activeFilter,
    setIsOpen,
    setActiveFilter,
    fetchNotifications,
    fetchUnreadCount,
    markAsRead,
    markAllAsRead,
    connectRealtime,
    disconnectRealtime,
  } = useNotificationStore();

  // Connect to Socket.IO and establish listeners on mount / token change
  useEffect(() => {
    if (token) {
      connectRealtime(token);
    }
    return () => {
      disconnectRealtime();
    };
  }, [token]);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, setIsOpen]);

  const handleToggle = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      fetchNotifications(activeFilter === 'unread');
    }
  };

  const handleNotificationClick = async (notification) => {
    // Mark as read
    if (!notification.is_read) {
      markAsRead(notification.notification_id);
    }
    setIsOpen(false);

    // Navigate to ticket detail or polymorphic action_url
    if (notification.ticket_id) {
      const targetPath = isPlatform
        ? `/platform/tickets?openTicketId=${notification.ticket_id}`
        : `/support/tickets?openTicketId=${notification.ticket_id}`;
      navigate(targetPath);
    } else if (notification.action_url) {
      navigate(notification.action_url);
    }
  };

  const filteredNotifications =
    activeFilter === 'unread'
      ? notifications.filter((n) => !n.is_read)
      : notifications;

  return (
    <div style={{ position: 'relative' }} ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        className="icon-btn"
        id="btn-notification-bell"
        title="Notifications"
        aria-label="Notifications"
        onClick={handleToggle}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '36px',
          height: '36px',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          background: isOpen ? '#f1f5f9' : '#ffffff',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
      >
        <Bell size={19} color={unreadCount > 0 ? '#1e293b' : '#64748b'} />

        {/* Unread Counter Badge */}
        {unreadCount > 0 && (
          <span
            id="badge-notification-unread"
            style={{
              position: 'absolute',
              top: '-4px',
              right: '-4px',
              minWidth: '18px',
              height: '18px',
              padding: '0 4px',
              borderRadius: '9px',
              background: '#ef4444',
              color: '#ffffff',
              fontSize: '11px',
              fontWeight: '700',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 0 2px #ffffff',
              animation: 'pulse 2s infinite',
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div
          id="panel-notification-dropdown"
          style={{
            position: 'absolute',
            top: 'calc(100% + 10px)',
            right: 0,
            width: '390px',
            maxHeight: '520px',
            background: '#ffffff',
            borderRadius: '12px',
            boxShadow: '0 12px 36px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)',
            border: '1px solid #e2e8f0',
            zIndex: 1050,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 16px',
              borderBottom: '1px solid #f1f5f9',
              background: '#f8fafc',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>Notifications</span>
              {unreadCount > 0 && (
                <span
                  style={{
                    background: '#eff6ff',
                    color: '#2563eb',
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    border: '1px solid #bfdbfe',
                  }}
                >
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                id="btn-mark-all-read"
                onClick={markAllAsRead}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'none',
                  border: 'none',
                  color: '#2563eb',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: '4px',
                }}
              >
                <CheckCheck size={14} />
                <span>Mark all as read</span>
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div
            style={{
              display: 'flex',
              padding: '8px 16px 0',
              borderBottom: '1px solid #f1f5f9',
              gap: '12px',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setActiveFilter('all');
                fetchNotifications(false);
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: '6px 0 8px',
                fontSize: '13px',
                fontWeight: activeFilter === 'all' ? '700' : '500',
                color: activeFilter === 'all' ? '#0f172a' : '#64748b',
                borderBottom: activeFilter === 'all' ? '2px solid #2563eb' : '2px solid transparent',
                cursor: 'pointer',
              }}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveFilter('unread');
                fetchNotifications(true);
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: '6px 0 8px',
                fontSize: '13px',
                fontWeight: activeFilter === 'unread' ? '700' : '500',
                color: activeFilter === 'unread' ? '#0f172a' : '#64748b',
                borderBottom: activeFilter === 'unread' ? '2px solid #2563eb' : '2px solid transparent',
                cursor: 'pointer',
              }}
            >
              Unread {unreadCount > 0 && `(${unreadCount})`}
            </button>
          </div>

          {/* Notification List Stream */}
          <div
            style={{
              overflowY: 'auto',
              flex: 1,
              maxHeight: '400px',
            }}
          >
            {isLoading && notifications.length === 0 ? (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '36px', color: '#64748b' }}>
                <Loader2 size={20} className="animate-spin" />
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '40px 20px',
                  color: '#64748b',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    background: '#f1f5f9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '10px',
                    color: '#94a3b8',
                  }}
                >
                  <Inbox size={22} />
                </div>
                <div style={{ fontSize: '14px', fontWeight: '600', color: '#334155', marginBottom: '4px' }}>
                  No notifications
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                  {activeFilter === 'unread'
                    ? "You're all caught up! No unread notifications."
                    : 'Notifications and alerts will appear here in real time.'}
                </div>
              </div>
            ) : (
              <div>
                {filteredNotifications.map((item) => {
                  const isUnread = !item.is_read;
                  return (
                    <div
                      key={item.notification_id}
                      onClick={() => handleNotificationClick(item)}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                        padding: '12px 16px',
                        borderBottom: '1px solid #f8fafc',
                        background: isUnread ? '#f0f9ff' : '#ffffff',
                        cursor: 'pointer',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = isUnread ? '#e0f2fe' : '#f8fafc';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = isUnread ? '#f0f9ff' : '#ffffff';
                      }}
                    >
                      {/* Icon */}
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          background: isUnread ? '#ffffff' : '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: '2px',
                        }}
                      >
                        {getNotificationIcon(item.notification_type)}
                      </div>

                      {/* Content */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            marginBottom: '3px',
                          }}
                        >
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: isUnread ? '700' : '600',
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.title}
                          </span>
                          <span style={{ fontSize: '11px', color: '#94a3b8', flexShrink: 0 }}>
                            {getRelativeTime(item.created_at)}
                          </span>
                        </div>

                        <p
                          style={{
                            margin: '0 0 6px',
                            fontSize: '12px',
                            color: '#475569',
                            lineHeight: 1.4,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {item.message}
                        </p>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {item.ticket_number && (
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: '11px',
                                fontWeight: '700',
                                color: '#2563eb',
                                background: '#eff6ff',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                border: '1px solid #dbeafe',
                              }}
                            >
                              {item.ticket_number}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Unread indicator dot */}
                      {isUnread && (
                        <div
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            background: '#2563eb',
                            flexShrink: 0,
                            marginTop: '6px',
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
