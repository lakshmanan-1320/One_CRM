import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import Sparkline from './Sparkline';
import { formatCount } from '../format';

/** KPI tile: icon, label, value, trend vs the previous 90 days and a weekly sparkline. */
export function KpiCard({ icon: Icon, label, value, trend, loading, style }) {
  if (loading) {
    return (
      <div className="dash-card dash-kpi is-loading" style={style} aria-busy="true">
        <span className="dash-skel dash-skel--tile" />
        <div className="dash-kpi-body">
          <span className="dash-skel dash-skel--line" />
          <span className="dash-skel dash-skel--value" />
        </div>
      </div>
    );
  }

  const change = trend?.trend;
  const hasTrend = typeof change === 'number' && Number.isFinite(change);
  const down = hasTrend && change < 0;

  return (
    <div className="dash-card dash-kpi" style={style}>
      <span className="dash-kpi-icon" aria-hidden="true">
        <Icon size={20} strokeWidth={1.8} />
      </span>
      <div className="dash-kpi-body">
        <span className="dash-kpi-label">{label}</span>
        <strong className="dash-kpi-value">{formatCount(value)}</strong>
      </div>
      <Sparkline values={trend?.spark} />
      {hasTrend ? (
        <span className={`dash-kpi-trend ${down ? 'is-down' : ''}`}>
          {down ? <TrendingDown size={14} strokeWidth={2} /> : <TrendingUp size={14} strokeWidth={2} />}
          <b>{change > 0 ? '+' : change < 0 ? '−' : ''}{Math.abs(change)}%</b>
          <span>vs last quarter</span>
        </span>
      ) : null}
    </div>
  );
}

export default KpiCard;
