// The business model, simulated. A city's neighbourhoods are filled with the
// local businesses they would really have (tea stalls and carts with no GSTIN
// included), then run week by week under neigh's plan for shops:
//
//   free        a shop's offers reach its own neighbourhood, and further when
//               neighbours pass them on
//   boost       pay by the day to show an offer further out (3 km, 6 km, city)
//   per visit   pay a flat fee each time a neighbour uses the offer's code at
//               the counter, with a weekly limit
//   Shop Plus   a monthly plan: more offers, some boost credit included
//
// Paid posts share a limited number of promoted slots in each neighbour's feed
// (one in every N posts, each seen at most twice), so when too many shops buy
// reach in one place, each gets only part of what it paid for (and is
// refunded the rest). Owners try paid reach, keep it if it pays them back,
// and stop if it doesn't. No stamp cards: they're out for now.
import { AREA_TYPES, CATEGORIES, FREQUENT } from './categories.js';
import { CITIES } from './cities.js';

export const PLAN_LABEL = { off: 'Not on neigh', free: 'Free only', boost: 'Boost', visit: 'Pay per visit', plus: 'Shop Plus' };
export const PAID = new Set(['boost', 'visit', 'plus']);
const WEEKS_PER_MONTH = 4.345;
const HISTORY = 12;

// ── Settings ──────────────────────────────────────────────────────────
// Percentages are kept as percentages so the panel can show them as typed.

