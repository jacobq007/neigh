import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { GROUPS } from '../lib/features.js';
import { eventParts, km, plural } from '../lib/format.js';
import { SHOP_FILTERS_KEY } from '../lib/market.js';
import { morph, morphBack } from '../lib/transition.js';
import Avatar from '../components/Avatar.jsx';
import { Icon } from '../components/icons.jsx';
import { HomeRow, ShopRow, ThingRow } from '../components/Market.jsx';
import { MeetupRow } from '../components/Meetup.jsx';
import NeighCard from '../components/NeighCard.jsx';
import { Empty, Spinner, TopBar } from '../components/ui.jsx';

const SUGGESTIONS = ['chai', 'garba', 'open mic', '2 BHK', 'PG', 'tailor', 'yoga', 'cricket', 'heritage walk'];

// Every kind of thing search can find, in the order results are shown.
const SCOPES = [
  { value: 'shops', label: 'Shops' },
  { value: 'meetups', label: 'Meetups' },
  GROUPS && { value: 'groups', label: 'Groups' },
  { value: 'people', label: 'People' },
  { value: 'neighs', label: 'Neighs' },
  { value: 'listings', label: 'Homes and things' },
].filter(Boolean);
// With everything showing, each kind gets a few rows and a way to see the rest.
const PREVIEW = 3;

function Row({ scope, item }) {
  if (scope === 'shops') return <ShopRow shop={item} />;
  if (scope === 'meetups') return <MeetupRow post={item} showDate />;
  if (scope === 'neighs') return <NeighCard post={item} />;
  if (scope === 'listings') return item.type === 'rental' ? <HomeRow post={item} /> : <ThingRow post={item} />;
  if (scope === 'groups')
    return (
      <Link to={`/g/${item.id}`} className="person-row">
        <span className="group-mark sm">
          <Icon name={item.icon} size={20} strokeWidth={1.7} />
        </span>
        <span className="person-text">
          <strong>{item.name}</strong>
          <span className="dim">
            {item.category} · {item.place} · {plural(item.member_count, 'member')}
          </span>
        </span>
      </Link>
    );
  return (
    <Link to={`/u/${item.username}`} className="person-row">
      <Avatar user={item} size={42} />
      <span className="person-text">
        <strong>{item.is_business && item.business_name ? item.business_name : item.name}</strong>
        <span className="dim">
          @{item.username} · {item.place}
        </span>
      </span>
    </Link>
  );
}

// "tomorrow at 8:30 PM", "on Friday at 8:00 PM": it's always within the week.
function nextWhen(iso) {
  const p = eventParts(iso);
  return `${p.rel ? p.rel.toLowerCase() : `on ${p.weekdayLong}`} at ${p.time}`;
}

// Before anything is typed: what's around, by kind, each a tap away.
function Around({ center }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    const ctl = new AbortController();
    api(withCenter('/search/around', center), { signal: ctl.signal })
      .then(setD)
      .catch(() => {});
    return () => ctl.abort();
  }, [center]);
  if (!d) return null;

  // The Shops list opens already narrowed to what's open.
  const openOnly = () => {
    try {
      sessionStorage.setItem(SHOP_FILTERS_KEY, JSON.stringify({ category: null, open: d.shops.open > 0, offer: false, q: '' }));
    } catch {}
  };
  const rows = [
    {
      to: '/market?k=shops',
      icon: 'shop',
      title: 'Shops open now',
      text: d.shops.open ? `${d.shops.open} open, the nearest ${km(d.shops.nearest)} away` : 'None open right now',
      onClick: openOnly,
    },
    {
      to: '/meet',
      icon: 'meet',
      title: 'Meetups this week',
      text: d.meetups.count ? `${d.meetups.count} nearby, the next is ${nextWhen(d.meetups.next)}` : 'Nothing planned nearby yet',
    },
    {
      to: '/market?k=homes',
      icon: 'house',
      title: 'Homes to rent',
      text: d.homes.count ? `${d.homes.count} within ${d.homes.km} km` : `None within ${d.homes.km} km yet`,
    },
    {
      to: '/market?k=things',
      icon: 'tag',
      title: 'Things for sale',
      text: d.things.count ? `${d.things.count} listed${d.things.free ? `, ${d.things.free} of them free` : ''}` : 'Nothing listed nearby yet',
    },
  ];
  return (
    <section className="around-list">
      <h3 className="section-title pad">Around {center.name}</h3>
      {rows.map((r) => (
        <Link to={r.to} className="around-row" key={r.title} onClick={r.onClick}>
          <span className="around-mark">
            <Icon name={r.icon} size={20} />
          </span>
          <span className="person-text">
            <strong>{r.title}</strong>
            <span className="dim">{r.text}</span>
          </span>
          <Icon name="chevronRight" size={18} className="dim" />
        </Link>
      ))}
    </section>
  );
}

