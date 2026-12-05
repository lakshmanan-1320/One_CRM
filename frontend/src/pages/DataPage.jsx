import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import {
  Activity, ArrowDownUp, BarChart3, BellRing, BookOpen, Boxes, Banknote, Building2, Contact, Database, Download, FileText, GraduationCap,
  Handshake, HeartHandshake, Landmark, LifeBuoy, ListTodo, MapPin, MessagesSquare, Phone, Plus, Search, Settings2, ShieldCheck, ShieldPlus,
  ShoppingCart, StickyNote, Target, Users, UsersRound, Video, Wallet, X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import api from '../services/api';
import FollowUpsPage from './FollowUpsPage';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import './DataPage.css';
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


const TYPE_ICONS = {
  leads: Users, contacts: Contact, accounts: Building2, deals: Handshake, team: UsersRound, clients: Building2, billing: Wallet,
  modules: Boxes, activities: Activity, tasks: ListTodo, meetings: Video, calls: Phone, notes: StickyNote, reminders: BellRing,
  reports: BarChart3, users: UsersRound, settings: Settings2, support: LifeBuoy,
  'education/students': GraduationCap, 'education/applications': FileText, 'education/counseling': MessagesSquare, 'education/courses': BookOpen,
  'banking/customers': Landmark, 'banking/kyc': ShieldCheck, 'banking/loans': Banknote, 'banking/accounts': Wallet,
  'helpdesk/tickets': LifeBuoy, 'field-sales/orders': ShoppingCart, 'field-sales/targets': Target, 'field-sales/visits': MapPin,
  'healthcare/corporate-tieups': HeartHandshake, 'healthcare/insurance': ShieldPlus,
};
const PAGE_SIZE = 10;
const present = (value) => value !== undefined && value !== null && String(value).trim() !== '';
const pick = (row, keys) => {
  if (Array.isArray(row)) return undefined;
  const key = keys.find((candidate) => present(row?.[candidate]) && typeof row[candidate] !== 'object');
  return key ? row[key] : undefined;
};
const humanize = (value) => String(value ?? '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const statusTone = (value) => {
  const s = String(value || '').toLowerCase();
  if (/(^|\s)(active|new|open|approved|completed|won|paid|verified|enabled|converted|delivered)/.test(s)) return 'ok';
  if (/(progress|pending|scheduled|qualified|awaiting|review|proposal|contacted|negotiation)/.test(s)) return 'warn';
  if (/(inactive|closed|rejected|lost|suspended|failed|overdue|cancel|expired|blocked)/.test(s)) return 'bad';
  return 'info';
};
const money = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n) : String(value);
};
const shortDate = (value) => {
  if (!present(value)) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Pick readable fields from an API row of unknown shape. */
function describe(row, index) {
  if (Array.isArray(row)) return { key: index, primary: row[0], secondary: row[1], detail: row[1], status: row[2], updated: row[3], raw: row };
  return {
    key: row.id || row.lead_id || row.uuid || index,
    primary: pick(row, ['name', 'full_name', 'title', 'company_name', 'display_name', 'label', 'code']) || `Record ${index + 1}`,
    secondary: pick(row, ['email', 'code', 'phone', 'mobile', 'company_name']),
    owner: pick(row, ['owner_name', 'assigned_to_name', 'created_by_name']),
    detail: pick(row, ['category', 'type', 'industry', 'plan_name', 'city', 'organization']),
    amount: pick(row, ['amount', 'value', 'price', 'monthly_price']),
    status: pick(row, ['status', 'state', 'tenant_status']),
    updated: pick(row, ['updated_at', 'created_at', 'date', 'scheduled_at']),
    kind: pick(row, ['activity_type', 'type']),
    raw: row,
  };
}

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
  const title = propTitle || config.title || resolvedType.split('/').pop().replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  const subtitle = propSubtitle || config.subtitle || 'Workspace module data';
  const isSuper = config.isSuper || false;
  const isLeads = resolvedType === 'leads';
  const section = resolvedType.includes('/') ? humanize(resolvedType.split('/')[0]) : (isSuper ? 'Platform' : 'Workspace');
  const Icon = TYPE_ICONS[resolvedType] || Database;

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);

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

  useEffect(() => { setQuery(''); setStatusFilter(''); setOwnerFilter(''); setPage(1); }, [resolvedType]);
  useEffect(() => { setPage(1); }, [query, statusFilter, ownerFilter, sort]);

  const records = useMemo(() => rows.map((row, index) => describe(row, index)), [rows]);
  const facet = (field) => {
    const counts = new Map();
    records.forEach((record) => { const value = record[field]; if (present(value)) counts.set(String(value), (counts.get(String(value)) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  };
  const statusFacet = useMemo(() => facet('status'), [records]);
  const ownerFacet = useMemo(() => facet('owner').slice(0, 8), [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = records.filter((record) => {
      if (statusFilter && String(record.status) !== statusFilter) return false;
      if (ownerFilter && String(record.owner) !== ownerFilter) return false;
      if (!q) return true;
      const haystack = Array.isArray(record.raw) ? record.raw.join(' ') : Object.values(record.raw).filter((value) => typeof value !== 'object').join(' ');
      return haystack.toLowerCase().includes(q);
    });
    if (sort === 'name') return [...list].sort((a, b) => String(a.primary).localeCompare(String(b.primary)));
    if (sort === 'recent') return [...list].sort((a, b) => (new Date(b.updated).getTime() || 0) - (new Date(a.updated).getTime() || 0));
    return list;
  }, [records, query, statusFilter, ownerFilter, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const activePage = Math.min(page, pageCount);
  const shown = filtered.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);
  const hasOwner = records.some((record) => present(record.owner));
  const hasAmount = records.some((record) => present(record.amount));
  const hasDetail = records.some((record) => present(record.detail));
  const totalAmount = hasAmount ? filtered.reduce((sum, record) => sum + (Number(record.amount) || 0), 0) : 0;
  const filtersOn = Boolean(query || statusFilter || ownerFilter);

  const exportCsv = () => {
    const header = isLeads ? ['Name', 'Email', 'Phone', 'Lead Type', 'Source', 'Status', 'Updated'] : ['Name', 'Contact', 'Owner', 'Details', 'Amount', 'Status', 'Updated'];
    const lines = filtered.map((record) => {
      const r = record.raw;
      const cells = isLeads
        ? [r.name, r.email, r.phone, r.lead_type_name, r.source, r.status, r.updated_at]
        : [record.primary, record.secondary, record.owner, record.detail, record.amount, record.status, record.updated];
      return cells.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',');
    });
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resolvedType.replace(/\//g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (resolvedType === 'follow-ups') return <FollowUpsPage />;

  const facetList = (label, items, value, onChange, toneFor) => (
    <section className="dp-facet">
      <h3>{label}</h3>
      <ul>
        <li><button type="button" className={!value ? 'is-on' : ''} aria-pressed={!value} onClick={() => onChange('')}><span>All</span><b>{records.length}</b></button></li>
        {items.map(([name, count]) => (
          <li key={name}>
            <button type="button" className={value === name ? 'is-on' : ''} aria-pressed={value === name} onClick={() => onChange(value === name ? '' : name)}>
              <span>{toneFor && <i className={`dp-dot tone-${toneFor(name)}`} />}{humanize(name)}</span><b>{count}</b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="ui-page dp-page">
      <PageHeader
        crumbs={[section, title]}
        title={title}
        subtitle={subtitle}
        icon={Icon}
        actions={<>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={exportCsv} disabled={!filtered.length}><Download size={15} /> Export</button>
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => toast.info(`Adding a ${title.replace(/s$/, '').toLowerCase()} is not available from this list yet.`)}><Plus size={15} /> Add {title.replace(/s$/, '')}</button>
        </>}
      />

      <div className={`dp-layout ${statusFacet.length || ownerFacet.length ? '' : 'no-facets'}`}>
        {(statusFacet.length > 0 || ownerFacet.length > 0) && (
          <aside className="ui-card dp-facets" aria-label="Filters">
            <div className="dp-total"><small>Records</small><b>{filtered.length}</b><span>{filtersOn ? `of ${records.length}` : 'in total'}</span></div>
            {hasAmount && <div className="dp-total is-sub"><small>Total value</small><b>{money(totalAmount)}</b></div>}
            {statusFacet.length > 0 && facetList('Status', statusFacet, statusFilter, setStatusFilter, statusTone)}
            {hasOwner && ownerFacet.some(([, count]) => count > 1) && facetList('Owner', ownerFacet, ownerFilter, setOwnerFilter)}
          </aside>
        )}

        <section className="ui-card ui-card--flush dp-main">
          <div className="dp-toolbar">
            <label className="ui-search dp-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${title.toLowerCase()}…`} aria-label={`Search ${title.toLowerCase()}`} /></label>
            <div className="dp-toolbar-end">
              {filtersOn && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => { setQuery(''); setStatusFilter(''); setOwnerFilter(''); }}><X size={14} /> Clear filters</button>}
              <label className="dp-sort"><ArrowDownUp size={14} /><span className="sr-only">Sort</span>
                <select className="ui-select" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort records">
                  <option value="recent">Recently updated</option>
                  <option value="name">Name A–Z</option>
                  <option value="none">Original order</option>
                </select>
              </label>
            </div>
          </div>

          {loading ? (
            <div className="dp-empty">Loading…</div>
          ) : shown.length === 0 ? (
            <div className="dp-empty">
              <span className="dp-empty-icon"><Icon size={22} /></span>
              <strong>{records.length ? 'No records match these filters' : 'No records found'}</strong>
              <span>{records.length ? 'Try a different search or clear the filters.' : `${title} will appear here once they are added.`}</span>
            </div>
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table dp-table">
                <thead>
                  {isLeads ? (
                    <tr><th>Name</th><th>Email</th><th>Phone</th><th>Lead Type</th><th>Source</th><th>Status</th><th>Updated</th><th aria-label="Timeline" /></tr>
                  ) : (
                    <tr>
                      <th>{resolvedType === 'clients' ? 'Company' : resolvedType === 'deals' ? 'Deal' : resolvedType === 'team' ? 'Member' : 'Name'}</th>
                      {hasOwner && <th>Owner</th>}
                      {hasDetail && <th>Details</th>}
                      {hasAmount && <th className="dp-num">Amount</th>}
                      <th>Status</th>
                      <th>Updated</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {shown.map((record) => {
                    const r = record.raw;
                    if (isLeads) {
                      return (
                        <tr key={r.id || r.lead_id || record.key}>
                          <td><div className="dp-who"><Avatar name={r.name || '?'} /><b>{r.name}</b></div></td>
                          <td>{r.email || '—'}</td>
                          <td className="dp-nowrap">{r.phone || '—'}</td>
                          <td>{r.lead_type_name || '—'}</td>
                          <td>{r.source || '—'}</td>
                          <td><StatusChip tone={statusTone(r.status)} label={r.status || '—'} dot /></td>
                          <td className="dp-nowrap">{r.updated_at ? new Date(r.updated_at).toLocaleDateString() : '—'}</td>
                          <td><Link className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" to={`${leadsTimelineBase}/${r.id || r.lead_id}/timeline`} aria-label={`View ${r.name} activity timeline`} title="View lead activity"><Activity size={16} /></Link></td>
                        </tr>
                      );
                    }
                    const isMeeting = resolvedType === 'activities' && String(record.kind || '').trim().toLowerCase() === 'meeting';
                    return (
                      <tr key={record.key}>
                        <td>
                          <div className="dp-who">
                            <Avatar name={String(record.primary)} />
                            <div>
                              <b>{isMeeting ? <Link to="/module/meetings">{record.primary}</Link> : record.primary}</b>
                              {present(record.secondary) && <small>{record.secondary}</small>}
                            </div>
                          </div>
                        </td>
                        {hasOwner && <td className="dp-nowrap">{record.owner || '—'}</td>}
                        {hasDetail && <td>{present(record.detail) ? humanize(record.detail) : '—'}</td>}
                        {hasAmount && <td className="dp-num">{present(record.amount) ? money(record.amount) : '—'}</td>}
                        <td>{present(record.status) ? <StatusChip tone={statusTone(record.status)} label={humanize(record.status)} dot /> : '—'}</td>
                        <td className="dp-nowrap">{shortDate(record.updated)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!loading && filtered.length > PAGE_SIZE && (
            <nav className="dp-pages" aria-label="Pages">
              <span>Showing {(activePage - 1) * PAGE_SIZE + 1}–{Math.min(activePage * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
              <div>
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)}>Previous</button>
                {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" className={`ui-btn ui-btn--sm ${number === activePage ? 'ui-btn--secondary' : 'ui-btn--ghost'}`} aria-current={number === activePage ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>)}
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={activePage >= pageCount} onClick={() => setPage(activePage + 1)}>Next</button>
              </div>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}

export default DataPage;
