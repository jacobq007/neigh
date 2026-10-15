// The Meet tab: what's on and selling passes, buying them, your passes, and
// the host's side (creating an event, the dashboard and the gate).
import { Router } from 'express';
import { db, tx } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { RINGS, boundingBox, jitter, nearestPlace } from '../places.js';
import { getPost, queryPosts, rollRecurring } from '../queries.js';
import { centerFrom, cleanText, fail, locationFrom, parseJson, removeUploads, toInt, truthy, upload, uploadedUrl } from '../util.js';
import { assertCanSpeak } from '../moderation.js';
import { iso } from '../clock.js';
import {
  BOOKING_FEE,
  CATEGORIES,
  MAX_PER_ORDER,
  PAYMENTS,
  dashboard,
  findGuests,
  hostEvent,
  istDay,
  passByCode,
  passesOf,
  placeOrder,
  scan,
  sellingLabel,
  ticketing,
} from '../tickets.js';

const r = Router();
r.use('/meet', requireAuth, requireMember, (_req, _res, next) => {
  rollRecurring();
  next();
});

const WHENS = ['tonight', 'tomorrow', 'weekend', 'week', 'all'];
const DAY_MS = 864e5;
const IST_MS = 330 * 60e3;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// The city's calendar days a "when" filter covers; null for any day. "when"
// is one day ("2026-10-14") or a named range.
function dayWindow(when, now) {
  if (when === 'all') return null;
  if (DATE_RE.test(when)) return new Set([when]);
  const key = (d) => istDay(now + d * DAY_MS);
  if (when === 'tonight') return new Set([key(0)]);
  if (when === 'tomorrow') return new Set([key(1)]);
  if (when === 'week') return new Set([0, 1, 2, 3, 4, 5, 6].map(key));
  const dow = new Date(now + IST_MS).getUTCDay();
  if (dow === 0) return new Set([key(0)]);
  return new Set([key(6 - dow), key(7 - dow)]);
}

// Every event in the city that's still to come or on right now.
function upcoming(me, center) {
  const km = RINGS.at(-1);
  const box = boundingBox(center.lat, center.lng, km);
  return queryPosts(
    `p.type = 'event'
     AND (p.starts_at >= :since OR EXISTS (SELECT 1 FROM event_nights n WHERE n.post_id = p.id AND n.ends_at > :now))
     AND p.lat BETWEEN :minLat AND :maxLat AND p.lng BETWEEN :minLng AND :maxLng
     AND dist_km(:lat, :lng, p.lat, p.lng) <= :km`,
    'p.starts_at ASC',
    {
      me: me.id, lat: center.lat, lng: center.lng, km, ...box, limit: 150, offset: 0,
      since: new Date(Date.now() - 3 * 3600e3).toISOString(), now: new Date().toISOString(),
    },
    me.id
  );
}

// How many upcoming passes you hold, per event.
function myPassCounts(userId, now) {
  const rows = db
    .prepare(
      `SELECT t.post_id, COUNT(*) AS n FROM tickets t LEFT JOIN event_nights n ON n.id = t.night_id
       JOIN posts p ON p.id = t.post_id
       WHERE t.user_id = :me AND p.user_id != :me AND t.status = 'valid'
         AND (CASE WHEN t.night_id IS NULL
               THEN EXISTS (SELECT 1 FROM event_nights x WHERE x.post_id = t.post_id AND x.ends_at > :now)
               ELSE n.ends_at > :now END)
       GROUP BY t.post_id`
    )
    .all({ me: userId, now: new Date(now).toISOString() });
  return new Map(rows.map((x) => [x.post_id, x.n]));
}

