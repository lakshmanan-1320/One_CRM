import React, { useId } from 'react';

const W = 80;
const H = 32;

/** Small area + line chart of the last 8 weekly counts. */
export function Sparkline({ values = [] }) {
  const gradientId = useId();
  const data = values.map(Number).filter(Number.isFinite);
  if (data.length < 2) return null;

  const max = Math.max(...data);
  const min = Math.min(...data);
  const span = max - min || 1;
  const step = W / (data.length - 1);
  const points = data.map((v, i) => [i * step, 3 + (H - 6) * (1 - (v - min) / span)]);
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${W} ${H} L0 ${H} Z`;

  return (
    <svg className="dash-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F57C3A" stopOpacity="0.32" />
          <stop offset="1" stopColor="#F57C3A" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke="#F57C3A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default Sparkline;
