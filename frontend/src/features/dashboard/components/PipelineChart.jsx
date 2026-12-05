import React, { useId, useMemo, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import EmptyState from './EmptyState';
import { formatCount, monthLong, monthShort } from '../format';

const W = 700;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 26, left: 36 };
const SERIES_STYLE = [
  { stroke: 'var(--series-a)', width: 2.6, fill: 'var(--series-a-fill)', fillOpacity: 0.45 },
  { stroke: 'var(--series-b)', width: 2.2, fill: 'var(--series-b)', fillOpacity: 0.25 },
];
const RANGES = [
  { value: 12, label: 'Last 12 months' },
  { value: 6, label: 'Last 6 months' },
];

/** Rounds the axis maximum up to a readable step (1, 2, 2.5 or 5 x 10^n). */
function niceMax(value) {
  if (value <= 4) return 4;
  const rough = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude >= rough) * magnitude;
  return step * 4;
}

/** Smooth path through points using a monotone-ish cubic curve. */
function smoothPath(points) {
  if (!points.length) return '';
  return points.reduce((path, [x, y], i) => {
    if (i === 0) return `M${x} ${y}`;
    const [px, py] = points[i - 1];
    const cx = (px + x) / 2;
    return `${path} C${cx} ${py} ${cx} ${y} ${x} ${y}`;
  }, '');
}

