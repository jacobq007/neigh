// Ticketed events: nights, passes, orders and the gate. An event that sells
// passes is an ordinary 'event' post with extra.ticketed; selling and scanning
// live here, so the rest of the app only needs to know where to link.
import crypto from 'node:crypto';
import { db, tx } from './db.js';
import { placeById } from './places.js';
import { fail } from './util.js';

// Buyers pay a flat booking fee on paid orders; organisers keep the full pass
// price. Free passes have no fee.
export const BOOKING_FEE = Number(process.env.BOOKING_FEE ?? 15);
// No payment provider is connected yet. Until one is, every order is confirmed
// as paid in test mode and no money moves.
export const PAYMENTS = process.env.PAYMENTS_MODE || 'test';
export const MAX_PER_ORDER = 10;
export const CATEGORIES = ['Garba & dandiya', 'Music', 'Workshops', 'Food', 'Sports', 'Walks', 'Meetups', 'Other'];
export const PAY_METHODS = ['upi_app', 'upi_id', 'card', 'netbanking'];
// The gate opens this long before a night starts.
const DOORS_MS = 2 * 3600e3;

const IST_MS = 330 * 60e3;
// "2026-10-12": the city's calendar day that a moment falls on.
export const istDay = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);

const nightRows = db.prepare('SELECT * FROM event_nights WHERE post_id = ? ORDER BY starts_at, id');
const typeRows = db.prepare('SELECT * FROM pass_types WHERE post_id = ? ORDER BY position, id');
const soldRows = db.prepare(
  `SELECT pass_type_id, night_id, COUNT(*) AS n, SUM(admits) AS e FROM tickets
   WHERE post_id = ? AND status = 'valid' GROUP BY pass_type_id, night_id`
);
const finite = (n) => (Number.isFinite(n) ? n : null);

// Everything about an event's nights and passes: who's coming each night, and
// how many of each pass are left. Null for an event that doesn't sell passes.
export function ticketing(postId, now = Date.now()) {
  const rows = nightRows.all(postId);
  if (!rows.length) return null;
  const types = typeRows.all(postId);
  const sold = soldRows.all(postId);
  const soldOf = (typeId, nightId) => sold.find((s) => s.pass_type_id === typeId && s.night_id === nightId)?.n || 0;
  // A season pass takes a place on every night.
  const season = sold.filter((s) => s.night_id == null).reduce((a, s) => a + s.e, 0);

  const nights = rows.map((n, i) => {
    const entries = season + sold.filter((s) => s.night_id === n.id).reduce((a, s) => a + s.e, 0);
    const start = Date.parse(n.starts_at);
    const end = Date.parse(n.ends_at);
    return {
      id: n.id,
      number: i + 1,
      starts_at: n.starts_at,
      ends_at: n.ends_at,
      capacity: n.capacity,
      sold: entries,
      left: n.capacity == null ? null : Math.max(0, n.capacity - entries),
      done: end <= now,
      live: start - DOORS_MS <= now && now < end,
    };
  });
  const open = nights.filter((n) => !n.done);

  const leftOf = (t, night) => {
    let left = Infinity;
    if (t.season) {
      if (!open.length) return 0;
      if (t.qty != null) left = t.qty - soldOf(t.id, null);
      for (const n of open) if (n.left != null) left = Math.min(left, Math.floor(n.left / t.admits));
    } else {
      if (night.done) return 0;
      if (t.qty != null) left = t.qty - soldOf(t.id, night.id);
      if (night.left != null) left = Math.min(left, Math.floor(night.left / t.admits));
    }
    return Math.max(0, left);
  };

  for (const n of nights) {
    const buyable = types.some((t) => leftOf(t, n) > 0);
    n.status = n.done ? 'done' : !buyable ? 'sold_out' : n.left != null && n.left <= Math.max(10, n.capacity * 0.1) ? 'few' : 'open';
  }

  const passes = types.map((t) => ({
    id: t.id,
    name: t.name,
    note: t.note,
    price: t.price,
    admits: t.admits,
    season: !!t.season,
    qty: t.qty,
    sold: t.season ? soldOf(t.id, null) : sold.filter((s) => s.pass_type_id === t.id).reduce((a, s) => a + s.n, 0),
    left: t.season ? finite(leftOf(t, null)) : null,
    left_by_night: t.season ? null : Object.fromEntries(nights.map((n) => [n.id, finite(leftOf(t, n))])),
  }));
  const prices = types.map((t) => t.price);
  return {
    nights,
    passes,
    from_price: prices.length ? Math.min(...prices) : 0,
    free: prices.every((p) => p === 0),
    next: open[0] || null,
  };
}

