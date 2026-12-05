import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck2 } from 'lucide-react';
import EmptyState from './EmptyState';
import { dueLabel, humanize } from '../format';

const PRIORITY = {
  critical: { label: 'Critical', tone: 'high' },
  urgent: { label: 'Urgent', tone: 'high' },
  high: { label: 'High', tone: 'high' },
  medium: { label: 'Medium', tone: 'medium' },
  normal: { label: 'Medium', tone: 'medium' },
  low: { label: 'Low', tone: 'low' },
};

/** Priority list: open tickets (platform) or open tasks (tenant), due soonest first. */
export function TodayPanel({ items = [], loading, viewAllPath, emptyText }) {
  return (
    <section className="dash-card dash-today">
      <span className="dash-today-glow" aria-hidden="true" />
      <header className="dash-card-head">
        <div>
          <h3>Today</h3>
          <span>Your priority activity</span>
        </div>
        {viewAllPath && (
          <Link to={viewAllPath} className="dash-viewall">
            View all <ArrowRight size={13} />
          </Link>
        )}
      </header>

      {loading ? (
        <div className="dash-today-list" aria-busy="true">
          {[0, 1, 2].map((i) => <span key={i} className="dash-skel dash-skel--row" />)}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={CalendarCheck2} title="You're all caught up" text={emptyText} />
      ) : (
        <ul className="dash-today-list">
          {items.map((item) => {
            const priority = PRIORITY[String(item.priority || '').toLowerCase()] || { label: humanize(item.priority) || 'Normal', tone: 'medium' };
            const due = dueLabel(item.due_at);
            return (
              <li key={item.id}>
                <Link to={item.path || viewAllPath || '#'} className="dash-today-item">
                  <span className="dash-today-ring" aria-hidden="true" />
                  <span className={`dash-today-dot dash-today-dot--${priority.tone}`} aria-hidden="true" />
                  <span className="dash-today-text">
                    <b>{item.title || item.ticket_number || 'Untitled'}</b>
                    <small>
                      {item.ticket_number ? `${item.ticket_number} · ` : ''}
                      <span className={due === 'Overdue' ? 'is-overdue' : ''}>{due}</span>
                      {item.context ? ` · ${humanize(item.context)}` : ''}
                    </small>
                  </span>
                  <span className={`dash-chip dash-chip--${priority.tone}`}>{priority.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default TodayPanel;
