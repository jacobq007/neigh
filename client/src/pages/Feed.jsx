import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { eventParts, km, placesInBand } from '../lib/format.js';
import { canMorph, morph } from '../lib/transition.js';
import { W } from '../lib/words.js';
import { scroller } from '../components/DeviceFrame.jsx';
import { Icon } from '../components/icons.jsx';
import NeighCard from '../components/NeighCard.jsx';
import PlaceSwitch from '../components/PlaceSwitch.jsx';
import { Empty, Spinner, Tabs } from '../components/ui.jsx';

const FILTERS = [
  { value: 'all', label: 'Everything' },
  { value: 'post', label: 'Neighs' },
  { value: 'news', label: 'News' },
  { value: 'event', label: 'Meetups' },
  { value: 'business', label: 'Offers' },
  { value: 'rental', label: 'Homes' },
  { value: 'item', label: 'For sale' },
];

const PRIMER_KEY = 'neigh.primer.v12';

// The first time: three new words, explained once.
function Primer() {
  const [open, setOpen] = useState(() => {
    try {
      return !localStorage.getItem(PRIMER_KEY);
    } catch {
      return true;
    }
  });
  if (!open) return null;
  const done = () => {
    try {
      localStorage.setItem(PRIMER_KEY, '1');
    } catch {}
    setOpen(false);
  };
  return (
    <section className="primer">
      <h2>Words around here</h2>
      <ul>
        <li>
          <Icon name="nod" size={20} />
          <span>
            <strong>{W.nod}</strong> — a quiet “I hear you”.
          </span>
        </li>
        <li>
          <Icon name="chime" size={20} />
          <span>
            <strong>{W.chime}</strong> — reply to a neigh.
          </span>
        </li>
        <li>
          <Icon name="pass" size={20} />
          <span>
            <strong>{W.pass}</strong> — carry a neigh into your neighbourhood. Word travels.
          </span>
        </li>
      </ul>
      <button className="btn soft sm" onClick={done}>
        Got it
      </button>
    </section>
  );
}

