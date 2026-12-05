import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  PieChart,
  CalendarRange,
  Building2,
  Users,
  Target,
  Handshake,
  CreditCard,
  ShieldCheck,
  PauseCircle,
  AlertTriangle,
} from 'lucide-react';
import api from '../services/api';
import PageHeader from '../components/ui/PageHeader';
import SegmentedTabs from '../components/ui/SegmentedTabs';
import UiEmpty from '../components/ui/UiEmpty';
import { Sparkline } from '../features/dashboard/components/Sparkline';
import { formatCount, monthShort, monthLong } from '../features/dashboard/format';
import './reports.css';

const RANGES = [
  { value: 3, label: '3M' },
  { value: 6, label: '6M' },
  { value: 12, label: '12M' },
];

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);
const show = (value) => (num(value) === null ? '—' : formatCount(num(value)));
const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);

function Delta({ value, suffix = '%' }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="rp-delta is-flat">—</span>;
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`rp-delta ${up ? 'is-up' : 'is-down'}`}>
      <Icon size={12} aria-hidden="true" />
      {up ? '+' : ''}
      {Math.round(value)}
      {suffix}
    </span>
  );
}

/** Grouped monthly bars, one pair per month. */
function GrowthBars({ keys, points }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...points.flatMap((p) => keys.map((k) => Number(p[k.key]) || 0)));
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => Math.round(max * f));

  return (
    <div className="rp-bars" onMouseLeave={() => setActive(null)}>
      <div className="rp-bars-y" aria-hidden="true">
        {ticks.map((t, i) => <span key={i}>{formatCount(t)}</span>)}
      </div>
      <div className="rp-bars-plot" role="img" aria-label={`Monthly ${keys.map((k) => k.label).join(' and ')}`}>
        {points.map((p, i) => (
          <button
            type="button"
            key={p.month}
            className={`rp-bars-col ${active === i ? 'is-active' : ''}`}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            aria-label={`${monthLong(p.month)}: ${keys.map((k) => `${k.label} ${p[k.key] ?? 0}`).join(', ')}`}
          >
            <span className="rp-bars-pair">
              {keys.map((k, ki) => (
                <i
                  key={k.key}
                  className={`rp-bar rp-bar--${ki}`}
                  style={{ height: `${((Number(p[k.key]) || 0) / max) * 100}%` }}
                />
              ))}
            </span>
            <small>{monthShort(p.month)}</small>
            {active === i && (
              <span className={`rp-tip ${i > points.length / 2 ? 'is-left' : ''}`} role="status">
                <b>{monthLong(p.month)}</b>
                {keys.map((k, ki) => (
                  <span key={k.key}>
                    <i className={`rp-dot rp-dot--${ki}`} />
                    {k.label}
                    <em>{formatCount(p[k.key] ?? 0)}</em>
                  </span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Donut built from stroke-dasharray arcs. */
function Donut({ segments, total, label }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="rp-donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={label}>
        <circle cx="70" cy="70" r={R} className="rp-donut-track" />
        {total > 0 && segments.filter((s) => s.value > 0).map((s) => {
          const length = (s.value / total) * C;
          const el = (
            <circle
              key={s.key}
              cx="70"
              cy="70"
              r={R}
              className={`rp-donut-seg rp-tone--${s.tone}`}
              strokeDasharray={`${Math.max(0, length - 2)} ${C}`}
              strokeDashoffset={-offset}
            />
          );
          offset += length;
          return el;
        })}
      </svg>
      <div className="rp-donut-center">
        <b>{formatCount(total)}</b>
        <span>clients</span>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const [report, setReport] = useState(null);
  const [series, setSeries] = useState(null);
  const [trends, setTrends] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState(6);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedAt, setLoadedAt] = useState(null);

  useEffect(() => {
    let mounted = true;

    const loadReport = async () => {
      try {
        setLoading(true);
        setError('');

        const result = await api.getPlatformReport();

        if (mounted) {
          setReport(result?.widgets ?? null);
          setSeries(result?.series ?? null);
          setTrends(result?.trends ?? {});
          setLoadedAt(new Date());
        }
      } catch (err) {
        if (mounted) {
          setError(
            err.response?.data?.message ||
              err.message ||
              'Unable to load platform reports.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadReport();

    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  const keys = series?.keys || [];
  const allPoints = series?.points || [];
  const points = useMemo(() => allPoints.slice(-range), [allPoints, range]);
  const previous = useMemo(
    () => (allPoints.length >= range * 2 ? allPoints.slice(-range * 2, -range) : null),
    [allPoints, range]
  );

  const totals = keys.map((k) => {
    const current = sum(points, k.key);
    const before = previous ? sum(previous, k.key) : null;
    return {
      ...k,
      current,
      delta: before ? ((current - before) / before) * 100 : null,
    };
  });

  const clientsTotal = num(report?.clients?.total) ?? 0;
  const clientsActive = num(report?.clients?.active) ?? 0;
  const clientsSuspended = num(report?.clients?.suspended) ?? 0;
  const clientsOther = Math.max(0, clientsTotal - clientsActive - clientsSuspended);
  const statusSegments = [
    { key: 'active', label: 'Active', value: clientsActive, tone: 'ok', icon: ShieldCheck },
    { key: 'suspended', label: 'Suspended', value: clientsSuspended, tone: 'bad', icon: PauseCircle },
    { key: 'other', label: 'Other / onboarding', value: clientsOther, tone: 'muted', icon: Building2 },
  ];
  const pct = (value) => (clientsTotal > 0 ? Math.round((value / clientsTotal) * 100) : 0);

  const metrics = report
    ? [
        { key: 'clients_total', label: 'Total clients', value: report.clients?.total, description: 'All registered clients', icon: Building2 },
        { key: 'clients_active', label: 'Active clients', value: report.clients?.active, description: 'Clients currently active', icon: ShieldCheck },
        { key: 'clients_suspended', label: 'Suspended clients', value: report.clients?.suspended, description: 'Clients currently suspended', icon: PauseCircle },
        { key: 'users', label: 'Platform users', value: report.users, description: 'Users reported by the dashboard API', icon: Users },
        { key: 'leads', label: 'Leads', value: report.leads, description: 'Leads reported by the dashboard API', icon: Target },
        { key: 'deals', label: 'Deals', value: report.deals, description: 'Deals reported by the dashboard API', icon: Handshake },
        { key: 'subscriptions', label: 'Active subscriptions', value: report.activeSubscriptions, description: 'Subscriptions currently active', icon: CreditCard },
      ]
    : [];

  const ratios = [
    { label: 'Users per client', value: clientsTotal && num(report?.users) !== null ? (num(report.users) / clientsTotal).toFixed(1) : '—' },
    { label: 'Subscriptions per client', value: clientsTotal && num(report?.activeSubscriptions) !== null ? (num(report.activeSubscriptions) / clientsTotal).toFixed(1) : '—' },
    { label: 'Active rate', value: clientsTotal ? `${pct(clientsActive)}%` : '—' },
    { label: 'Deal conversion', value: num(report?.leads) && num(report?.deals) !== null ? `${Math.round((num(report.deals) / num(report.leads)) * 100)}%` : '—' },
  ];

  const breakdown = [...points].reverse().map((p, i, arr) => {
    const prior = arr[i + 1];
    const first = keys[0]?.key;
    const change = prior && first && Number(prior[first]) ? ((Number(p[first]) - Number(prior[first])) / Number(prior[first])) * 100 : null;
    return { ...p, change };
  });
  const breakdownMax = Math.max(1, ...points.map((p) => keys.reduce((t, k) => t + (Number(p[k.key]) || 0), 0)));

  return (
    <div className="ui-page rp-page">
      <PageHeader
        variant="split"
        icon={BarChart3}
        crumbs={['Platform', 'Reports & analytics']}
        title="Reports & analytics"
        subtitle="Current overview of platform activity and client status."
        actions={(
          <button
            type="button"
            className="ui-btn ui-btn--secondary"
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        )}
        context={(
          <div className="rp-context">
            <span className="rp-context-label"><CalendarRange size={14} /> Reporting window</span>
            <SegmentedTabs size="sm" label="Reporting window" value={range} onChange={setRange} options={RANGES} />
            <small>{loadedAt ? `Updated ${loadedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Loading…'}</small>
          </div>
        )}
      />

      {loading && !report ? (
        <div className="rp-skeleton" aria-busy="true">
          <span /><span /><span />
        </div>
      ) : error ? (
        <div className="ui-card rp-error" role="alert">
          <AlertTriangle size={18} />
          <div>
            <b>Reports could not load</b>
            <span>{error}</span>
          </div>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setReloadKey((k) => k + 1)}>Try again</button>
        </div>
      ) : !report ? (
        <div className="ui-card"><UiEmpty icon={BarChart3} title="No report data" text="No report data is available." /></div>
      ) : (
        <>
          <div className="rp-top">
            <section className="ui-card rp-growth">
              <header className="rp-growth-head">
                <div>
                  <h2>Platform growth</h2>
                  <span>Monthly totals, last {range} months</span>
                </div>
                <div className="rp-growth-totals">
                  {totals.map((t, i) => (
                    <div key={t.key} className="rp-total">
                      <span><i className={`rp-dot rp-dot--${i}`} />{t.label}</span>
                      <b>{formatCount(t.current)}</b>
                      <Delta value={t.delta} />
                    </div>
                  ))}
                </div>
              </header>
              {points.length && keys.length ? (
                <GrowthBars keys={keys} points={points} />
              ) : (
                <UiEmpty icon={BarChart3} title="No activity yet" text="Monthly totals appear here once records are created." />
              )}
              {previous === null && points.length > 0 && (
                <p className="rp-footnote">Change vs. the previous period appears when {range * 2} months of history exist.</p>
              )}
            </section>

            <section className="ui-card rp-status">
              <header className="ui-card-head">
                <div>
                  <h3><PieChart size={16} /> Client status</h3>
                  <span className="ui-muted">Share of {formatCount(clientsTotal)} registered clients</span>
                </div>
              </header>
              <Donut segments={statusSegments} total={clientsTotal} label={`Client status: ${statusSegments.map((s) => `${s.label} ${s.value}`).join(', ')}`} />
              <ul className="rp-legend">
                {statusSegments.map((s) => (
                  <li key={s.key}>
                    <span className={`rp-legend-icon rp-tone--${s.tone}`}><s.icon size={14} /></span>
                    <span className="rp-legend-label">{s.label}</span>
                    <b>{formatCount(s.value)}</b>
                    <em>{pct(s.value)}%</em>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="ui-card ui-card--flush rp-ledger">
            <header className="rp-section-head">
              <div>
                <h3>Key metrics</h3>
                <span className="ui-muted">Live counts with an 8-week trend where available</span>
              </div>
            </header>
            <ul className="rp-ledger-list">
              {metrics.map((m) => {
                const trend = trends?.[m.key];
                return (
                  <li key={m.key}>
                    <span className="rp-ledger-icon"><m.icon size={16} /></span>
                    <div className="rp-ledger-text">
                      <b>{m.label}</b>
                      <small>{m.description}</small>
                    </div>
                    <div className="rp-ledger-spark">{trend?.spark ? <Sparkline values={trend.spark} /> : null}</div>
                    <div className="rp-ledger-value">
                      <strong>{show(m.value)}</strong>
                      {trend ? <Delta value={Number(trend.trend)} /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="rp-bottom">
            <section className="ui-card ui-card--flush rp-breakdown">
              <header className="rp-section-head">
                <div>
                  <h3>Monthly breakdown</h3>
                  <span className="ui-muted">Newest first</span>
                </div>
              </header>
              {breakdown.length ? (
                <div className="rp-table-wrap">
                  <table className="ui-table">
                    <thead>
                      <tr>
                        <th>Month</th>
                        {keys.map((k) => <th key={k.key} className="rp-num">{k.label}</th>)}
                        <th>Mix</th>
                        <th className="rp-num">MoM ({keys[0]?.label})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {breakdown.map((row) => {
                        const rowTotal = keys.reduce((t, k) => t + (Number(row[k.key]) || 0), 0);
                        return (
                          <tr key={row.month}>
                            <td><b className="rp-month">{monthLong(row.month)}</b></td>
                            {keys.map((k) => <td key={k.key} className="rp-num">{formatCount(row[k.key] ?? 0)}</td>)}
                            <td>
                              <span className="rp-mix" style={{ width: `${(rowTotal / breakdownMax) * 100}%` }}>
                                {keys.map((k, ki) => (
                                  <i
                                    key={k.key}
                                    className={`rp-mix-part rp-dot--${ki}`}
                                    style={{ flexGrow: Number(row[k.key]) || 0 }}
                                  />
                                ))}
                              </span>
                            </td>
                            <td className="rp-num"><Delta value={row.change} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <UiEmpty icon={CalendarRange} title="No monthly data" text="Breakdown appears once activity is recorded." />
              )}
            </section>

            <section className="ui-card rp-ratios">
              <header className="ui-card-head">
                <div>
                  <h3>Health ratios</h3>
                  <span className="ui-muted">Derived from the live counts</span>
                </div>
              </header>
              <dl>
                {ratios.map((r) => (
                  <div key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