export const DEFAULTS = {
  radii: { place: 1.2, free: 1.2, near: 3, far: 6, city: 15 },
  prices: { near: 29, far: 59, city: 149, viewsNear: 400, viewsFar: 900, viewsCity: 2500, visit: 10, visitViews: 1500, plus: 299, plusCredit: 100, freeOffers: 2, plusOffers: 8 },
  feed: { slotEvery: 8, freqCap: 2, hideStop: 10, organicSee: 60, passShare: 8 },
  people: { adoption: 3, weeklyActive: 45, sessions: 5, items: 25 },
  owners: { joinRate: 1.5, trialRate: 5, boostDays: 3, stopRoi: 1, growRoi: 3, minVisits: 4, informalPerVisit: 60 },
  engage: { claim: 0.8, redeem: 30, incremental: 40, hide: 1.2, repeat: 30 },
  season: { month: new Date().getMonth() + 1, calendar: true, weather: 'auto' },
  world: { scale: 100, seed: 7, services: false },
  cities: Object.fromEntries(Object.values(CITIES).map((c) => [c.key, { ...c.profile }])),
  categories: {},
  areas: {},
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function merge(base, over) {
  if (!isObj(over)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObj(v) && isObj(base[k]) ? merge(base[k], v) : v;
  return out;
}

export const categoryOf = (key, s) => ({ ...CATEGORIES.find((c) => c.key === key), ...(s.categories[key] || {}) });
export const areaOf = (type, s) => ({ ...AREA_TYPES[type], ...(s.areas[type] || {}) });
export const profileOf = (cityKey, s) => ({ ...CITIES[cityKey].profile, ...(s.cities[cityKey] || {}) });
export const labelOf = (cityKey, key) => CITIES[cityKey].labels[key] || CATEGORIES.find((c) => c.key === key).label;

export function activeCategories(s) {
  return CATEGORIES.map((c) => categoryOf(c.key, s)).filter((c) => !c.off && (!c.later || s.world.services));
}

// ── Randomness that repeats: the same seed builds the same city ───────

function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (str) => [...str].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function gauss(rng) {
  const u = 1 - rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
// How many there are when about lambda are expected.
function count(lambda, rng) {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gauss(rng)));
  let k = 0;
  let p = 1;
  const L = Math.exp(-lambda);
  do {
    k++;
    p *= rng();
  } while (p > L);
  return k - 1;
}

export function km(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// The share of a neighbourhood (a circle of radius R around its centre, at d
// km) that lies within r km of a shop. Linear across the circle's width.
const coverage = (d, r, R) => clamp((r + R - d) / (2 * R), 0, 1);

// ── Names ─────────────────────────────────────────────────────────────

const SUFFIX = {
  tea: ['Tea Stall', 'Chai Point'], coffee: ['Coffee Bar', 'Tiffin Centre'], street: ['Chaat Corner', 'Snacks Cart', 'Pav Bhaji'], restaurant: ['Restaurant', 'Dining Hall', 'Kitchen'],
  cafe: ['Café', 'Coffee House'], sweets: ['Sweets', 'Sweet Mart'], bakery: ['Bakery', 'Bake House'], mess: ['Mess', 'Tiffin Service'], kirana: ['Kirana Store', 'Provision Store', 'General Store'],
  veg: ['Fruits and Vegetables', 'Fresh Veggies'], dairy: ['Milk Parlour', 'Dairy'], flowers: ['Flower Stall', 'Garlands'], clothing: ['Garments', 'Fashion', 'Collection'],
  saree: ['Sarees', 'Silks'], boutique: ['Boutique', 'Designer Studio'], tailor: ['Tailors', 'Stitching Centre'], footwear: ['Footwear', 'Shoe Mart'], jewellery: ['Jewellers', 'Gold House'],
  salon: ['Hair Salon', 'Men’s Parlour'], beauty: ['Beauty Parlour', 'Ladies Salon'], gym: ['Fitness', 'Gym'], studio: ['Yoga Studio', 'Dance Academy'], tuition: ['Classes', 'Tutorials', 'Academy'],
  pharmacy: ['Medicals', 'Pharmacy'], clinic: ['Clinic', 'Dental Care'], mobile: ['Mobile Care', 'Electronics'], mechanic: ['Cycle Works', 'Auto Garage'], laundry: ['Laundry', 'Dry Cleaners', 'Ironing'],
  hardware: ['Hardware', 'Paints'], stationery: ['Stationers', 'Xerox'], pets: ['Pet Shop', 'Pet Care'], services: ['Electricals', 'Plumbing Works'],
};
const LOCAL_SUFFIX = {
  ahmedabad: { tea: ['ni Kitli', 'Tea Stall'], coffee: ['Nashta House'], sweets: ['Farsan', 'Sweets'], mess: ['Thali House', 'Tiffin Service'], street: ['Dabeli Centre', 'Pani Puri', 'Khaman House'] },
  bengaluru: { coffee: ['Darshini', 'Coffee Bar', 'Upahara'], bakery: ['Iyengar Bakery', 'Bakery'], mess: ['Mess', 'PG Kitchen'], street: ['Chaats', 'Bajji Corner'] },
  chennai: { tea: ['Tea Kadai', 'Tea Stall'], coffee: ['Tiffin Centre', 'Bhavan', 'Coffee Bar'], mess: ['Mess', 'Meals'], saree: ['Silks', 'Silk House'], street: ['Sundal Cart', 'Bajji Kadai'] },
};
function nameFor(cityKey, cat, rng) {
  const prefixes = CITIES[cityKey].names;
  const suffixes = LOCAL_SUFFIX[cityKey][cat] || SUFFIX[cat];
  return `${prefixes[Math.floor(rng() * prefixes.length)]} ${suffixes[Math.floor(rng() * suffixes.length)]}`;
}

// ── Building a city ───────────────────────────────────────────────────

export function buildWorld(cityKey, s) {
  const city = CITIES[cityKey];
  const rng = rngFrom(hash(cityKey) ^ s.world.seed);
  const prof = profileOf(cityKey, s);
  const R = s.radii.place;
  const places = city.places.map((p, i) => {
    const a = areaOf(p.type, s);
    const residents = Math.round(a.residents * 1000 * (s.world.scale / 100) * (0.85 + rng() * 0.3));
    const members = Math.round(residents * (s.people.adoption / 100) * prof.adoption * a.digital);
    return { ...p, idx: i, area: a.label, residents, members };
  });
  const cats = activeCategories(s);
  const biz = [];
  for (const p of places) {
    const a = areaOf(p.type, s);
    for (const c of cats) {
      const n = count((p.residents / 10000) * c.per10k * (a.mix[c.key] ?? 1) * (city.mult[c.key] ?? 1), rng);
      for (let k = 0; k < n; k++) {
        // Somewhere inside the neighbourhood's circle.
        const dist = Math.sqrt(rng()) * R;
        const t = rng() * 2 * Math.PI;
        const lat = p.lat + (dist * Math.cos(t)) / 111;
        const lng = p.lng + (dist * Math.sin(t)) / (111 * Math.cos((p.lat * Math.PI) / 180));
        const gst = rng() < c.gst;
        biz.push({
          id: biz.length,
          cat: c.key,
          place: p.idx,
          lat,
          lng,
          gst,
          name: nameFor(cityKey, c.key, rng),
          readiness: clamp(c.readiness * a.digital * Math.sqrt(prof.adoption) * (gst ? 1.15 : 0.85) * (0.7 + rng() * 0.6), 0.02, 0.98),
          spend: a.spend,
          plan: 'off',
          tried: 0,
          quit: 0,
          forced: false,
          hist: [],
          last: null,
        });
      }
    }
  }
  measure({ places, biz }, s);
  return { cityKey, places, biz, week: 0, history: [], log: [], seed: s.world.seed };
}

// How many neighbours on neigh each shop can reach at each distance. Worked
// out once per city, and again when a radius changes.
export function measure(world, s) {
  const R = s.radii.place;
  const { free, near, far, city } = s.radii;
  for (const b of world.biz) {
    const reach = [0, 0, 0, 0];
    for (const p of world.places) {
      const d = km(b.lat, b.lng, p.lat, p.lng);
      reach[0] += p.members * coverage(d, free, R);
      reach[1] += p.members * coverage(d, near, R);
      reach[2] += p.members * coverage(d, far, R);
      reach[3] += p.members * coverage(d, city, R);
    }
    b.reach = reach;
  }
}

// ── The month, the season and the weather ────────────────────────────

export function monthOf(world, s) {
  if (!s.season.calendar) return s.season.month;
  return ((s.season.month - 1 + Math.floor(world.week / WEEKS_PER_MONTH)) % 12) + 1;
}

export const WEATHER = {
  auto: { label: 'Usual for the month' },
  clear: { label: 'Clear', footfall: 1 },
  heat: { label: 'Heat wave', footfall: 0.8 },
  rain: { label: 'Heavy rain', footfall: 0.75 },
};

export function conditions(world, s) {
  const city = CITIES[world.cityKey];
  const month = monthOf(world, s);
  const season = city.seasons[month] || null;
  const w = s.season.weather === 'auto' ? city.weather[month] || { label: 'Fair', footfall: 1 } : WEATHER[s.season.weather];
  return { month, season, weather: w, footfall: (season?.footfall ?? 1) * (w.footfall ?? 1) };
}

// ── What an owner does ───────────────────────────────────────────────

const radiusKey = (c, prof) => {
  const go = c.travel * prof.traffic;
  return go <= 1.5 ? 'near' : go <= 4.5 ? 'far' : 'city';
};
const visitCap = (ticket) => (ticket < 100 ? 200 : ticket < 1000 ? 500 : 1000);

function startPaid(b, c, s, prof, rng, choice) {
  const ticket = c.ticket * b.spend * prof.cost;
  let plan = choice;
  if (!plan) {
    const w = {
      visit: b.gst ? 0.35 : s.owners.informalPerVisit / 100,
      boost: b.gst ? 0.45 : 0.3,
      plus: FREQUENT.has(c.key) && b.gst ? 0.25 : 0.04,
    };
    const total = w.visit + w.boost + w.plus;
    let x = rng() * total;
    plan = x < w.visit ? 'visit' : (x -= w.visit) < w.boost ? 'boost' : 'plus';
  }
  b.plan = plan;
  b.radius = radiusKey(c, prof);
  b.days = clamp(Math.round(s.owners.boostDays), 1, 7);
  b.cap = Math.round(visitCap(ticket) * prof.cost);
  b.paidSince = 0;
  b.window = { value: 0, spend: 0, visits: 0 };
  b.tried++;
}

// ── One week ──────────────────────────────────────────────────────────

export function runWeek(world, s) {
  const rng = rngFrom(hash(world.cityKey) ^ (world.seed * 7919 + world.week * 104729));
  const prof = profileOf(world.cityKey, s);
  const cond = conditions(world, s);
  const cats = Object.fromEntries(activeCategories(s).map((c) => [c.key, c]));
  const R = s.radii.place;
  const RADII = { near: s.radii.near, far: s.radii.far, city: s.radii.city };
  const RIDX = { near: 1, far: 2, city: 3 };
  const PRICE = { near: s.prices.near, far: s.prices.far, city: s.prices.city };
  // What a day of boost buys: up to this many views, inside its circle.
  const VIEWS = { near: s.prices.viewsNear, far: s.prices.viewsFar, city: s.prices.viewsCity };
  const freqCap = s.feed.freqCap;
  const events = [];
  // How likely a neighbour who sees an offer is to claim it: the offer, the
  // city's taste for deals, the season and weather, delivery apps for food,
  // and how loyal people are to the shops they already use.
  const claimBase = (c) => (s.engage.claim / 100) * c.appeal * prof.deals * (cond.season?.mult?.[c.key] ?? 1) * cond.footfall * (c.food ? 1 - prof.delivery * 0.6 : 1) * (1 / prof.loyalty);
  const decayOf = (c, r) => Math.exp(-(0.55 * r) / Math.max(0.2, c.travel * prof.traffic));
  const visitsPerView = (b, c, r) => claimBase(c) * decayOf(c, r) * 0.85 * (s.engage.redeem / 100);

  // Shops that hear about neigh and join, and shops that try paying for reach.
  for (const b of world.biz) {
    const c = cats[b.cat];
    if (!c) continue;
    if (b.plan === 'off') {
      if (rng() < (s.owners.joinRate / 100) * b.readiness) {
        b.plan = 'free';
        b.joined = world.week;
        events.push({ kind: 'join', id: b.id });
      }
    } else if (b.plan === 'free' && !b.forced) {
      const ticket = c.ticket * b.spend * prof.cost;
      const afford = clamp((ticket * c.margin) / 120, 0.15, 1.3);
      // Someone who stopped once is slower to try again.
      if (rng() < (s.owners.trialRate / 100) * b.readiness * afford * 0.5 ** b.quit) {
        startPaid(b, c, s, prof, rng);
        events.push({ kind: 'start', id: b.id, plan: b.plan });
      }
    }
  }

  // How many promoted slots each neighbour has in a week, and how much paid
  // reach the shops want in each neighbourhood.
  const slots = (s.people.weeklyActive / 100) * s.people.sessions * s.people.items * (1 / s.feed.slotEvery);
  const demand = new Float64Array(world.places.length);
  const wants = new Map();
  const want = (b, r, share, maxViews = Infinity) => {
    const list = [];
    let all = 0;
    for (const p of world.places) {
      const cov = coverage(km(b.lat, b.lng, p.lat, p.lng), r, R);
      if (cov <= 0 || !p.members) continue;
      const v = p.members * cov * freqCap * share;
      list.push([p.idx, v]);
      all += v;
    }
    // A pay-per-visit shop only asks for the reach its weekly limit can buy.
    const scale = all > maxViews ? maxViews / all : 1;
    for (const item of list) {
      item[1] *= scale;
      demand[item[0]] += item[1];
    }
    wants.set(b.id, list);
  };
  for (const b of world.biz) {
    const c = cats[b.cat];
    if (!c || !PAID.has(b.plan)) continue;
    if (b.plan === 'boost') want(b, RADII[b.radius], b.days / 7, VIEWS[b.radius] * b.days);
    else if (b.plan === 'plus') {
      const days = s.prices.plusCredit / WEEKS_PER_MONTH / Math.max(1, PRICE.near);
      want(b, RADII.near, Math.min(1, days / 7), VIEWS.near * days);
    }
    else if (b.plan === 'visit') want(b, RADII[b.radius], 1, Math.min(s.prices.visitViews, b.cap / Math.max(1, s.prices.visit) / Math.max(1e-6, visitsPerView(b, c, RADII[b.radius]))));
  }
  const fill = world.places.map((p, i) => (demand[i] > 0 ? Math.min(1, (p.members * slots) / demand[i]) : 1));

  const week = { week: world.week, month: cond.month, revenue: { boost: 0, visit: 0, plus: 0 }, viewsBy: { boost: 0, visit: 0, plus: 0 }, visits: { free: 0, paid: 0 }, views: { free: 0, paid: 0 }, wanted: 0, delivered: 0, hides: 0, stopped: 0, value: 0, spend: 0 };

  for (const b of world.biz) {
    const c = cats[b.cat];
    if (!c || b.plan === 'off') {
      b.last = null;
      continue;
    }
    const ticket = c.ticket * b.spend * prof.cost;
    const offersPerWeek = (b.plan === 'plus' ? s.prices.plusOffers : s.prices.freeOffers) / WEEKS_PER_MONTH;
    const base = claimBase(c);
    const decay = (r) => decayOf(c, r);
    const redeem = s.engage.redeem / 100;

    const freeViews = b.reach[0] * (s.feed.organicSee / 100) * Math.min(1, offersPerWeek) + Math.max(0, b.reach[1] - b.reach[0]) * (s.feed.passShare / 100) * Math.min(1, offersPerWeek);
    const freeVisits = freeViews * base * decay(s.radii.free) * redeem;

    let paidViews = 0;
    let paidVisits = 0;
    let spend = 0;
    let wanted = 0;
    let note = '';
    if (PAID.has(b.plan)) {
      const list = wants.get(b.id) || [];
      wanted = list.reduce((sum, [, v]) => sum + v, 0);
      paidViews = list.reduce((sum, [i, v]) => sum + v * fill[i], 0);
      const got = wanted ? paidViews / wanted : 1;
      const r = b.plan === 'plus' ? RADII.near : RADII[b.radius];
      paidVisits = paidViews * base * decay(r) * 0.85 * redeem;
      if (b.plan === 'boost') {
        spend = PRICE[b.radius] * b.days * got;
        if (got < 1) note = `got ${Math.round(got * 100)}% of the slots it paid for; the rest was refunded`;
      } else if (b.plan === 'visit') {
        spend = paidVisits * s.prices.visit;
        if (spend > b.cap) {
          paidVisits = b.cap / s.prices.visit;
          spend = b.cap;
          note = 'hit its weekly limit';
        }
      } else {
        spend = s.prices.plus / WEEKS_PER_MONTH;
      }
      // Neighbours who hide it. Further away and less relevant: more hides.
      const hides = paidViews * (s.engage.hide / 100) * (2 - decay(r));
      const viewers = paidViews / freqCap;
      week.hides += hides;
      if (b.plan !== 'plus' && viewers > 0 && hides / viewers > s.feed.hideStop / 100) {
        // The boost stops and the rest is refunded.
        spend *= 0.5;
        paidVisits *= 0.5;
        paidViews *= 0.5;
        note = 'stopped: too many neighbours hid it';
        week.stopped++;
        events.push({ kind: 'hidden', id: b.id });
        if (!b.forced) {
          b.plan = 'free';
          b.quit++;
        }
      }
    }

    const visits = freeVisits + paidVisits;
    // Shop Plus also earns its keep through the extra offers it allows.
    const freeShare = Math.min(1, s.prices.freeOffers / WEEKS_PER_MONTH) / Math.max(1e-9, Math.min(1, offersPerWeek));
    const extraFree = b.plan === 'plus' ? freeVisits * Math.max(0, 1 - freeShare) : 0;
    // Only some offer visits are new business; the rest would have come anyway.
    const worth = ticket * c.margin * (s.engage.incremental / 100) * (1 + s.engage.repeat / 100);
    const valuePaid = (paidVisits + extraFree) * worth;
    const last = {
      week: world.week,
      plan: b.plan,
      freeViews,
      paidViews,
      visits,
      paidVisits,
      spend,
      value: visits * worth,
      roi: spend > 0 ? valuePaid / spend : null,
      note,
    };
    b.last = last;
    b.hist.push(last);
    if (b.hist.length > HISTORY) b.hist.shift();

    week.views.free += freeViews;
    week.views.paid += paidViews;
    week.visits.free += freeVisits;
    week.visits.paid += paidVisits;
    week.wanted += wanted;
    week.delivered += paidViews;
    if (PAID.has(last.plan)) week.viewsBy[last.plan] += paidViews;
    if (spend > 0) {
      week.revenue[b.plan === 'plus' ? 'plus' : b.plan === 'visit' ? 'visit' : 'boost'] += spend;
      week.value += valuePaid;
      week.spend += spend;
    }

    // Every four weeks a paying owner looks back: keep it, grow it, or stop.
    if (PAID.has(b.plan) && !b.forced) {
      b.paidSince++;
      b.window.value += valuePaid;
      b.window.spend += spend;
      b.window.visits += paidVisits;
      if (b.paidSince % 4 === 0) {
        const roi = b.window.spend ? b.window.value / b.window.spend : 0;
        // It has to pay back, and the owner has to actually see new faces.
        const tooFew = b.window.visits < s.owners.minVisits;
        if (roi < s.owners.stopRoi || tooFew) {
          if (rng() < 0.75) {
            events.push({ kind: 'stop', id: b.id, plan: b.plan, roi, why: tooFew ? 'few' : 'roi' });
            b.plan = 'free';
            b.quit++;
          }
        } else if (roi > s.owners.growRoi) {
          if (b.plan === 'boost' && b.days < 7) b.days = Math.min(7, b.days + 2);
          else if (b.plan === 'boost' && b.radius !== 'city') b.radius = b.radius === 'near' ? 'far' : 'city';
          else if (b.plan === 'visit') b.cap = Math.min(4000, b.cap * 2);
          events.push({ kind: 'grow', id: b.id, plan: b.plan, roi });
        }
        b.window = { value: 0, spend: 0, visits: 0 };
      }
    }
  }

  const totals = tally(world);
  const membersAll = world.places.reduce((sum, p) => sum + p.members, 0);
  week.counts = totals.counts;
  week.informal = totals.informal;
  week.fill = week.wanted ? week.delivered / week.wanted : 1;
  week.feedItems = membersAll * (s.people.weeklyActive / 100) * s.people.sessions * s.people.items;
  week.promotedShare = week.feedItems ? week.views.paid / week.feedItems : 0;
  week.roi = week.spend ? week.value / week.spend : null;
  week.total = week.revenue.boost + week.revenue.visit + week.revenue.plus;
  week.events = events.length;
  world.history.push(week);
  world.log = [...events.slice(-40).map((e) => ({ ...e, week: world.week })), ...world.log].slice(0, 300);
  world.week++;
  return week;
}

// ── Counting ──────────────────────────────────────────────────────────

export function tally(world, filter = () => true) {
  const counts = { off: 0, free: 0, boost: 0, visit: 0, plus: 0 };
  const informal = { all: 0, on: 0, paying: 0 };
  let total = 0;
  for (const b of world.biz) {
    if (!filter(b)) continue;
    total++;
    counts[b.plan]++;
    if (!b.gst) {
      informal.all++;
      if (b.plan !== 'off') informal.on++;
      if (PAID.has(b.plan)) informal.paying++;
    }
  }
  return { total, counts, informal, on: total - counts.off, paying: counts.boost + counts.visit + counts.plus };
}

// Per kind of business, or per neighbourhood: how many, how many have no
// GSTIN, how many are on neigh and paying, and last week's money and visits.
export function breakdown(world, by) {
  const rows = new Map();
  for (const b of world.biz) {
    const key = by === 'place' ? b.place : b.cat;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { key, total: 0, gst: 0, on: 0, paying: 0, revenue: 0, visits: 0, value: 0, spend: 0 }));
    r.total++;
    if (b.gst) r.gst++;
    if (b.plan !== 'off') r.on++;
    if (PAID.has(b.plan)) r.paying++;
    if (b.last) {
      r.revenue += b.last.spend;
      r.visits += b.last.visits;
      if (b.last.spend > 0) {
        r.value += b.last.roi * b.last.spend;
        r.spend += b.last.spend;
      }
    }
  }
  return [...rows.values()].map((r) => ({ ...r, roi: r.spend ? r.value / r.spend : null }));
}

// Try a plan on one shop by hand; it keeps it until let go.
export function forcePlan(world, s, id, plan) {
  const b = world.biz[id];
  const c = categoryOf(b.cat, s);
  const prof = profileOf(world.cityKey, s);
  if (plan === 'auto') {
    b.forced = false;
    return;
  }
  if (plan === 'off' || plan === 'free') {
    b.plan = plan;
    b.forced = true;
    return;
  }
  startPaid(b, c, s, prof, Math.random, plan);
  b.forced = true;
}
