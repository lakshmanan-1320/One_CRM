import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CircleCheck,
  Layers,
  ListChecks,
  PhoneCall,
  RotateCw,
  TrendingUp,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { flattenNavigation } from '../utils/navigation';
import DashboardHero from '../features/dashboard/components/DashboardHero';
import KpiCard from '../features/dashboard/components/KpiCard';
import PipelineChart from '../features/dashboard/components/PipelineChart';
import TodayPanel from '../features/dashboard/components/TodayPanel';
import RecentActivityTable from '../features/dashboard/components/RecentActivityTable';
import MiniCalendar from '../features/dashboard/components/MiniCalendar';
import { formatCount } from '../features/dashboard/format';
import '../styles/dashboard.css';

const CALENDAR_FALLBACKS = ['/module/meetings', '/module/tasks'];

/** KPI definitions per panel: widget value + trend key from GET /dashboard. */
function kpisFor(isPlatform, widgets = {}, trends = {}) {
  if (isPlatform) {
    return [
      { icon: Users, label: 'Total Clients', value: widgets.clients?.total, trend: trends.clients_total },
      { icon: CircleCheck, label: 'Active Clients', value: widgets.clients?.active, trend: trends.clients_active },
      { icon: User, label: 'Total Users', value: widgets.users, trend: trends.users },
      { icon: Layers, label: 'Subscriptions', value: widgets.activeSubscriptions, trend: trends.subscriptions },
    ];
  }
  return [
    { icon: TrendingUp, label: 'Total Leads', value: widgets.total_leads, trend: trends.leads },
    { icon: Briefcase, label: 'Open Deals', value: widgets.open_deals, trend: trends.deals },
    { icon: ListChecks, label: 'Open Tasks', value: widgets.open_tasks, trend: trends.tasks },
    { icon: PhoneCall, label: 'Calls Today', value: widgets.calls_today, trend: trends.calls },
  ];
}

function heroSubline(isPlatform, data) {
  if (!data) return 'Here is what is happening across your workspace today.';
  const w = data.widgets || {};
  if (isPlatform) {
    const open = data.today?.length || 0;
    return open
      ? `${formatCount(w.clients?.active)} active clients · ${open} open ${open === 1 ? 'ticket needs' : 'tickets need'} attention.`
      : `${formatCount(w.clients?.active)} active clients and no open tickets waiting on you.`;
  }
  const tasks = Number(w.open_tasks) || 0;
  const calls = Number(w.calls_today) || 0;
  return `You have ${formatCount(tasks)} open ${tasks === 1 ? 'task' : 'tasks'} and ${formatCount(calls)} ${calls === 1 ? 'call' : 'calls'} logged today.`;
}

export function DashboardPage() {
  const { user, isTenant, navigation } = useAuth();
  const isPlatform = !isTenant;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    api.dashboard()
      .then((result) => { if (!cancelled) setData(result || {}); })
      .catch((err) => {
        console.warn('Failed to load dashboard widgets:', err);
        if (!cancelled) setFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => load(), [load]);

  // Only link to pages the user's navigation grants.
  const allowedPaths = useMemo(() => flattenNavigation(navigation || []).map((page) => page.path), [navigation]);
  const allowed = useCallback(
    (path) => allowedPaths.some((p) => p === path || p.startsWith(`${path}/`) || p.startsWith(`${path}?`)),
    [allowedPaths],
  );

  const todayPath = isPlatform ? '/platform/tickets' : '/module/tasks';
  const activityPath = isPlatform ? '/platform/audit-logs' : '/module/leads';
  const calendarPath = isPlatform ? '/platform/meetings' : '/module/calendar';
  const kpis = kpisFor(isPlatform, data?.widgets, data?.trends);

  return (
    <div className="dash">
      <DashboardHero user={user} navigation={navigation || []} subline={heroSubline(isPlatform, data)} />

      {failed && (
        <div className="dash-alert" role="alert">
          <span>Dashboard data could not be loaded.</span>
          <button type="button" onClick={load}>
            <RotateCw size={14} /> Retry
          </button>
        </div>
      )}

      <div className="dash-kpis">
        {kpis.map((kpi, i) => (
          <KpiCard key={kpi.label} {...kpi} loading={loading} style={{ '--i': i }} />
        ))}
      </div>

      <div className="dash-grid">
        <PipelineChart series={data?.series} loading={loading} />
        <TodayPanel
          items={data?.today || []}
          loading={loading}
          viewAllPath={allowed(todayPath) ? todayPath : null}
          emptyText={isPlatform ? 'No open tickets are waiting.' : 'No open tasks are due.'}
        />
        <RecentActivityTable
          rows={data?.recent || []}
          loading={loading}
          viewAllPath={allowed(activityPath) ? activityPath : null}
        />
        <MiniCalendar
          events={data?.calendar || []}
          loading={loading}
          viewAllPath={[calendarPath, ...CALENDAR_FALLBACKS].find(allowed) || null}
        />
      </div>
    </div>
  );
}

export default DashboardPage;