// The one line that helps someone decide: "Selling fast", "12 spots left".
export function sellingLabel(tk, night = tk.next) {
  const open = tk.nights.filter((n) => !n.done);
  if (!open.length) return { label: 'Over', tone: 'muted' };
  if (open.every((n) => n.status === 'sold_out')) return { label: 'Sold out', tone: 'muted' };
  const n = night && !night.done ? night : open[0];
  if (n.status === 'sold_out') return { label: 'This night is sold out', tone: 'muted' };
  if (n.left != null && n.left <= 20) return { label: `${n.left} ${n.left === 1 ? 'spot' : 'spots'} left`, tone: 'accent' };
  if (n.capacity && n.sold / n.capacity >= 0.6) return { label: 'Selling fast', tone: 'warn' };
  if (tk.passes.some((p) => p.season && p.left === 0)) return { label: 'Season passes sold out', tone: 'muted' };
  return null;
}

// Pass codes look like RANG-7K2P9Q: a bit of the event's name plus randomness.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codeTaken = db.prepare('SELECT 1 FROM tickets WHERE code = ?');
export function passCode(title, random = (n) => crypto.randomInt(n)) {
  const stem = `${String(title).replace(/[^a-z]/gi, '')}PASS`.slice(0, 4).toUpperCase();
  for (;;) {
    let tail = '';
    for (let i = 0; i < 6; i++) tail += ALPHABET[random(ALPHABET.length)];
    const code = `${stem}-${tail}`;
    if (!codeTaken.get(code)) return code;
  }
}
// Whatever a scanner read (the code itself, or a link with it inside).
export const readCode = (text) => /([A-Z]{4}-[A-Z0-9]{6})/.exec(String(text || '').toUpperCase())?.[1] || null;

// Buying passes. Everything is checked again inside one transaction, so two
// people can't both get the last pass.
export function placeOrder(user, post, { night_id, items, names, method }) {
  if (post.user_id === user.id) fail(400, 'You’re hosting this one. Share the link instead.');
  const list = (Array.isArray(items) ? items : [])
    .map((i) => ({ pass_id: Number(i?.pass_id), qty: Number(i?.qty) }))
    .filter((i) => Number.isInteger(i.pass_id) && Number.isInteger(i.qty) && i.qty > 0);
  if (!list.length) fail(400, 'Pick at least one pass.');
  const count = list.reduce((a, i) => a + i.qty, 0);
  if (count > MAX_PER_ORDER) fail(400, `Up to ${MAX_PER_ORDER} passes in one go.`);

  return tx(() => {
    const tk = ticketing(post.id);
    const extra = JSON.parse(post.extra || '{}');
    const chosen = list.map((i) => {
      const pass = tk.passes.find((p) => p.id === i.pass_id);
      if (!pass) fail(400, 'One of those passes isn’t sold here any more.');
      return { ...i, pass };
    });
    const night = chosen.some((c) => !c.pass.season) ? tk.nights.find((n) => n.id === Number(night_id)) : null;
    if (chosen.some((c) => !c.pass.season)) {
      if (!night) fail(400, 'Pick a night first.');
      if (night.done) fail(400, 'That night is over.');
      if (night.status === 'sold_out') fail(409, tk.nights.length > 1 ? `Night ${night.number} is sold out. Try another night.` : 'It’s sold out.');
    }
    // Per pass, then per night: a couple pass needs room for two.
    let nightEntries = 0;
    let seasonEntries = 0;
    for (const c of chosen) {
      const left = c.pass.season ? c.pass.left : c.pass.left_by_night[night.id];
      if (left != null && left < c.qty) fail(409, left ? `Only ${left} ${c.pass.name.toLowerCase()} left.` : `${c.pass.name} is sold out.`);
      if (c.pass.season) seasonEntries += c.pass.admits * c.qty;
      else nightEntries += c.pass.admits * c.qty;
    }
    for (const n of tk.nights.filter((x) => !x.done)) {
      const need = seasonEntries + (night && n.id === night.id ? nightEntries : 0);
      if (n.left != null && need > n.left) fail(409, `There’s only room for ${n.left} more on night ${n.number}.`);
    }

    const flat = chosen.flatMap((c) => Array.from({ length: c.qty }, () => c.pass));
    const cleanNames = flat.map((_, i) => String((Array.isArray(names) && names[i]) || '').trim().slice(0, 80));
    if (extra.names_required && cleanNames.some((n) => !n)) fail(400, 'Add the names for every pass. The gate checks them.');

    const subtotal = flat.reduce((a, p) => a + p.price, 0);
    const fee = subtotal > 0 ? BOOKING_FEE : 0;
    const total = subtotal + fee;
    const pay = subtotal === 0 ? 'free' : PAY_METHODS.includes(method) ? method : fail(400, 'Choose how you’d like to pay.');
    // Money and the gate run on real time, never the simulator's clock.
    const at = new Date().toISOString();
    const order = db
      .prepare('INSERT INTO orders (post_id, user_id, subtotal, fee, total, method, status, payment_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(post.id, user.id, subtotal, fee, total, pay, 'paid', subtotal ? `${PAYMENTS}_${crypto.randomBytes(6).toString('hex')}` : null, at);
    const orderId = Number(order.lastInsertRowid);
    const insert = db.prepare(
      'INSERT INTO tickets (order_id, post_id, pass_type_id, night_id, user_id, names, code, admits, price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const codes = flat.map((p, i) => {
      const code = passCode(post.title);
      insert.run(orderId, post.id, p.id, p.season ? null : night.id, user.id, cleanNames[i], code, p.admits, p.price, at);
      return code;
    });
    return { order_id: orderId, total, codes };
  });
}

