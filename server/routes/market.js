// The Market: homes to rent and second-hand things, straight from neighbours.
// Built against what goes wrong elsewhere: brokers posing as owners (anyone
// with more than 3 live homes is shown as an agent), stale listings (21 days
// unless re-confirmed), spam calls (numbers private unless shared, visits by
// slot), and payment scams (hold for 24 hours without paying, meet somewhere
// public halfway).
import { Router } from 'express';
import { db, notify, tx } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { boundingBox, distanceKm, jitter, nearestPlace, placeById } from '../places.js';
import { LISTING_DAYS, freshSince, getPost, publicUser, queryPosts, recordViews } from '../queries.js';
import { levelFor } from '../standing.js';
import { isSettling } from '../presence.js';
import { isNew } from '../rules.js';
import { centerFrom, cleanPhone, cleanText, fail, locationFrom, parseJson, removeUploads, toInt, truthy, uploadListing, uploadedUrl } from '../util.js';

export const HOME_KINDS = ['Apartment', 'Independent house', 'PG or hostel', 'Room in a shared flat', 'Shop', 'Office'];
export const BHKS = ['1 RK', '1 BHK', '2 BHK', '3 BHK', '4+ BHK'];
export const FURNISHING = ['Unfurnished', 'Semi-furnished', 'Furnished'];
export const FURNISHED_WITH = ['Beds', 'Wardrobes', 'AC', 'Fridge', 'Geyser', 'Washing machine', 'Sofa', 'TV', 'Modular kitchen', 'Dining table'];
export const SUITS = ['Anyone', 'Family', 'Working professionals', 'Students'];
export const WATER = ['24 hours', 'Set hours'];
export const WATER_SOURCES = ['Corporation', 'Borewell', 'Tanker'];
export const POWER = ['Full', 'Lifts only', 'None'];
export const PARKING = ['None', 'Bike', 'Car', 'Car, covered'];
export const GAS = ['Piped', 'Cylinder'];
export const VISIT_SLOTS = ['Weekday mornings', 'Weekday evenings', 'Saturday morning', 'Saturday evening', 'Sunday, any time'];
export const THING_CATEGORIES = ['Furniture', 'Electronics', 'Appliances', 'Cycles and vehicles', 'Kids', 'Books', 'Fashion', 'Sports', 'Music', 'Home and kitchen', 'Other'];
export const CONDITIONS = ['New', 'Like new', 'Good', 'Fair', 'For parts'];
export const HANDOVERS = ['pickup', 'meet', 'drop'];
const AGENT_THRESHOLD = 3;
const HOLD_HOURS = 24;

const r = Router();
r.use(requireAuth);

// Housekeeping, at most once a minute: lapse old holds, and nudge owners a
// few days before a listing would drop off.
let lastRun = 0;
function maintain() {
  if (Date.now() - lastRun < 60e3) return;
  lastRun = Date.now();
  const now = new Date().toISOString();
  const lapsed = db.prepare("SELECT id, user_id, held_by FROM posts WHERE status = 'held' AND held_until < ?").all(now);
  for (const p of lapsed) {
    db.prepare("UPDATE posts SET status = 'active', held_by = NULL, held_until = NULL WHERE id = ?").run(p.id);
  }
  const due = db
    .prepare(
      `SELECT id, user_id, extra, confirmed_at FROM posts
       WHERE type IN ('rental', 'item') AND status != 'closed' AND confirmed_at < ? AND confirmed_at >= ?`
    )
    .all(new Date(Date.now() - (LISTING_DAYS - 3) * 864e5).toISOString(), freshSince());
  for (const p of due) {
    const extra = parseJson(p.extra, {});
    if (extra.nudged_at && extra.nudged_at > p.confirmed_at) continue;
    extra.nudged_at = now;
    db.prepare('UPDATE posts SET extra = ? WHERE id = ?').run(JSON.stringify(extra), p.id);
    notify({ userId: p.user_id, kind: 'listing', postId: p.id, body: 'Still available? Confirm to keep your listing up for another 3 weeks.' });
  }
}
r.use((_req, _res, next) => {
  maintain();
  next();
});