export default function Search() {
  const { center } = useApp();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [scope, setScope] = useState('all');
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRes(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      api(withCenter(`/search?q=${encodeURIComponent(term)}`, center), { signal: ctl.signal })
        .then(setRes)
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, center]);

  const found = useMemo(
    () =>
      res && {
        shops: res.shops,
        meetups: res.posts.filter((p) => p.type === 'event'),
        groups: res.groups,
        people: res.users,
        neighs: res.posts.filter((p) => p.type === 'post' || p.type === 'news' || p.type === 'business'),
        listings: res.posts.filter((p) => p.type === 'rental' || p.type === 'item'),
      },
    [res]
  );
  const total = found ? SCOPES.reduce((n, s) => n + found[s.value].length, 0) : 0;
  const shown = SCOPES.filter((s) => (scope === 'all' || scope === s.value) && found?.[s.value].length > 0);

  return (
    <div className="page search-page">
      <TopBar
        left={
          <button
            className="icon-btn"
            aria-label="Back"
            // The box shrinks back into the home bar it came from.
            onClick={() => (window.history.state?.idx > 0 ? morphBack(navigate) : morph(() => navigate('/')))}
          >
            <Icon name="back" size={24} />
          </button>
        }
        title={
          <div className="search-box inline search-morph">
            <Icon name="search" size={17} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Shops, people, neighs…" aria-label="Search" />
            {q && (
              <button className="icon-btn xs" onClick={() => setQ('')} aria-label="Clear">
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
        }
      />
      <div className="chip-row search-scopes">
        <button type="button" className={`chip${scope === 'all' ? ' on' : ''}`} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
          Everything
        </button>
        {SCOPES.map((s) => (
          <button type="button" key={s.value} className={`chip${scope === s.value ? ' on' : ''}`} aria-pressed={scope === s.value} onClick={() => setScope(s.value)}>
            {s.label}
            {found && found[s.value].length > 0 && <span className="chip-n">{found[s.value].length}</span>}
          </button>
        ))}
      </div>

      {!res && !loading && (
        <>
          <Around center={center} />
          <div className="suggest">
            <h3 className="section-title">Try</h3>
            <div className="pick">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => setQ(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {loading && !res && (
        <div className="center-pad">
          <Spinner />
        </div>
      )}
      {res && shown.length === 0 && (
        <Empty
          icon="search"
          title="Nothing found"
          action={
            total > 0 && (
              <button className="btn soft" onClick={() => setScope('all')}>
                Look in everything
              </button>
            )
          }
        >
          {total > 0 ? `No ${SCOPES.find((s) => s.value === scope).label.toLowerCase()} match “${q}”.` : `No shops, neighbours${GROUPS ? ', groups' : ''} or neighs match “${q}”.`}
        </Empty>
      )}
      {shown.length > 0 && (
        <div className="results">
          {shown.map((s) => {
            const items = found[s.value];
            const list = scope === 'all' ? items.slice(0, PREVIEW) : items;
            return (
              <section key={s.value}>
                <div className="results-head">
                  <h3 className="section-title pad">{s.label}</h3>
                  {list.length < items.length && (
                    <button type="button" className="text-btn sm" onClick={() => setScope(s.value)}>
                      All {items.length}
                      <Icon name="chevronRight" size={15} />
                    </button>
                  )}
                </div>
                {list.map((item) => (
                  <Row key={item.id} scope={s.value} item={item} />
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
