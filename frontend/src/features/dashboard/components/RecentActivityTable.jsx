import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  FileText,
  History,
  MoreVertical,
  PhoneCall,
  RefreshCw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import EmptyState from './EmptyState';
import { humanize, timeAgo } from '../format';
import { getInitials } from '../../../utils/navigation';

/** Picks an icon from the action verb ("client.create", "stage_changed", "call"). */
function actionIcon(action = '') {
  const a = action.toLowerCase();
  if (/creat|add|new|register/.test(a)) return UserPlus;
  if (/delet|remov|archiv/.test(a)) return Trash2;
  if (/complet|done|resolv|close|convert/.test(a)) return CheckCircle2;
  if (/call/.test(a)) return PhoneCall;
  if (/meet|schedul/.test(a)) return CalendarDays;
  if (/updat|chang|edit|mov|assign|escalat/.test(a)) return RefreshCw;
  return FileText;
}

/** Status chip label: the lead stage when known, else derived from the action verb. */
function statusLabel(row) {
  if (row.status) return humanize(row.status);
  const a = String(row.action || '').toLowerCase();
  if (/creat|add|new|register/.test(a)) return 'New';
  if (/delet|remov/.test(a)) return 'Removed';
  if (/complet|done|resolv|close/.test(a)) return 'Done';
  if (/escalat|review|approv/.test(a)) return 'Review';
  if (/updat|chang|edit|mov|assign/.test(a)) return 'Updated';
  return humanize(a.split(/[._]/).pop()) || 'Logged';
}

const TONES = {
  New: 'new',
  Updated: 'updated',
  Done: 'done',
  Converted: 'done',
  Won: 'done',
  Review: 'review',
  Proposal: 'review',
  Negotiation: 'review',
  Removed: 'pending',
  Lost: 'pending',
};

function rowTitle(row) {
  if (row.subject) return row.subject;
  if (row.kind === 'audit') {
    const [entity, verb] = String(row.action || '').split('.');
    return verb ? `${humanize(entity)} ${humanize(verb).toLowerCase()}` : humanize(row.action);
  }
  return humanize(row.action) || 'Activity';
}

function rowSubtitle(row) {
  if (row.kind === 'audit') return humanize(row.module || row.entity_type) || 'Platform';
  return [humanize(row.action), humanize(row.entity_type)].filter(Boolean).join(' · ');
}

export function RecentActivityTable({ rows = [], loading, viewAllPath }) {
  return (
    <section className="dash-card dash-activity">
      <header className="dash-card-head">
        <div>
          <h3>Recent Activity</h3>
          <span>Latest updates in your workspace</span>
        </div>
        {viewAllPath && (
          <Link to={viewAllPath} className="dash-viewall">
            View all <ArrowRight size={13} />
          </Link>
        )}
      </header>

      {loading ? (
        <div className="dash-activity-skel" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className="dash-skel dash-skel--row" />)}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={History} title="No recent activity" text="Calls, updates and new records will show up here." />
      ) : (
        <div className="dash-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th scope="col">Activity</th>
                <th scope="col">Status</th>
                <th scope="col">Progress</th>
                <th scope="col">Owner</th>
                <th scope="col">Time</th>
                <th scope="col"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const Icon = actionIcon(row.action);
                const status = statusLabel(row);
                const progress = Number(row.progress);
                const hasProgress = row.progress !== null && row.progress !== undefined && Number.isFinite(progress);
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="dash-act-cell">
                        <span className="dash-act-icon" aria-hidden="true"><Icon size={17} strokeWidth={1.8} /></span>
                        <span className="dash-act-text">
                          <b>{rowTitle(row)}</b>
                          <small>{rowSubtitle(row)}</small>
                        </span>
                      </div>
                    </td>
                    <td><span className={`dash-status dash-status--${TONES[status] || 'updated'}`}>{status}</span></td>
                    <td>
                      {hasProgress ? (
                        <span className="dash-progress" title={`${progress}%`}>
                          <span className="dash-progress-track"><span style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} /></span>
                          <small>{progress}%</small>
                        </span>
                      ) : <span className="dash-muted">—</span>}
                    </td>
                    <td>
                      <span className="dash-owner">
                        <span className="dash-owner-avatar" aria-hidden="true">{getInitials(row.owner || 'System').slice(0, 1)}</span>
                        {row.owner || 'System'}
                      </span>
                    </td>
                    <td className="dash-time">{timeAgo(row.created_at)}</td>
                    <td className="dash-row-action">
                      {row.path ? (
                        <Link to={row.path} className="dash-icon-btn" aria-label={`Open ${rowTitle(row)}`}>
                          <MoreVertical size={16} />
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default RecentActivityTable;
