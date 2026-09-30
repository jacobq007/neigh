// Shops: a free page for every local business, and simple ways to bring
// neighbours in — offers, drops, stamp cards, meets at the shop. No
// commission on anything, ever. The optional Shop Plus plan (a flat monthly
// fee) lifts the offer limit, adds a weekly Spotlight and the full insights.
import crypto from 'node:crypto';
import { Router } from 'express';
import { db, notify, tx } from '../db.js';
import { dailyCode, requireAuth, requireMember } from '../auth.js';
import { boundingBox, distanceKm, jitter, nearestPlace, placeById } from '../places.js';
import { LIVE_SQL, freshSince, getPost, publicUser, queryPosts } from '../queries.js';
import { centerFrom, cleanPhone, cleanText, fail, locationFrom, parseJson, removeUploads, toInt, truthy, uploadShop, uploadedUrl } from '../util.js';

export const SHOP_CATEGORIES = ['Chai and snacks', 'Café', 'Restaurant', 'Bakery', 'Sweets', 'Groceries', 'Tailoring', 'Repairs', 'Salon', 'Tuition', 'Fitness', 'Boutique', 'Pharmacy', 'Services', 'Something else'];
export const PAYMENTS = ['UPI', 'Cash', 'Card'];
export const LANGUAGES = ['Gujarati', 'Hindi', 'English', 'Marathi', 'Urdu', 'Sindhi'];
export const PRICE_RANGES = ['Under ₹100', '₹100–500', '₹500+'];
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const OFFER_TYPES = { bogo: '2 for 1', percent: '% off', flat: '₹ off', addon: 'Free add-on', first: 'First visit', combo: 'Combo' };
export const REACHES = [1.2, 3, 6];
export const FREE_POSTS_PER_MONTH = 2;
export const PLUS_PRICE = 299;

const r = Router();
r.use(requireAuth);
r.use(['/shops', '/offers'], requireMember);

