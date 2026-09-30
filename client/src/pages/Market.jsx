// The Market tab: the shops around the corner first, then homes to rent and
// second-hand things. Homes and things can also be seen on a map.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { api, withCenter } from '../api.js';
import { useApp } from '../app-context.jsx';
import { plural } from '../lib/format.js';
import { SHOP_FILTERS_KEY, pinLabel, rupeesShort } from '../lib/market.js';
import { addTiles, homeIcon, pricePin } from '../lib/map.js';
import { Icon } from '../components/icons.jsx';
import PlaceSwitch from '../components/PlaceSwitch.jsx';
import { FreeTile, HomeRow, ShopRow, ThingRow, ThingTile } from '../components/Market.jsx';
import { Empty, Segmented, Sheet, Spinner, Switch, Tabs } from '../components/ui.jsx';

const MARKET_KINDS = [
  { value: 'shops', label: 'Shops' },
  { value: 'homes', label: 'Homes' },
  { value: 'things', label: 'Things' },
];
// Shops are a list only; homes and things can also go on the map.
const MAP_KINDS = MARKET_KINDS.filter((k) => k.value !== 'shops');
const SIZES = ['1 RK', '1 BHK', '2 BHK', '3 BHK', '4+ BHK'];
const HOME_KINDS = ['Apartment', 'Independent house', 'PG or hostel', 'Room in a shared flat', 'Shop', 'Office'];
const SUITS = ['Family', 'Working professionals', 'Students'];
const FURNISHING = ['Unfurnished', 'Semi-furnished', 'Furnished'];
const RADII = [1.2, 3, 6, 12, 30];
const BUDGETS = [8000, 12000, 16000, 20000, 25000, 35000, 50000];

// Filters survive a trip into a listing and back.
function useStored(key, initial) {
  const [v, setV] = useState(() => {
    try {
      return { ...initial, ...JSON.parse(sessionStorage.getItem(key) || '{}') };
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(v));
    } catch {}
  }, [key, v]);
  return [v, setV];
}

export const HOME_FILTERS = { bhk: [], max: null, kind: null, suits: null, furnishing: null, pets: false, km: 3, sort: 'new' };
export function useHomeFilters() {
  return useStored('neigh.market.homes', HOME_FILTERS);
}
export function useThingFilters() {
  return useStored('neigh.market.things', { category: null, km: 6, q: '' });
}
export function useShopFilters() {
  return useStored(SHOP_FILTERS_KEY, { category: null, open: false, offer: false, q: '' });
}

function homeQuery(f) {
  const q = new URLSearchParams();
  if (f.bhk.length) q.set('bhk', f.bhk.join(','));
  if (f.max) q.set('max', f.max);
  for (const k of ['kind', 'suits', 'furnishing']) if (f[k]) q.set(k, f[k]);
  if (f.pets) q.set('pets', '1');
  q.set('km', f.km);
  if (f.sort !== 'new') q.set('sort', f.sort);
  return q.toString();
}

const homeSummary = (f) =>
  [f.bhk.length ? f.bhk.join(', ') : f.kind || 'All homes', f.max && `under ${rupeesShort(f.max)}`, f.suits, f.furnishing, f.pets && 'pets OK'].filter(Boolean).join(' · ');

// ── Homes ───────────────────────────────────────────────────────────

