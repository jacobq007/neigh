// The organiser's side of an event: who's in tonight, how it's selling night
// by night, which passes sell, and the way to the gate scanner.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { compact, eventParts, rupees, timeAgo } from '../lib/format.js';
import { timeRange } from '../lib/meet.js';
import { Icon } from '../components/icons.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

const MIX = ['var(--ink)', 'var(--accent)', '#e9a800', '#6d4a98', 'var(--ok)', '#3a7bd5', 'var(--ink-3)', '#c2410c'];

// Money in short: ₹38.4 L, ₹1.2 Cr, ₹42,500.
function money(n) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(1).replace(/\.0$/, '')} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1).replace(/\.0$/, '')} L`;
  return rupees(n);
}

export default function HostDashboard() {
  const { id } = useParams();
  const { showToast } = useApp();
  const [night, setNight] = useState(null);
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    api(`/meet/events/${id}/dashboard${night ? `?night=${night}` : ''}`)
      .then(setD)
      .catch((err) => setError(err.message));
  }, [id, night]);
  useEffect(load, [load]);

  // While a night is on, the numbers keep up by themselves.
  const focus = d?.nights.find((n) => n.id === d.focus_id);
  useEffect(() => {
    if (!focus?.live) return;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [focus?.live, load]);

  if (error)
    return (
      <div className="page">
        <TopBar back title="Dashboard" />
        <Empty icon="chart" title="Can’t open this">
          {error}
        </Empty>
      </div>
    );
  if (!d)
    return (
      <div className="page">
        <TopBar back title="Dashboard" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );

  const multi = d.nights.length > 1;
  const maxCap = Math.max(1, ...d.nights.map((n) => n.capacity || n.sold));
  const toCome = Math.max(0, focus.sold - focus.checked_in);
  const unsold = focus.capacity != null ? Math.max(0, focus.capacity - focus.sold) : null;
  const base = focus.capacity || Math.max(1, focus.sold);
  const p = focus.starts_at && eventParts(focus.starts_at);

  const share = async () => {
    const url = `${window.location.origin}/e/${d.event.id}`;
    try {
      if (navigator.share) await navigator.share({ title: d.event.title, url });
      else {
        await navigator.clipboard.writeText(url);
        showToast('Sale link copied.');
      }
    } catch {}
  };

  return (
    <div className="page host-dash">
      <TopBar back title={d.event.title} sub="Your event" right={<Link to={`/e/${d.event.id}`} state={{ fromHost: true }} className="icon-btn" aria-label="Event page"><Icon name="views" size={21} /></Link>} />

      <Link to={`/e/${d.event.id}/scan?night=${focus.id}`} className="scan-cta">
        <Icon name="expand" size={24} />
        Scan passes at the gate
      </Link>

      {multi && (
        <div className="night-row compact" role="radiogroup" aria-label="Night">
          {d.nights.map((n) => (
            <button type="button" key={n.id} role="radio" aria-checked={n.id === focus.id} className={`night${n.id === focus.id ? ' on' : ''}`} onClick={() => setNight(n.id)}>
              <small>Night {n.number}</small>
              <strong>
                {eventParts(n.starts_at).weekday} {eventParts(n.starts_at).day}
              </strong>
              <span>{n.live ? 'On now' : n.done ? 'Done' : ' '}</span>
            </button>
          ))}
        </div>
      )}

      <section className="dash-card">
        <div className="dash-card-head">
          <strong>
            {multi ? `Night ${focus.number} · ` : ''}
            {p.weekday} {p.day} {p.month}
          </strong>
          <span className={focus.live ? 'live-dot' : 'dim'}>{focus.live ? 'Gate open · updates live' : focus.done ? 'Finished' : timeRange(focus.starts_at, focus.ends_at)}</span>
        </div>
        <div className="dash-big">
          <strong>{focus.checked_in.toLocaleString('en-IN')}</strong>
          <span>in, of {focus.sold.toLocaleString('en-IN')} with passes</span>
        </div>
        <div className="dash-meter" aria-hidden="true">
          <span className="in" style={{ width: `${(focus.checked_in / base) * 100}%` }} />
          <span className="coming" style={{ width: `${(toCome / base) * 100}%` }} />
        </div>
        <div className="dash-legend">
          <span>
            <i className="in" /> In {focus.checked_in.toLocaleString('en-IN')}
          </span>
          <span>
            <i className="coming" /> Still to come {toCome.toLocaleString('en-IN')}
          </span>
          {unsold != null && (
            <span>
              <i /> Unsold {unsold.toLocaleString('en-IN')}
            </span>
          )}
        </div>
      </section>

      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Sales</span>
          <strong className="tile-value">{money(d.totals.sales)}</strong>
          <span className="tile-sub">{d.totals.sales_today ? `+ ${rupees(d.totals.sales_today)} today` : 'Nothing new today'}</span>
        </div>
        <div className="tile">
          <span className="tile-label">Passes sold</span>
          <strong className="tile-value">{compact(d.totals.passes)}</strong>
          <span className="tile-sub">{d.totals.orders.toLocaleString('en-IN')} orders</span>
        </div>
        <div className="tile">
          <span className="tile-label">Places filled</span>
          <strong className="tile-value">{compact(d.totals.entries)}</strong>
          <span className="tile-sub">{d.totals.capacity ? `of ${d.totals.capacity.toLocaleString('en-IN')}${multi ? ', all nights' : ''}` : 'No limit set'}</span>
        </div>
      </div>

      {multi && (
        <section className="dash-card">
          <div className="dash-card-head">
            <strong>Sold by night</strong>
            <span className="dim">{d.nights[0].capacity ? `${d.nights[0].capacity.toLocaleString('en-IN')} a night` : ''}</span>
          </div>
          <div className="night-bars" role="img" aria-label={d.nights.map((n) => `Night ${n.number}: ${n.sold} sold`).join(', ')}>
            {d.nights.map((n) => (
              <button type="button" key={n.id} className={`night-bar${n.id === focus.id ? ' on' : ''}`} onClick={() => setNight(n.id)} aria-label={`Night ${n.number}`}>
                <small>{n.capacity && n.sold >= n.capacity ? 'Full' : compact(n.sold)}</small>
                <span className="night-bar-track">
                  <span style={{ height: `${(n.sold / maxCap) * 100}%` }} />
                </span>
                <em>N{n.number}</em>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="dash-card">
        <div className="dash-card-head">
          <strong>Which passes sell</strong>
        </div>
        <div className="mix-bar" aria-hidden="true">
          {d.mix.map((m, i) => (
            <span key={m.id} style={{ width: `${m.pct}%`, background: MIX[i % MIX.length] }} />
          ))}
        </div>
        <div className="mix-legend">
          {d.mix.map((m, i) => (
            <span key={m.id}>
              <i style={{ background: MIX[i % MIX.length] }} />
              {m.name}
              <strong>{m.pct}%</strong>
            </span>
          ))}
        </div>
      </section>

      {d.recent.length > 0 && (
        <section className="dash-card">
          <div className="dash-card-head">
            <strong>Latest sales</strong>
          </div>
          {d.recent.map((o) => (
            <div key={o.id} className="sale-row">
              <span>
                <strong>{o.names || o.buyer}</strong>
                <small>
                  {o.passes > 1 ? `${o.passes} passes` : o.pass_name} · {timeAgo(o.created_at)}
                </small>
              </span>
              <strong>{o.subtotal ? rupees(o.subtotal) : 'Free'}</strong>
            </div>
          ))}
        </section>
      )}

      <section className="dash-card payout">
        <Icon name="rupee" size={20} />
        <span>
          <strong>{d.payout.upi ? `Payouts to ${d.payout.upi}` : 'Free event: no payouts'}</strong>
          <small>{d.payout.mode === 'test' ? 'Test mode: no money has moved yet. Sales above are what you’d be paid.' : 'Paid out after each night.'}</small>
        </span>
      </section>

      <div className="dash-actions">
        <button type="button" className="btn soft" onClick={share}>
          <Icon name="link" size={18} /> Share sale link
        </button>
        <Link to={`/e/${d.event.id}/scan?night=${focus.id}&find=1`} className="btn soft">
          <Icon name="search" size={18} /> Guest list
        </Link>
      </div>
    </div>
  );
}