const clampKm = (v, d) => Math.min(Math.max(parseFloat(v) || d, 0.5), 30);
const oneOf = (v, list, d = null) => (list.includes(v) ? v : d);
const listOf = (v, list) => [].concat(parseJson(v, v ? String(v).split(',') : [])).filter((x) => list.includes(x));

function baseParams(req, km) {
  const center = centerFrom(req);
  return { me: req.user.id, lat: center.lat, lng: center.lng, km, fresh: freshSince(), ...boundingBox(center.lat, center.lng, km), offset: 0 };
}
const NEAR = `p.lat BETWEEN :minLat AND :maxLat AND p.lng BETWEEN :minLng AND :maxLng AND dist_km(:lat, :lng, p.lat, p.lng) <= :km`;
const LIVE = `p.status != 'closed' AND p.confirmed_at >= :fresh`;

// ── Homes ───────────────────────────────────────────────────────────

function homeFilters(q) {
  return {
    bhk: listOf(q.bhk, BHKS),
    max: toInt(q.max, 0) || null,
    kind: oneOf(q.kind, HOME_KINDS),
    suits: oneOf(q.suits, SUITS),
    furnishing: oneOf(q.furnishing, FURNISHING),
    pets: truthy(q.pets),
  };
}

function homeWhere(f, params) {
  let where = `p.type = 'rental' AND ${LIVE} AND ${NEAR}`;
  if (f.bhk.length) {
    where += ` AND json_extract(p.extra, '$.bhk') IN (${f.bhk.map((_, i) => `:bhk${i}`).join(', ')})`;
    f.bhk.forEach((b, i) => (params[`bhk${i}`] = b));
  }
  if (f.max) {
    where += ' AND p.price <= :max';
    params.max = f.max;
  }
  if (f.kind) {
    where += " AND json_extract(p.extra, '$.kind') = :kind";
    params.kind = f.kind;
  }
  if (f.suits) {
    where += " AND COALESCE(json_extract(p.extra, '$.suits'), 'Anyone') IN ('Anyone', :suits)";
    params.suits = f.suits;
  }
  if (f.furnishing) {
    where += " AND json_extract(p.extra, '$.furnishing') = :furnishing";
    params.furnishing = f.furnishing;
  }
  if (f.pets) where += " AND json_extract(p.extra, '$.pets') = 1";
  return where;
}

// What similar homes nearby rent for: the middle half of recent listings.
function fairRent({ lat, lng }, bhk, km = 3) {
  const box = boundingBox(lat, lng, km);
  const rows = db
    .prepare(
      `SELECT price FROM posts WHERE type = 'rental' AND price > 0 AND created_at >= :since
       AND lat BETWEEN :minLat AND :maxLat AND lng BETWEEN :minLng AND :maxLng AND dist_km(:lat, :lng, lat, lng) <= :km
       ${bhk ? "AND json_extract(extra, '$.bhk') = :bhk" : ''}`
    )
    .all({ since: new Date(Date.now() - 120 * 864e5).toISOString(), lat, lng, km, ...box, ...(bhk ? { bhk } : {}) })
    .map((x) => x.price)
    .sort((a, b) => a - b);
  if (rows.length < 3) return null;
  const at = (q) => rows[Math.min(rows.length - 1, Math.round(q * (rows.length - 1)))];
  const round = (n) => Math.round(n / 500) * 500;
  return { bhk, km, count: rows.length, low: round(at(0.25)), high: round(at(0.75)), median: round(at(0.5)) };
}

const alertKey = (f) => JSON.stringify(f);

