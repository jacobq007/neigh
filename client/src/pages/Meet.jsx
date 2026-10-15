import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { km, plural } from '../lib/format.js';
import { GROUPS } from '../lib/features.js';
import { dayName, timeRange } from '../lib/meet.js';
import EventCover from '../components/EventCover.jsx';
import { EventRow, HostRow } from '../components/EventCard.jsx';
import { Icon } from '../components/icons.jsx';
import { Empty, Segmented, Sheet, Spinner, Tabs } from '../components/ui.jsx';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IST_MS = 330 * 60e3;
// "2026-10-12": the city's calendar day a moment falls on.
const istKey = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const weekdayOf = (key) => new Date(`${key}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
const CAT_ICON = { 'Garba & dandiya': 'dandiya', Music: 'music', Workshops: 'book', Food: 'food', Sports: 'bat', Walks: 'footsteps', Meetups: 'cup', Other: 'sparkle', free: 'gift' };
const catLabel = (c) => (c === 'free' ? 'Free' : c);

export function GroupRow({ g, onJoin }) {
  return (
    <div className="grow">
      <Link to={`/g/${g.id}`} className="group-mark">
        <Icon name={g.icon} size={24} strokeWidth={1.7} />
      </Link>
      <Link to={`/g/${g.id}`} className="grow-info">
        <strong>{g.name}</strong>
        <span>{[g.category, g.place, g.dist != null && km(g.dist)].filter(Boolean).join(' · ')}</span>
        <span className="dim">
          {plural(g.member_count, 'member')}
          {g.upcoming > 0 && ` · ${plural(g.upcoming, 'meetup')} coming up`}
        </span>
      </Link>
      {onJoin &&
        (g.is_member ? (
          <span className="joined">
            <Icon name="check" size={14} strokeWidth={2.4} /> In
          </span>
        ) : (
          <button className="btn soft sm" onClick={() => onJoin(g)}>
            Join
          </button>
        ))}
    </div>
  );
}

// Your next pass, one tap from showing it at the gate.
function NextPass({ pass }) {
  return (
    <Link to={`/passes/${pass.code}`} className="next-pass">
      <EventCover cover={pass.event.cover} image={pass.event.image} className="next-pass-cover" />
      <span className="next-pass-text">
        <small>Your next pass</small>
        <strong>
          {pass.event.title} · {dayName(pass.starts_at)}, {timeRange(pass.starts_at)}
        </strong>
        <span>
          {pass.pass.name}
          {pass.admits > 1 && ` · admits ${pass.admits}`}
        </span>
      </span>
      <span className="next-pass-show">Show</span>
    </Link>
  );
}

// One quiet line: the day and the kind. Each opens a sheet listing every
// option with how many events it has, so the list starts right underneath.
function FilterBar({ facets, when, cat, today, count, onWhen, onCat }) {
  const [sheet, setSheet] = useState(null);
  const tomorrow = istKey(Date.now() + 864e5);
  const shortDay = (key) => (key === 'all' ? 'Any day' : key === today ? 'Today' : key === tomorrow ? 'Tomorrow' : `${weekdayOf(key)} ${Number(key.slice(8))}`);
  const longDay = (key) => new Date(`${key}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const pick = (fn, ...v) => {
    setSheet(null);
    fn(...v);
  };
  const days = [{ date: 'all', count: facets?.total }, ...(facets?.days || [])];
  // Every kind is listed: what's on these days first, then what's on later,
  // then the rest. Free stays last, since it's about price, not kind.
  const cats = facets?.cats || [];
  const kinds = [
    { name: 'all', count: facets?.in_window, any: facets?.total_all },
    ...cats.filter((k) => k.name !== 'free').sort((a, b) => b.count - a.count || b.any - a.any),
    ...cats.filter((k) => k.name === 'free'),
  ];
  const dayWord = when === today ? 'today' : when === tomorrow ? 'tomorrow' : `on ${shortDay(when)}`;
  return (
    <>
      <div className="filter-bar">
        <button type="button" className={`filter-pill${when !== today ? ' set' : ''}`} onClick={() => setSheet('day')} aria-label={`When: ${shortDay(when)}`}>
          <Icon name="calendar" size={16} />
          {shortDay(when)}
          <Icon name="chevronDown" size={14} />
        </button>
        <button type="button" className={`filter-pill${cat !== 'all' ? ' set' : ''}`} onClick={() => setSheet('kind')} aria-label={`Kind: ${cat === 'all' ? 'all kinds' : catLabel(cat)}`}>
          <Icon name={cat === 'all' ? 'sliders' : CAT_ICON[cat] || 'sparkle'} size={16} />
          {cat === 'all' ? 'All kinds' : catLabel(cat)}
          <Icon name="chevronDown" size={14} />
        </button>
        {count != null && <span className="filter-count">{plural(count, 'event')}</span>}
      </div>

      <Sheet open={sheet === 'day'} onClose={() => setSheet(null)} title="When">
        <div className="dest">
          {days.map((d) => (
            <button type="button" key={d.date} className={`dest-row${when === d.date ? ' on' : ''}`} disabled={d.count === 0} onClick={() => pick(onWhen, d.date)}>
              <span className="dest-text">
                <strong>{d.date === 'all' ? 'Any day' : d.date === today || d.date === tomorrow ? shortDay(d.date) : longDay(d.date)}</strong>
                <small>{d.date === 'all' ? 'Everything coming up' : d.date === today || d.date === tomorrow ? longDay(d.date) : null}</small>
              </span>
              <span className="sheet-count">{d.count == null ? '' : d.count ? plural(d.count, 'event') : 'Nothing on'}</span>
              {when === d.date && <Icon name="check" size={18} />}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === 'kind'} onClose={() => setSheet(null)} title="What kind">
        <div className="dest">
          {kinds.map((k) => {
            // Nothing on these days but some later: picking it shows any day.
            const later = k.count === 0 && k.any > 0;
            return (
              <button
                type="button"
                key={k.name}
                className={`dest-row${cat === k.name ? ' on' : ''}`}
                disabled={k.any === 0 && cat !== k.name}
                onClick={() => pick(onCat, k.name, later)}
              >
                <span className="dest-mark">
                  <Icon name={k.name === 'all' ? 'sliders' : CAT_ICON[k.name] || 'sparkle'} size={19} />
                </span>
                <span className="dest-text">
                  <strong>{k.name === 'all' ? 'All kinds' : catLabel(k.name)}</strong>
                  {later && <small>None {dayWord} · {plural(k.any, 'event')} coming up</small>}
                  {k.any === 0 && <small>Nothing listed yet</small>}
                </span>
                {k.count > 0 && <span className="sheet-count">{plural(k.count, 'event')}</span>}
                {cat === k.name && <Icon name="check" size={18} />}
              </button>
            );
          })}
        </div>
      </Sheet>
    </>
  );
}

// What's on: which day, what kind, and the events grouped by day.
function GoingOut({ onPasses }) {
  const { center } = useApp();
  const [params, setParams] = useSearchParams();
  const today = istKey(Date.now());
  const asked = params.get('when');
  const when = asked === 'all' || DATE_RE.test(asked || '') ? asked : today;
  const cat = params.get('cat') || 'all';
  const [data, setData] = useState(null);
  // The counts stay on screen while the next list loads, so nothing jumps.
  const [facets, setFacets] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v == null || (k === 'cat' && v === 'all')) next.delete(k);
    else next.set(k, v);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    setData(null);
    setError(null);
    const ctl = new AbortController();
    const q = cat === 'all' ? '' : `&cat=${encodeURIComponent(cat)}`;
    api(withCenter(`/meet?when=${when}${q}`, center), { signal: ctl.signal })
      .then((d) => {
        setData(d);
        setFacets(d);
        onPasses(d.passes);
        // Nothing on today? Open on everything that's coming up instead.
        if (!asked && when === today && d.days[0].count === 0 && d.total > 0) {
          const next = new URLSearchParams(window.location.search);
          next.set('when', 'all');
          setParams(next, { replace: true });
        }
      })
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when, cat, center, attempt, onPasses]);

  const whenLabel = when === 'all' ? 'coming up' : when === today ? 'today' : `on ${weekdayOf(when)} ${Number(when.slice(8))}`;

  const days = [];
  for (const e of data?.events || []) {
    const label = e.live ? 'On now' : dayName(e.starts_at);
    let day = days.find((d) => d.label === label);
    if (!day) days.push((day = { label, items: [] }));
    day.items.push(e);
  }

  return (
    <>
      <FilterBar
        facets={facets}
        when={when}
        cat={cat}
        today={today}
        count={data ? data.events.length : null}
        onWhen={(v) => setParam('when', v)}
        onCat={(v, anyDay) => {
          const next = new URLSearchParams(params);
          if (v === 'all') next.delete('cat');
          else next.set('cat', v);
          if (anyDay) next.set('when', 'all');
          setParams(next, { replace: true });
        }}
      />
      {data?.next_pass && <NextPass pass={data.next_pass} />}

      {error ? (
        <Empty icon="ticket" title="Couldn’t load what’s on" action={<button className="btn soft" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}>
          {error}
        </Empty>
      ) : !data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : data.events.length === 0 ? (
        <Empty
          icon="calendar"
          title={`Nothing ${whenLabel}`}
          action={
            cat !== 'all' ? (
              <button className="btn soft" onClick={() => setParam('cat', 'all')}>
                Show every kind
              </button>
            ) : when !== 'all' ? (
              <button className="btn soft" onClick={() => setParam('when', 'all')}>
                See all days
              </button>
            ) : null
          }
        >
          {cat === 'all' ? 'Nothing’s on around you then.' : `No ${cat === 'free' ? 'free events' : cat.toLowerCase()} ${whenLabel}.`}
        </Empty>
      ) : (
        days.map((d) => (
          <section key={d.label} className="day">
            <h3 className="day-head">{d.label}</h3>
            {d.items.map((e) => (
              <EventRow key={e.id} e={e} />
            ))}
          </section>
        ))
      )}
    </>
  );
}