// An event as a row in the Meet tab. Ticketed events show the night that
// matched the filter; others are the RSVP meetups posted from the composer.
function card(post, tk, night, myPasses) {
  const x = post.extra;
  const prices = tk ? new Set(tk.passes.map((p) => p.price)) : null;
  return {
    id: post.id,
    ticketed: !!tk,
    title: post.title,
    category: x.category || null,
    venue: x.venue || null,
    place: post.place,
    dist: post.dist,
    image: post.image,
    cover: x.cover || null,
    host: { username: post.author.username, name: post.author.business_name || post.author.name, is_business: post.author.is_business },
    starts_at: night ? night.starts_at : post.starts_at,
    ends_at: night ? night.ends_at : null,
    night: night && tk.nights.length > 1 ? { number: night.number, of: tk.nights.length } : null,
    live: !!night?.live,
    price: tk
      ? { from: tk.from_price, to: Math.max(...prices), free: tk.free, varies: prices.size > 1 }
      : { from: post.price, free: !post.price, at_door: !!post.price, pay_own: !!x.pay_own },
    selling: tk ? sellingLabel(tk, night) : null,
    mine: post.mine,
    my_passes: myPasses || 0,
    my_rsvp: post.my_rsvp || null,
    going_count: tk ? null : post.going_count,
  };
}

// What's on, plus the counts that make the filters useful: how many events
// on each of the next 7 days, and of each kind on the chosen day(s).
r.get('/meet', (req, res) => {
  const now = Date.now();
  const when = WHENS.includes(req.query.when) || DATE_RE.test(req.query.when) ? req.query.when : 'all';
  const cat = req.query.cat === 'free' || CATEGORIES.includes(req.query.cat) ? req.query.cat : null;
  const today = istDay(now);
  const days = dayWindow(when, now);
  const mine = myPassCounts(req.user.id, now);

  // Each event with the times it's on that haven't finished: its nights, or
  // a meetup's one start time. A night on right now counts for today.
  const all = upcoming(req.user, centerFrom(req))
    .map((post) => {
      const tk = post.extra.ticketed ? ticketing(post.id, now) : null;
      const times = tk ? tk.nights.filter((n) => !n.done) : [{ starts_at: post.starts_at, live: false }];
      return { post, tk, times };
    })
    .filter((x) => x.times.length);
  const onDay = (t, key) => istDay(Date.parse(t.starts_at)) === key || (key === today && t.live);
  const isFree = (x) => (x.tk ? x.tk.free : !x.post.price);
  const inCat = (x) => (cat === 'free' ? isFree(x) : !cat || x.post.extra.category === cat);

  // Days count what's in the chosen kind; kinds count what's on the chosen days.
  const week = Array.from({ length: 7 }, (_, d) => istDay(now + d * DAY_MS));
  const pool = all.filter(inCat);
  const dayCounts = week.map((date) => ({ date, count: pool.filter((x) => x.times.some((t) => onDay(t, date))).length }));

  const cards = [];
  for (const x of all) {
    const t = days ? x.times.find((tm) => [...days].some((key) => onDay(tm, key))) : x.times[0];
    if (!t) continue;
    cards.push(x.tk ? card(x.post, x.tk, t, mine.get(x.post.id)) : card(x.post, null, null, 0));
  }
  // Every kind, with how many are on the chosen days and how many in all.
  const cats = [
    ...CATEGORIES.map((name) => ({
      name,
      count: cards.filter((c) => c.category === name).length,
      any: all.filter((x) => x.post.extra.category === name).length,
    })),
    { name: 'free', count: cards.filter((c) => c.price.free).length, any: all.filter(isFree).length },
  ];

  const events = cards.filter((c) => (cat === 'free' ? c.price.free : !cat || c.category === cat));
  events.sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.dist - b.dist);
  const passes = passesOf(req.user.id, now).filter((p) => p.upcoming);
  res.json({
    events,
    days: dayCounts,
    total: pool.length,
    total_all: all.length,
    in_window: cards.length,
    cats,
    next_pass: passes[0] || null,
    passes: passes.length,
  });
});

function loadTicketed(req) {
  const post = getPost(toInt(req.params.id), req.user, centerFrom(req));
  if (!post || post.type !== 'event') fail(404, 'This event was taken down.');
  return post;
}

// One event: its nights, what each pass costs and how many are left, and any
// passes you already hold for it.
r.get('/meet/events/:id', (req, res) => {
  const post = loadTicketed(req);
  const tk = ticketing(post.id);
  if (!tk) return res.json({ post, ticketed: false });
  const mine = passesOf(req.user.id).filter((p) => p.event.id === post.id && p.upcoming);
  res.json({
    post,
    ticketed: true,
    nights: tk.nights,
    passes: tk.passes,
    selling: sellingLabel(tk),
    from_price: tk.from_price,
    free: tk.free,
    my_passes: mine,
    booking_fee: BOOKING_FEE,
    payments: PAYMENTS,
    max_per_order: MAX_PER_ORDER,
  });
});

