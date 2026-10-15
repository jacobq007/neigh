import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { db, notify, UPLOAD_DIR } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { RINGS, jitter, nearestPlace } from '../places.js';
import { REPEATS, checkinOpen } from '../time.js';
import {
  NEIGH_LIMIT,
  POST_TYPES,
  feedRing,
  getPost,
  meetupList,
  recordViews,
  rollRecurring,
  upcomingEvents,
} from '../queries.js';
import { centerFrom, cleanText, fail, locationFrom, toInt, upload, uploadedUrl } from '../util.js';
import { iso } from '../clock.js';
import { assertCanSpeak } from '../moderation.js';
import { arrivalsOf, passOn, placeStatus } from '../passon.js';
import { postingOrigin } from '../posting.js';
import { isNew } from '../rules.js';

const r = Router();
r.use(requireAuth);
// Owners without a key only get the Market; the exception is reading and
// answering questions on their own listings.
r.use(['/feed', '/events', '/meetups', '/posts', '/chimes'], (req, res, next) => {
  if (req.user.access !== 'lister') return next();
  const own = /^\/api\/posts\/(\d+)\/chimes/.exec(req.originalUrl);
  if (own && db.prepare('SELECT 1 FROM posts WHERE id = ? AND user_id = ?').get(Number(own[1]), req.user.id)) return next();
  if (req.method === 'DELETE' && /^\/api\/chimes\/\d+$/.test(req.originalUrl)) return next();
  return requireMember(req, res, next);
});
r.use((_req, _res, next) => {
  rollRecurring();
  next();
});

const PAGE = 10;
const COMPOSE_TYPES = ['post', 'news', 'event'];

r.get('/feed', (req, res) => {
  const ring = Math.min(Math.max(toInt(req.query.ring), 0), RINGS.length - 1);
  const offset = Math.max(toInt(req.query.offset), 0);
  const type = POST_TYPES.includes(req.query.type) ? req.query.type : 'all';
  const posts = feedRing({ me: req.user, center: centerFrom(req), ring, offset, limit: PAGE + 1, type });
  const page = posts.slice(0, PAGE);
  recordViews(page, req.user.id);
  res.json({ ring, km: RINGS[ring], lastRing: ring === RINGS.length - 1, posts: page, hasMore: posts.length > PAGE });
});

r.get('/events/upcoming', (req, res) => {
  const center = centerFrom(req);
  // Prefer what's close; widen until there's something worth showing.
  let events = [];
  for (const km of [3, 6, 12, 30]) {
    events = upcomingEvents({ me: req.user, center, km });
    if (events.length >= 4) break;
  }
  res.json(events);
});

r.get('/meetups', (req, res) => {
  const filter = ['all', 'meet', 'event', 'newcomers', 'mine'].includes(req.query.filter) ? req.query.filter : 'all';
  res.json(meetupList({ me: req.user, center: centerFrom(req), filter }));
});

function removeUpload(url) {
  if (!url?.startsWith('/uploads/')) return;
  fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true }, () => {});
}

const truthy = (v) => v === true || v === 'true' || v === '1' || v === 'on';

