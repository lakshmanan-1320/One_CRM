import React, { useState, useEffect } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import api from '../services/api';
import FollowUpsPage from './FollowUpsPage';

const MODULE_TITLES = {
  leads: {
    title: 'Leads',
    subtitle: 'Capture, assign and move prospects through your pipeline.',
  },
  contacts: {
    title: 'Contacts',
    subtitle: 'Centralize customer conversations and relationship history.',
  },
  accounts: {
    title: 'Accounts',
    subtitle: 'Manage client accounts, organizations and accounts directory.',
  },
  deals: {
    title: 'Deals',
    subtitle: 'Track pipeline value, stages and expected revenue.',
  },
  team: {
    title: 'Team Members',
    subtitle: 'Manage reporting lines, workload and assignments.',
  },
  clients: {
    title: 'Clients',
    subtitle: 'Manage all companies using the CRM platform.',
    isSuper: true,
  },
  billing: {
    title: 'Billing',
    subtitle: 'Plans, subscriptions and payment records.',
    isSuper: true,
  },
  modules: {
    title: 'Industry Modules',
    subtitle: 'Control modules and tenant feature access.',
    isSuper: true,
  },
  activities: {
    title: 'Activities',
    subtitle: 'Tasks, calls, meetings and follow-ups.',
  },
  tasks: {
    title: 'Tasks',
    subtitle: 'Create and track work assigned to your team.',
  },
  meetings: {
    title: 'Meetings',
    subtitle: 'Plan and review meetings with clients and your team.',
  },
  'follow-ups': {
    title: 'Follow-ups',
    subtitle: 'Keep track of the next steps for your client conversations.',
  },
  calls: {
    title: 'Calls',
    subtitle: 'Review and manage client calls.',
  },
  notes: {
    title: 'Notes',
    subtitle: 'Keep important notes about your client relationships.',
  },
  reminders: {
    title: 'Reminders',
    subtitle: 'Track upcoming reminders for your workspace.',
  },
  reports: {
    title: 'Reports & Analytics',
    subtitle: 'Performance insights for your workspace.',
  },
  users: {
    title: 'Users & Roles',
    subtitle: 'Manage team access, roles and permissions.',
  },
  settings: {
    title: 'System Settings',
    subtitle: 'Workspace preferences and configurations.',
  },
  support: {
    title: 'Support / Tickets',
    subtitle: 'Customer assistance and resolution requests.',
  },
};

const FALLBACK_DATA = {
  leads: [
    ['Website enquiry', '', '', 'Warm', 'Website', 'New', 'Today'],
    ['Referral', '', '', 'Hot', 'Referral', 'Qualified', 'Yesterday'],
    ['Facebook campaign', '', '', 'Cold', 'Facebook', 'Contacted', '2 days ago'],
  ],
  contacts: [
    ['Anjali Menon', 'anjali@example.com', 'Customer', 'Active'],
    ['Rahul Nair', 'rahul@example.com', 'Lead', 'Active'],
    ['Vishnu K', 'vishnu@example.com', 'Prospect', 'New'],
  ],
  accounts: [
    ['Acme Corp', 'Technology', 'Active', '2 accounts'],
    ['Northstar Ltd', 'Education', 'Active', '1 account'],
    ['Greenfield Hub', 'Finance', 'New', '3 accounts'],
  ],
  deals: [
    ['Enterprise renewal', '₹ 4,80,000', 'Negotiation', 'Arun'],
    ['Starter plan', '₹ 1,20,000', 'Proposal', 'Meera'],
    ['Education package', '₹ 2,40,000', 'Qualified', 'Rahul'],
  ],
  team: [
    ['Arun Kumar', 'Sales Manager', '12 leads', 'Active'],
    ['Meera Thomas', 'Team Lead', '8 leads', 'Active'],
    ['Rahul Nair', 'Employee', '5 leads', 'Active'],
  ],
  clients: [
    ['Acme Technologies', 'Standard', '42 users', 'Active'],
    ['Northstar Education', 'Premium', '86 users', 'Active'],
    ['Greenfield Finance', 'Enterprise', '124 users', 'Active'],
  ],
  billing: [
    ['Starter', '₹ 999 / mo', '50 users', 'Active'],
    ['Standard', '₹ 2,999 / mo', '200 users', 'Active'],
    ['Enterprise', 'Custom', 'Unlimited', 'Active'],
  ],
  modules: [
    ['Sales CRM', 'Core', 'Enabled', 'All tenants'],
    ['Education CRM', 'Industry', 'Available', 'Optional'],
    ['Bank CRM', 'Industry', 'Available', 'Optional'],
  ],
  activities: [
    ['Follow up with Rahul', 'Task', 'Today', 'Open'],
    ['Demo meeting', 'Meeting', 'Today', 'Scheduled'],
    ['Customer call', 'Call', 'Tomorrow', 'Scheduled'],
  ],
};