// ── Your passes ─────────────────────────────────────────────────────
const PASS_SELECT = `
SELECT t.id, t.code, t.names, t.admits, t.price, t.status, t.night_id, t.post_id, t.user_id,
  pt.name AS pass_name, pt.season,
  o.total AS order_total, o.method, o.created_at AS bought_at,
  p.title, p.extra, p.image, p.place_id, p.user_id AS host_id,
  u.name AS host_name, u.business_name AS host_business,
  n.starts_at AS n_starts, n.ends_at AS n_ends,
  (SELECT COUNT(*) FROM event_nights x WHERE x.post_id = t.post_id AND (x.starts_at < n.starts_at OR (x.starts_at = n.starts_at AND x.id <= n.id))) AS n_number,
  (SELECT COUNT(*) FROM event_nights x WHERE x.post_id = t.post_id) AS n_total,
  (SELECT MIN(x.starts_at) FROM event_nights x WHERE x.post_id = t.post_id) AS first_start,
  (SELECT MAX(x.ends_at) FROM event_nights x WHERE x.post_id = t.post_id) AS last_end,
  (SELECT MIN(x.starts_at) FROM event_nights x WHERE x.post_id = t.post_id AND x.ends_at > :now) AS next_start
FROM tickets t
JOIN pass_types pt ON pt.id = t.pass_type_id
JOIN orders o ON o.id = t.order_id
JOIN posts p ON p.id = t.post_id
JOIN users u ON u.id = p.user_id
LEFT JOIN event_nights n ON n.id = t.night_id`;

