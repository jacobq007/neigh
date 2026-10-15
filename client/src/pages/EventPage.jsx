// An event that sells passes: when and where, pick a night, pick passes.
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { eventParts, km, plural, rupees } from '../lib/format.js';
import { dayName, directionsUrl, timeRange } from '../lib/meet.js';
import Avatar from '../components/Avatar.jsx';
import EventCover from '../components/EventCover.jsx';
import { Icon } from '../components/icons.jsx';
import { Stepper } from '../components/PhotoPicker.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

const NIGHT_STATUS = { open: null, few: 'Few left', sold_out: 'Sold out', done: 'Done' };

// "Mon 12 – Mon 19 Oct · 9 nights", or "Sat 17 Oct" for a one-off.
function datesLine(nights) {
  const a = eventParts(nights[0].starts_at);
  if (nights.length === 1) return `${a.weekdayLong}, ${a.day} ${a.month}`;
  const b = eventParts(nights.at(-1).starts_at);
  return `${a.weekday} ${a.day}${a.month === b.month ? '' : ` ${a.month}`} – ${b.weekday} ${b.day} ${b.month} · ${nights.length} nights`;
}

export default function EventPage() {
  const { id } = useParams();
  const { center, showToast } = useApp();
  const navigate = useNavigate();
  // Opened from its own dashboard: going "to" the dashboard is going back.
  const fromHost = !!useLocation().state?.fromHost;
  const [ev, setEv] = useState(null);
  const [error, setError] = useState(null);
  const [nightId, setNightId] = useState(null);
  const [qty, setQty] = useState({});

  useEffect(() => {
    setEv(null);
    api(withCenter(`/meet/events/${id}`, center))
      .then((d) => {
        setEv(d);
        if (d.ticketed) {
          const first = d.nights.find((n) => n.status === 'open' || n.status === 'few') || d.nights.find((n) => !n.done);
          setNightId(first?.id ?? null);
        }
      })
      .catch((err) => setError(err.message));
  }, [id, center]);

  const night = ev?.nights?.find((n) => n.id === nightId) || null;
  const leftOf = (p) => (p.season ? p.left : night ? p.left_by_night[night.id] : 0);

  // A different night can have fewer passes left: never ask for more than there are.
  useEffect(() => {
    if (!ev?.ticketed) return;
    setQty((q) => {
      const next = { ...q };
      for (const p of ev.passes) {
        const left = leftOf(p);
        if (left != null && (next[p.id] || 0) > left) next[p.id] = left;
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nightId, ev]);

  const picked = useMemo(() => (ev?.passes || []).filter((p) => qty[p.id] > 0).map((p) => ({ pass: p, qty: qty[p.id] })), [ev, qty]);
  const count = picked.reduce((a, x) => a + x.qty, 0);
  const total = picked.reduce((a, x) => a + x.qty * x.pass.price, 0);

  if (error)
    return (
      <div className="page">
        <TopBar back title="Event" />
        <Empty icon="ticket" title="Not here any more">
          {error}
        </Empty>
      </div>
    );
  if (!ev)
    return (
      <div className="page">
        <TopBar back title="" />
        <div className="center-pad">
          <Spinner />
        </div>
      </div>
    );
  if (!ev.ticketed) return <Navigate to={`/n/${id}`} replace />;

  const post = ev.post;
  const x = post.extra;
  const host = post.author;
  const multi = ev.nights.length > 1;
  const nightsLeft = ev.nights.filter((n) => !n.done);
  const over = !nightsLeft.length;
  const onlySeason = picked.length > 0 && picked.every((p) => p.pass.season);
  const max = ev.max_per_order;

  const share = async () => {
    const url = `${window.location.origin}/e/${post.id}`;
    try {
      if (navigator.share) await navigator.share({ title: post.title, url });
      else {
        await navigator.clipboard.writeText(url);
        showToast('Link copied.');
      }
    } catch {}
  };

  const go = () => {
    if (!count) return;
    navigate(`/e/${post.id}/checkout`, {
      state: { night_id: onlySeason ? null : nightId, items: picked.map((p) => ({ pass_id: p.pass.id, qty: p.qty })) },
    });
  };

  return (
    <div className="page ev-page">
      <div className="ev-hero">
        <EventCover cover={x.cover} image={post.image} wide />
        <TopBar back transparent right={<button className="icon-btn ev-float" onClick={share} aria-label="Share"><Icon name="share" size={20} /></button>} />
      </div>

      <section className="ev-head">
        <span className="ev-kicker">
          {x.category}
          {multi && ` · ${ev.nights.length} nights`}
        </span>
        <h1>{post.title}</h1>
        <Link to={`/u/${host.username}`} className="ev-host">
          <Avatar user={host} size={36} />
          <span className="ev-host-text">
            <strong>{host.business_name || host.name}</strong>
            <small>{host.is_business ? 'Organiser' : 'Hosting'}</small>
          </span>
          <Icon name="chevronRight" size={18} />
        </Link>
      </section>

      {post.mine && (
        <div className="ev-banner">
          <Icon name="flag" size={18} />
          <span>You’re hosting this.</span>
          {fromHost ? (
            <button type="button" className="btn primary sm" onClick={() => navigate(-1)}>
              Dashboard
            </button>
          ) : (
            <Link to={`/e/${post.id}/host`} className="btn primary sm">
              Dashboard
            </Link>
          )}
        </div>
      )}
      {!post.mine && ev.my_passes.length > 0 && (
        <Link to={ev.my_passes.length === 1 ? `/passes/${ev.my_passes[0].code}` : '/passes'} className="ev-banner ok">
          <Icon name="check" size={18} strokeWidth={2.4} />
          <span>
            You have {plural(ev.my_passes.length, 'pass', 'passes')} for this.
          </span>
          <span className="ev-banner-go">
            Show <Icon name="chevronRight" size={16} />
          </span>
        </Link>
      )}

      <ul className="ev-facts">
        <li>
          <Icon name="calendar" size={19} />
          <span>
            <strong>{datesLine(ev.nights)}</strong>
            <small>{timeRange(ev.nights[0].starts_at, ev.nights[0].ends_at)}</small>
          </span>
        </li>
        <li>
          <Icon name="pin" size={19} />
          <span>
            <strong>{x.venue}</strong>
            <small>
              {post.place} · {km(post.dist)}
            </small>
          </span>
          <a href={directionsUrl(x.venue, post.place)} target="_blank" rel="noreferrer" className="ev-link">
            Directions
          </a>
        </li>
      </ul>

      {over ? (
        <Empty icon="ticket" title="This one’s over">
          Follow {host.business_name || host.name} to hear about the next one.
        </Empty>
      ) : (
        <>
          {multi && (
            <>
              <h2 className="ev-h">Pick a night</h2>
              <div className="night-row" role="radiogroup" aria-label="Night">
                {ev.nights.map((n) => {
                  const off = n.done || n.status === 'sold_out';
                  const status = n.live ? 'On now' : dayName(n.starts_at) === 'Tonight' && !NIGHT_STATUS[n.status] ? 'Tonight' : NIGHT_STATUS[n.status];
                  return (
                    <button
                      type="button"
                      key={n.id}
                      role="radio"
                      aria-checked={n.id === nightId}
                      className={`night${n.id === nightId ? ' on' : ''}${n.status === 'few' ? ' few' : ''}`}
                      disabled={off}
                      onClick={() => setNightId(n.id)}
                    >
                      <small>Night {n.number}</small>
                      <strong>
                        {eventParts(n.starts_at).weekday} {eventParts(n.starts_at).day}
                      </strong>
                      <span>{status || ' '}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <h2 className="ev-h">Passes</h2>
          <div className="pass-types">
            {ev.passes.map((p) => {
              const left = leftOf(p);
              const soldOut = left === 0;
              return (
                <div key={p.id} className={`pass-type${soldOut ? ' out' : ''}`}>
                  <span className="pass-type-text">
                    <strong>{p.name}</strong>
                    {p.note && <small>{p.note}</small>}
                    <span className="pass-type-price">
                      {p.price ? rupees(p.price) : 'Free'}
                      {p.season && <em> · all {nightsLeft.length} nights left</em>}
                      {!soldOut && left != null && left <= 20 && <em className="few"> · {left} left</em>}
                    </span>
                  </span>
                  {soldOut ? (
                    <span className="ev-tag muted">Sold out</span>
                  ) : (
                    <Stepper
                      value={qty[p.id] || 0}
                      onChange={(v) => setQty((q) => ({ ...q, [p.id]: v }))}
                      max={Math.min(left ?? max, max - count + (qty[p.id] || 0))}
                      label={p.name}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {post.text && (
        <>
          <h2 className="ev-h">About</h2>
          <p className="ev-about">{post.text}</p>
        </>
      )}
      {x.rules?.length > 0 && (
        <>
          <h2 className="ev-h">Good to know</h2>
          <ul className="ev-rules">
            {x.rules.map((rule) => (
              <li key={rule}>
                <Icon name="check" size={16} /> {rule}
              </li>
            ))}
            {x.names_required && (
              <li>
                <Icon name="check" size={16} /> Names go on every pass. The gate checks them.
              </li>
            )}
          </ul>
        </>
      )}

      {!over && !post.mine && (
        <div className="buy-bar">
          <span className="buy-bar-text">
            <strong>{count ? rupees(total) : 'Pick your passes'}</strong>
            <small>
              {count
                ? `${picked.map((p) => `${p.pass.name} × ${p.qty}`).join(', ')}${onlySeason ? '' : night ? ` · Night ${night.number}, ${eventParts(night.starts_at).weekday} ${eventParts(night.starts_at).day}` : ''}`
                : ev.free
                  ? 'Free, but you need a pass'
                  : `Booking fee ${rupees(ev.booking_fee)} added at checkout`}
            </small>
          </span>
          <button className="btn primary lg" onClick={go} disabled={!count}>
            Continue <Icon name="arrowRight" size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