const IST = 330 * 60e3;
const istDate = (t = Date.now()) => new Date(t + IST);
const toMins = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const fmtTime = (hhmm) => {
  const mins = toMins(hhmm);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 && h < 24 ? 'PM' : 'AM'}`;
};
const round1 = (n) => Math.round(n * 10) / 10;

// hours: { open: '07:00', close: '23:00', closed: ['sun'] }, in IST.
export function openStatus(hours = {}) {
  const open = toMins(hours.open);
  const close = toMins(hours.close);
  if (open == null || close == null) return { now: null, label: 'Hours not set' };
  const now = istDate();
  const day = DAYS[(now.getUTCDay() + 6) % 7];
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const closedDays = hours.closed || [];
  const overnight = close <= open;
  const inHours = overnight ? mins >= open || mins < close : mins >= open && mins < close;
  if (!closedDays.includes(day) && inHours) return { now: true, label: `Open now · till ${fmtTime(hours.close)}` };
  if (!closedDays.includes(day) && mins < open) return { now: false, label: `Closed · opens ${fmtTime(hours.open)}` };
  const today = DAYS.indexOf(day);
  for (let i = 1; i <= 7; i++) {
    const d = DAYS[(today + i) % 7];
    if (!closedDays.includes(d)) {
      return { now: false, label: `Closed · opens ${i === 1 ? 'tomorrow' : d[0].toUpperCase() + d.slice(1)} ${fmtTime(hours.open)}` };
    }
  }
  return { now: false, label: 'Closed' };
}

const effectivePlan = (s) => (s.plan === 'plus' && s.plan_until && s.plan_until > new Date().toISOString() ? 'plus' : 'free');
const counterCode = (shopId) => dailyCode(`shop:${shopId}`);

function shapeShop(s, me, center) {
  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(s.owner_id);
  const contact = parseJson(s.contact, {});
  const hours = parseJson(s.hours, {});
  return {
    id: s.id,
    name: s.name,
    category: s.category,
    tagline: s.tagline,
    since_year: s.since_year,
    sells: parseJson(s.sells, []),
    price_range: s.price_range,
    address: s.address,
    lat: s.lat,
    lng: s.lng,
    place_id: s.place_id,
    place: placeById(s.place_id)?.name,
    dist: center ? round1(distanceKm(center.lat, center.lng, s.lat, s.lng)) : null,
    hours,
    open: openStatus(hours),
    contact: {
      whatsapp: !!contact.whatsapp,
      call: !!contact.call,
      phone: contact.whatsapp || contact.call ? owner.phone : null,
    },
    payments: parseJson(s.payments, []),
    delivery_km: s.delivery_km,
    languages: parseJson(s.languages, []),
    cover: s.cover,
    photos: parseJson(s.photos, []),
    stamp_goal: s.stamp_goal,
    stamp_reward: s.stamp_reward,
    plan: effectivePlan(s),
    plan_until: s.plan_until,
    owner: publicUser(owner),
    is_owner: s.owner_id === me.id,
    sample: !!owner.is_sample,
    recs: db.prepare('SELECT COUNT(*) AS n FROM shop_recs WHERE shop_id = ?').get(s.id).n,
    recommended: !!db.prepare('SELECT 1 FROM shop_recs WHERE shop_id = ? AND user_id = ?').get(s.id, me.id),
  };
}

function myShop(req) {
  return db.prepare('SELECT * FROM shops WHERE owner_id = ?').get(req.user.id);
}

// A stamp card as the customer sees it.
function cardFor(shop, userId) {
  if (!shop.stamp_goal) return null;
  const counts = db
    .prepare("SELECT SUM(kind = 'stamp') AS stamps, SUM(kind = 'reward') AS rewards FROM stamps WHERE shop_id = ? AND user_id = ?")
    .get(shop.id, userId);
  const stamps = counts.stamps || 0;
  const earned = Math.floor(stamps / shop.stamp_goal);
  const today = istDate().toISOString().slice(0, 10);
  const last = db.prepare("SELECT created_at FROM stamps WHERE shop_id = ? AND user_id = ? AND kind = 'stamp' ORDER BY created_at DESC LIMIT 1").get(shop.id, userId);
  return {
    goal: shop.stamp_goal,
    reward: shop.stamp_reward,
    stamps: stamps - earned * shop.stamp_goal,
    total: stamps,
    available: earned - (counts.rewards || 0),
    stamped_today: !!last && istDate(new Date(last.created_at).getTime()).toISOString().slice(0, 10) === today,
  };
}

// ── Setting up and editing a shop ───────────────────────────────────

const pick = (list, v) => (list.includes(v) ? v : null);
const listOf = (v, list) => [].concat(parseJson(v, v ? String(v).split(',') : [])).filter((x) => list.includes(x));
const validTime = (v) => (toMins(v) != null && toMins(v) < 24 * 60 ? v : null);

function readShop(b, user, existing) {
  const has = (k) => b[k] !== undefined;
  const name = has('name') ? cleanText(b.name, 60) : existing?.name;
  if (!name) fail(400, 'What’s your shop called?');
  const category = has('category') ? pick(SHOP_CATEGORIES, b.category) : existing?.category;
  if (!category) fail(400, 'Pick what kind of shop it is.');
  const year = has('since_year') ? toInt(b.since_year, 0) || null : existing?.since_year ?? null;
  if (year && (year < 1900 || year > new Date().getFullYear())) fail(400, 'That year doesn’t look right.');

  let lat = existing?.lat;
  let lng = existing?.lng;
  let placeId = existing?.place_id;
  if (has('lat') || has('place_id') || !existing) {
    const loc = locationFrom(b, user);
    // A shop is a public place: an exact pin is kept as is.
    const point = loc.exact ? { lat: loc.lat, lng: loc.lng } : jitter(loc.lat, loc.lng, 150);
    ({ lat, lng } = point);
    placeId = nearestPlace(point.lat, point.lng).id;
  }

  const hours = has('hours') ? parseJson(b.hours, {}) : parseJson(existing?.hours, {});
  const cleanHours = {
    open: validTime(hours.open),
    close: validTime(hours.close),
    closed: listOf(hours.closed, DAYS),
  };
  const contact = has('contact') ? parseJson(b.contact, {}) : parseJson(existing?.contact, {});
  const goal = has('stamp_goal') ? toInt(b.stamp_goal, 0) || null : existing?.stamp_goal ?? null;
  if (goal && (goal < 3 || goal > 20)) fail(400, 'A stamp card needs between 3 and 20 stamps.');
  const delivery = has('delivery_km') ? parseFloat(b.delivery_km) || null : existing?.delivery_km ?? null;

  return {
    name,
    category,
    tagline: has('tagline') ? cleanText(b.tagline, 120) || null : existing?.tagline ?? null,
    since_year: year,
    sells: JSON.stringify(
      has('sells') ? [].concat(parseJson(b.sells, [])).map((x) => cleanText(x, 30)).filter(Boolean).slice(0, 8) : parseJson(existing?.sells, [])
    ),
    price_range: has('price_range') ? pick(PRICE_RANGES, b.price_range) : existing?.price_range ?? null,
    address: has('address') ? cleanText(b.address, 160) || null : existing?.address ?? null,
    lat,
    lng,
    place_id: placeId,
    hours: JSON.stringify(cleanHours),
    contact: JSON.stringify({ whatsapp: truthy(contact.whatsapp), call: truthy(contact.call) }),
    payments: JSON.stringify(has('payments') ? listOf(b.payments, PAYMENTS) : parseJson(existing?.payments, [])),
    delivery_km: delivery && delivery > 0 && delivery <= 20 ? delivery : null,
    languages: JSON.stringify(has('languages') ? listOf(b.languages, LANGUAGES) : parseJson(existing?.languages, [])),
    stamp_goal: goal,
    stamp_reward: goal ? cleanText(has('stamp_reward') ? b.stamp_reward : existing?.stamp_reward, 60) || 'One on the house' : null,
  };
}

const SHOP_COLS = ['name', 'category', 'tagline', 'since_year', 'sells', 'price_range', 'address', 'lat', 'lng', 'place_id', 'hours', 'contact', 'payments', 'delivery_km', 'languages', 'stamp_goal', 'stamp_reward'];

function saveShop(req, existing) {
  const data = readShop(req.body, req.user, existing);
  const phone = req.body.phone !== undefined ? cleanPhone(req.body.phone) : req.user.phone;
  const contact = parseJson(data.contact, {});
  if ((contact.whatsapp || contact.call) && !phone) fail(400, 'Add a number so neighbours can reach you.');
  if (phone && phone !== req.user.phone && db.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').get(phone, req.user.id)) {
    fail(409, 'That number is already on another account.');
  }
  return tx(() => {
    let id = existing?.id;
    if (existing) {
      db.prepare(`UPDATE shops SET ${SHOP_COLS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...SHOP_COLS.map((c) => data[c]), id);
    } else {
      const info = db
        .prepare(`INSERT INTO shops (owner_id, ${SHOP_COLS.join(', ')}) VALUES (?, ${SHOP_COLS.map(() => '?').join(', ')})`)
        .run(req.user.id, ...SHOP_COLS.map((c) => data[c]));
      id = Number(info.lastInsertRowid);
    }
    // The owner's posts now carry the shop's name.
    db.prepare('UPDATE users SET is_business = 1, business_name = ?, business_category = ?, phone = ? WHERE id = ?').run(data.name, data.category, phone, req.user.id);
    return id;
  });
}