function shapePass(r, now) {
  const extra = JSON.parse(r.extra || '{}');
  const season = !!r.season;
  const endsAt = season ? r.last_end : r.n_ends;
  const upcoming = r.status === 'valid' && Date.parse(endsAt) > now;
  // The night this pass is for next: its own, or a season pass's next night.
  const night = season
    ? db.prepare('SELECT * FROM event_nights WHERE post_id = ? AND ends_at > ? ORDER BY starts_at LIMIT 1').get(r.post_id, new Date(now).toISOString())
    : { id: r.night_id, starts_at: r.n_starts, ends_at: r.n_ends };
  const scan = night ? db.prepare('SELECT at FROM ticket_scans WHERE ticket_id = ? AND night_id = ?').get(r.id, night.id) : null;
  return {
    code: r.code,
    names: r.names,
    admits: r.admits,
    price: r.price,
    status: r.status,
    pass: { name: r.pass_name, season },
    night: season ? null : { number: r.n_number, of: r.n_total, starts_at: r.n_starts, ends_at: r.n_ends },
    starts_at: season ? r.next_start || r.first_start : r.n_starts,
    ends_at: endsAt,
    nights: r.n_total,
    upcoming,
    scanned_at: scan?.at || null,
    order: { total: r.order_total, method: r.method, bought_at: r.bought_at },
    event: {
      id: r.post_id,
      title: r.title,
      venue: extra.venue || null,
      place: placeById(r.place_id)?.name || 'Ahmedabad',
      cover: extra.cover || null,
      image: r.image,
      rules: extra.rules || [],
      host: r.host_business || r.host_name,
    },
  };
}

export function passesOf(userId, now = Date.now()) {
  return db
    // Passes for your own events are the box office's, not yours to show.
    .prepare(`${PASS_SELECT} WHERE t.user_id = :me AND p.user_id != :me ORDER BY COALESCE(n.starts_at, first_start) ASC, t.id ASC`)
    .all({ me: userId, now: new Date(now).toISOString() })
    .map((r) => shapePass(r, now));
}

// A pass by its code: for whoever holds it, or the event's host.
export function passByCode(user, code, now = Date.now()) {
  const r = db.prepare(`${PASS_SELECT} WHERE t.code = :code`).get({ code: String(code).toUpperCase(), now: new Date(now).toISOString() });
  if (!r || (r.user_id !== user.id && r.host_id !== user.id)) fail(404, 'No pass with that code.');
  return { ...shapePass(r, now), mine: r.user_id === user.id };
}

// ── The host's side ─────────────────────────────────────────────────
export function hostEvent(user, postId) {
  const post = db.prepare("SELECT * FROM posts WHERE id = ? AND type = 'event'").get(postId);
  if (!post) fail(404, 'This event was taken down.');
  if (post.user_id !== user.id && !user.is_admin) fail(403, 'Only the host can see this.');
  if (!JSON.parse(post.extra || '{}').ticketed) fail(400, 'This event doesn’t sell passes.');
  return post;
}

const startOfIstDay = (now) => {
  const d = new Date(now + IST_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - IST_MS).toISOString();
};

const inAt = db.prepare(
  'SELECT COALESCE(SUM(t.admits), 0) AS n FROM ticket_scans s JOIN tickets t ON t.id = s.ticket_id WHERE s.night_id = ?'
);

// The night the host is most likely working: the one on now, else the next,
// else the last one.
export function focusNight(tk, nightId) {
  return tk.nights.find((n) => n.id === Number(nightId)) || tk.nights.find((n) => n.live) || tk.next || tk.nights.at(-1);
}

