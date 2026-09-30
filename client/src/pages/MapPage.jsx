import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { distanceKm, eventWhen, km, rupees, timeAgo } from '../lib/format.js';
import { addTiles, homeIcon, pinIcon } from '../lib/map.js';
import { Icon, KIND_ICON } from '../components/icons.jsx';
import { Tabs } from '../components/ui.jsx';
import { MARKET_KINDS, MarketList, MarketMap, ModeSwitch } from './Market.jsx';

const TYPE_FILTERS = [
  { value: 'all', label: 'Everything' },
  { value: 'post', label: 'Neighs' },
  { value: 'event', label: 'Meetups' },
  { value: 'news', label: 'News' },
  { value: 'business', label: 'Offers' },
];

const markFor = (p) => {
  if (p.type === 'news' && p.extra?.alert) return 'alert';
  if (p.type === 'event') return p.group?.icon || (p.extra?.style === 'meet' ? 'cup' : 'ticket');
  return KIND_ICON[p.type];
};

function animateRadius(circle, to, frame) {
  cancelAnimationFrame(frame.current);
  const from = circle.getRadius();
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 650);
    circle.setRadius(from + (to - from) * (1 - (1 - k) ** 3));
    if (k < 1) frame.current = requestAnimationFrame(step);
  };
  frame.current = requestAnimationFrame(step);
}

function Preview({ post, onClose }) {
  const detail =
    post.type === 'event' ? eventWhen(post.starts_at) : post.type === 'rental' ? `${rupees(post.price)}/month${post.extra.bhk ? ` · ${post.extra.bhk}` : ''}` : null;
  return (
    <div className="map-preview">
      <button className="icon-btn xs map-preview-close" onClick={onClose} aria-label="Close">
        <Icon name="close" size={16} />
      </button>
      <Link to={post.type === 'rental' || post.type === 'item' ? `/l/${post.id}` : `/n/${post.id}`} className="map-preview-body">
        <span className={`map-preview-mark k-${post.type}${post.extra?.alert ? ' alert' : ''}`}>
          <Icon name={markFor(post)} size={22} />
        </span>
        <span className="map-preview-text">
          <strong>{post.title || post.text.slice(0, 90)}</strong>
          {detail && <span className="map-preview-detail">{detail}</span>}
          <span className="dim">
            {post.author.business_name || post.author.name} · {post.place} · {km(post.dist)} · {timeAgo(post.created_at)}
          </span>
        </span>
        <Icon name="chevronRight" size={18} className="dim" />
      </Link>
    </div>
  );
}