const OPTIONS = { categories: SHOP_CATEGORIES, payments: PAYMENTS, languages: LANGUAGES, price_ranges: PRICE_RANGES, days: DAYS, offer_types: OFFER_TYPES, reaches: REACHES, free_posts: FREE_POSTS_PER_MONTH, plus_price: PLUS_PRICE };

r.get('/shop/mine', requireMember, (req, res) => {
  const s = myShop(req);
  if (!s) return res.json({ shop: null, options: OPTIONS });
  res.json({
    shop: { ...shapeShop(s, req.user, centerFrom(req)), items: db.prepare('SELECT id, name, price FROM shop_items WHERE shop_id = ? ORDER BY position, id').all(s.id) },
    options: OPTIONS,
  });
});

r.post('/shop/mine', requireMember, (req, res) => {
  const existing = myShop(req);
  const id = saveShop(req, existing);
  res.status(existing ? 200 : 201).json(shapeShop(db.prepare('SELECT * FROM shops WHERE id = ?').get(id), req.user, centerFrom(req)));
});

r.put('/shop/mine/items', requireMember, (req, res) => {
  const s = myShop(req) || fail(404, 'Set up your shop first.');
  const items = [].concat(req.body.items || [])
    .map((i) => ({ name: cleanText(i?.name, 50), price: toInt(i?.price, 0) || null }))
    .filter((i) => i.name)
    .slice(0, 20);
  tx(() => {
    db.prepare('DELETE FROM shop_items WHERE shop_id = ?').run(s.id);
    const insert = db.prepare('INSERT INTO shop_items (shop_id, name, price, position) VALUES (?, ?, ?, ?)');
    items.forEach((i, n) => insert.run(s.id, i.name, i.price, n));
  });
  res.json(db.prepare('SELECT id, name, price FROM shop_items WHERE shop_id = ? ORDER BY position, id').all(s.id));
});