r.post('/meet/events/:id/orders', (req, res) => {
  const row = db.prepare("SELECT * FROM posts WHERE id = ? AND type = 'event'").get(toInt(req.params.id));
  if (!row) fail(404, 'This event was taken down.');
  if (!JSON.parse(row.extra || '{}').ticketed) fail(400, 'This event doesn’t sell passes.');
  const out = placeOrder(req.user, row, req.body || {});
  res.status(201).json(out);
});

r.get('/meet/passes', (req, res) => {
  res.json(passesOf(req.user.id));
});

r.get('/meet/passes/:code', (req, res) => {
  res.json(passByCode(req.user, req.params.code));
});

// ── Hosting ─────────────────────────────────────────────────────────
// Your events: the ones still to come, and the last month's.
r.get('/meet/hosting', (req, res) => {
  const center = centerFrom(req);
  const posts = queryPosts(
    `p.type = 'event' AND p.user_id = :me AND (p.starts_at >= :since OR EXISTS (SELECT 1 FROM event_nights n WHERE n.post_id = p.id AND n.ends_at > :since))`,
    'p.starts_at ASC',
    { me: req.user.id, lat: center.lat, lng: center.lng, since: new Date(Date.now() - 30 * DAY_MS).toISOString(), limit: 50, offset: 0 },
    req.user.id
  );
  const now = Date.now();
  res.json(
    posts.map((post) => {
      const tk = ticketing(post.id, now);
      if (!tk) return { ...card(post, null, null, 0), over: Date.parse(post.starts_at) < now - 3 * 3600e3 };
      const sales = db.prepare("SELECT COALESCE(SUM(subtotal), 0) AS s FROM orders WHERE post_id = ? AND status = 'paid'").get(post.id).s;
      const night = tk.nights.find((n) => n.live) || tk.next;
      return {
        ...card(post, tk, night || tk.nights.at(-1), 0),
        over: !tk.next,
        sales,
        passes_sold: tk.passes.reduce((a, p) => a + p.sold, 0),
        tonight: night ? { number: night.number, sold: night.sold, capacity: night.capacity, live: night.live } : null,
      };
    })
  );
});

const UPI_RE = /^[\w.-]{2,}@[a-z][a-z0-9]{1,}$/i;

