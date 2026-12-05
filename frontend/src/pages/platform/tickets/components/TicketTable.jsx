/**
 * frontend/src/pages/platform/tickets/components/TicketTable.jsx
 *
 * Split inbox for platform support tickets (Figma "Pending Approvals"):
 * the queue on the left, a preview of the selected ticket on the right with
 * SLA time tiles and the review / chat actions. Below 1100px the preview is
 * hidden and choosing a ticket opens the full review modal directly.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Loader2, LifeBuoy, Layers, Eye, MessageSquare, Building2, CalendarClock, Timer, Hourglass, Siren, ArrowUpRight,
  Flame, ChevronsUp, Equal, ChevronDown, HelpCircle,
} from 'lucide-react';
import { statusBadgeFor, priorityBadgeFor, TicketSlaBadge } from './TicketStatusBadge';
import useSupportChatStore from '../../../../features/chat/store/useSupportChatStore';
import Pagination from '../../../../components/ui/Pagination';
import { Avatar } from '../../../../components/ui/Avatar';
import { timeAgo, dueLabel } from '../../../../features/dashboard/format';

const WIDE_QUERY = '(min-width: 1100px)';

function useIsWide() {
  const [wide, setWide] = useState(() => typeof window === 'undefined' || window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(WIDE_QUERY);
    const onChange = () => setWide(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return wide;
}

const formatDateTime = (value) => (value
  ? new Date(value).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  : '—');

const PRIORITY_GLYPHS = { urgent: Flame, critical: Flame, high: ChevronsUp, medium: Equal, low: ChevronDown };

function PriorityGlyph({ ticket }) {
  const triage = ticket.needs_triage;
  const key = String(ticket.priority || 'medium').toLowerCase();
  const Icon = triage ? HelpCircle : (PRIORITY_GLYPHS[key] || Equal);
  const label = triage ? 'Needs review' : `${priorityBadgeFor(ticket.priority).label} priority`;
  return (
    <span className="tk-prio" title={label} aria-label={label} role="img">
      <Icon size={14} strokeWidth={2.4} />
    </span>
  );
}

const concernLabel =(reason) => (reason === 'NO_ON_DUTY_MEMBER' ? 'Concern: Off duty' : 'Concern: Unstaffed');

function TicketChips({ ticket }) {
  const priority = priorityBadgeFor(ticket.priority);
  const status = statusBadgeFor(ticket.status);
  if (ticket.needs_triage) {
    return <span className="ui-chip ui-chip--warn"><span className="ui-chip-dot" aria-hidden="true" />Needs review</span>;
  }
  return (
    <>
      <span className={`ui-chip ui-chip--${status.tone}`}>{status.label}</span>
      <span className={`ui-chip ui-chip--${priority.tone}`}>{priority.label}</span>
    </>
  );
}

function Assignee({ ticket, compact = false }) {
  if (ticket.assigned_to_name) {
    const duty = ticket.assignee_duty;
    return (
      <span className="tk-assignee">
        <Avatar name={ticket.assigned_to_name} />
        <span className="tk-assignee-text">
          <b>{ticket.assigned_to_name}</b>
          {duty && !compact && (
            <small
              className={duty.is_on_duty ? 'is-on' : ''}
              title={duty.shift_name ? `${duty.shift_name}: ${duty.start_time || ''}–${duty.end_time || ''}` : 'Shift status'}
            >
              <i aria-hidden="true" />
              {duty.is_on_duty ? 'On duty' : 'Off duty'}
              {duty.shift_name ? ` · ${duty.shift_name}` : ''}
            </small>
          )}
        </span>
      </span>
    );
  }
  if (ticket.escalation_reason) {
    return (
      <span id={compact ? undefined : `badge-escalation-${ticket.ticket_id}`} className="ui-chip ui-chip--bad" title={`Concern: ${ticket.escalation_reason}`}>
        <span className="ui-chip-dot" aria-hidden="true" />
        {concernLabel(ticket.escalation_reason)}
      </span>
    );
  }
  return <span className="ui-chip ui-chip--muted">{ticket.needs_triage ? 'Unclassified' : 'Unassigned'}</span>;
}

function TicketPane({ ticket, unread, onOpenReview, onOpenChat }) {
  const priority = priorityBadgeFor(ticket.priority);
  const status = statusBadgeFor(ticket.status);
  const resolutionDue = ticket.resolution_due_at || ticket.sla_due_at;

  return (
    <aside className="tk-pane" aria-label={`Ticket ${ticket.ticket_number}`}>
      <div className="tk-pane-top">
        <span className="tk-number">{ticket.ticket_number}</span>
        <span className={`ui-chip ui-chip--${ticket.needs_triage ? 'warn' : status.tone}`}>
          <span className="ui-chip-dot" aria-hidden="true" />
          {ticket.needs_triage ? 'Needs review' : status.label}
        </span>
      </div>

      <h2 className="tk-pane-title">{ticket.subject}</h2>

      <div className="tk-pane-client">
        <span className="ui-tile ui-tile--sm ui-tile--accent"><Building2 size={16} /></span>
        <span className="tk-assignee-text">
          <b>{ticket.tenant_name || ticket.company_name || 'Organization'}</b>
          <small>Requested by {ticket.requester_name || 'requester'}</small>
        </span>
      </div>

      <div className="tk-times">
        <div className="tk-time">
          <span><CalendarClock size={14} /> Created</span>
          <b>{timeAgo(ticket.created_at)}</b>
          <small>{formatDateTime(ticket.created_at)}</small>
        </div>
        <div className="tk-time">
          <span><Timer size={14} /> First response</span>
          <b>{ticket.first_response_sla_status ? ticket.first_response_sla_status.replace(/_/g, ' ').toLowerCase() : '—'}</b>
          <small>{ticket.first_response_due_at ? `Due ${formatDateTime(ticket.first_response_due_at)}` : 'No target set'}</small>
        </div>
        <div className="tk-time">
          <span><Hourglass size={14} /> Resolution</span>
          <b>{resolutionDue ? dueLabel(resolutionDue) : '—'}</b>
          <small>{resolutionDue ? formatDateTime(resolutionDue) : 'No target set'}</small>
        </div>
      </div>

      <dl className="tk-facts">
        <div>
          <dt>SLA</dt>
          <dd><TicketSlaBadge ticket={ticket} /></dd>
        </div>
        <div>
          <dt>Priority</dt>
          <dd>
            {ticket.needs_triage
              ? <span className="ui-chip ui-chip--warn">Pending review</span>
              : <span className={`ui-chip ui-chip--${priority.tone}`}>{priority.label}</span>}
          </dd>
        </div>
        <div>
          <dt>Category</dt>
          <dd className={ticket.needs_triage ? 'tk-warn-text' : ''}>
            {ticket.needs_triage
              ? 'Other / Not listed'
              : `${ticket.category_name || 'Uncategorized'}${ticket.sub_category_name ? ` › ${ticket.sub_category_name}` : ''}`}
          </dd>
        </div>
        <div>
          <dt>Department</dt>
          <dd>
            <span className={`ui-chip ${ticket.needs_triage ? 'ui-chip--warn' : ''}`}>
              <Layers size={13} />
              {ticket.needs_triage ? 'Pending classification' : (ticket.department_name || '—')}
            </span>
          </dd>
        </div>
        <div>
          <dt>Assignee</dt>
          <dd><Assignee ticket={ticket} /></dd>
        </div>
      </dl>

      {ticket.escalation_reason && (
        <div className="tk-alert" role="note">
          <Siren size={16} />
          <span>
            <b>{concernLabel(ticket.escalation_reason)}</b>
            No eligible agent could take this ticket automatically. Review it to assign an agent manually.
          </span>
        </div>
      )}

      <div className="tk-pane-actions">
        <button
          type="button"
          id={`btn-pane-review-${ticket.ticket_id}`}
          className="ui-btn ui-btn--primary"
          onClick={() => onOpenReview(ticket.ticket_id)}
        >
          {ticket.needs_triage ? 'Classify ticket' : 'Open full review'}
          <ArrowUpRight size={16} />
        </button>
        <button
          type="button"
          id={`btn-pane-chat-${ticket.ticket_id}`}
          className={`ui-btn ${unread > 0 ? 'ui-btn--danger' : 'ui-btn--secondary'}`}
          onClick={() => onOpenChat(ticket.ticket_id)}
        >
          <MessageSquare size={16} />
          Live chat
          {unread > 0 && <span className="tk-unread">{unread} new</span>}
        </button>
      </div>
    </aside>
  );
}

export default function TicketTable({
  isLoading,
  platformTickets = [],
  onOpenReview,
  pagination,
  onPageChange,
  onLimitChange,
}) {
  const { openChat, unreadCounts } = useSupportChatStore();
  const isWide = useIsWide();
  const [selectedId, setSelectedId] = useState(null);

  // Keep a valid selection as the queue changes (filters, tabs, pages).
  const selected = useMemo(
    () => platformTickets.find((t) => t.ticket_id === selectedId) || platformTickets[0] || null,
    [platformTickets, selectedId],
  );

  const openChatFor = (ticketId) => openChat(ticketId, false);

  const choose = (ticket) => {
    if (isWide) setSelectedId(ticket.ticket_id);
    else onOpenReview(ticket.ticket_id);
  };

  return (
    <section className="ui-card ui-card--flush tk-inbox" aria-busy={isLoading}>
      {isLoading ? (
        <div className="ui-empty">
          <Loader2 size={28} className="spin" color="var(--orange-soft)" />
          <span>Loading platform tickets…</span>
        </div>
      ) : platformTickets.length === 0 ? (
        <div className="ui-empty">
          <span className="ui-empty-icon"><LifeBuoy size={22} /></span>
          <b>No support tickets found</b>
          <span>No client support tickets match your filter criteria.</span>
        </div>
      ) : (
        <div className="tk-split">
          <ul id="table-platform-tickets" className="tk-queue" aria-label="Ticket queue">
            {platformTickets.map((t) => {
              const priority = priorityBadgeFor(t.priority);
              const unread = unreadCounts[t.ticket_id] || 0;
              const isSelected = isWide && selected?.ticket_id === t.ticket_id;

              return (
                <li
                  key={t.ticket_id}
                  id={`platform-ticket-row-${t.ticket_id}`}
                  className={`tk-item tk-item--${t.needs_triage ? 'warn' : priority.tone} ${isSelected ? 'is-selected' : ''}`}
                >
                  <button
                    type="button"
                    className="tk-item-main"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => choose(t)}
                  >
                    <span className="tk-item-row">
                      <PriorityGlyph ticket={t} />
                      <span className="tk-number">{t.ticket_number}</span>
                      <span className="tk-item-client">{t.tenant_name || t.company_name || 'Organization'}</span>
                      <span className="tk-item-time">{timeAgo(t.created_at)}</span>
                    </span>
                    <span className="tk-item-subject">{t.subject}</span>
                    <span className="tk-item-meta">
                      {t.needs_triage
                        ? 'Other / Not listed'
                        : `${t.category_name || 'Uncategorized'}${t.sub_category_name ? ` › ${t.sub_category_name}` : ''}`}
                      {t.department_name && !t.needs_triage ? ` · ${t.department_name}` : ''}
                      {t.requester_name ? ` · ${t.requester_name}` : ''}
                    </span>
                    <span className="tk-item-chips">
                      <TicketChips ticket={t} />
                      <TicketSlaBadge ticket={t} />
                    </span>
                  </button>

                  <span className="tk-item-side">
                    <Assignee ticket={t} compact />
                    <span className="tk-item-actions">
                      <button
                        type="button"
                        id={`btn-chat-platform-ticket-${t.ticket_id}`}
                        className={`ui-btn ui-btn--sm ${unread > 0 ? 'ui-btn--danger' : 'ui-btn--ghost'}`}
                        onClick={() => openChatFor(t.ticket_id)}
                        title={unread > 0 ? 'New client message. Click to open live chat' : 'Open live chat'}
                        aria-label={unread > 0 ? `Open live chat, ${unread} new messages` : 'Open live chat'}
                      >
                        <MessageSquare size={14} />
                        {unread > 0 && <span>{unread}</span>}
                      </button>
                      <button
                        type="button"
                        id={`btn-review-ticket-${t.ticket_id}`}
                        className={`ui-btn ui-btn--sm ${t.needs_triage ? 'ui-btn--primary' : 'ui-btn--secondary'}`}
                        onClick={() => onOpenReview(t.ticket_id)}
                      >
                        <Eye size={14} />
                        {t.needs_triage ? 'Classify' : 'Review'}
                      </button>
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>

          {isWide && selected && (
            <TicketPane
              ticket={selected}
              unread={unreadCounts[selected.ticket_id] || 0}
              onOpenReview={onOpenReview}
              onOpenChat={openChatFor}
            />
          )}
        </div>
      )}

      {!isLoading && pagination && pagination.total > 0 && (
        <Pagination
          currentPage={pagination.page}
          totalPages={pagination.totalPages}
          totalItems={pagination.total}
          limit={pagination.limit}
          onPageChange={onPageChange}
          onLimitChange={onLimitChange}
          isLoading={isLoading}
        />
      )}
    </section>
  );
}
