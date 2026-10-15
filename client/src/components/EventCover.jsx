// An event's cover: the organiser's poster if there is one, otherwise a
// pattern in the spirit of mirror work, in the colours they picked.
import { PALETTES } from '../lib/meet.js';

// Each motif is drawn around 0,0 at about 40 units across.
function Motif({ m, x, y, s = 1, p }) {
  const line = { fill: 'none', strokeWidth: 3, strokeLinecap: 'round' };
  let body;
  if (m === 1) {
    body = (
      <>
        <circle r={34} stroke={p.a} {...line} />
        <circle r={20} stroke={p.b} {...line} />
        <circle r={6} fill={p.a} />
        {[45, 135, 225, 315].map((d) => (
          <circle key={d} cx={46 * Math.cos((d * Math.PI) / 180)} cy={46 * Math.sin((d * Math.PI) / 180)} r={3} fill={p.b} />
        ))}
      </>
    );
  } else if (m === 2) {
    body = (
      <>
        <path d="M-30 -36 L30 36 M30 -36 L-30 36" stroke={p.a} {...line} strokeWidth={3.6} />
        {[[-30, -36], [30, 36], [30, -36], [-30, 36]].map(([cx, cy]) => (
          <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={4.5} fill={p.a} />
        ))}
        <circle r={14} stroke={p.b} {...line} />
      </>
    );
  } else if (m === 3) {
    // Three waves, like sound or water.
    body = [-20, 0, 20].map((y, i) => (
      <path key={y} d={`M-40 ${y} q10 -11 20 0 t20 0 t20 0 t20 0`} stroke={i === 1 ? p.b : p.a} {...line} strokeLinejoin="round" />
    ));
  } else {
    body = (
      <>
        <path d="M0 -36 L36 0 L0 36 L-36 0Z" stroke={p.a} {...line} strokeLinejoin="round" />
        <path d="M0 -20 L20 0 L0 20 L-20 0Z" stroke={p.b} {...line} strokeLinejoin="round" />
        <circle r={6} fill={p.a} />
        {[[0, -47], [47, 0], [0, 47], [-47, 0]].map(([cx, cy]) => (
          <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={3} fill={p.b} />
        ))}
      </>
    );
  }
  return <g transform={`translate(${x} ${y}) scale(${s})`}>{body}</g>;
}

export default function EventCover({ cover, image, wide = false, className = '' }) {
  if (image) return <img className={`ev-cover ${className}`} src={image} alt="" loading="lazy" />;
  const p = PALETTES[cover?.palette ?? 0] || PALETTES[0];
  const m = cover?.motif ?? 0;
  if (wide) {
    const muted = { a: p.c, b: p.c };
    return (
      <svg className={`ev-cover ${className}`} viewBox="0 0 300 130" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="300" height="130" fill={p.bg} />
        <Motif m={m} x={45} y={65} s={0.75} p={muted} />
        <Motif m={m} x={255} y={65} s={0.75} p={muted} />
        <Motif m={m} x={150} y={65} s={1.15} p={p} />
      </svg>
    );
  }
  return (
    <svg className={`ev-cover ${className}`} viewBox="-50 -60 100 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect x="-50" y="-60" width="100" height="120" fill={p.bg} />
      <Motif m={m} x={0} y={0} s={0.9} p={p} />
    </svg>
  );
}
