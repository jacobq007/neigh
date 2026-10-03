// What neigh earns each week, by product, as stacked bars. Hover a week for
// its numbers. A legend names the three products.
import { useState } from 'react';

const SERIES = [
  { key: 'boost', label: 'Boost', color: 'var(--biz-boost)' },
  { key: 'visit', label: 'Pay per visit', color: 'var(--biz-visit)' },
  { key: 'plus', label: 'Shop Plus', color: 'var(--biz-plus)' },
];

export const rupees = (n) => (n >= 1e5 ? `₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)} lakh` : `₹${Math.round(n).toLocaleString('en-IN')}`);

// A rectangle with its top corners rounded: the data end of a bar.
const topRounded = (x, y, w, h, r) => {
  const rr = Math.min(r, w / 2, h);
  return `M${x} ${y + h}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h}Z`;
};

export default function BizChart({ history, monthName }) {
  const [hover, setHover] = useState(null);
  const weeks = history.slice(-26);
  if (!weeks.length) return <p className="sim-note">Run a week to see what neigh earns.</p>;
  const W = 400;
  const H = 170;
  const pad = { l: 52, r: 8, t: 10, b: 22 };
  const max = Math.max(1, ...weeks.map((w) => w.total));
  // A round number for the top of the axis.
  const step = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / step) * step;
  const bw = (W - pad.l - pad.r) / weeks.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const hw = hover != null ? weeks[hover] : null;

  return (
    <figure className="biz-chart">
      <div className="biz-legend">
        {SERIES.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="What neigh earns each week, by product">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(top * f)} y2={y(top * f)} className="biz-grid" />
            <text x={pad.l - 6} y={y(top * f) + 3} textAnchor="end" className="biz-axis">
              {rupees(top * f)}
            </text>
          </g>
        ))}
        {weeks.map((w, i) => {
          const x = pad.l + i * bw + 1;
          const width = Math.max(1, bw - 2);
          let base = 0;
          const parts = SERIES.map((s) => ({ ...s, v: w.revenue[s.key] })).filter((p) => p.v > 0);
          return (
            <g key={w.week} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + i * bw} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              {parts.map((p, j) => {
                const y0 = y(base);
                base += p.v;
                const y1 = y(base);
                // A 2px surface gap between stacked pieces.
                const h = Math.max(0, y0 - y1 - (j > 0 ? 2 : 0));
                const isTop = j === parts.length - 1;
                return isTop ? <path key={p.key} d={topRounded(x, y1, width, h, 4)} fill={p.color} /> : <rect key={p.key} x={x} y={y1} width={width} height={h} fill={p.color} />;
              })}
              {i % Math.ceil(weeks.length / 7) === 0 && (
                <text x={x + width / 2} y={H - 6} textAnchor="middle" className="biz-axis">
                  {w.week + 1}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="biz-chart-cap">
        {hw ? (
          <>
            <strong>
              Week {hw.week + 1} · {monthName(hw.month)}: {rupees(hw.total)}
            </strong>
            <span>
              Boost {rupees(hw.revenue.boost)} · Pay per visit {rupees(hw.revenue.visit)} · Shop Plus {rupees(hw.revenue.plus)}
            </span>
          </>
        ) : (
          <span>Weeks along the bottom. Hover a week for its numbers.</span>
        )}
      </figcaption>
    </figure>
  );
}
