import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useNavigate, useLocation } from 'react-router-dom';
import './styles.css';
import { api, isTokenValid } from './services/api';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';

function App() {
  const [auth, setAuth] = useState(() => {
    if (!isTokenValid()) {
      localStorage.removeItem('crm_session');
      localStorage.removeItem('crm_access_token');
      return null;
    }
    return JSON.parse(localStorage.getItem('crm_session') || 'null');
  });

  return auth ? (
    <Shell
      auth={auth}
      onLogout={() => {
        localStorage.removeItem('crm_session');
        localStorage.removeItem('crm_access_token');
        setAuth(null);
      }}
    />

  ) : (
    <Login
      onLogin={(x) => {
        localStorage.setItem('crm_session', JSON.stringify(x));
        setAuth(x);
      }}
    />
  );
}

function Login({ onLogin }) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const d = await api.login(form);
      onLogin(d);
    } catch (err) {
      setError(err.message || 'Unable to login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-art">
        <div className="brand">
          <span className="logo">O</span>
          <b>One CRM</b>
        </div>
        <div className="hero-copy">
          <span className="eyebrow">MULTI-TENANT CRM PLATFORM</span>
          <h1>One workspace for every team.</h1>
          <p>Manage leads, customers, deals, activities and industry workflows from one secure CRM.</p>
          <div className="mini-stats">
            <span><b>4</b> panels</span>
            <span><b>3+</b> industries</span>
            <span><b>∞</b> roles</span>
          </div>
        </div>
      </div>
      <form className="login-card" onSubmit={submit}>
        <div>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to One CRM</h2>
          <p className="muted">Your role automatically determines your workspace.</p>
        </div>
        <label>
          Email
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@company.com"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••••"
            required
          />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="primary wide" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="login-note">Super Admin · Client Admin · Manager · Employee</div>
      </form>
    </div>
  );
}