r.get('/market/homes', (req, res) => {
  const km = clampKm(req.query.km, 3);
  const f = homeFilters(req.query);
  const params = { ...baseParams(req, km), limit: 60 };
  const where = homeWhere(f, params);
  const sort = req.query.sort === 'price' ? 'p.price ASC' : req.query.sort === 'nearest' ? 'dist ASC' : 'p.created_at DESC';
  const listings = queryPosts(where, sort, params, req.user.id);
  const alert = db.prepare("SELECT 1 FROM saved_searches WHERE user_id = ? AND kind = 'rental' AND filters = ?").get(req.user.id, alertKey({ ...f, km }));
  res.json({ listings, fair: fairRent(centerFrom(req), f.bhk.length === 1 ? f.bhk[0] : null, km), km, alert: !!alert });
});

r.get('/market/fair', (req, res) => {
  const center = centerFrom(req);
  const bhk = oneOf(req.query.bhk, BHKS);
  const point = req.query.place_id && placeById(req.query.place_id);
  res.json(fairRent(point || center, bhk, clampKm(req.query.km, 3)) || fairRent(point || center, bhk, 6));
});

// ── Things ──────────────────────────────────────────────────────────

r.get('/market/things', (req, res) => {
  const km = clampKm(req.query.km, 6);
  const params = { ...baseParams(req, km), limit: 60 };
  let where = `p.type = 'item' AND ${LIVE} AND ${NEAR}`;
  const category = oneOf(req.query.category, THING_CATEGORIES);
  if (category) {
    where += " AND json_extract(p.extra, '$.category') = :category";
    params.category = category;
  }
  const q = cleanText(req.query.q, 60);
  if (q) {
    where += ' AND (p.title LIKE :q OR p.text LIKE :q)';
    params.q = `%${q}%`;
  }
  if (req.query.mode === 'free') where += " AND json_extract(p.extra, '$.mode') = 'free'";
  const items = queryPosts(where, 'dist ASC, p.created_at DESC', params, req.user.id);
  const freeParams = { ...baseParams(req, 3), limit: 12 };
  const free = queryPosts(`p.type = 'item' AND ${LIVE} AND ${NEAR} AND json_extract(p.extra, '$.mode') = 'free'`, 'dist ASC', freeParams, req.user.id);
  res.json({ items, free, km, categories: THING_CATEGORIES });
});

// What similar things sold or are listed for nearby.
r.get('/market/similar', (req, res) => {
  const category = oneOf(req.query.category, THING_CATEGORIES);
  if (!category) return res.json(null);
  const { lat, lng } = centerFrom(req);
  const box = boundingBox(lat, lng, 8);
  const prices = db
    .prepare(
      `SELECT price FROM posts WHERE type = 'item' AND price > 0 AND json_extract(extra, '$.category') = :category
       AND created_at >= :since AND lat BETWEEN :minLat AND :maxLat AND lng BETWEEN :minLng AND :maxLng`
    )
    .all({ category, since: new Date(Date.now() - 180 * 864e5).toISOString(), ...box })
    .map((x) => x.price)
    .sort((a, b) => a - b);
  if (prices.length < 3) return res.json(null);
  const at = (q) => prices[Math.round(q * (prices.length - 1))];
  res.json({ category, low: at(0.25), high: at(0.75), count: prices.length });
});

// Price pins for the map.
r.get('/market/map', (req, res) => {
  const km = clampKm(req.query.km, 3);
  const type = req.query.kind === 'item' ? 'item' : 'rental';
  const params = { ...baseParams(req, km), limit: 300 };
  let where = `p.type = '${type}' AND ${LIVE} AND ${NEAR}`;
  if (type === 'rental') where = homeWhere(homeFilters(req.query), params);
  const category = type === 'item' && oneOf(req.query.category, THING_CATEGORIES);
  if (category) {
    where += " AND json_extract(p.extra, '$.category') = :category";
    params.category = category;
  }
  res.json(queryPosts(where, 'p.price ASC', params, req.user.id));
});

// ── One listing ─────────────────────────────────────────────────────

