import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Month grid, Monday first. Dots mark days with due tasks, meetings or SLA deadlines. */
export function MiniCalendar({ events = [], loading, viewAllPath }) {
  const today = new Date();
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const eventDays = useMemo(() => new Set(events), [events]);
  const todayKey = key(today);

  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // Monday = 0
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const total = Math.ceil((offset + daysInMonth) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { date: d, key: key(d), inMonth: d.getMonth() === cursor.getMonth() };
    });
  }, [cursor]);

  const shift = (months) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + months, 1));
  const title = cursor.toLocaleDateString('en', { month: 'long', year: 'numeric' });
  const monthEvents = cells.filter((c) => c.inMonth && eventDays.has(c.key)).length;

  return (
    <section className="dash-card dash-calendar">
      <header className="dash-card-head">
        <div>
          <h3>Calendar</h3>
          <span className="sr-only">{loading ? 'Loading schedule' : `${monthEvents} scheduled ${monthEvents === 1 ? 'day' : 'days'} this month`}</span>
        </div>
        {viewAllPath && (
          <Link to={viewAllPath} className="dash-viewall">
            View all <ArrowRight size={13} />
          </Link>
        )}
      </header>

      <div className="dash-cal-nav">
        <b aria-live="polite">{title}</b>
        <span>
          <button type="button" className="dash-icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft size={16} /></button>
          <button type="button" className="dash-icon-btn" onClick={() => shift(1)} aria-label="Next month"><ChevronRight size={16} /></button>
        </span>
      </div>

      <div className="dash-cal-grid" role="grid" aria-label={title}>
        {WEEKDAYS.map((d) => <span key={d} className="dash-cal-weekday" role="columnheader">{d}</span>)}
        {cells.map((cell) => {
          const isToday = cell.key === todayKey;
          const hasEvent = eventDays.has(cell.key);
          return (
            <span
              key={cell.key}
              role="gridcell"
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${cell.date.toDateString()}${hasEvent ? ', has scheduled items' : ''}`}
              className={`dash-cal-day ${cell.inMonth ? '' : 'is-out'} ${isToday ? 'is-today' : ''}`}
            >
              <span>{cell.date.getDate()}</span>
              {hasEvent && <i className="dash-cal-dot" aria-hidden="true" />}
            </span>
          );
        })}
      </div>
    </section>
  );
}

export default MiniCalendar;