export function DataPage({ type: propType, title: propTitle, subtitle: propSubtitle }) {
  const params = useParams();
  const location = useLocation();

const pathParts = location.pathname.split('/').filter(Boolean);

const resolvedType =
  propType ||
  (pathParts[0] === 'module' && pathParts.length > 2
    ? pathParts.slice(1).join('/')
    : params.type || pathParts[1] || pathParts[0] || 'generic');
const leadsTimelineBase = location.pathname.startsWith('/module/') ? '/module/leads' : '/crm/leads';

  const config = MODULE_TITLES[resolvedType] || {};
  const title = propTitle || config.title || resolvedType.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  const subtitle = propSubtitle || config.subtitle || 'Workspace module data';
  const isSuper = config.isSuper || false;

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    if (resolvedType === 'follow-ups') {
      setLoading(false);
      return () => { mounted = false; };
    }
    setLoading(true);

    api
      .list(resolvedType)
      .then((data) => {
        if (mounted) {
          setRows(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {
        if (mounted) setRows([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [resolvedType]);

  if (resolvedType === 'follow-ups') return <FollowUpsPage />;

  const display = resolvedType === 'leads'
    ? rows
    : rows.slice(0, 8).map((row) => Object.values(row).slice(0, 4));

  return (
    <>
      <section className="page-head">
        <div>
          <span className="eyebrow">{isSuper ? 'PLATFORM' : 'WORKSPACE'}</span>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <button className="primary">+ Add {title.replace(/s$/, '')}</button>
      </section>

      <div className="toolbar">
        <div className="search">
          ⌕ <input placeholder={`Search ${title.toLowerCase()}…`} />
        </div>
        <button className="filter">Filter⌄</button>
        <button className="filter">Export</button>
      </div>

      <div className={`card table-card ${resolvedType === 'leads' ? 'lead-table-card' : ''}`}>
        <table>
          <thead>
            {resolvedType === 'leads' ? <tr><th>Name</th><th>Email</th><th>Phone</th><th>Lead Type</th><th>Source</th><th>Status</th><th>Updated</th><th>Timeline</th></tr> : <tr>
              <th>
                {resolvedType === 'clients'
                  ? 'Company'
                  : resolvedType === 'deals'
                    ? 'Deal'
                    : resolvedType === 'team'
                      ? 'Member'
                      : 'Name'}
              </th>
              <th>Details</th>
              <th>Status</th>
              <th>Updated</th>
            </tr>}
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={resolvedType === 'leads' ? 8 : 4} className="empty">
                  Loading…
                </td>
              </tr>
            ) : display.length === 0 ? (
              <tr>
                <td colSpan={resolvedType === 'leads' ? 8 : 4} className="empty">
                  No records found
                </td>
              </tr>
            ) : (
              display.map((r, i) => (
                <tr key={resolvedType === 'leads' ? r.id || r.lead_id : i}>
                  {resolvedType === 'leads' ? <>
                    <td><b>{r.name}</b></td>
                    <td>{r.email || '—'}</td>
                    <td>{r.phone || '—'}</td>
                    <td>{r.lead_type_name || '—'}</td>
                    <td>{r.source || '—'}</td>
                    <td><span className={`pill ${String(r.status).toLowerCase() === 'new' ? 'green' : 'blue'}`}>{r.status || '—'}</span></td>
                    <td>{r.updated_at ? new Date(r.updated_at).toLocaleDateString() : '—'}</td>
                    <td><Link className="lead-timeline-link" to={`${leadsTimelineBase}/${r.id || r.lead_id}/timeline`} aria-label={`View ${r.name} activity timeline`} title="View lead activity"><Activity size={17}/></Link></td>
                  </> : <>
                  <td>
                    <b>
                      {resolvedType === 'activities' && String(r[1] || '').trim().toLowerCase() === 'meeting'
                        ? <Link to="/module/meetings">{r[0]}</Link>
                        : r[0]}
                    </b>
                    <span>{r[1]}</span>
                  </td>
                  <td>{r[1]}</td>
                  <td>
                    <span
                      className={`pill ${
                        String(r[2]).toLowerCase().includes('active') ||
                        String(r[2]).toLowerCase() === 'new'
                          ? 'green'
                          : 'blue'
                      }`}
                    >
                      {r[2]}
                    </span>
                  </td>
                  <td>{r[3]}</td>
                  </>}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default DataPage;