// "Coming up": the next few meetups nearby, as a rail.
function ComingUp({ center }) {
  const [events, setEvents] = useState([]);
  useEffect(() => {
    const ctl = new AbortController();
    api(withCenter('/events/upcoming', center), { signal: ctl.signal })
      .then(setEvents)
      .catch(() => {});
    return () => ctl.abort();
  }, [center]);
  if (!events.length) return null;
  return (
    <section className="rail" aria-label="Coming up">
      <div className="rail-head">
        <h2>Coming up</h2>
        <Link to="/meet">See all</Link>
      </div>
      <div className="rail-track">
        {events.map((e) => {
          const p = eventParts(e.starts_at);
          return (
            <Link to={`/n/${e.id}`} className={`up${e.my_rsvp === 'going' ? ' going' : ''}`} key={e.id}>
              <span className="up-when">
                {p.rel || `${p.weekday} ${p.day}`} · {p.time}
              </span>
              <strong>{e.title}</strong>
              <span className="up-where">
                {e.place} · {km(e.dist)}
              </span>
              {e.my_rsvp === 'going' && (
                <span className="up-going">
                  <Icon name="check" size={12} strokeWidth={2.6} /> Going
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function RingDivider({ fromLabel, km: radius, places, isCity }) {
  const names = places.slice(0, 3).map((p) => p.name);
  const more = places.length - names.length;
  return (
    <div className="ring-divider">
      <div className="ring-anim" aria-hidden>
        <span />
        <span />
        <span />
        <i />
      </div>
      <div className="ring-text">
        <strong>All caught up {fromLabel}</strong>
        <span>
          {isCity ? 'Widening to the whole city' : `Widening to ${radius} km`}
          {names.length > 0 && ` · ${names.join(', ')}${more > 0 ? ` +${more}` : ''}`}
        </span>
      </div>
    </div>
  );
}

const initial = { sections: [], ring: 0, offset: 0, done: false };

export default function Feed() {
  const { me, meta, center, view, setView, refreshMe, where, setWhere, tick, isNew } = useApp();
  const navigate = useNavigate();
  const [type, setType] = useState('all');
  const [feed, setFeed] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const feedRef = useRef(feed);
  const loading = useRef(false);
  const generation = useRef(0);
  const sentinel = useRef(null);
  feedRef.current = feed;

  useEffect(() => {
    refreshMe().catch(() => {});
  }, [refreshMe]);

  useEffect(() => {
    generation.current++;
    loading.current = false;
    setFeed(initial);
    setError(null);
    setBusy(false);
  }, [type, center, tick]);

  const loadMore = useCallback(async () => {
    const s = feedRef.current;
    if (loading.current || s.done) return;
    loading.current = true;
    setBusy(true);
    const gen = generation.current;
    try {
      const d = await api(withCenter(`/feed?ring=${s.ring}&offset=${s.offset}&type=${type}`, center));
      if (gen !== generation.current) return;
      setFeed((prev) => {
        const sections = prev.sections.slice();
        const i = sections.findIndex((x) => x.ring === d.ring);
        if (i === -1) sections.push({ ring: d.ring, km: d.km, posts: d.posts });
        else sections[i] = { ...sections[i], posts: [...sections[i].posts, ...d.posts] };
        if (d.hasMore) return { ...prev, sections, offset: prev.offset + d.posts.length };
        if (d.lastRing) return { ...prev, sections, done: true };
        return { ...prev, sections, ring: d.ring + 1, offset: 0 };
      });
      setError(null);
    } catch (err) {
      if (gen === generation.current) setError(err.message);
    } finally {
      if (gen === generation.current) {
        loading.current = false;
        setBusy(false);
      }
    }
  }, [type, center]);

  // Keep loading while the bottom of the feed is near the screen — this is
  // what makes the radius grow as you scroll.
  // (In the desktop phone frame, the "screen" is the scroller, not the window.)
  useEffect(() => {
    if (error || feed.done || loading.current) return;
    const el = sentinel.current;
    if (!el) return;
    const screen = el.closest('.device-screen');
    const bottom = screen ? screen.getBoundingClientRect().bottom : window.innerHeight;
    if (el.getBoundingClientRect().top < bottom + 800) loadMore();
  }, [feed, error, loadMore]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), {
      root: el.closest('.device-screen'),
      rootMargin: '800px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  const visiting = isNew && me.presence?.kind === 'visiting';
  const rings = meta.rings;
  const ringLabel = (ring) => (ring === 0 ? `in ${center.name}` : ring === rings.length - 1 ? `in ${meta.city.name}` : `within ${rings[ring]} km`);
  const visible = feed.sections.filter((s) => s.posts.length > 0);
  const firstEmpty = feed.sections[0]?.ring === 0 && feed.sections[0].posts.length === 0;
  const nothingAtAll = feed.done && visible.length === 0;

  const removePost = (id) =>
    setFeed((prev) => ({ ...prev, sections: prev.sections.map((s) => ({ ...s, posts: s.posts.filter((p) => p.id !== id) })) }));

  return (
    <div className="page around">
      <header className="topbar home">
        <button className="wordmark" onClick={() => scroller().scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top">
          {meta.appName}
        </button>
        <div className="topbar-side right">
          <Link to="/keys" className="icon-btn" aria-label="Your keys">
            <Icon name="key" size={23} />
          </Link>
          <Link to="/activity" className="icon-btn badge-wrap" aria-label="Activity">
            <Icon name="bell" size={23} />
            {me.unread > 0 && <span className="badge">{me.unread > 9 ? '9+' : me.unread}</span>}
          </Link>
        </div>
      </header>

      {/* One bar: where you're looking, and a way to search it. */}
      <div className="findbar">
        <PlaceSwitch className="findbar-place" />
        <span className="findbar-rule" />
        <Link
          to="/search"
          className="findbar-search"
          onClick={(e) => {
            // The bar grows into the search screen's box.
            if (!canMorph()) return;
            e.preventDefault();
            morph(() => navigate('/search'));
          }}
        >
          <Icon name="search" size={18} />
          <span>Search around here</span>
        </Link>
      </div>
      {view && (
        <button className="loc-back findbar-back" onClick={() => setView(null)}>
          <Icon name="back" size={14} strokeWidth={2.2} /> Back to {me.place}
        </button>
      )}

      {/* New rules: your own places, and where you are now if that's somewhere else. */}
      {isNew && !view && (visiting || me.work) && (
        <div className="places-row">
          {visiting && (
            <button className={center.kind === 'visiting' ? 'on' : ''} onClick={() => setWhere('auto')}>
              <Icon name="pin" size={14} strokeWidth={2} /> Here · {me.presence.place}
            </button>
          )}
          <button className={center.kind === 'home' ? 'on' : ''} onClick={() => setWhere(visiting ? 'home' : 'auto')}>
            <Icon name="house" size={14} strokeWidth={2} /> Home · {me.place}
          </button>
          {me.work && (
            <button className={center.kind === 'work' ? 'on' : ''} onClick={() => setWhere('work')}>
              <Icon name="shop" size={14} strokeWidth={2} /> Work · {me.work.place}
            </button>
          )}
        </div>
      )}
      {isNew && me.presence?.kind === 'away' && (
        <div className="away-note">
          <Icon name="travel" size={16} /> You’re outside {meta.city.name}. You can read and reply; posting opens again when you’re back.
        </div>
      )}
      {me.reviews > 0 && (
        <Link to="/review" className="review-note">
          <Icon name="shield" size={16} />
          <span>
            {me.reviews === 1 ? 'A reported neigh needs' : `${me.reviews} reported neighs need`} your vote
          </span>
          <Icon name="chevronRight" size={16} />
        </Link>
      )}

      <Primer />
      <ComingUp center={center} />

      <Tabs items={FILTERS} value={type} onChange={setType} className="sticky" />

      <div className="feed">
        {firstEmpty && (
          <div className="quiet">
            <strong>Quiet in {center.name} right now</strong>
            <span>{type === 'all' ? 'Be the first to say something. Below: what’s around.' : 'Nothing of this kind here yet. Below: what’s around.'}</span>
          </div>
        )}
        {visible.map((s, idx) => {
          const prev = visible[idx - 1];
          const prevKm = prev ? prev.km : s.ring === 0 ? -1 : rings[s.ring - 1];
          return (
            <section key={s.ring} className="ring-section">
              {idx === 0 && s.ring === 0 && (
                <div className="ring-head">
                  <Icon name="around" size={15} strokeWidth={2} />
                  <strong>{center.name}</strong>
                  <span>within {rings[0]} km</span>
                </div>
              )}
              {(idx > 0 || s.ring > 0) && (
                <RingDivider
                  fromLabel={prev ? ringLabel(prev.ring) : `in ${center.name}`}
                  km={s.km}
                  isCity={s.ring === rings.length - 1}
                  places={placesInBand(meta.places, center, Math.max(prevKm, rings[0]), s.km)}
                />
              )}
              {s.posts.map((p) => (
                <NeighCard key={`${p.id}-${p.via?.username || p.via?.kind || ''}`} post={p} onDeleted={removePost} />
              ))}
            </section>
          );
        })}

        <div ref={sentinel} className="sentinel" />
        {busy && (
          <div className="feed-status">
            <Spinner />
          </div>
        )}
        {error && (
          <div className="feed-status">
            <p>{error}</p>
            <button className="btn soft sm" onClick={() => (setError(null), loadMore())}>
              Try again
            </button>
          </div>
        )}
        {nothingAtAll && (
          <Empty icon="wave" title="Nothing here yet" action={<Link to="/new" className="btn primary">{W.compose} the first thing</Link>}>
            {type === 'all' ? 'The city is waiting for its first neigh.' : 'Nothing of this kind anywhere in the city yet.'}
          </Empty>
        )}
        {feed.done && visible.length > 0 && (
          <div className="the-end">
            <span className="the-end-mark">
              <Icon name="around" size={28} strokeWidth={1.6} />
            </span>
            <strong>That’s everything happening across {meta.city.name}.</strong>
            <span>No endless scroll here. Go say hello to someone.</span>
            <div className="the-end-actions">
              <Link to="/new" className="btn primary sm">
                <Icon name="wave" size={16} strokeWidth={2.2} /> {W.compose} something
              </Link>
              <Link to="/keys" className="btn soft sm">
                <Icon name="key" size={16} /> Hand out a {W.key}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