function Shell({ auth, onLogout }) {
  const loc = useLocation();
  const nav = useNavigate();
  const [me, setMe] = useState(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    api.panel().then(setMe).catch((err) => {
      console.warn('Session expired or token invalid, redirecting to login...', err);
      onLogout();
    });
  }, []);


  const panel = me?.panel || auth.panel || 'employee';
  const navigation = me?.navigation || [];
  const panelTitle =
    panel === 'super_admin'
      ? 'Super Admin'
      : panel === 'client_admin'
        ? 'Client Admin'
        : panel[0].toUpperCase() + panel.slice(1);

  const activePageTitle = pageTitle(loc.pathname, panelTitle);

  return (
    <div className={'app ' + (collapsed ? 'collapsed' : '')}>
      <Sidebar
        navigation={navigation}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        activePath={loc.pathname}
        user={auth.user}
        panelTitle={panelTitle}
        onLogout={onLogout}
        onNavigate={(path) => nav(path)}
      />

      <main className="main">
        <Navbar
          user={auth.user}
          tenant={auth.tenant}
          panelTitle={panelTitle}
          pageTitle={activePageTitle}
        />
        <div className="content">
          <Page path={loc.pathname} panel={panel} auth={auth} />
        </div>
      </main>
    </div>
  );
}

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const pageTitle = (p, panel) => p === '/' ? 'Dashboard' : p.split('/')[2] ? p.split('/')[2].replace(/-/g, ' ') : p.split('/')[2] || p.split('/')[1]?.replace(/-/g, ' ') || panel;
function Page({ path, panel, auth }) { if (path === '/') return <Dashboard panel={panel} auth={auth} />; const key = path.split('/')[2] || path.split('/')[1]; if (key === 'leads') return <DataPage title="Leads" subtitle="Capture, assign and move prospects through your pipeline." type="leads" />; if (key === 'contacts') return <DataPage title="Contacts" subtitle="Centralize customer conversations and relationship history." type="contacts" />; if (key === 'deals') return <DataPage title="Deals" subtitle="Track pipeline value, stages and expected revenue." type="deals" />; if (key === 'team') return <DataPage title="Team Members" subtitle="Manage reporting lines, workload and assignments." type="team" />; if (key === 'clients') return <DataPage title="Clients" subtitle="Manage all companies using the CRM platform." type="clients" super />; if (key === 'billing') return <DataPage title="Billing" subtitle="Plans, subscriptions and payment records." type="billing" super />; if (key === 'modules') return <DataPage title="Industry Modules" subtitle="Control modules and tenant feature access." type="modules" super />; if (key === 'activities') return <DataPage title="Activities" subtitle="Tasks, calls, meetings and follow-ups." type="activities" />; if (key === 'reports') return <DataPage title="Reports & Analytics" subtitle="Performance insights for your workspace." type="reports" />; return <DataPage title={key.replace(/-/g, ' ')} subtitle="Workspace module" type="generic" /> }
function Dashboard({ panel, auth }) { const [data, setData] = useState(null); useEffect(() => { api.dashboard().then(setData).catch(() => { }) }, []); const w = data?.widgets || {}; const stats = panel === 'super_admin' ? [['Total clients', w.clients?.total ?? '—', 'Platform'], ['Active clients', w.clients?.active ?? '—', 'Healthy'], ['Total users', w.users ?? '—', 'Across tenants'], ['Active subscriptions', w.activeSubscriptions ?? '—', 'Current']] : [['Total leads', w.total_leads ?? '—', 'This workspace'], ['Open deals', w.open_deals ?? '—', 'Pipeline'], ['Open tasks', w.open_tasks ?? '—', 'Needs attention'], ['Calls today', w.calls_today ?? '—', 'Activity']]; return <><section className="welcome"><div><span className="eyebrow">{panel.replace('_', ' ').toUpperCase()} PANEL</span><h1>Good afternoon, {auth.user?.name?.split(' ')[0] || 'there'}.</h1><p>Here is what's happening across your workspace today.</p></div><button className="primary">+ Create new</button></section><div className="stats">{stats.map((s, i) => <div className="stat" key={s[0]}><div className="stat-icon">{['↗', '◫', '✓', '☎'][i]}</div><div><span>{s[0]}</span><strong>{s[1]}</strong><small>{s[2]}</small></div></div>)}</div><div className="grid-main"><div className="card chart-card"><div className="card-head"><div><h3>Pipeline overview</h3><span>Performance over the last 30 days</span></div><button className="select">Last 30 days⌄</button></div><div className="chart"><div className="bars">{[42, 58, 48, 72, 65, 84, 68, 92, 75, 88, 70, 96].map((v, i) => <div className="bar-wrap" key={i}><div className="bar" style={{ height: v + '%' }}></div><small>{['M', 'T', 'W', 'T', 'F', 'S', 'M', 'T', 'W', 'T', 'F', 'S'][i]}</small></div>)}</div></div></div><div className="card"><div className="card-head"><div><h3>Today</h3><span>Your priority activity</span></div><button className="more">•••</button></div><div className="timeline"><Item icon="✓" title="Follow up with new leads" meta="12 tasks · Due today" /><Item icon="☎" title="Client calls" meta="4 scheduled" /><Item icon="◷" title="Team meetings" meta="2 upcoming" /></div></div></div><div className="card table-card"><div className="card-head"><div><h3>Recent activity</h3><span>Latest updates in your workspace</span></div><button className="ghost">View all</button></div><table><thead><tr><th>Activity</th><th>Owner</th><th>Status</th><th>Time</th></tr></thead><tbody><tr><td><b>New lead added</b><span>Website enquiry</span></td><td>Sales Team</td><td><span className="pill green">New</span></td><td>10 min ago</td></tr><tr><td><b>Deal moved</b><span>Proposal → Negotiation</span></td><td>Arun Kumar</td><td><span className="pill blue">Updated</span></td><td>32 min ago</td></tr><tr><td><b>Task completed</b><span>Customer callback</span></td><td>Meera</td><td><span className="pill">Done</span></td><td>1 hr ago</td></tr></tbody></table></div></> }
function Item({ icon, title, meta }) { return <div className="timeline-item"><span className="circle">{icon}</span><div><b>{title}</b><span>{meta}</span></div><em>›</em></div> }
function DataPage({ title, subtitle, type, super: sup }) { const [rows, setRows] = useState([]), [loading, setLoading] = useState(true); useEffect(() => { api.list(type).then(setRows).catch(() => setRows([])).finally(() => setLoading(false)) }, [type]); const fallback = { leads: [['Website enquiry', 'Rahul Nair', 'New', 'Today'], ['Referral', 'Anjali Menon', 'Qualified', 'Yesterday'], ['Facebook campaign', 'Vishnu K', 'Contacted', '2 days ago']], contacts: [['Anjali Menon', 'anjali@example.com', 'Customer', 'Active'], ['Rahul Nair', 'rahul@example.com', 'Lead', 'Active'], ['Vishnu K', 'vishnu@example.com', 'Prospect', 'New']], deals: [['Enterprise renewal', '₹ 4,80,000', 'Negotiation', 'Arun'], ['Starter plan', '₹ 1,20,000', 'Proposal', 'Meera'], ['Education package', '₹ 2,40,000', 'Qualified', 'Rahul']], team: [['Arun Kumar', 'Sales Manager', '12 leads', 'Active'], ['Meera Thomas', 'Team Lead', '8 leads', 'Active'], ['Rahul Nair', 'Employee', '5 leads', 'Active']], clients: [['Acme Technologies', 'Standard', '42 users', 'Active'], ['Northstar Education', 'Premium', '86 users', 'Active'], ['Greenfield Finance', 'Enterprise', '124 users', 'Active']], billing: [['Starter', '₹ 999 / mo', '50 users', 'Active'], ['Standard', '₹ 2,999 / mo', '200 users', 'Active'], ['Enterprise', 'Custom', 'Unlimited', 'Active']], modules: [['Sales CRM', 'Core', 'Enabled', 'All tenants'], ['Education CRM', 'Industry', 'Available', 'Optional'], ['Bank CRM', 'Industry', 'Available', 'Optional']], activities: [['Follow up with Rahul', 'Task', 'Today', 'Open'], ['Demo meeting', 'Meeting', 'Today', 'Scheduled'], ['Customer call', 'Call', 'Tomorrow', 'Scheduled']] }[type] || []; const display = rows.length ? rows.slice(0, 8).map(r => Object.values(r).slice(0, 4)) : fallback; return <><section className="page-head"><div><span className="eyebrow">{sup ? 'PLATFORM' : 'WORKSPACE'}</span><h1>{title}</h1><p>{subtitle}</p></div><button className="primary">+ Add {title.replace(/s$/, '')}</button></section><div className="toolbar"><div className="search">⌕ <input placeholder={'Search ' + title.toLowerCase() + '…'} /></div><button className="filter">Filter⌄</button><button className="filter">Export</button></div><div className="card table-card"><table><thead><tr><th>{type === 'clients' ? 'Company' : type === 'deals' ? 'Deal' : type === 'team' ? 'Member' : 'Name'}</th><th>Details</th><th>Status</th><th>Updated</th></tr></thead><tbody>{loading ? <tr><td colSpan="4" className="empty">Loading…</td></tr> : display.map((r, i) => <tr key={i}><td><b>{r[0]}</b><span>{r[1]}</span></td><td>{r[1]}</td><td><span className={'pill ' + (String(r[2]).toLowerCase().includes('active') || String(r[2]).toLowerCase() === 'new' ? 'green' : 'blue')}>{r[2]}</span></td><td>{r[3]}</td></tr>)}</tbody></table></div></> }

createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