export function PipelineChart({ series, loading }) {
  const uid = useId().replace(/:/g, '');
  const [range, setRange] = useState(12);
  const [active, setActive] = useState(null);
  const svgRef = useRef(null);

  const keys = series?.keys || [];
  const points = useMemo(() => (series?.points || []).slice(-range), [series, range]);

  const geometry = useMemo(() => {
    if (!points.length || !keys.length) return null;
    const max = niceMax(Math.max(1, ...points.flatMap((p) => keys.map((k) => Number(p[k.key]) || 0))));
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const x = (i) => PAD.left + (points.length === 1 ? innerW / 2 : (innerW * i) / (points.length - 1));
    const y = (v) => PAD.top + innerH * (1 - (Number(v) || 0) / max);
    const lines = keys.map((k) => {
      const coords = points.map((p, i) => [Number(x(i).toFixed(1)), Number(y(p[k.key]).toFixed(1))]);
      const line = smoothPath(coords);
      const base = PAD.top + innerH;
      return { key: k.key, line, area: `${line} L${coords[coords.length - 1][0]} ${base} L${coords[0][0]} ${base} Z` };
    });
    const ticks = [0, 1, 2, 3, 4].map((i) => ({ value: (max / 4) * i, y: y((max / 4) * i) }));
    return { x, y, lines, ticks, innerW };
  }, [points, keys]);

  const hasData = points.some((p) => keys.some((k) => Number(p[k.key]) > 0));

  const pickIndex = (clientX) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !geometry) return;
    const svgX = ((clientX - rect.left) / rect.width) * W;
    const ratio = (svgX - PAD.left) / geometry.innerW;
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
  };

  const activePoint = active !== null ? points[active] : null;
  const tipLeft = activePoint ? (geometry.x(active) / W) * 100 : 0;
  const tipTop = activePoint ? (geometry.y(activePoint[keys[0].key]) / H) * 100 : 0;

  return (
    <section className="dash-card dash-chart">
      <header className="dash-card-head">
        <div>
          <h3>Pipeline Activity</h3>
          <span>{keys.map((k) => k.label).join(' and ') || 'Monthly activity'} by month</span>
        </div>
        <div className="dash-chart-tools">
          <div className="dash-legend">
            {keys.map((k, i) => (
              <span key={k.key} className="dash-legend-item">
                <i style={{ background: SERIES_STYLE[i]?.stroke }} />
                {k.label}
              </span>
            ))}
          </div>
          <label className="dash-select">
            <span className="sr-only">Chart range</span>
            <select value={range} onChange={(event) => { setRange(Number(event.target.value)); setActive(null); }}>
              {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
        </div>
      </header>

      {loading ? (
        <div className="dash-skel dash-skel--chart" aria-busy="true" />
      ) : !geometry || !hasData ? (
        <EmptyState icon={BarChart3} title="No activity yet" text="Monthly totals appear here once records are created." />
      ) : (
        <div className="dash-chart-plot" onMouseLeave={() => setActive(null)}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Pipeline activity, ${keys.map((k) => k.label).join(' and ')}, ${range} months`}
            onMouseMove={(event) => pickIndex(event.clientX)}
            onTouchStart={(event) => pickIndex(event.touches[0].clientX)}
            onTouchMove={(event) => pickIndex(event.touches[0].clientX)}
          >
            <defs>
              {SERIES_STYLE.map((style, i) => (
                <linearGradient key={i} id={`${uid}-fill-${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style={{ stopColor: style.fill, stopOpacity: style.fillOpacity }} />
                  <stop offset="1" style={{ stopColor: style.fill, stopOpacity: 0 }} />
                </linearGradient>
              ))}
            </defs>
            {geometry.ticks.map((tick) => (
              <line key={tick.value} x1={PAD.left} x2={W - PAD.right} y1={tick.y} y2={tick.y} className="dash-chart-grid" />
            ))}
            {[...geometry.lines].reverse().map((line) => {
              const i = keys.findIndex((k) => k.key === line.key);
              return <path key={`a-${line.key}`} d={line.area} fill={`url(#${uid}-fill-${i})`} className="dash-chart-area" />;
            })}
            {[...geometry.lines].reverse().map((line) => {
              const i = keys.findIndex((k) => k.key === line.key);
              const style = SERIES_STYLE[i] || SERIES_STYLE[0];
              return (
                <path
                  key={`l-${line.key}`}
                  d={line.line}
                  fill="none"
                  style={{ stroke: style.stroke, strokeWidth: style.width }}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  pathLength="1"
                  className="dash-chart-line"
                />
              );
            })}
            {activePoint && (
              <line x1={geometry.x(active)} x2={geometry.x(active)} y1={PAD.top} y2={H - PAD.bottom} className="dash-chart-cross" vectorEffect="non-scaling-stroke" />
            )}
          </svg>

          {/* Axis labels as HTML so they do not stretch with the plot. */}
          <div className="dash-chart-y" aria-hidden="true">
            {geometry.ticks.map((tick) => (
              <span key={tick.value} style={{ top: `${(tick.y / H) * 100}%` }}>{formatCount(Math.round(tick.value))}</span>
            ))}
          </div>
          <div className="dash-chart-x" aria-hidden="true">
            {points.map((p, i) => (
              <span key={p.month} style={{ left: `${(geometry.x(i) / W) * 100}%` }} className={active === i ? 'is-active' : ''}>
                {monthShort(p.month)}
              </span>
            ))}
          </div>

          {activePoint && (
            <>
              {keys.map((k, i) => (
                <span
                  key={k.key}
                  className="dash-chart-dot"
                  style={{
                    left: `${tipLeft}%`,
                    top: `${(geometry.y(activePoint[k.key]) / H) * 100}%`,
                    borderColor: SERIES_STYLE[i]?.stroke,
                  }}
                />
              ))}
              <div
                className={`dash-chart-tip ${tipLeft > 70 ? 'is-left' : ''} ${tipTop < 30 ? 'is-below' : ''}`}
                style={{ left: `${tipLeft}%`, top: `${tipTop}%` }}
                role="status"
              >
                <small>{monthLong(activePoint.month)}</small>
                {keys.map((k, i) => (
                  <span key={k.key}>
                    <i style={{ background: SERIES_STYLE[i]?.stroke }} />
                    {k.label}
                    <b>{formatCount(activePoint[k.key])}</b>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default PipelineChart;