// Your own events: how each is selling, one tap from its dashboard.
function Hosting() {
  const { center } = useApp();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(withCenter('/meet/hosting', center))
      .then(setList)
      .catch((err) => setError(err.message));
  }, [center]);

  if (error) return <Empty icon="ticket" title="Couldn’t load your events">{error}</Empty>;
  if (!list)
    return (
      <div className="center-pad">
        <Spinner />
      </div>
    );
  const live = list.filter((e) => !e.over);
  const over = list.filter((e) => e.over);
  if (!list.length) {
    return (
      <div className="host-empty">
        <Empty icon="ticket" title="Sell passes for your event" action={<Link to="/meet/new" className="btn primary">Create an event</Link>}>
          A garba night, a gig, a workshop. Set your passes and prices in a few minutes.
        </Empty>
        <ul className="host-how">
          <li>
            <Icon name="ticket" size={18} /> People buy passes in the app and get a QR code.
          </li>
          <li>
            <Icon name="expand" size={18} /> Your team scans them at the gate with any phone.
          </li>
          <li>
            <Icon name="chart" size={18} /> You see sales and who’s in, night by night.
          </li>
          <li>
            <Icon name="rupee" size={18} /> You keep the full pass price. Buyers pay a small booking fee.
          </li>
        </ul>
      </div>
    );
  }
  return (
    <>
      {live.length > 0 && (
        <section className="host-list">
          <h3 className="day-head">Coming up</h3>
          {live.map((e) => (
            <HostRow key={e.id} e={e} />
          ))}
        </section>
      )}
      {over.length > 0 && (
        <section className="host-list">
          <h3 className="day-head">Finished</h3>
          {over.map((e) => (
            <HostRow key={e.id} e={e} />
          ))}
        </section>
      )}
    </>
  );
}