function loadListing(req) {
  const post = getPost(toInt(req.params.id), req.user, centerFrom(req));
  if (!post || !['rental', 'item'].includes(post.type)) fail(404, 'This listing was taken down.');
  return post;
}

function ownerOf(post) {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(post.author.id);
  const liveHomes = db
    .prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND type = 'rental' AND status != 'closed' AND confirmed_at >= ?")
    .get(u.id, freshSince()).n;
  const passedOn = db
    .prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND type = 'item' AND status = 'closed'")
    .get(u.id).n;
  return {
    ...publicUser(u),
    level: levelFor(u.id),
    access: u.access || 'member',
    live_homes: liveHomes,
    things_passed_on: passedOn,
    agent: liveHomes > AGENT_THRESHOLD,
  };
}

// Suggest a busy public spot roughly halfway: the nearest shop on neigh to
// the midpoint, else the neighbourhood there.
function meetHalfway(me, post) {
  const mid = { lat: (me.lat + post.lat) / 2, lng: (me.lng + post.lng) / 2 };
  const shops = db.prepare('SELECT id, name, lat, lng, place_id FROM shops').all();
  let best = null;
  for (const s of shops) {
    const d = distanceKm(mid.lat, mid.lng, s.lat, s.lng);
    if (d < 2 && (!best || d < best.d)) best = { ...s, d };
  }
  const spot = best || { name: `Around ${nearestPlace(mid.lat, mid.lng).name}`, ...mid, place_id: nearestPlace(mid.lat, mid.lng).id };
  return {
    name: spot.name,
    shop_id: best?.id || null,
    place: placeById(spot.place_id)?.name,
    you_km: Math.round(distanceKm(me.lat, me.lng, spot.lat, spot.lng) * 10) / 10,
    them_km: Math.round(distanceKm(post.lat, post.lng, spot.lat, spot.lng) * 10) / 10,
  };
}

r.get('/listings/:id', (req, res) => {
  const post = loadListing(req);
  recordViews([post], req.user.id);
  const me = req.user;
  const vouchers = db
    .prepare(
      `SELECT u.username, u.name, u.avatar FROM vouches v JOIN users u ON u.id = v.user_id
       WHERE v.post_id = ? ORDER BY v.created_at DESC`
    )
    .all(post.id);
  const myVisit = db.prepare('SELECT id, slot, note, status, share_phone FROM visit_requests WHERE post_id = ? AND user_id = ?').get(post.id, me.id);
  const extra = { ...post.extra };
  // Accepted visitors get the address (and the number, if the owner shared it).
  let revealed = null;
  if (myVisit?.status === 'accepted') {
    const raw = parseJson(db.prepare('SELECT extra FROM posts WHERE id = ?').get(post.id).extra, {});
    revealed = { address: raw.address || null, phone: myVisit.share_phone ? db.prepare('SELECT phone FROM users WHERE id = ?').get(post.author.id).phone : null };
  }
  res.json({
    ...post,
    extra,
    owner: ownerOf(post),
    vouches: { count: vouchers.length, mine: vouchers.some((v) => v.username === me.username), preview: vouchers.slice(0, 3) },
    visit: myVisit ? { ...myVisit, share_phone: !!myVisit.share_phone, revealed } : null,
    pending_visits: post.mine ? db.prepare("SELECT COUNT(*) AS n FROM visit_requests WHERE post_id = ? AND status = 'pending'").get(post.id).n : 0,
    meet: post.type === 'item' && !post.mine && [].concat(post.extra.handover || []).includes('meet') ? meetHalfway(me, post) : null,
  });
});

// ── Creating a listing ──────────────────────────────────────────────

