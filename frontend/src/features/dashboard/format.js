/**
 * frontend/src/features/dashboard/format.js
 *
 * Display helpers for the dashboard widgets.
 */

const numberFormat = new Intl.NumberFormat('en-IN');
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** 2400 -> "2,400"; values of 100k and above use compact notation ("1.2M"). */
export function formatCount(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return Math.abs(n) >= 100000 ? compactFormat.format(n) : numberFormat.format(n);
}

/** "client.create" / "stage_changed" -> "Client create" / "Stage changed". */
export function humanize(value) {
  const text = String(value || '').replace(/[._-]+/g, ' ').trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/** "10 min ago", "2 hr ago", "3 days ago". */
export function timeAgo(value) {
  if (!value) return '—';
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return '—';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Due label for the Today list: "Overdue", "Today · 3:00 pm", "Tomorrow", "5 Dec". */
export function dueLabel(value) {
  if (!value) return 'No due date';
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return 'No due date';
  const now = new Date();
  if (due < now && !sameDay(due, now)) return 'Overdue';
  const time = due.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (sameDay(due, now)) return `Today · ${time}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(due, tomorrow)) return `Tomorrow · ${time}`;
  return due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** "2026-03" -> "Mar". */
export function monthShort(key) {
  const [year, month] = String(key || '').split('-').map(Number);
  if (!year || !month) return String(key || '');
  return new Date(year, month - 1, 1).toLocaleDateString('en', { month: 'short' });
}

/** "2026-03" -> "March 2026". */
export function monthLong(key) {
  const [year, month] = String(key || '').split('-').map(Number);
  if (!year || !month) return String(key || '');
  return new Date(year, month - 1, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' });
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