r.post('/shop/mine/photos', requireMember, uploadShop, (req, res) => {
  const cover = req.files?.cover?.[0] ? uploadedUrl(req.files.cover[0]) : null;
  const photos = (req.files?.photos || []).map(uploadedUrl);
  const s = myShop(req);
  if (!s) {
    removeUploads([cover, ...photos]);
    fail(404, 'Set up your shop first.');
  }
  if (cover) {
    removeUploads(s.cover);
    db.prepare('UPDATE shops SET cover = ? WHERE id = ?').run(cover, s.id);
  }
  if (photos.length) {
    removeUploads(parseJson(s.photos, []));
    db.prepare('UPDATE shops SET photos = ? WHERE id = ?').run(JSON.stringify(photos), s.id);
  }
  res.json(shapeShop(db.prepare('SELECT * FROM shops WHERE id = ?').get(s.id), req.user, centerFrom(req)));
});

// ── Neighbours' side ────────────────────────────────────────────────

function activeOffers(shopId, req) {
  const c = centerFrom(req);
  return queryPosts(
    `p.type = 'business' AND p.shop_id = :sid AND ${LIVE_SQL}`,
    'p.created_at DESC',
    { me: req.user.id, lat: c.lat, lng: c.lng, sid: shopId, fresh: freshSince(), now: new Date().toISOString(), limit: 10, offset: 0 },
    req.user.id
  );
}

// Shops within km of a point, nearest first, each with its live offer. A
// search word matches the name, what it sells and what's on its menu.
export function shopsNear({ me, center, km = 12, category = null, q = '' }) {
  const box = boundingBox(center.lat, center.lng, km);
  let rows = db
    .prepare('SELECT * FROM shops WHERE lat BETWEEN :minLat AND :maxLat AND lng BETWEEN :minLng AND :maxLng')
    .all(box)
    .filter((s) => distanceKm(center.lat, center.lng, s.lat, s.lng) <= km);
  if (category) rows = rows.filter((s) => s.category === category);
  const word = q.toLowerCase();
  if (word) {
    const itemHits = new Set(db.prepare('SELECT DISTINCT shop_id FROM shop_items WHERE LOWER(name) LIKE ?').all(`%${word}%`).map((x) => x.shop_id));
    rows = rows.filter((s) => itemHits.has(s.id) || [s.name, s.category, s.tagline, s.sells].join(' ').toLowerCase().includes(word));
  }
  const ids = rows.map((s) => s.id);
  const offers = ids.length
    ? db
        .prepare(
          `SELECT id, shop_id, title, json_extract(extra, '$.label') AS label FROM posts
           WHERE type = 'business' AND shop_id IN (${ids.map(() => '?').join(',')})
           AND COALESCE(json_extract(extra, '$.valid_to'), '9999') >= ? ORDER BY created_at DESC`
        )
        .all(...ids, new Date().toISOString())
    : [];
  return rows.map((s) => ({ ...shapeShop(s, me, center), offer: offers.find((o) => o.shop_id === s.id) || null })).sort((a, b) => a.dist - b.dist);
}

// "Around the corner": shops nearby, open ones and ones with an offer easy to find.
r.get('/shops', (req, res) => {
  const km = Math.min(Math.max(parseFloat(req.query.km) || 12, 1), 30);
  let shops = shopsNear({
    me: req.user,
    center: centerFrom(req),
    km,
    category: pick(SHOP_CATEGORIES, req.query.category),
    q: cleanText(req.query.q, 40),
  });
  if (truthy(req.query.open)) shops = shops.filter((s) => s.open.now);
  if (truthy(req.query.offer)) shops = shops.filter((s) => s.offer);

  // One Spotlight a day, rotated among Shop Plus shops with a live offer.
  const eligible = shops.filter((s) => s.plan === 'plus' && s.offer);
  const dayNumber = Math.floor((Date.now() + IST) / 864e5);
  const spotlight = eligible.length ? eligible[dayNumber % eligible.length] : null;

  const cards = db
    .prepare(
      `SELECT s.id, s.name, s.stamp_goal, SUM(t.kind = 'stamp') AS stamps, SUM(t.kind = 'reward') AS rewards
       FROM stamps t JOIN shops s ON s.id = t.shop_id WHERE t.user_id = ? AND s.stamp_goal IS NOT NULL GROUP BY s.id`
    )
    .all(req.user.id)
    .map((c) => {
      const earned = Math.floor(c.stamps / c.stamp_goal);
      return { shop_id: c.id, name: c.name, goal: c.stamp_goal, stamps: c.stamps - earned * c.stamp_goal, available: earned - (c.rewards || 0) };
    });
  res.json({ shops, spotlight, cards, categories: SHOP_CATEGORIES, has_shop: !!myShop(req) });
});