r.post('/posts', upload.single('image'), (req, res) => {
  const b = req.body;
  const image = uploadedUrl(req.file);
  try {
    // Homes and things go through the Market (/listings); offers through a shop.
    if (b.type === 'rental' || b.type === 'item') fail(400, 'List homes and things from the Market.');
    if (b.type === 'business') fail(400, 'Post offers from your shop page.');
    const type = COMPOSE_TYPES.includes(b.type) ? b.type : fail(400, 'Unknown kind of neigh.');
    assertCanSpeak(req.user);
    const rawText = String(b.text ?? '').trim();
    if (rawText.length > NEIGH_LIMIT) fail(400, `A neigh is ${NEIGH_LIMIT} characters at most. Keep it short.`);
    const text = cleanText(rawText, NEIGH_LIMIT);
    let title = cleanText(b.title, 100) || null;
    const price = b.price === '' || b.price == null ? null : toInt(b.price, NaN);
    if (price !== null && (!Number.isFinite(price) || price < 0)) fail(400, 'Price should be a number in rupees.');
    let startsAt = null;
    const extra = {};

    if (!text && !image && type !== 'event') fail(400, 'Say something first.');
    if (type === 'news') extra.alert = truthy(b.alert);
    if (type === 'event') {
      if (!title) fail(400, 'Give your meetup a name.');
      const when = new Date(b.starts_at);
      if (Number.isNaN(when.getTime())) fail(400, 'When does it start?');
      if (when.getTime() < Date.now() - 3600e3) fail(400, 'That time is in the past.');
      startsAt = when.toISOString();
      const capacity = b.capacity ? toInt(b.capacity, NaN) : null;
      if (capacity !== null && (!Number.isFinite(capacity) || capacity < 2 || capacity > 1000)) fail(400, 'Spots should be between 2 and 1000.');
      Object.assign(extra, {
        style: b.style === 'meet' ? 'meet' : 'event',
        venue: cleanText(b.venue, 120) || null,
        find_us: cleanText(b.find_us, 160) || null,
        venue_private: truthy(b.venue_private),
        repeat: REPEATS.includes(b.repeat) ? b.repeat : null,
        pay_own: truthy(b.pay_own),
        first_timers: truthy(b.first_timers),
        capacity,
      });
    }

    // New rules: a neigh or a piece of news is posted from one of your own
    // places, or from where you verifiably are. A meetup keeps a free venue.
    let loc;
    if (isNew() && type !== 'event') {
      const origin = postingOrigin(req.user, b.from);
      Object.assign(extra, origin.extra);
      loc = { lat: origin.lat, lng: origin.lng, exact: false };
    } else loc = locationFrom(b, req.user);
    // An exact pin is kept (a venue or a flat) unless the host is keeping the
    // venue for people going; a neighbourhood is always fuzzed.
    const point = loc.exact && !extra.venue_private ? { lat: loc.lat, lng: loc.lng } : jitter(loc.lat, loc.lng, 350);

    let groupId = null;
    if (b.group_id) {
      groupId = toInt(b.group_id, null);
      const member = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, req.user.id);
      if (!member) fail(403, 'Join the group before posting in it.');
    }

    const info = db
      .prepare(
        `INSERT INTO posts (user_id, type, text, title, image, price, starts_at, extra, lat, lng, place_id, group_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, type, text, title, image, price, startsAt, JSON.stringify(extra), point.lat, point.lng,
        nearestPlace(point.lat, point.lng).id, groupId, iso());
    const postId = Number(info.lastInsertRowid);

    if (groupId && type === 'event') {
      const group = db.prepare('SELECT name FROM community_groups WHERE id = ?').get(groupId);
      const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId);
      for (const m of members) {
        notify({ userId: m.user_id, actorId: req.user.id, kind: 'meetup', postId, groupId, body: `is hosting a meetup in ${group.name}` });
      }
    }
    res.status(201).json(getPost(postId, req.user, centerFrom(req)));
  } catch (err) {
    removeUpload(image);
    throw err;
  }
});

function loadPost(req) {
  const post = getPost(toInt(req.params.id), req.user, centerFrom(req));
  if (!post) fail(404, 'This neigh was taken down.');
  return post;
}

// Under the new rules a neigh also says where it stands in your own
// neighbourhood, and where it has arrived so far.
const withReach = (post, user) =>
  isNew() ? { ...post, pass_status: placeStatus(post.id, user.place_id), arrivals: arrivalsOf(post.id) } : post;

r.get('/posts/:id', (req, res) => {
  const post = loadPost(req);
  recordViews([post], req.user.id);
  res.json(withReach(post, req.user));
});

r.delete('/posts/:id', (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(toInt(req.params.id));
  if (!post) fail(404, 'This neigh was already taken down.');
  if (post.user_id !== req.user.id && !req.user.is_admin) fail(403, 'You can only take down your own neighs.');
  // Taking it down would take people's passes with it.
  if (db.prepare("SELECT 1 FROM tickets WHERE post_id = ? AND status = 'valid' LIMIT 1").get(post.id)) {
    fail(409, 'People have passes for this event, so it can’t be taken down from here.');
  }
  db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
  removeUpload(post.image);
  res.json({ ok: true });
});

r.post('/posts/:id/nod', (req, res) => {
  const post = loadPost(req);
  if (post.nodded) {
    db.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').run(post.id, req.user.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)').run(post.id, req.user.id);
    notify({ userId: post.author.id, actorId: req.user.id, kind: 'nod', postId: post.id, body: 'nodded at your neigh' });
  }
  res.json(loadPost(req));
});

// Pass it on: the neigh gets re-anchored at your home, so your neighbourhood
// hears it from you.
r.post('/posts/:id/pass', (req, res) => {
  const post = loadPost(req);
  // New rules: a pass is a vote for your home neighbourhood; the neigh
  // arrives there once enough residents have passed it on.
  if (isNew()) {
    assertCanSpeak(req.user);
    passOn(req.user, post);
    return res.json(withReach(loadPost(req), req.user));
  }
  if (post.mine) fail(400, 'It’s your neigh — it already starts in your neighbourhood.');
  if (post.passed) {
    db.prepare('DELETE FROM passes WHERE post_id = ? AND user_id = ?').run(post.id, req.user.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO passes (post_id, user_id, lat, lng) VALUES (?, ?, ?, ?)').run(
      post.id, req.user.id, req.user.lat, req.user.lng
    );
    notify({ userId: post.author.id, actorId: req.user.id, kind: 'pass', postId: post.id, body: 'passed on your neigh' });
  }
  res.json(loadPost(req));
});

r.post('/posts/:id/rsvp', (req, res) => {
  const post = loadPost(req);
  if (post.type !== 'event') fail(400, 'Only meetups take RSVPs.');
  if (post.extra.ticketed) fail(400, 'This event sells passes. Get yours from its page in Meet.');
  // 'no' is "can't make it": kept so the answer stays visible, never counted.
  const status = ['going', 'maybe', 'no'].includes(req.body.status) ? req.body.status : null;
  if (!status) {
    db.prepare('DELETE FROM rsvps WHERE post_id = ? AND user_id = ?').run(post.id, req.user.id);
  } else {
    if (status === 'going' && post.my_rsvp !== 'going' && post.spots_left === 0) {
      fail(409, 'It’s full. Mark yourself as Maybe and the host will see you’re keen.');
    }
    db.prepare(
      `INSERT INTO rsvps (post_id, user_id, status) VALUES (?, ?, ?)
       ON CONFLICT (post_id, user_id) DO UPDATE SET status = excluded.status`
    ).run(post.id, req.user.id, status);
    if (status === 'going' && post.my_rsvp !== 'going') {
      notify({ userId: post.author.id, actorId: req.user.id, kind: 'rsvp', postId: post.id, body: `is going to ${post.title}` });
    }
  }
  res.json(loadPost(req));
});

// "I'm here" — only while the meetup is on (an hour before to 12 hours after).
r.post('/posts/:id/checkin', (req, res) => {
  const post = loadPost(req);
  if (post.type !== 'event') fail(400, 'You can only check in to meetups.');
  if (post.extra.ticketed) fail(400, 'Show your pass at the gate instead.');
  if (!checkinOpen(post.starts_at)) fail(400, 'Check-in opens an hour before it starts.');
  db.prepare('INSERT OR IGNORE INTO checkins (post_id, user_id, occurrence) VALUES (?, ?, ?)').run(
    post.id, req.user.id, post.starts_at
  );
  res.json(loadPost(req));
});

// Everyone going, maybe, and here right now — first-timers marked, so a host
// knows who to look out for and say hello to.
r.get('/posts/:id/people', (req, res) => {
  const post = loadPost(req);
  if (post.type !== 'event') fail(400, 'Only meetups have attendees.');
  const people = db
    .prepare(
      `SELECT u.username, u.name, u.avatar, u.place_id, r.status,
         NOT EXISTS (SELECT 1 FROM checkins k WHERE k.user_id = u.id) AS first_timer
       FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.post_id = ? ORDER BY r.created_at ASC`
    )
    .all(post.id)
    .map((p) => ({ ...p, first_timer: !!p.first_timer }));
  const here = db
    .prepare(
      `SELECT u.username, u.name, u.avatar FROM checkins k JOIN users u ON u.id = k.user_id
       WHERE k.post_id = ? AND k.occurrence = ? ORDER BY k.created_at ASC`
    )
    .all(post.id, post.starts_at);
  res.json({
    going: people.filter((p) => p.status === 'going'),
    maybe: people.filter((p) => p.status === 'maybe'),
    here,
  });
});

const chimesFor = (postId, meId) =>
  db
    .prepare(
      `SELECT c.id, c.text, c.created_at, c.user_id, u.username, u.name, u.avatar
       FROM comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.created_at ASC, c.id ASC`
    )
    .all(postId)
    .map((c) => ({ ...c, mine: c.user_id === meId }));

r.get('/posts/:id/chimes', (req, res) => {
  const post = loadPost(req);
  res.json(chimesFor(post.id, req.user.id));
});

r.post('/posts/:id/chimes', (req, res) => {
  const post = loadPost(req);
  const text = cleanText(req.body.text, NEIGH_LIMIT);
  if (!text) fail(400, 'Write something first.');
  assertCanSpeak(req.user);
  db.prepare('INSERT INTO comments (post_id, user_id, text) VALUES (?, ?, ?)').run(post.id, req.user.id, text);
  notify({ userId: post.author.id, actorId: req.user.id, kind: 'chime', postId: post.id, body: `chimed in: ${text.slice(0, 80)}` });
  res.status(201).json(chimesFor(post.id, req.user.id));
});

r.delete('/chimes/:id', (req, res) => {
  const c = db
    .prepare('SELECT c.*, p.user_id AS post_owner FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?')
    .get(toInt(req.params.id));
  if (!c) fail(404, 'Already gone.');
  // Authors can tidy the conversation under their own neigh.
  if (c.user_id !== req.user.id && c.post_owner !== req.user.id && !req.user.is_admin) fail(403, 'That’s not yours to remove.');
  db.prepare('DELETE FROM comments WHERE id = ?').run(c.id);
  res.json({ ok: true });
});

export default r;