r.post('/listings', uploadListing, (req, res) => {
  const urls = (req.files || []).map(uploadedUrl);
  try {
    const b = req.body;
    const type = b.type === 'item' ? 'item' : 'rental';
    if (type === 'item' && req.user.access === 'lister') fail(403, 'Selling things needs a key from a neighbour. You can list homes.');
    if (!urls.length) fail(400, type === 'rental' ? 'Add at least one photo of the place.' : 'Add at least one photo.');
    const labels = [].concat(parseJson(b.labels, []));
    const text = cleanText(b.text, 600);
    const loc = locationFrom(b, req.user);
    // The public point is always fuzzed; an exact pin stays private.
    const point = jitter(loc.lat, loc.lng, type === 'rental' ? 300 : 350);
    const place = nearestPlace(loc.lat, loc.lng);
    let title;
    let price;
    let extra;

    if (type === 'rental') {
      const kind = oneOf(b.kind, HOME_KINDS) || fail(400, 'What kind of place is it?');
      const bhk = oneOf(b.bhk, BHKS);
      if (['Apartment', 'Independent house'].includes(kind) && !bhk) fail(400, 'How many bedrooms? Pick a size.');
      price = toInt(b.price, 0);
      if (price < 500) fail(400, 'Add the monthly rent.');
      const deposit = toInt(b.deposit, 0);
      extra = {
        kind,
        bhk,
        bathrooms: Math.min(toInt(b.bathrooms, 0), 9) || null,
        balconies: Math.min(toInt(b.balconies, 0), 9),
        area_sqft: toInt(b.area_sqft, 0) || null,
        floor: cleanText(b.floor, 20) || null,
        lift: truthy(b.lift),
        furnishing: oneOf(b.furnishing, FURNISHING),
        furnished_with: listOf(b.furnished_with, FURNISHED_WITH),
        ac_count: toInt(b.ac_count, 0) || null,
        water: oneOf(b.water, WATER),
        water_sources: listOf(b.water_sources, WATER_SOURCES),
        power: oneOf(b.power, POWER),
        parking: oneOf(b.parking, PARKING),
        gas: oneOf(b.gas, GAS),
        pets: truthy(b.pets),
        suits: oneOf(b.suits, SUITS, 'Anyone'),
        deposit: deposit || null,
        maintenance: b.maintenance === 'included' ? 'included' : toInt(b.maintenance, 0) || null,
        lock_in: cleanText(b.lock_in, 20) || null,
        available: cleanText(b.available, 40) || 'Now',
        negotiable: truthy(b.negotiable),
        visit_slots: listOf(b.visit_slots, VISIT_SLOTS),
        landmark: cleanText(b.landmark, 80) || null,
        address: cleanText(b.address, 160) || null,
        pin: loc.exact ? { lat: loc.lat, lng: loc.lng } : null,
        show_phone: truthy(b.show_phone),
      };
      if (!extra.visit_slots.length) fail(400, 'Pick at least one time people can visit.');
      if (extra.show_phone && !req.user.phone) fail(400, 'Add your number in settings to share it.');
      const size = bhk || kind;
      title = cleanText(b.title, 90) || `${size}${kind === 'Apartment' ? ' apartment' : ''} in ${place.name}`;
    } else {
      title = cleanText(b.title, 90) || fail(400, 'What are you selling?');
      const mode = oneOf(b.mode, ['sell', 'free', 'swap'], 'sell');
      price = mode === 'sell' ? toInt(b.price, 0) : null;
      if (mode === 'sell' && !price) fail(400, 'Add a price, or give it away free.');
      extra = {
        category: oneOf(b.category, THING_CATEGORIES, 'Other'),
        condition: oneOf(b.condition, CONDITIONS) || fail(400, 'What condition is it in?'),
        flaws: cleanText(b.flaws, 200) || null,
        mode,
        negotiable: mode === 'sell' && truthy(b.negotiable),
        bought_year: toInt(b.bought_year, 0) || null,
        bill: truthy(b.bill),
        size: cleanText(b.size, 40) || null,
        handover: listOf(b.handover, HANDOVERS),
        drop_km: toInt(b.drop_km, 0) || null,
        show_phone: truthy(b.show_phone) && !!req.user.phone,
      };
      if (!extra.handover.length) extra.handover = ['meet'];
    }

    const now = new Date().toISOString();
    const postId = tx(() => {
      const info = db
        .prepare(
          `INSERT INTO posts (user_id, type, text, title, image, price, extra, lat, lng, place_id, status, confirmed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
        )
        .run(req.user.id, type, text, title, urls[0], price, JSON.stringify(extra), point.lat, point.lng, place.id, now);
      const id = Number(info.lastInsertRowid);
      const insert = db.prepare('INSERT INTO post_photos (post_id, url, label, position) VALUES (?, ?, ?, ?)');
      urls.forEach((url, i) => insert.run(id, url, cleanText(labels[i], 30) || null, i));
      return id;
    });
    if (type === 'rental') alertMatches(postId);
    res.status(201).json(getPost(postId, req.user, centerFrom(req)));
  } catch (err) {
    removeUploads(urls);
    throw err;
  }
});

// Tell people whose saved search this new home fits.
function alertMatches(postId) {
  const p = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  const x = parseJson(p.extra, {});
  const searches = db
    .prepare("SELECT s.user_id, s.filters, u.lat, u.lng FROM saved_searches s JOIN users u ON u.id = s.user_id WHERE s.kind = 'rental' AND s.user_id != ?")
    .all(p.user_id);
  for (const s of searches) {
    const f = parseJson(s.filters, {});
    const d = distanceKm(s.lat, s.lng, p.lat, p.lng);
    if (d > (f.km || 3)) continue;
    if (f.bhk?.length && !f.bhk.includes(x.bhk)) continue;
    if (f.max && p.price > f.max) continue;
    if (f.kind && f.kind !== x.kind) continue;
    if (f.furnishing && f.furnishing !== x.furnishing) continue;
    if (f.pets && !x.pets) continue;
    if (f.suits && x.suits !== 'Anyone' && x.suits !== f.suits) continue;
    notify({ userId: s.user_id, actorId: p.user_id, kind: 'alert', postId, body: `listed ${p.title}, ₹${p.price.toLocaleString('en-IN')}/month, ${d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`} away` });
  }
}

r.post('/market/alerts', (req, res) => {
  const km = clampKm(req.body.km, 3);
  const key = alertKey({ ...homeFilters(req.body), km });
  const existing = db.prepare("SELECT id FROM saved_searches WHERE user_id = ? AND kind = 'rental' AND filters = ?").get(req.user.id, key);
  if (existing) db.prepare('DELETE FROM saved_searches WHERE id = ?').run(existing.id);
  else db.prepare("INSERT INTO saved_searches (user_id, kind, filters) VALUES (?, 'rental', ?)").run(req.user.id, key);
  res.json({ alert: !existing });
});

// ── The owner's side ────────────────────────────────────────────────

function ownListing(req) {
  const p = db.prepare("SELECT * FROM posts WHERE id = ? AND type IN ('rental', 'item')").get(toInt(req.params.id));
  if (!p) fail(404, 'Listing not found.');
  if (p.user_id !== req.user.id && !req.user.is_admin) fail(403, 'Only the owner can change this listing.');
  return p;
}

r.post('/listings/:id/confirm', (req, res) => {
  const p = ownListing(req);
  db.prepare("UPDATE posts SET confirmed_at = ?, status = CASE WHEN status = 'closed' THEN 'active' ELSE status END WHERE id = ?").run(new Date().toISOString(), p.id);
  res.json(loadListing(req));
});

r.post('/listings/:id/close', (req, res) => {
  const p = ownListing(req);
  const outcome = oneOf(req.body.outcome, ['rented', 'sold', 'given', 'withdrawn'], 'withdrawn');
  const extra = { ...parseJson(p.extra, {}), outcome, closed_at: new Date().toISOString() };
  db.prepare("UPDATE posts SET status = 'closed', held_by = NULL, held_until = NULL, extra = ? WHERE id = ?").run(JSON.stringify(extra), p.id);
  res.json(loadListing(req));
});

r.get('/market/mine', (req, res) => {
  const center = centerFrom(req);
  const mine = queryPosts(
    "p.user_id = :uid AND p.type IN ('rental', 'item')",
    "CASE p.status WHEN 'closed' THEN 1 ELSE 0 END, p.created_at DESC",
    { me: req.user.id, lat: center.lat, lng: center.lng, uid: req.user.id, limit: 50, offset: 0 },
    req.user.id
  );
  const requests = db
    .prepare(
      `SELECT v.id, v.post_id, v.slot, v.note, v.status, v.share_phone, v.created_at, u.username, u.name, u.avatar
       FROM visit_requests v JOIN users u ON u.id = v.user_id JOIN posts p ON p.id = v.post_id
       WHERE p.user_id = ? ORDER BY v.status = 'pending' DESC, v.created_at DESC`
    )
    .all(req.user.id)
    .map((v) => ({ ...v, share_phone: !!v.share_phone }));
  const holders = db
    .prepare("SELECT p.id AS post_id, u.username, u.name FROM posts p JOIN users u ON u.id = p.held_by WHERE p.user_id = ? AND p.status = 'held'")
    .all(req.user.id);
  const outgoing = db
    .prepare(
      `SELECT v.id, v.post_id, v.slot, v.status, v.created_at, p.title, p.price FROM visit_requests v JOIN posts p ON p.id = v.post_id
       WHERE v.user_id = ? ORDER BY v.created_at DESC LIMIT 20`
    )
    .all(req.user.id);
  const holding = queryPosts(
    "p.type = 'item' AND p.status = 'held' AND p.held_by = :uid AND p.held_until > :now",
    'p.held_until ASC',
    { me: req.user.id, lat: center.lat, lng: center.lng, uid: req.user.id, now: new Date().toISOString(), limit: 20, offset: 0 },
    req.user.id
  );
  res.json({
    listings: mine.map((p) => ({ ...p, requests: requests.filter((v) => v.post_id === p.id), held_by: holders.find((h) => h.post_id === p.id) || null })),
    visits: outgoing,
    holding,
  });
});

r.post('/visits/:id', (req, res) => {
  const v = db
    .prepare('SELECT v.*, p.user_id AS owner_id, p.title FROM visit_requests v JOIN posts p ON p.id = v.post_id WHERE v.id = ?')
    .get(toInt(req.params.id));
  if (!v) fail(404, 'Request not found.');
  if (v.owner_id !== req.user.id) fail(403, 'Only the owner can answer this.');
  const status = req.body.action === 'accept' ? 'accepted' : 'declined';
  const share = status === 'accepted' && truthy(req.body.share_phone);
  if (share && !req.user.phone) fail(400, 'Add your number in settings to share it.');
  db.prepare('UPDATE visit_requests SET status = ?, share_phone = ? WHERE id = ?').run(status, share ? 1 : 0, v.id);
  notify({
    userId: v.user_id,
    actorId: req.user.id,
    kind: status === 'accepted' ? 'visit_ok' : 'visit_no',
    postId: v.post_id,
    body: status === 'accepted' ? `said yes to your visit (${v.slot}). The address is on the listing now.` : `can't do that visit. Try another time.`,
  });
  res.json({ ok: true, status });
});

// ── The neighbour's side (keys only) ────────────────────────────────

r.post('/listings/:id/visit', requireMember, (req, res) => {
  const post = loadListing(req);
  if (post.type !== 'rental') fail(400, 'Visits are for homes.');
  if (post.mine) fail(400, 'It’s your own listing.');
  if (post.status === 'closed') fail(400, 'This home is no longer available.');
  const slot = oneOf(req.body.slot, post.extra.visit_slots || []) || fail(400, 'Pick one of the times the owner offered.');
  const note = cleanText(req.body.note, 200) || null;
  db.prepare(
    `INSERT INTO visit_requests (post_id, user_id, slot, note) VALUES (?, ?, ?, ?)
     ON CONFLICT (post_id, user_id) DO UPDATE SET slot = excluded.slot, note = excluded.note, status = 'pending', created_at = excluded.created_at`
  ).run(post.id, req.user.id, slot, note);
  notify({ userId: post.author.id, actorId: req.user.id, kind: 'visit', postId: post.id, body: `would like to visit (${slot})${note ? `: ${note.slice(0, 60)}` : ''}` });
  res.json(db.prepare('SELECT id, slot, note, status FROM visit_requests WHERE post_id = ? AND user_id = ?').get(post.id, req.user.id));
});

r.delete('/listings/:id/visit', requireMember, (req, res) => {
  db.prepare('DELETE FROM visit_requests WHERE post_id = ? AND user_id = ?').run(toInt(req.params.id), req.user.id);
  res.json({ ok: true });
});

r.post('/listings/:id/vouch', requireMember, (req, res) => {
  const post = loadListing(req);
  if (post.mine) fail(400, 'You can’t vouch for yourself.');
  if (isNew() && isSettling(req.user)) fail(403, 'You moved home recently. You can vouch for people once you’ve settled in.');
  const had = db.prepare('SELECT 1 FROM vouches WHERE post_id = ? AND user_id = ?').get(post.id, req.user.id);
  if (had) db.prepare('DELETE FROM vouches WHERE post_id = ? AND user_id = ?').run(post.id, req.user.id);
  else {
    db.prepare('INSERT INTO vouches (post_id, user_id) VALUES (?, ?)').run(post.id, req.user.id);
    notify({ userId: post.author.id, actorId: req.user.id, kind: 'vouch', postId: post.id, body: 'vouched for you on your listing' });
  }
  res.json({ vouched: !had, count: db.prepare('SELECT COUNT(*) AS n FROM vouches WHERE post_id = ?').get(post.id).n });
});

// Hold a thing for 24 hours. No money changes hands in the app.
r.post('/listings/:id/hold', requireMember, (req, res) => {
  const post = loadListing(req);
  if (post.type !== 'item') fail(400, 'Only things can be held.');
  if (post.mine) fail(400, 'It’s your own listing.');
  if (post.status === 'closed') fail(400, 'This has already gone.');
  if (post.held && !post.held.mine) fail(409, 'Someone is holding this right now. Check back later.');
  const until = new Date(Date.now() + HOLD_HOURS * 3600e3).toISOString();
  db.prepare("UPDATE posts SET status = 'held', held_by = ?, held_until = ? WHERE id = ?").run(req.user.id, until, post.id);
  const note = cleanText(req.body.note, 160);
  notify({ userId: post.author.id, actorId: req.user.id, kind: 'hold', postId: post.id, body: `wants it and is holding it for 24 hours${note ? `: ${note.slice(0, 60)}` : ''}` });
  res.json(loadListing(req));
});

r.delete('/listings/:id/hold', (req, res) => {
  const p = db.prepare('SELECT * FROM posts WHERE id = ?').get(toInt(req.params.id));
  if (!p || p.status !== 'held') fail(404, 'Nothing is being held.');
  if (p.held_by !== req.user.id && p.user_id !== req.user.id) fail(403, 'Only the holder or the owner can release it.');
  db.prepare("UPDATE posts SET status = 'active', held_by = NULL, held_until = NULL WHERE id = ?").run(p.id);
  if (p.user_id !== req.user.id) notify({ userId: p.user_id, actorId: req.user.id, kind: 'hold', postId: p.id, body: 'let go of their hold' });
  res.json(loadListing(req));
});

export const MARKET_OPTIONS = {
  HOME_KINDS, BHKS, FURNISHING, FURNISHED_WITH, SUITS, WATER, WATER_SOURCES, POWER, PARKING, GAS, VISIT_SLOTS, THING_CATEGORIES, CONDITIONS,
};
r.get('/market/options', (_req, res) => res.json(MARKET_OPTIONS));

// Phone numbers on a listing come from the owner's account.
export { cleanPhone };
export default r;