function HomeFiltersSheet({ open, onClose, filters, setFilters }) {
  const [f, setF] = useState(filters);
  useEffect(() => {
    if (open) setF(filters);
  }, [open, filters]);
  const toggle = (k, v) => setF((p) => ({ ...p, [k]: p[k] === v ? null : v }));
  const apply = () => {
    setFilters(f);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Filters" tall>
      <div className="filters">
        <div className="filter-group">
          <h4>Size</h4>
          <div className="pick">
            {SIZES.map((s) => (
              <button type="button" key={s} className={f.bhk.includes(s) ? 'on' : ''} onClick={() => setF((p) => ({ ...p, bhk: p.bhk.includes(s) ? p.bhk.filter((x) => x !== s) : [...p.bhk, s] }))}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h4>Kind of place</h4>
          <div className="pick">
            {HOME_KINDS.map((s) => (
              <button type="button" key={s} className={f.kind === s ? 'on' : ''} onClick={() => toggle('kind', s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h4>Rent up to</h4>
          <div className="pick">
            {BUDGETS.map((b) => (
              <button type="button" key={b} className={f.max === b ? 'on' : ''} onClick={() => toggle('max', b)}>
                {rupeesShort(b)}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h4>You are</h4>
          <div className="pick">
            {SUITS.map((s) => (
              <button type="button" key={s} className={f.suits === s ? 'on' : ''} onClick={() => toggle('suits', s)}>
                {s === 'Family' ? 'A family' : s}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h4>Furnishing</h4>
          <div className="pick">
            {FURNISHING.map((s) => (
              <button type="button" key={s} className={f.furnishing === s ? 'on' : ''} onClick={() => toggle('furnishing', s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <Switch checked={f.pets} onChange={(v) => setF((p) => ({ ...p, pets: v }))} label="Pets welcome" />
        <div className="filter-group">
          <h4>How far</h4>
          <div className="pick">
            {RADII.map((r) => (
              <button type="button" key={r} className={f.km === r ? 'on' : ''} onClick={() => setF((p) => ({ ...p, km: r }))}>
                {r === 30 ? 'Whole city' : `${r} km`}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <h4>Sort</h4>
          <Segmented
            value={f.sort}
            onChange={(v) => setF((p) => ({ ...p, sort: v }))}
            items={[
              { value: 'new', label: 'Newest' },
              { value: 'price', label: 'Lowest rent' },
              { value: 'nearest', label: 'Nearest' },
            ]}
          />
        </div>
        <div className="filters-foot">
          <button type="button" className="btn ghost" onClick={() => setF(HOME_FILTERS)}>
            Clear
          </button>
          <button type="button" className="btn primary" onClick={apply}>
            Show homes
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function FairRent({ fair, filters, alert, onAlert }) {
  if (!fair) return null;
  const what = fair.bhk ? `${fair.bhk}s` : 'Homes';
  return (
    <div className="fair-card">
      <div className="fair-text">
        <span className="fair-label">What’s fair here</span>
        <strong>
          {rupeesShort(fair.low)}–{rupeesShort(fair.high)}
          <small>/month</small>
        </strong>
        <span className="dim">
          {what} within {fair.km} km, from {plural(fair.count, 'recent listing')}
        </span>
      </div>
      <button type="button" className={`fair-alert${alert ? ' on' : ''}`} onClick={onAlert} aria-pressed={alert}>
        <Icon name="bell" size={18} />
        <span>{alert ? 'Alert on' : 'Tell me'}</span>
      </button>
      {filters.bhk.length !== 1 && <span className="fair-note">Pick one size for a sharper range.</span>}
    </div>
  );
}

function HomesList() {
  const { center, showToast } = useApp();
  const [filters, setFilters] = useHomeFilters();
  const [data, setData] = useState(null);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    const ctl = new AbortController();
    setData(null);
    api(withCenter(`/market/homes?${homeQuery(filters)}`, center), { signal: ctl.signal })
      .then(setData)
      .catch((err) => err.name !== 'AbortError' && showToast(err.message, 'error'));
    return () => ctl.abort();
  }, [filters, center, showToast]);

  const toggleSize = (s) => setFilters((p) => ({ ...p, bhk: p.bhk.includes(s) ? p.bhk.filter((x) => x !== s) : [...p.bhk, s] }));
  const extra = [filters.kind, filters.max, filters.suits, filters.furnishing, filters.pets].filter(Boolean).length;
  const toggleAlert = async () => {
    try {
      const { alert } = await api('/market/alerts', { method: 'POST', body: filters });
      setData((d) => ({ ...d, alert }));
      showToast(alert ? 'We’ll tell you when a match lists nearby.' : 'Alert off.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="chip-row">
        <button type="button" className={`chip icon${extra ? ' on' : ''}`} onClick={() => setSheet(true)} aria-label="Filters">
          <Icon name="sliders" size={17} />
          {extra > 0 && <span className="chip-count">{extra}</span>}
        </button>
        {SIZES.map((s) => (
          <button type="button" key={s} className={`chip${filters.bhk.includes(s) ? ' on' : ''}`} onClick={() => toggleSize(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="market-summary">
        <span>
          {data ? plural(data.listings.length, 'home') : '…'} within {filters.km === 30 ? 'the city' : `${filters.km} km`}
        </span>
        <button type="button" className="text-btn sm" onClick={() => setSheet(true)}>
          {filters.sort === 'price' ? 'Lowest rent' : filters.sort === 'nearest' ? 'Nearest' : 'Newest'}
          <Icon name="chevronDown" size={15} />
        </button>
      </div>
      {!data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : (
        <>
          <FairRent fair={data.fair} filters={filters} alert={data.alert} onAlert={toggleAlert} />
          {data.listings.length ? (
            <div className="home-list">
              {data.listings.map((p) => (
                <HomeRow key={p.id} post={p} />
              ))}
            </div>
          ) : (
            <Empty icon="house" title="Nothing matches yet" action={<button className="btn soft" onClick={toggleAlert}>{data.alert ? 'Alert is on' : 'Tell me when one lists'}</button>}>
              Try a wider radius, or turn on an alert and we’ll let you know the moment one lists nearby.
            </Empty>
          )}
        </>
      )}
      <HomeFiltersSheet open={sheet} onClose={() => setSheet(false)} filters={filters} setFilters={setFilters} />
    </>
  );
}

// ── Things ──────────────────────────────────────────────────────────

const THING_CHIPS = ['Furniture', 'Electronics', 'Appliances', 'Cycles and vehicles', 'Kids', 'Books', 'Fashion', 'Sports', 'Music', 'Home and kitchen', 'Other'];
const chipName = (c) => (c === 'Cycles and vehicles' ? 'Cycles' : c === 'Home and kitchen' ? 'Home' : c);

function ThingsList() {
  const { center, showToast } = useApp();
  const [f, setF] = useThingFilters();
  const [q, setQ] = useState(f.q);
  const [data, setData] = useState(null);

  // Search as you type, a beat after the last key.
  useEffect(() => {
    const t = setTimeout(() => setF((p) => (p.q === q ? p : { ...p, q })), 300);
    return () => clearTimeout(t);
  }, [q, setF]);

  useEffect(() => {
    const ctl = new AbortController();
    const params = new URLSearchParams({ km: f.km });
    if (f.category) params.set('category', f.category);
    if (f.q) params.set('q', f.q);
    api(withCenter(`/market/things?${params}`, center), { signal: ctl.signal })
      .then(setData)
      .catch((err) => err.name !== 'AbortError' && showToast(err.message, 'error'));
    return () => ctl.abort();
  }, [f, center, showToast]);

  return (
    <>
      <label className="market-search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cycles, cots, a study table…" aria-label="Search things" />
        {q && (
          <button type="button" className="icon-btn xs" onClick={() => setQ('')} aria-label="Clear">
            <Icon name="close" size={15} />
          </button>
        )}
      </label>
      <div className="chip-row">
        <button type="button" className={`chip${!f.category ? ' on' : ''}`} onClick={() => setF((p) => ({ ...p, category: null }))}>
          All
        </button>
        {THING_CHIPS.map((c) => (
          <button type="button" key={c} className={`chip${f.category === c ? ' on' : ''}`} onClick={() => setF((p) => ({ ...p, category: p.category === c ? null : c }))}>
            {chipName(c)}
          </button>
        ))}
      </div>
      {!data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : (
        <>
          {data.free.length > 0 && !f.q && !f.category && (
            <section className="market-section">
              <h2 className="market-h">Free on your street</h2>
              <div className="free-rail">
                {data.free.map((p) => (
                  <FreeTile key={p.id} post={p} />
                ))}
              </div>
            </section>
          )}
          <section className="market-section">
            <div className="market-h-row">
              <h2 className="market-h">{f.q ? `“${f.q}”` : f.category || 'Fresh near you'}</h2>
              <span className="dim">Nearest first</span>
            </div>
            {data.items.length ? (
              <div className="thing-grid">
                {data.items.map((p) => (
                  <ThingTile key={p.id} post={p} />
                ))}
              </div>
            ) : (
              <Empty icon="tag" title="Nothing here yet">
                Nobody within {data.km} km is selling that right now. Check back, or be the first to list something.
              </Empty>
            )}
          </section>
        </>
      )}
    </>
  );
}

// ── Shops ───────────────────────────────────────────────────────────

const SHOP_CHIPS = [
  ['Chai and snacks', 'Chai'],
  ['Café', 'Cafés'],
  ['Bakery', 'Bakeries'],
  ['Restaurant', 'Food'],
  ['Repairs', 'Repairs'],
  ['Tailoring', 'Tailors'],
  ['Salon', 'Salons'],
  ['Fitness', 'Fitness'],
  ['Groceries', 'Groceries'],
  ['Tuition', 'Tuition'],
];

function ShopsList() {
  const { center, showToast } = useApp();
  const [f, setF] = useShopFilters();
  const [q, setQ] = useState(f.q);
  const [data, setData] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setF((p) => (p.q === q ? p : { ...p, q })), 300);
    return () => clearTimeout(t);
  }, [q, setF]);

  useEffect(() => {
    const ctl = new AbortController();
    const params = new URLSearchParams();
    if (f.category) params.set('category', f.category);
    if (f.open) params.set('open', '1');
    if (f.offer) params.set('offer', '1');
    if (f.q) params.set('q', f.q);
    api(withCenter(`/shops?${params}`, center), { signal: ctl.signal })
      .then(setData)
      .catch((err) => err.name !== 'AbortError' && showToast(err.message, 'error'));
    return () => ctl.abort();
  }, [f, center, showToast]);

  const spot = data?.spotlight;
  return (
    <>
      <label className="market-search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="What do you need? A tailor, a cake…" aria-label="Search shops" />
        {q && (
          <button type="button" className="icon-btn xs" onClick={() => setQ('')} aria-label="Clear">
            <Icon name="close" size={15} />
          </button>
        )}
      </label>
      <div className="chip-row">
        <button type="button" className={`chip${f.open ? ' on' : ''}`} onClick={() => setF((p) => ({ ...p, open: !p.open }))}>
          Open now
        </button>
        <button type="button" className={`chip${f.offer ? ' on' : ''}`} onClick={() => setF((p) => ({ ...p, offer: !p.offer }))}>
          Has an offer
        </button>
        {SHOP_CHIPS.map(([c, label]) => (
          <button type="button" key={c} className={`chip${f.category === c ? ' on' : ''}`} onClick={() => setF((p) => ({ ...p, category: p.category === c ? null : c }))}>
            {label}
          </button>
        ))}
      </div>
      {!data ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : (
        <>
          {data.cards.length > 0 && (
            <section className="market-section">
              <h2 className="market-h">Your cards</h2>
              <div className="card-rail">
                {data.cards.map((c) => (
                  <Link key={c.shop_id} to={`/s/${c.shop_id}`} className="stamp-mini">
                    <span className="stamp-mini-dots">
                      {Array.from({ length: c.goal }, (_, i) => (
                        <span key={i} className={i < c.stamps ? 'on' : ''} />
                      ))}
                    </span>
                    <strong>{c.name}</strong>
                    <span className="dim">{c.available > 0 ? 'A reward is ready' : `${c.stamps} of ${c.goal}`}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {spot && !f.q && !f.category && (
            <Link to={`/s/${spot.id}`} className="spotlight">
              {spot.cover && <img src={spot.cover} alt="" />}
              <span className="spotlight-text">
                <span className="spotlight-tag">
                  <Icon name="sparkle" size={13} /> Spotlight
                </span>
                <strong>
                  {spot.name}, {spot.place}
                </strong>
                <span>{spot.offer.title}</span>
              </span>
            </Link>
          )}
          {data.shops.length ? (
            <div className="shop-list">
              {data.shops.map((s) => (
                <ShopRow key={s.id} shop={s} />
              ))}
            </div>
          ) : (
            <Empty icon="shop" title="No shops match">
              Try another word, or turn off a filter.
            </Empty>
          )}
          <Link to={data.has_shop ? '/shop' : '/shop/setup'} className="owner-cta">
            <span className="owner-cta-mark">
              <Icon name="shop" size={20} />
            </span>
            <span>
              <strong>{data.has_shop ? 'Your shop' : 'Run a shop around here?'}</strong>
              <span className="dim">{data.has_shop ? 'Offers, codes and how this week went' : 'A free page, offers and a stamp card. No commission, ever.'}</span>
            </span>
            <Icon name="chevronRight" size={18} className="dim" />
          </Link>
        </>
      )}
    </>
  );
}

// ── The list view ───────────────────────────────────────────────────

function MarketList({ kinds, kind, setKind, onMap }) {
  const navigate = useNavigate();
  const { me } = useApp();
  const action =
    kind === 'homes'
      ? { to: '/market/list-home', label: 'List your home', icon: 'house' }
      : kind === 'things'
        ? me.access === 'lister'
          ? null
          : { to: '/market/sell', label: 'Sell something', icon: 'plus' }
        : null;
  return (
    <div className="page market">
      <header className="market-head">
        <div className="market-head-row">
          <h1 className="market-title">Market</h1>
          <PlaceSwitch className="loc market-place" />
          {onMap && (
            <button type="button" className="icon-btn" onClick={onMap} aria-label="Show on the map">
              <Icon name="map" size={22} />
            </button>
          )}
          <button type="button" className="icon-btn" onClick={() => navigate('/market/mine')} aria-label="Your listings">
            <Icon name="bookmark" size={21} />
          </button>
        </div>
        <Tabs items={kinds} value={kind} onChange={setKind} className="market-kinds" />
      </header>
      <div className="market-body">
        {kind === 'homes' && <HomesList />}
        {kind === 'things' && <ThingsList />}
        {kind === 'shops' && <ShopsList />}
      </div>
      {action && (
        <Link to={action.to} className="fab market-fab">
          <Icon name={action.icon} size={19} strokeWidth={2.1} />
          <span>{action.label}</span>
        </Link>
      )}
    </div>
  );
}

// ── The map view ────────────────────────────────────────────────────

function SelectedCard({ kind, item, onClose }) {
  return (
    <div className="map-preview market-preview">
      <button className="icon-btn xs map-preview-close" onClick={onClose} aria-label="Close">
        <Icon name="close" size={16} />
      </button>
      {kind === 'things' ? <ThingRow post={item} /> : <HomeRow post={item} />}
    </div>
  );
}

function MarketMap({ kind, setKind, onList }) {
  const { center, showToast } = useApp();
  const [homeFilters] = useHomeFilters();
  const [thingFilters] = useThingFilters();
  const [radius, setRadius] = useState(kind === 'things' ? 6 : 3);
  const [items, setItems] = useState(null);
  const [selected, setSelected] = useState(null);
  const el = useRef(null);
  const m = useRef({});

  useEffect(() => {
    const map = L.map(el.current, { zoomControl: false, fadeAnimation: false }).setView([center.lat, center.lng], 14);
    addTiles(map);
    const circle = L.circle([center.lat, center.lng], {
      radius: radius * 1000,
      color: '#ff5a36',
      weight: 1.5,
      dashArray: '4 7',
      fillColor: '#ff5a36',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(map);
    L.marker([center.lat, center.lng], { icon: homeIcon(), interactive: false, zIndexOffset: -1000 }).addTo(map);
    const pins = L.layerGroup().addTo(map);
    m.current = { map, circle, pins, markers: new Map() };
    map.on('click', () => setSelected(null));
    const t = setTimeout(() => map.invalidateSize(), 100);
    return () => {
      clearTimeout(t);
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const { map, circle } = m.current;
    circle.setLatLng([center.lat, center.lng]);
    circle.setRadius(radius * 1000);
    map.flyToBounds(circle.getBounds(), { padding: [30, 30], duration: 0.6 });
  }, [radius, center]);

  useEffect(() => {
    const ctl = new AbortController();
    setItems(null);
    setSelected(null);
    const path =
      kind === 'homes'
        ? `/market/map?kind=rental&${homeQuery({ ...homeFilters, km: radius })}`
        : `/market/map?kind=item&km=${radius}${thingFilters.category ? `&category=${encodeURIComponent(thingFilters.category)}` : ''}`;
    api(withCenter(path, center), { signal: ctl.signal })
      .then(setItems)
      .catch((err) => err.name !== 'AbortError' && showToast(err.message, 'error'));
    return () => ctl.abort();
  }, [kind, radius, center, homeFilters, thingFilters, showToast]);

  useEffect(() => {
    const { pins, markers } = m.current;
    pins.clearLayers();
    markers.clear();
    for (const it of items || []) {
      const marker = L.marker([it.lat, it.lng], { icon: pricePin(pinLabel(it), it.status === 'held' ? 'held' : ''), riseOnHover: true })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelected(it);
        })
        .addTo(pins);
      markers.set(it.id, marker);
    }
  }, [items, kind]);

  // The chosen pin turns dark and comes to the front.
  useEffect(() => {
    for (const [id, marker] of m.current.markers || []) {
      const on = selected?.id === id;
      marker.getElement()?.querySelector('.price-pin')?.classList.toggle('on', on);
      marker.setZIndexOffset(on ? 1000 : 0);
    }
  }, [selected, items]);

  const what = kind === 'homes' ? homeSummary(homeFilters) : thingFilters.category || 'Things for sale';
  const count = items?.length ?? 0;
  const noun = kind === 'homes' ? 'home' : 'thing';

  return (
    <div className="page map-page">
      <div ref={el} className="map-canvas" />
      <div className="map-overlay">
        <div className="map-card">
          <div className="map-card-text">
            <strong>{what}</strong>
            <span>{items ? `${plural(count, noun)} on the map within ${radius === 30 ? 'the city' : `${radius} km`}` : 'Looking…'}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onList} aria-label="Show as a list">
            <Icon name="list" size={21} />
          </button>
        </div>
        <Tabs items={MAP_KINDS} value={kind} onChange={setKind} className="map-kinds" />
        <div className="map-rings">
          {RADII.map((r) => (
            <button key={r} type="button" className={radius === r ? 'on' : ''} onClick={() => setRadius(r)}>
              {r === 30 ? 'Whole city' : r === RADII[0] ? center.name : `${r} km`}
            </button>
          ))}
        </div>
      </div>
      {selected && <SelectedCard kind={kind} item={selected} onClose={() => setSelected(null)} />}
      {!selected && items && count === 0 && (
        <div className="map-preview market-empty">
          <span>
            No {noun}s within {radius} km{kind === 'homes' && homeFilters.bhk.length ? ' that match' : ''}.
          </span>
          {radius < 30 && (
            <button type="button" className="btn sm soft" onClick={() => setRadius(RADII[RADII.indexOf(radius) + 1])}>
              Look wider
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// The Market tab. Which shelf and which view are kept in the address, so Back
// from a listing returns to where you were.
export default function Market() {
  const { me } = useApp();
  const [params, setParams] = useSearchParams();
  // Owners without a key get homes and things; the shops need a key.
  const kinds = me.access === 'lister' ? MAP_KINDS : MARKET_KINDS;
  const kind = kinds.some((k) => k.value === params.get('k')) ? params.get('k') : kinds[0].value;
  const mappable = MAP_KINDS.some((k) => k.value === kind);
  const set = (patch) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) next.set(k, v);
        return next;
      },
      { replace: true }
    );
  const setKind = (k) => set({ k });
  if (mappable && params.get('v') === 'map') return <MarketMap key={kind} kind={kind} setKind={setKind} onList={() => set({ v: 'list' })} />;
  return <MarketList kinds={kinds} kind={kind} setKind={setKind} onMap={mappable ? () => set({ v: 'map' }) : null} />;
}

// Shared by pages that show "what's it worth" hints.
export function useFairRent(bhk, placeId) {
  const [fair, setFair] = useState(null);
  useEffect(() => {
    if (!bhk) return setFair(null);
    const ctl = new AbortController();
    api(`/market/fair?bhk=${encodeURIComponent(bhk)}${placeId ? `&place_id=${placeId}` : ''}`, { signal: ctl.signal })
      .then(setFair)
      .catch(() => {});
    return () => ctl.abort();
  }, [bhk, placeId]);
  return fair;
}