export function dashboard(post, user, nightId, now = Date.now()) {
  const tk = ticketing(post.id, now);
  const extra = JSON.parse(post.extra || '{}');
  const nights = tk.nights.map((n) => ({ ...n, checked_in: inAt.get(n.id).n }));
  const focus = nights.find((n) => n.id === focusNight(tk, nightId).id);
  const money = db
    .prepare("SELECT COUNT(*) AS orders, COALESCE(SUM(subtotal), 0) AS sales FROM orders WHERE post_id = ? AND status = 'paid'")
    .get(post.id);
  const today = db
    .prepare("SELECT COALESCE(SUM(subtotal), 0) AS sales FROM orders WHERE post_id = ? AND status = 'paid' AND created_at >= ?")
    .get(post.id, startOfIstDay(now));
  const passCount = tk.passes.reduce((a, p) => a + p.sold, 0);
  const recent = db
    .prepare(
      `SELECT o.id, o.subtotal, o.created_at, u.name AS buyer,
         (SELECT t.names FROM tickets t WHERE t.order_id = o.id AND t.names != '' LIMIT 1) AS names,
         (SELECT COUNT(*) FROM tickets t WHERE t.order_id = o.id) AS passes,
         (SELECT pt.name FROM tickets t JOIN pass_types pt ON pt.id = t.pass_type_id WHERE t.order_id = o.id LIMIT 1) AS pass_name
       FROM orders o JOIN users u ON u.id = o.user_id
       WHERE o.post_id = ? AND o.status = 'paid' ORDER BY o.created_at DESC, o.id DESC LIMIT 6`
    )
    .all(post.id);
  const upi = user.id === post.user_id ? user.payout_upi : db.prepare('SELECT payout_upi FROM users WHERE id = ?').get(post.user_id)?.payout_upi;
  return {
    event: { id: post.id, title: post.title, venue: extra.venue || null, cover: extra.cover || null, image: post.image },
    nights,
    focus_id: focus.id,
    totals: {
      sales: money.sales,
      sales_today: today.sales,
      orders: money.orders,
      passes: passCount,
      // Places filled across every night (a season pass fills one a night).
      entries: nights.reduce((a, n) => a + n.sold, 0),
      capacity: nights.every((n) => n.capacity != null) ? nights.reduce((a, n) => a + n.capacity, 0) : null,
    },
    mix: tk.passes.map((p) => ({ id: p.id, name: p.name, sold: p.sold, pct: passCount ? Math.round((p.sold / passCount) * 100) : 0 })),
    recent,
    payout: { upi: upi ? maskUpi(upi) : null, mode: PAYMENTS },
  };
}

const maskUpi = (upi) => {
  const [name, bank] = upi.split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(2, name.length - 2))}@${bank}`;
};

// Scanning a pass at the gate, for one night. Each pass gets in once a night.
export function scan(post, user, { code, night_id }, now = Date.now()) {
  const tk = ticketing(post.id, now);
  const night = focusNight(tk, night_id);
  const found = readCode(code);
  const t = found && db.prepare(`${PASS_SELECT} WHERE t.code = :code`).get({ code: found, now: new Date(now).toISOString() });
  const counts = () => ({ in: inAt.get(night.id).n, sold: ticketing(post.id, now).nights.find((n) => n.id === night.id).sold });
  if (!t || t.post_id !== post.id) return { result: 'unknown', code: found, night: night.number, ...counts() };
  const pass = { code: t.code, names: t.names, admits: t.admits, pass_name: t.pass_name, season: !!t.season, night: t.n_number || null };
  if (t.status !== 'valid') return { result: 'refunded', pass, night: night.number, ...counts() };
  if (t.night_id && t.night_id !== night.id) return { result: 'wrong_night', pass, for_night: { number: t.n_number, starts_at: t.n_starts }, night: night.number, ...counts() };
  const done = db.prepare('SELECT at FROM ticket_scans WHERE ticket_id = ? AND night_id = ?').get(t.id, night.id);
  if (done) return { result: 'used', pass, at: done.at, night: night.number, ...counts() };
  db.prepare('INSERT INTO ticket_scans (ticket_id, night_id, scanned_by, at) VALUES (?, ?, ?, ?)').run(t.id, night.id, user.id, new Date(now).toISOString());
  return { result: 'valid', pass, night: night.number, ...counts() };
}

// No QR? The gate can find a pass by name, phone, buyer or code.
export function findGuests(post, q, nightId, now = Date.now()) {
  const term = String(q || '').trim();
  if (term.length < 2) return [];
  const night = focusNight(ticketing(post.id, now), nightId);
  const like = `%${term}%`;
  return db
    .prepare(
      `SELECT t.code, t.names, t.admits, t.night_id, t.status, pt.name AS pass_name, pt.season, u.name AS buyer,
         (SELECT at FROM ticket_scans s WHERE s.ticket_id = t.id AND s.night_id = :night) AS scanned_at
       FROM tickets t JOIN pass_types pt ON pt.id = t.pass_type_id JOIN users u ON u.id = t.user_id
       WHERE t.post_id = :post AND (t.night_id IS NULL OR t.night_id = :night)
         AND (t.code LIKE :q OR t.names LIKE :q OR u.name LIKE :q OR u.phone LIKE :q)
       ORDER BY t.names LIMIT 20`
    )
    .all({ post: post.id, night: night.id, q: like })
    .map((g) => ({ ...g, season: !!g.season }));
}