// A new event that sells passes (or free ones). The poster is optional; the
// rest comes as JSON in "data".
r.post('/meet/events', upload.single('image'), (req, res) => {
  const image = uploadedUrl(req.file);
  try {
    assertCanSpeak(req.user);
    const b = parseJson(req.body.data, null) || req.body || {};
    const title = cleanText(b.title, 80) || fail(400, 'Give your event a name.');
    const text = cleanText(b.text, 600);
    const category = CATEGORIES.includes(b.category) ? b.category : fail(400, 'Pick what kind of event it is.');
    const venue = cleanText(b.venue, 120) || fail(400, 'Where is it? Add the venue.');

    const now = Date.now();
    const nights = (Array.isArray(b.nights) ? b.nights : [])
      .map((n) => ({ start: Date.parse(n?.starts_at), end: Date.parse(n?.ends_at) }))
      .sort((a, b2) => a.start - b2.start);
    if (!nights.length) fail(400, 'When is it? Add at least one date.');
    if (nights.length > 31) fail(400, 'Up to 31 nights for one event.');
    for (const n of nights) {
      if (!Number.isFinite(n.start) || !Number.isFinite(n.end)) fail(400, 'One of the dates isn’t right.');
      if (n.start < now - 3600e3) fail(400, 'One of the dates is in the past.');
      if (n.end <= n.start || n.end - n.start > 18 * 3600e3) fail(400, 'Each night should end after it starts, within 18 hours.');
    }
    const capacity = b.capacity === '' || b.capacity == null ? null : toInt(b.capacity, NaN);
    if (capacity !== null && !(capacity >= 1 && capacity <= 100000)) fail(400, 'How many people fit? Use a number up to 1,00,000.');

    const passes = (Array.isArray(b.passes) ? b.passes : []).map((p, i) => {
      const name = cleanText(p?.name, 40) || fail(400, `Pass ${i + 1} needs a name.`);
      const price = toInt(p?.price, NaN);
      if (!(price >= 0 && price <= 100000)) fail(400, `${name}: the price should be in rupees, 0 for free.`);
      const admits = toInt(p?.admits, NaN);
      if (!(admits >= 1 && admits <= 20)) fail(400, `${name}: a pass lets in 1 to 20 people.`);
      const qty = p?.qty === '' || p?.qty == null ? null : toInt(p.qty, NaN);
      if (qty !== null && !(qty >= 1 && qty <= 100000)) fail(400, `${name}: how many to sell should be a number.`);
      const season = truthy(p?.season) && nights.length > 1;
      return { name, note: cleanText(p?.note, 80) || null, price, admits, qty, season };
    });
    if (!passes.length) fail(400, 'Add at least one pass.');
    if (passes.length > 8) fail(400, 'Up to 8 kinds of pass.');

    const rules = (Array.isArray(b.rules) ? b.rules : []).map((x) => cleanText(x, 100)).filter(Boolean).slice(0, 6);
    const paid = passes.some((p) => p.price > 0);
    let upi = req.user.payout_upi;
    if (b.payout_upi) {
      upi = cleanText(b.payout_upi, 60);
      if (!UPI_RE.test(upi)) fail(400, 'That UPI ID doesn’t look right. It’s like name@okbank.');
    }
    if (paid && !upi) fail(400, 'Add the UPI ID your pass money should go to.');

    const loc = locationFrom(b, req.user) || fail(400, 'Choose where it is.');
    const point = loc.exact ? { lat: loc.lat, lng: loc.lng } : jitter(loc.lat, loc.lng, 350);
    const cover = b.cover && typeof b.cover === 'object' ? { motif: toInt(b.cover.motif, 0) % 4, palette: toInt(b.cover.palette, 0) % 6 } : { motif: 0, palette: 0 };
    const extra = { style: 'event', ticketed: true, category, venue, rules, names_required: truthy(b.names_required), cover };

    const postId = tx(() => {
      const info = db
        .prepare(
          `INSERT INTO posts (user_id, type, text, title, image, price, starts_at, extra, lat, lng, place_id, created_at)
           VALUES (?, 'event', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(req.user.id, text, title, image, Math.min(...passes.map((p) => p.price)), new Date(nights[0].start).toISOString(),
          JSON.stringify(extra), point.lat, point.lng, nearestPlace(point.lat, point.lng).id, iso());
      const id = Number(info.lastInsertRowid);
      const night = db.prepare('INSERT INTO event_nights (post_id, starts_at, ends_at, capacity) VALUES (?, ?, ?, ?)');
      for (const n of nights) night.run(id, new Date(n.start).toISOString(), new Date(n.end).toISOString(), capacity);
      const pass = db.prepare('INSERT INTO pass_types (post_id, name, note, price, admits, qty, season, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      passes.forEach((p, i) => pass.run(id, p.name, p.note, p.price, p.admits, p.qty, p.season ? 1 : 0, i));
      if (upi !== req.user.payout_upi) db.prepare('UPDATE users SET payout_upi = ? WHERE id = ?').run(upi, req.user.id);
      return id;
    });
    res.status(201).json({ id: postId });
  } catch (err) {
    removeUploads(image);
    throw err;
  }
});

r.get('/meet/events/:id/dashboard', (req, res) => {
  const post = hostEvent(req.user, toInt(req.params.id));
  res.json(dashboard(post, req.user, req.query.night));
});

r.post('/meet/events/:id/scan', (req, res) => {
  const post = hostEvent(req.user, toInt(req.params.id));
  res.json(scan(post, req.user, req.body || {}));
});

r.get('/meet/events/:id/guests', (req, res) => {
  const post = hostEvent(req.user, toInt(req.params.id));
  res.json(findGuests(post, req.query.q, req.query.night));
});

export default r;