// What's happening around you, on a map that grows as you zoom out.
function HappeningMap({ onMode }) {
  const { meta, center } = useApp();
  const rings = meta.rings;
  const [ring, setRing] = useState(0);
  const [type, setType] = useState('all');
  const [posts, setPosts] = useState([]);
  const [selected, setSelected] = useState(null);
  const el = useRef(null);
  const m = useRef({});
  const frame = useRef(0);
  const ringRef = useRef(ring);
  const zoomDriven = useRef(false);
  ringRef.current = ring;

  // Create the map once.
  useEffect(() => {
    const map = L.map(el.current, { zoomControl: false, fadeAnimation: false }).setView([center.lat, center.lng], 15);
    addTiles(map);
    const circle = L.circle([center.lat, center.lng], {
      radius: rings[0] * 1000,
      color: '#ff5a36',
      weight: 1.5,
      dashArray: '4 7',
      fillColor: '#ff5a36',
      fillOpacity: 0.05,
      interactive: false,
    }).addTo(map);
    const home = L.marker([center.lat, center.lng], { icon: homeIcon(), interactive: false, zIndexOffset: -1000 }).addTo(map);
    const pins = L.layerGroup().addTo(map);
    m.current = { map, circle, home, pins, fitting: false };

    map.on('click', () => setSelected(null));
    map.on('moveend', () => {
      m.current.fitting = false;
    });
    // Zooming out past the circle grows the radius — the map "expands".
    map.on('zoomend', () => {
      if (m.current.fitting) return;
      const b = map.getBounds();
      const c = m.current.circle.getLatLng();
      const visible = Math.min(distanceKm(c.lat, c.lng, b.getNorth(), c.lng), distanceKm(c.lat, c.lng, c.lat, b.getEast()));
      const next = rings.findIndex((r) => r >= visible * 0.85);
      const idx = next === -1 ? rings.length - 1 : next;
      if (idx > ringRef.current) {
        zoomDriven.current = true;
        setRing(idx);
      }
    });
    const t = setTimeout(() => map.invalidateSize(), 100);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(frame.current);
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const { circle, home, map } = m.current;
    circle.setLatLng([center.lat, center.lng]);
    home.setLatLng([center.lat, center.lng]);
    m.current.fitting = true;
    map.fitBounds(circle.getBounds(), { padding: [24, 24], animate: false });
  }, [center]);

  // Grow or shrink the circle, and frame it unless the user zoomed themselves.
  useEffect(() => {
    const { circle, map } = m.current;
    animateRadius(circle, rings[ring] * 1000, frame);
    if (zoomDriven.current) {
      zoomDriven.current = false;
      return;
    }
    m.current.fitting = true;
    map.flyToBounds(L.latLng(center.lat, center.lng).toBounds(rings[ring] * 2000), { padding: [24, 24], duration: 0.7 });
  }, [ring, rings, center]);

  useEffect(() => {
    const ctl = new AbortController();
    api(withCenter(`/map?km=${rings[ring]}&type=${type}`, center), { signal: ctl.signal })
      .then((list) => {
        setPosts(list);
        setSelected(null);
      })
      .catch(() => {});
    return () => ctl.abort();
  }, [ring, type, center, rings]);

  useEffect(() => {
    const { pins } = m.current;
    pins.clearLayers();
    for (const p of posts) {
      L.marker([p.lat, p.lng], { icon: pinIcon(markFor(p), `k-${p.type}${p.extra?.alert ? ' alert' : ''}`), riseOnHover: true })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelected(p);
        })
        .addTo(pins);
    }
  }, [posts]);

  const ringItems = rings.map((r, i) => ({
    value: i,
    label: i === 0 ? center.name : i === rings.length - 1 ? 'Whole city' : `${r} km`,
  }));

  return (
    <div className="page map-page">
      <div ref={el} className="map-canvas" />
      <div className="map-overlay">
        <div className="map-mode">
          <ModeSwitch mode="happening" onChange={onMode} />
        </div>
        <div className="map-card">
          <div className="map-card-text">
            <strong>
              {posts.length} {posts.length === 1 ? 'thing' : 'things'} happening
            </strong>
            <span>{ring === rings.length - 1 ? `across ${meta.city.name}` : `within ${rings[ring]} km of ${center.name}`}</span>
          </div>
          <Link to="/search" className="icon-btn" aria-label="Search">
            <Icon name="search" size={21} />
          </Link>
        </div>
        <div className="map-rings" role="tablist">
          {ringItems.map((it) => (
            <button key={it.value} role="tab" aria-selected={ring === it.value} className={ring === it.value ? 'on' : ''} onClick={() => setRing(it.value)}>
              {it.label}
            </button>
          ))}
        </div>
        <Tabs items={TYPE_FILTERS} value={type} onChange={setType} className="map-kinds" />
      </div>
      {selected && <Preview post={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

// The Map tab: what's happening, or the Market (homes, things and shops) as a
// list or on the map. Where you are is kept in the address so Back returns here.
export default function MapPage() {
  const { me } = useApp();
  const [params, setParams] = useSearchParams();
  const lister = me.access === 'lister';
  const mode = lister || params.get('m') === 'market' ? 'market' : 'happening';
  const kind = MARKET_KINDS.some((k) => k.value === params.get('k')) ? params.get('k') : 'homes';
  const view = params.get('v') === 'map' ? 'map' : 'list';
  const set = (patch) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) next.set(k, v);
        return next;
      },
      { replace: true }
    );
  const onMode = (m) => set({ m });
  if (mode === 'happening') return <HappeningMap onMode={onMode} />;
  const props = { kind, setKind: (k) => set({ k }), onMode };
  return view === 'map' ? <MarketMap key={kind} {...props} onList={() => set({ v: 'list' })} /> : <MarketList {...props} onMap={() => set({ v: 'map' })} />;
}