r.get('/shops/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM shops WHERE id = ?').get(toInt(req.params.id));
  if (!s) fail(404, 'This shop isn’t on neigh any more.');
  const center = centerFrom(req);
  const shop = shapeShop(s, req.user, center);
  const recs = db
    .prepare('SELECT u.username, u.name, u.avatar FROM shop_recs r JOIN users u ON u.id = r.user_id WHERE r.shop_id = ? ORDER BY r.created_at DESC LIMIT 3')
    .all(s.id);
  const meets = queryPosts(
    `p.type = 'event' AND p.starts_at >= :since AND (json_extract(p.extra, '$.venue') LIKE :name OR p.user_id = :owner)`,
    'p.starts_at ASC',
    { me: req.user.id, lat: center.lat, lng: center.lng, since: new Date(Date.now() - 3 * 3600e3).toISOString(), name: `%${s.name}%`, owner: s.owner_id, limit: 4, offset: 0 },
    req.user.id
  );
  res.json({
    ...shop,
    items: db.prepare('SELECT id, name, price FROM shop_items WHERE shop_id = ? ORDER BY position, id').all(s.id),
    offers: activeOffers(s.id, req),
    card: cardFor(s, req.user.id),
    recs_preview: recs,
    meets,
  });
});

r.post('/shops/:id/recommend', (req, res) => {
  const s = db.prepare('SELECT * FROM shops WHERE id = ?').get(toInt(req.params.id));
  if (!s) fail(404, 'Shop not found.');
  if (s.owner_id === req.user.id) fail(400, 'You can’t recommend your own shop.');
  const had = db.prepare('SELECT 1 FROM shop_recs WHERE shop_id = ? AND user_id = ?').get(s.id, req.user.id);
  if (had) db.prepare('DELETE FROM shop_recs WHERE shop_id = ? AND user_id = ?').run(s.id, req.user.id);
  else {
    db.prepare('INSERT INTO shop_recs (shop_id, user_id) VALUES (?, ?)').run(s.id, req.user.id);
    notify({ userId: s.owner_id, actorId: req.user.id, kind: 'recommend', body: `recommended ${s.name}` });
  }
  res.json({ recommended: !had, recs: db.prepare('SELECT COUNT(*) AS n FROM shop_recs WHERE shop_id = ?').get(s.id).n });
});

// Stamp a visit with the code shown at the counter today.
r.post('/shops/:id/stamp', (req, res) => {
  const s = db.prepare('SELECT * FROM shops WHERE id = ?').get(toInt(req.params.id));
  if (!s?.stamp_goal) fail(404, 'This shop doesn’t have a stamp card.');
  if (s.owner_id === req.user.id) fail(400, 'That’s your own shop.');
  if (String(req.body.code || '').trim() !== counterCode(s.id)) fail(400, 'That’s not today’s counter code. Ask at the counter.');
  const card = cardFor(s, req.user.id);
  if (card.stamped_today) fail(409, 'You’ve already got today’s stamp here.');
  db.prepare("INSERT INTO stamps (shop_id, user_id, kind) VALUES (?, ?, 'stamp')").run(s.id, req.user.id);
  res.json(cardFor(s, req.user.id));
});

r.post('/shops/:id/reward', (req, res) => {
  const s = db.prepare('SELECT * FROM shops WHERE id = ?').get(toInt(req.params.id));
  if (!s?.stamp_goal) fail(404, 'This shop doesn’t have a stamp card.');
  if (String(req.body.code || '').trim() !== counterCode(s.id)) fail(400, 'Ask at the counter for today’s code.');
  const card = cardFor(s, req.user.id);
  if (card.available < 1) fail(400, 'No reward ready yet.');
  db.prepare("INSERT INTO stamps (shop_id, user_id, kind) VALUES (?, ?, 'reward')").run(s.id, req.user.id);
  res.json(cardFor(s, req.user.id));
});