function Groups() {
  const { center, showToast } = useApp();
  const [scope, setScope] = useState('nearby');
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    api(withCenter(`/groups?scope=${scope}`, center))
      .then(setData)
      .catch((err) => showToast(err.message, 'error'));
  }, [scope, center, showToast]);

  const join = async (g) => {
    try {
      const updated = await api(`/groups/${g.id}/join`, { method: 'POST' });
      setData((d) => ({ ...d, groups: d.groups.map((x) => (x.id === g.id ? { ...x, ...updated } : x)) }));
      showToast(`You’re in ${g.name}.`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <>
      <Tabs
        items={[
          { value: 'nearby', label: 'Near you' },
          { value: 'mine', label: 'Yours' },
        ]}
        value={scope}
        onChange={setScope}
      />
      {!data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : data.groups.length === 0 ? (
        <Empty icon="users" title="No groups yet" action={<Link to="/groups/new" className="btn primary">Start a group</Link>}>
          Join one nearby, or start one for the people you want to meet.
        </Empty>
      ) : (
        <div className="group-list">
          {data.groups.map((g) => (
            <GroupRow key={g.id} g={g} onJoin={join} />
          ))}
        </div>
      )}
    </>
  );
}

// The Meet tab: going out (what's on, your passes) and hosting (your events,
// their sales and the gate). Groups join them while GROUPS is on.
export default function Meet() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'hosting' ? 'hosting' : GROUPS && params.get('tab') === 'groups' ? 'groups' : 'out';
  const [passes, setPasses] = useState(null);
  return (
    <div className="page meet">
      <header className="market-head">
        <div className="market-head-row">
          <h1 className="market-title">Meet</h1>
          {tab === 'groups' ? (
            <Link to="/groups/new" className="icon-btn" aria-label="Start a group">
              <Icon name="plus" size={24} />
            </Link>
          ) : (
            <>
              <Link to="/meet/new" className="icon-btn" aria-label="Create an event">
                <Icon name="plus" size={24} />
              </Link>
              <Link to="/passes" className="icon-btn badge-wrap" aria-label={passes ? `Your passes, ${passes} coming up` : 'Your passes'}>
                <Icon name="ticket" size={24} />
                {passes > 0 && <span className="badge">{passes}</span>}
              </Link>
            </>
          )}
        </div>
      </header>
      <Segmented
        items={[
          { value: 'out', label: 'Going out' },
          { value: 'hosting', label: 'Hosting' },
          ...(GROUPS ? [{ value: 'groups', label: 'Groups' }] : []),
        ]}
        value={tab}
        onChange={(v) => setParams(v === 'out' ? {} : { tab: v }, { replace: true })}
        className="meet-seg"
      />
      {tab === 'out' && <GoingOut onPasses={setPasses} />}
      {tab === 'hosting' && <Hosting />}
      {tab === 'groups' && <Groups />}
    </div>
  );
}
