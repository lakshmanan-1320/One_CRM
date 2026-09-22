import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Layers,
  CheckCircle2,
  PhoneCall,
  Clock,
  ChevronRight,
  Plus,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

function Item({ icon: Icon, title, meta }) {
  return (
    <div className="timeline-item">
      <span className="circle">
        <Icon size={14} />
      </span>
      <div>
        <b>{title}</b>
        <span>{meta}</span>
      </div>
      <em>
        <ChevronRight size={14} />
      </em>
    </div>
  );
}

export function DashboardPage() {
  const { user, panel } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.dashboard()
      .then(setData)
      .catch((err) => console.warn('Failed to load dashboard widgets:', err));
  }, []);

  const w = data?.widgets || {};
  const currentPanel = panel || 'employee';

  const stats =
    currentPanel === 'super_admin'
      ? [
          ['Total clients', w.clients?.total ?? '—', 'Platform'],
          ['Active clients', w.clients?.active ?? '—', 'Healthy'],
          ['Total users', w.users ?? '—', 'Across tenants'],
          ['Active subscriptions', w.activeSubscriptions ?? '—', 'Current'],
        ]
      : [
          ['Total leads', w.total_leads ?? '—', 'This workspace'],
          ['Open deals', w.open_deals ?? '—', 'Pipeline'],
          ['Open tasks', w.open_tasks ?? '—', 'Needs attention'],
          ['Calls today', w.calls_today ?? '—', 'Activity'],
        ];

  const STAT_ICONS = [TrendingUp, Layers, CheckCircle2, PhoneCall];

  return (
    <>
      <section className="welcome">
        <div>
          <span className="eyebrow">
            {currentPanel.replace('_', ' ').toUpperCase()} PANEL
          </span>
          <h1>Good afternoon, {user?.name?.split(' ')[0] || 'there'}.</h1>
          <p>Here is what's happening across your workspace today.</p>
        </div>
        <button className="primary">
          <Plus size={16} />
          <span>Create new</span>
        </button>
      </section>

      <div className="stats">
        {stats.map((s, i) => {
          const IconComp = STAT_ICONS[i] || TrendingUp;
          return (
            <div className="stat" key={s[0]}>
              <div className="stat-icon">
                <IconComp size={20} />
              </div>
              <div>
                <span>{s[0]}</span>
                <strong>{s[1]}</strong>
                <small>{s[2]}</small>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid-main">
        <div className="card chart-card">
          <div className="card-head">
            <div>
              <h3>Pipeline overview</h3>
              <span>Performance over the last 30 days</span>
            </div>
            <button className="select">Last 30 days</button>
          </div>
          <div className="chart">
            <div className="bars">
              {[42, 58, 48, 72, 65, 84, 68, 92, 75, 88, 70, 96].map((v, i) => (
                <div className="bar-wrap" key={i}>
                  <div className="bar" style={{ height: v + '%' }}></div>
                  <small>
                    {['M', 'T', 'W', 'T', 'F', 'S', 'M', 'T', 'W', 'T', 'F', 'S'][i]}
                  </small>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Today</h3>
              <span>Your priority activity</span>
            </div>
            <button className="more">•••</button>
          </div>
          <div className="timeline">
            <Item icon={CheckCircle2} title="Follow up with new leads" meta="12 tasks · Due today" />
            <Item icon={PhoneCall} title="Client calls" meta="4 scheduled" />
            <Item icon={Calendar} title="Team meetings" meta="2 upcoming" />
          </div>
        </div>
      </div>

      <div className="card table-card">
        <div className="card-head">
          <div>
            <h3>Recent activity</h3>
            <span>Latest updates in your workspace</span>
          </div>
          <button className="ghost">View all</button>
        </div>
        <table>
          <thead>
            <tr>
              <th>Activity</th>
              <th>Owner</th>
              <th>Status</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>New lead added</b>
                <span>Website enquiry</span>
              </td>
              <td>Sales Team</td>
              <td>
                <span className="pill green">New</span>
              </td>
              <td>10 min ago</td>
            </tr>
            <tr>
              <td>
                <b>Deal moved</b>
                <span>Proposal → Negotiation</span>
              </td>
              <td>Arun Kumar</td>
              <td>
                <span className="pill blue">Updated</span>
              </td>
              <td>32 min ago</td>
            </tr>
            <tr>
              <td>
                <b>Task completed</b>
                <span>Customer callback</span>
              </td>
              <td>Meera</td>
              <td>
                <span className="pill">Done</span>
              </td>
              <td>1 hr ago</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

export default DashboardPage;