// ── Offers and drops ────────────────────────────────────────────────

const endOfIstDay = (ist) => new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 23, 59, 59) - IST).toISOString();

function postsThisMonth(shopId) {
  const ist = istDate();
  const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST).toISOString();
  return db.prepare("SELECT COUNT(*) AS n FROM posts WHERE type = 'business' AND shop_id = ? AND created_at >= ?").get(shopId, start).n;
}

r.post('/shop/mine/offers', requireMember, (req, res) => {
  const s = myShop(req) || fail(400, 'Set up your shop first.');
  if (effectivePlan(s) === 'free' && postsThisMonth(s.id) >= FREE_POSTS_PER_MONTH) {
    fail(403, `Free shops get ${FREE_POSTS_PER_MONTH} offers or drops a month. Shop Plus lifts the limit.`);
  }
  const b = req.body;
  const kind = b.kind === 'drop' ? 'drop' : 'offer';
  const title = cleanText(b.title, 90) || fail(400, kind === 'drop' ? 'What’s in the drop?' : 'Give the offer a headline.');
  const text = cleanText(b.text, 300);
  const reach = REACHES.includes(parseFloat(b.reach_km)) ? parseFloat(b.reach_km) : 3;
  let extra;
  let price = null;
  const ist = istDate();
  if (kind === 'offer') {
    const type = OFFER_TYPES[b.offer_type] ? b.offer_type : fail(400, 'Pick a kind of offer.');
    let validTo;
    if (b.valid === 'today') validTo = endOfIstDay(ist);
    else if (b.valid === 'date' && b.valid_to) {
      const d = new Date(b.valid_to);
      if (Number.isNaN(d.getTime()) || d.getTime() < Date.now()) fail(400, 'Pick an end date in the future.');
      validTo = endOfIstDay(istDate(d.getTime()));
    } else validTo = endOfIstDay(istDate(Date.now() + 6 * 864e5));
    extra = {
      kind,
      offer_type: type,
      // A short tag like "10% off" or "Free latkans"; the kind's name otherwise.
      label: cleanText(b.label, 24) || OFFER_TYPES[type],
      valid_to: validTo,
      after: validTime(b.after) || null,
      reach_km: reach,
      limit: Math.min(toInt(b.limit, 0), 5000) || null,
      redeem: b.redeem === 'mention' ? 'mention' : 'code',
    };
  } else {
    const qty = toInt(b.qty, 0);
    if (qty < 1 || qty > 500) fail(400, 'How many are in the drop?');
    const ready = new Date(b.ready_at);
    if (Number.isNaN(ready.getTime())) fail(400, 'When will it be ready?');
    price = toInt(b.price, 0) || null;
    extra = { kind, label: 'Drop', qty, ready_at: ready.toISOString(), valid_to: endOfIstDay(istDate(ready.getTime())), reach_km: reach };
  }
  const info = db
    .prepare(
      `INSERT INTO posts (user_id, type, text, title, price, extra, lat, lng, place_id, shop_id)
       VALUES (?, 'business', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.user.id, text, title, price, JSON.stringify(extra), s.lat, s.lng, s.place_id, s.id);
  res.status(201).json(getPost(Number(info.lastInsertRowid), req.user, centerFrom(req)));
});

function claimCode(shopName) {
  const stem = shopName.replace(/[^a-z]/gi, '').slice(0, 4).toUpperCase() || 'SHOP';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let tail = '';
    for (let i = 0; i < 4; i++) tail += alphabet[crypto.randomInt(alphabet.length)];
    const code = `${stem}-${tail}`;
    if (!db.prepare('SELECT 1 FROM offer_claims WHERE code = ?').get(code)) return code;
  }
}

r.post('/offers/:id/claim', (req, res) => {
  const post = getPost(toInt(req.params.id), req.user, centerFrom(req));
  if (!post || post.type !== 'business' || !post.shop) fail(404, 'This offer isn’t around any more.');
  const x = post.extra;
  if (x.valid_to && x.valid_to < new Date().toISOString()) fail(410, 'This one has ended.');
  if (post.mine) fail(400, 'That’s your own offer.');
  const shopName = post.shop.name;
  if (x.kind === 'drop') {
    const qty = Math.min(Math.max(toInt(req.body.qty, 1), 1), 5);
    const others = db.prepare('SELECT COALESCE(SUM(qty), 0) AS n FROM offer_claims WHERE post_id = ? AND user_id != ?').get(post.id, req.user.id).n;
    const left = x.qty - others;
    if (left <= 0) fail(410, 'All gone. Next time!');
    if (qty > left) fail(409, `Only ${left} left.`);
    db.prepare(
      `INSERT INTO offer_claims (post_id, user_id, code, qty) VALUES (?, ?, ?, ?)
       ON CONFLICT (post_id, user_id) DO UPDATE SET qty = excluded.qty`
    ).run(post.id, req.user.id, claimCode(shopName), qty);
  } else if (!post.my_claim) {
    if (x.limit && post.claims.count >= x.limit) fail(410, 'All claimed. Keep an eye out for the next one.');
    db.prepare('INSERT INTO offer_claims (post_id, user_id, code) VALUES (?, ?, ?)').run(post.id, req.user.id, claimCode(shopName));
  }
  res.json(getPost(post.id, req.user, centerFrom(req)));
});

r.delete('/offers/:id/claim', (req, res) => {
  db.prepare('DELETE FROM offer_claims WHERE post_id = ? AND user_id = ? AND redeemed_at IS NULL').run(toInt(req.params.id), req.user.id);
  res.json(getPost(toInt(req.params.id), req.user, centerFrom(req)));
});

// At the counter: the owner types the code the neighbour shows.
r.post('/shop/mine/redeem', requireMember, (req, res) => {
  const s = myShop(req) || fail(404, 'Set up your shop first.');
  const code = cleanText(req.body.code, 20).toUpperCase();
  const c = db
    .prepare(
      `SELECT c.*, p.title, p.shop_id, json_extract(p.extra, '$.kind') AS kind, u.name FROM offer_claims c
       JOIN posts p ON p.id = c.post_id JOIN users u ON u.id = c.user_id WHERE c.code = ?`
    )
    .get(code);
  if (!c || c.shop_id !== s.id) fail(404, 'That code isn’t for one of your offers.');
  if (c.redeemed_at) fail(409, 'That code has already been used.');
  db.prepare('UPDATE offer_claims SET redeemed_at = ? WHERE id = ?').run(new Date().toISOString(), c.id);
  res.json({ ok: true, name: c.name, title: c.title, qty: c.qty, kind: c.kind });
});

// ── Insights and the plan ───────────────────────────────────────────

r.get('/shop/mine/insights', requireMember, (req, res) => {
  const s = myShop(req) || fail(404, 'Set up your shop first.');
  const plan = effectivePlan(s);
  const now = Date.now();
  const since = new Date(now - 7 * 864e5).toISOString();
  const prev = new Date(now - 14 * 864e5).toISOString();
  const postIds = `SELECT id FROM posts WHERE shop_id = :sid OR (user_id = :uid AND type = 'business')`;
  // node:sqlite rejects named params a statement doesn't use, so pass only those it does.
  const bind = (sql, all) => Object.fromEntries(Object.entries(all).filter(([k]) => sql.includes(`:${k}`)));
  const q = (sql, extra = {}) => db.prepare(sql).get(bind(sql, { sid: s.id, uid: s.owner_id, ...extra }));
  const reached = q(`SELECT COUNT(DISTINCT user_id) AS n FROM post_views WHERE post_id IN (${postIds}) AND created_at >= :since`, { since }).n;
  const reachedBefore = q(`SELECT COUNT(DISTINCT user_id) AS n FROM post_views WHERE post_id IN (${postIds}) AND created_at >= :prev AND created_at < :since`, { prev, since }).n;
  const claims = q(`SELECT COUNT(*) AS n, SUM(redeemed_at IS NOT NULL) AS used FROM offer_claims WHERE post_id IN (${postIds}) AND created_at >= :since`, { since });
  const visits = q("SELECT COUNT(*) AS n FROM stamps WHERE shop_id = :sid AND kind = 'stamp' AND created_at >= :since", { since }).n;
  const regulars = q("SELECT COUNT(*) AS n FROM (SELECT user_id FROM stamps WHERE shop_id = :sid AND kind = 'stamp' GROUP BY user_id HAVING COUNT(*) >= 3)").n;
  const recsNew = q('SELECT COUNT(*) AS n FROM shop_recs WHERE shop_id = :sid AND created_at >= :since', { since }).n;
  const recs = q('SELECT COUNT(*) AS n FROM shop_recs WHERE shop_id = :sid').n;

  const headline = {
    reached,
    reached_change: reachedBefore ? Math.round(((reached - reachedBefore) / reachedBefore) * 100) : null,
    claims: claims.n || 0,
    redeemed: claims.used || 0,
    visits,
    regulars,
    recs_new: recsNew,
    recs,
  };

  let detail = null;
  if (plan === 'plus') {
    // Activity (claims and stamped visits) by IST day and hour.
    const events = [
      ...db.prepare(`SELECT created_at FROM offer_claims WHERE post_id IN (${postIds}) AND created_at >= :since30`).all({ sid: s.id, uid: s.owner_id, since30: new Date(now - 30 * 864e5).toISOString() }),
      ...db.prepare("SELECT created_at FROM stamps WHERE shop_id = ? AND kind = 'stamp' AND created_at >= ?").all(s.id, new Date(now - 30 * 864e5).toISOString()),
    ].map((e) => istDate(new Date(e.created_at).getTime()));
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = istDate(now - i * 864e5);
      const key = d.toISOString().slice(0, 10);
      days.push({ key, label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()], count: events.filter((e) => e.toISOString().slice(0, 10) === key).length });
    }
    const hours = Array(24).fill(0);
    events.forEach((e) => hours[e.getUTCHours()]++);
    // The busiest two-hour window.
    let best = 0;
    let bestCount = -1;
    for (let h = 0; h < 24; h++) {
      const c = hours[h] + hours[(h + 1) % 24];
      if (c > bestCount) [best, bestCount] = [h, c];
    }
    const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h >= 12 ? 'PM' : 'AM'}`;
    const where = { near: 0, mid: 0, far: 0 };
    db.prepare(`SELECT u.lat, u.lng FROM offer_claims c JOIN users u ON u.id = c.user_id WHERE c.post_id IN (${postIds})`)
      .all({ sid: s.id, uid: s.owner_id })
      .forEach((u) => {
        const d = distanceKm(u.lat, u.lng, s.lat, s.lng);
        where[d <= 1.2 ? 'near' : d <= 3 ? 'mid' : 'far']++;
      });
    const total = where.near + where.mid + where.far || 1;
    const offers = db
      .prepare(
        `SELECT p.id, p.title, json_extract(p.extra, '$.label') AS label, json_extract(p.extra, '$.valid_to') AS valid_to,
           (SELECT COUNT(*) FROM offer_claims c WHERE c.post_id = p.id) AS claims,
           (SELECT COUNT(*) FROM offer_claims c WHERE c.post_id = p.id AND c.redeemed_at IS NOT NULL) AS used,
           (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) AS seen
         FROM posts p WHERE p.shop_id = ? AND p.type = 'business' ORDER BY p.created_at DESC LIMIT 6`
      )
      .all(s.id);
    detail = {
      days,
      busiest: events.length ? `${hourLabel(best)}–${hourLabel((best + 2) % 24)}` : null,
      where: [
        { label: placeById(s.place_id)?.name || 'Your neighbourhood', pct: Math.round((where.near / total) * 100) },
        { label: 'Within 3 km', pct: Math.round((where.mid / total) * 100) },
        { label: 'Further, through passes', pct: Math.round((where.far / total) * 100) },
      ],
      offers,
    };
  }

  res.json({
    shop: { id: s.id, name: s.name, stamp_goal: s.stamp_goal },
    plan,
    plan_until: s.plan_until,
    posts_this_month: postsThisMonth(s.id),
    free_posts: FREE_POSTS_PER_MONTH,
    plus_price: PLUS_PRICE,
    counter_code: counterCode(s.id),
    headline,
    detail,
  });
});

// Payments aren't wired up yet, so Shop Plus starts as a 30-day trial.
r.post('/shop/mine/plan', requireMember, (req, res) => {
  const s = myShop(req) || fail(404, 'Set up your shop first.');
  if (req.body.plan === 'plus') {
    if (s.plan_until) fail(400, 'You’ve already used your free month. Payments are coming soon.');
    db.prepare("UPDATE shops SET plan = 'plus', plan_until = ? WHERE id = ?").run(new Date(Date.now() + 30 * 864e5).toISOString(), s.id);
  } else {
    db.prepare("UPDATE shops SET plan = 'free' WHERE id = ?").run(s.id);
  }
  res.json({ plan: effectivePlan(db.prepare('SELECT * FROM shops WHERE id = ?').get(s.id)) });
});

export default r;
