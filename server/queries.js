import { db, tx } from './db.js';
import { placeById, boundingBox, RINGS } from './places.js';
import { nextOccurrence, checkinOpen } from './time.js';
import { iso } from './clock.js';
import { homeMoveRule, isSettling, presenceOf, workOf } from './presence.js';
import { isNew, rules } from './rules.js';

export const INVITE_LIMIT = Number(process.env.INVITE_LIMIT || 5);
export const POST_TYPES = ['post', 'news', 'event', 'rental', 'item', 'business'];

// Market listings stay up 21 days from the owner's last "still available".
export const LISTING_DAYS = 21;
export const freshSince = () => new Date(Date.now() - LISTING_DAYS * 864e5).toISOString();
// Needs :fresh and :now. Closed or stale listings and expired offers never
// show in the feed or on the map.
export const LIVE_SQL = `(p.type NOT IN ('rental', 'item') OR (p.status != 'closed' AND p.confirmed_at >= :fresh))
  AND (p.type != 'business' OR COALESCE(json_extract(p.extra, '$.valid_to'), '9999') >= :now)`;
const liveParams = () => ({ fresh: freshSince(), now: new Date().toISOString() });
// A neigh is short, like the tweets of old. Details for listings go in fields.
export const NEIGH_LIMIT = 300;

const placeName = (id) => placeById(id)?.name || 'Ahmedabad';

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    avatar: u.avatar,
    bio: u.bio,
    place_id: u.place_id,
    place: placeName(u.place_id),
    is_business: !!u.is_business,
    business_name: u.business_name,
    business_category: u.business_category,
    now_text: u.now_text || null,
    now_at: u.now_at || null,
    is_sample: !!u.is_sample,
    // Moved home recently: shown as new in the neighbourhood for a while.
    settling: isSettling(u),
    created_at: u.created_at,
  };
}

export function invitesUsed(userId) {
  return db.prepare('SELECT COUNT(*) AS n FROM users WHERE invited_by = ?').get(userId).n;
}

export function invitesLeft(user) {
  if (user.is_admin) return Infinity;
  // Keys are frozen for a while when people you invited keep getting suspended.
  if (user.keys_frozen_until && user.keys_frozen_until > iso()) return 0;
  return Math.max(0, INVITE_LIMIT - invitesUsed(user.id));
}

export function privateUser(u) {
  const left = invitesLeft(u);
  return {
    ...publicUser(u),
    phone: u.phone,
    lat: u.lat,
    lng: u.lng,
    is_admin: !!u.is_admin,
    invite_code: u.invite_code,
    invites_left: Number.isFinite(left) ? left : null,
    access: u.access || 'member',
    // Where the app thinks they are, and their places (new rules only).
    presence: isNew() ? presenceOf(u) : null,
    work: workOf(u),
    home_rule: isNew() ? homeMoveRule(u) : null,
    post_hold_until: u.post_hold_until && u.post_hold_until > iso() ? u.post_hold_until : null,
    paused_until: u.paused_until && u.paused_until > iso() ? u.paused_until : null,
    suspended: !!u.suspended_at,
    reviews: db
      .prepare("SELECT COUNT(*) AS n FROM case_jurors j JOIN cases c ON c.id = j.case_id WHERE j.user_id = ? AND j.vote IS NULL AND c.status = 'open'")
      .get(u.id).n,
    has_shop: !!db.prepare('SELECT 1 FROM shops WHERE owner_id = ?').get(u.id),
    payout_upi: u.payout_upi || null,
    unread: db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0').get(u.id).n,
  };
}

// Every post query goes through this SELECT so neighs always have the same
// shape. Needs named params :me, :lat, :lng.
const POST_SELECT = `
SELECT p.*,
  u.username AS a_username, u.name AS a_name, u.avatar AS a_avatar, u.is_sample AS a_is_sample,
  u.is_business AS a_is_business, u.business_name AS a_business_name, u.phone AS a_phone,
  g.name AS g_name, g.icon AS g_icon,
  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS nod_count,
  EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = :me) AS nodded,
  (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS chime_count,
  (SELECT COUNT(*) FROM passes s WHERE s.post_id = p.id) AS pass_count,
  EXISTS (SELECT 1 FROM passes s WHERE s.post_id = p.id AND s.user_id = :me) AS passed,
  (SELECT MAX(dist_km(p.lat, p.lng, s.lat, s.lng)) FROM passes s WHERE s.post_id = p.id) AS travelled,
  (SELECT MAX(dist_km(p.lat, p.lng, a.lat, a.lng)) FROM arrivals a WHERE a.post_id = p.id) AS travelled_arrived,
  (SELECT COUNT(*) FROM arrivals a WHERE a.post_id = p.id) AS reached,
  (SELECT COUNT(*) FROM rsvps r WHERE r.post_id = p.id AND r.status = 'going') AS going_count,
  (SELECT COUNT(*) FROM rsvps r WHERE r.post_id = p.id AND r.status = 'maybe') AS maybe_count,
  (SELECT r.status FROM rsvps r WHERE r.post_id = p.id AND r.user_id = :me) AS my_rsvp,
  (SELECT COUNT(*) FROM checkins k WHERE k.post_id = p.id AND k.occurrence = p.starts_at) AS here_count,
  EXISTS (SELECT 1 FROM checkins k WHERE k.post_id = p.id AND k.user_id = :me AND k.occurrence = p.starts_at) AS checked_in,
  (SELECT COUNT(*) FROM checkins k WHERE k.post_id = p.id) AS went_total,
  CASE WHEN p.user_id = :me THEN (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) END AS views,
  s.name AS s_name,
  EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = p.group_id AND gm.user_id = :me) AS g_member,
  dist_km(:lat, :lng, p.lat, p.lng) AS dist
FROM posts p
JOIN users u ON u.id = p.user_id
LEFT JOIN community_groups g ON g.id = p.group_id
LEFT JOIN shops s ON s.id = p.shop_id`;

const round1 = (n) => Math.round(n * 10) / 10;

function shapePost(r, meId) {
  let extra = {};
  try {
    extra = JSON.parse(r.extra || '{}');
  } catch {}
  const mine = r.user_id === meId;
  // Munch-style discretion: a host can keep the exact venue for people who
  // said they're going.
  const venueHidden = !!extra.venue_private && !mine && r.my_rsvp !== 'going';
  if (venueHidden) {
    delete extra.venue;
    delete extra.find_us;
  }
  const listing = r.type === 'rental' || r.type === 'item';
  // Direct contact (no middlemen): shops always share their number; people
  // listing a home or a thing share it only if they chose to. The exact
  // address of a home stays with the owner until a visit is accepted.
  const contact = r.a_phone && ((r.type === 'business') || (listing && extra.show_phone)) ? r.a_phone : null;
  if (listing && !mine) {
    delete extra.address;
    delete extra.pin;
  }
  const post = {
    id: r.id,
    type: r.type,
    text: r.text,
    title: r.title,
    image: r.image,
    price: r.price,
    starts_at: r.starts_at,
    extra,
    lat: r.lat,
    lng: r.lng,
    place_id: r.place_id,
    place: placeName(r.place_id),
    dist: round1(r.dist),
    created_at: r.created_at,
    author: {
      id: r.user_id,
      username: r.a_username,
      name: r.a_name,
      avatar: r.a_avatar,
      is_business: !!r.a_is_business,
      business_name: r.a_business_name,
      is_sample: !!r.a_is_sample,
    },
    contact,
    group: r.group_id && r.g_name ? { id: r.group_id, name: r.g_name, icon: r.g_icon, member: !!r.g_member } : null,
    nod_count: r.nod_count,
    nodded: !!r.nodded,
    chime_count: r.chime_count,
    pass_count: r.pass_count,
    passed: !!r.passed,
    // Today's rules: how far any one pass carried it. New rules: how far
    // the furthest neighbourhood it has arrived in is.
    travelled: isNew() ? (r.travelled_arrived ? round1(r.travelled_arrived) : 0) : r.travelled ? round1(r.travelled) : 0,
    reached: r.reached,
    hidden: !!r.hidden,
    views: r.views ?? null,
    via: null,
    mine,
  };
  if (r.type === 'event') {
    Object.assign(post, {
      venue_hidden: venueHidden,
      going_count: r.going_count,
      maybe_count: r.maybe_count,
      my_rsvp: r.my_rsvp || null,
      here_count: r.here_count,
      checked_in: !!r.checked_in,
      went_total: r.went_total,
      can_checkin: checkinOpen(r.starts_at),
      spots_left: extra.capacity ? Math.max(0, extra.capacity - r.going_count) : null,
    });
  }
  if (listing) {
    const now = new Date().toISOString();
    const held = r.status === 'held' && r.held_until > now;
    const confirmed = r.confirmed_at || r.created_at;
    Object.assign(post, {
      status: r.status === 'closed' ? 'closed' : held ? 'held' : 'active',
      confirmed_at: confirmed,
      expires_at: new Date(new Date(confirmed).getTime() + LISTING_DAYS * 864e5).toISOString(),
      held: held ? { mine: r.held_by === meId, until: r.held_until } : null,
      photos: [],
    });
  }
  if (r.shop_id) post.shop = { id: r.shop_id, name: r.s_name };
  return post;
}

// Photos for listings; claims for offers and drops; for meetups, who's going
// (a few faces) and how many of them are first-timers.
function attachExtras(posts, meId) {
  const byType = (...types) => posts.filter((p) => types.includes(p.type));
  const inList = (list) => list.map(() => '?').join(',');

  const listings = byType('rental', 'item');
  if (listings.length) {
    const ids = listings.map((p) => p.id);
    const photos = db
      .prepare(`SELECT post_id, url, label FROM post_photos WHERE post_id IN (${inList(ids)}) ORDER BY position, id`)
      .all(...ids);
    const vouches = db.prepare(`SELECT post_id, COUNT(*) AS n FROM vouches WHERE post_id IN (${inList(ids)}) GROUP BY post_id`).all(...ids);
    for (const p of listings) {
      p.photos = photos.filter((x) => x.post_id === p.id).map(({ url, label }) => ({ url, label }));
      if (!p.photos.length && p.image) p.photos = [{ url: p.image, label: null }];
      p.vouches = { count: vouches.find((v) => v.post_id === p.id)?.n || 0 };
    }
  }

  const offers = byType('business');
  if (offers.length) {
    const ids = offers.map((p) => p.id);
    const totals = db
      .prepare(
        `SELECT post_id, COUNT(*) AS claims, SUM(qty) AS qty, SUM(redeemed_at IS NOT NULL) AS redeemed
         FROM offer_claims WHERE post_id IN (${inList(ids)}) GROUP BY post_id`
      )
      .all(...ids);
    const mine = db
      .prepare(`SELECT post_id, code, qty, redeemed_at FROM offer_claims WHERE user_id = ? AND post_id IN (${inList(ids)})`)
      .all(meId, ...ids);
    for (const p of offers) {
      const t = totals.find((x) => x.post_id === p.id);
      p.claims = { count: t?.claims || 0, qty: t?.qty || 0, redeemed: t?.redeemed || 0 };
      const m = mine.find((x) => x.post_id === p.id);
      p.my_claim = m ? { code: m.code, qty: m.qty, redeemed: !!m.redeemed_at } : null;
    }
  }

  const events = byType('event');
  if (!events.length) return posts;
  const ids = events.map((p) => p.id);
  const ph = inList(ids);
  const going = db
    .prepare(
      `SELECT r.post_id, u.username, u.name, u.avatar FROM rsvps r JOIN users u ON u.id = r.user_id
       WHERE r.post_id IN (${ph}) AND r.status = 'going' ORDER BY r.created_at DESC`
    )
    .all(...ids);
  const firsts = db
    .prepare(
      `SELECT r.post_id, COUNT(*) AS n FROM rsvps r
       WHERE r.post_id IN (${ph}) AND r.status = 'going'
         AND NOT EXISTS (SELECT 1 FROM checkins k WHERE k.user_id = r.user_id)
       GROUP BY r.post_id`
    )
    .all(...ids);
  for (const p of events) {
    p.going_preview = going
      .filter((g) => g.post_id === p.id)
      .slice(0, 4)
      .map(({ username, name, avatar }) => ({ username, name, avatar }));
    p.first_timers = firsts.find((f) => f.post_id === p.id)?.n || 0;
  }
  return posts;
}

// Hidden neighs (under review, or hidden by one) show only to their author;
// people you've muted don't show at all.
const VISIBLE_SQL = `(p.hidden = 0 OR p.user_id = :me) AND p.user_id NOT IN (SELECT muted_id FROM mutes WHERE user_id = :me)`;

export function queryPosts(where, order, params, meId) {
  const rows = db
    .prepare(`${POST_SELECT} WHERE (${where}) AND ${VISIBLE_SQL} ORDER BY ${order} LIMIT :limit OFFSET :offset`)
    .all(params);
  return attachExtras(rows.map((r) => shapePost(r, meId)), meId);
}

function postsByIds(ids, me, center) {
  if (!ids.length) return new Map();
  const params = { me: me.id, lat: center.lat, lng: center.lng };
  const names = ids.map((id, i) => {
    params[`id${i}`] = id;
    return `:id${i}`;
  });
  const rows = db.prepare(`${POST_SELECT} WHERE p.id IN (${names.join(',')})`).all(params);
  const posts = attachExtras(rows.map((r) => shapePost(r, me.id)), me.id);
  return new Map(posts.map((p) => [p.id, p]));
}

export function getPost(id, me, center) {
  return postsByIds([id], me, center).get(id) || null;
}

// "Seen by": remember which neighbours a neigh was shown to.
export function recordViews(posts, meId) {
  const others = posts.filter((p) => p.author.id !== meId);
  if (!others.length) return;
  const insert = db.prepare('INSERT OR IGNORE INTO post_views (post_id, user_id) VALUES (?, ?)');
  tx(() => others.forEach((p) => insert.run(p.id, meId)));
}

// One ring of the expanding feed. A neigh can be "anchored" in more than one
// place; it shows up once, in the ring of whichever anchor is closest to the
// viewer, at that anchor's time.
//
// Today's rules: a neigh is anchored where it was posted and at the home of
// everyone who passed it on, so a single pass carries it to a neighbourhood.
// New rules: it is anchored where it was posted and at the centre of each
// neighbourhood it has arrived in (enough residents passed it on), and right
// beside every viewer once it is the talk of the town.
export function feedRing({ me, center, ring, offset, limit, type, bare = false }) {
  const fresh = isNew();
  const inner = ring === 0 ? -1 : RINGS[ring - 1];
  const outer = RINGS[ring];
  const box = boundingBox(center.lat, center.lng, outer);
  const params = { me: me.id, lat: center.lat, lng: center.lng, inner, outer, ...box, limit, offset, ...liveParams() };
  let typeWhere = ` AND ${LIVE_SQL} AND p.hidden = 0 AND p.user_id NOT IN (SELECT muted_id FROM mutes WHERE user_id = :me)`;
  let order = 'at DESC, post_id DESC';
  if (type && type !== 'all') {
    typeWhere += ' AND p.type = :type';
    params.type = type;
  }
  if (type === 'event') {
    // Meetups read best as "what's next", not "what was posted last".
    typeWhere += ' AND p.starts_at >= :since';
    params.since = new Date(Date.now() - 3 * 3600e3).toISOString();
    order = 'starts_at ASC, post_id ASC';
  }
  let carried;
  if (fresh) {
    params.town = rules().town_places;
    carried = `SELECT a.post_id, a.lat, a.lng, a.at, a.place_id, p.starts_at, NULL
         FROM arrivals a JOIN posts p ON p.id = a.post_id
         WHERE a.lat BETWEEN :minLat AND :maxLat AND a.lng BETWEEN :minLng AND :maxLng${typeWhere}
         UNION ALL
         SELECT t.post_id, :lat, :lng, t.at, 'town', p.starts_at, NULL
         FROM (SELECT post_id, MAX(at) AS at FROM arrivals GROUP BY post_id HAVING COUNT(*) >= :town) t
         JOIN posts p ON p.id = t.post_id WHERE 1 = 1${typeWhere}`;
  } else {
    carried = `SELECT s.post_id, s.lat, s.lng, s.created_at, s.user_id, p.starts_at, NULL
         FROM passes s JOIN posts p ON p.id = s.post_id
         WHERE s.lat BETWEEN :minLat AND :maxLat AND s.lng BETWEEN :minLng AND :maxLng${typeWhere}`;
  }
  const anchors = db
    .prepare(
      `WITH anchors AS (
         SELECT p.id AS post_id, p.lat AS alat, p.lng AS alng, p.created_at AS at, NULL AS via, p.starts_at,
           json_extract(p.extra, '$.reach_km') AS reach
         FROM posts p
         WHERE p.lat BETWEEN :minLat AND :maxLat AND p.lng BETWEEN :minLng AND :maxLng${typeWhere}
         UNION ALL
         ${carried}
       ),
       ranked AS (
         SELECT post_id, via, at, starts_at, reach, dist_km(:lat, :lng, alat, alng) AS d,
           ROW_NUMBER() OVER (PARTITION BY post_id ORDER BY dist_km(:lat, :lng, alat, alng) ASC, at DESC) AS rn
         FROM anchors
       )
       -- A shop picks how far its offer reaches; passing it on carries it further.
       SELECT post_id, via FROM ranked
       WHERE rn = 1 AND d > :inner AND d <= :outer AND (reach IS NULL OR d <= reach)
       ORDER BY ${order} LIMIT :limit OFFSET :offset`
    )
    .all(params);
  // Just which neighs and why, without loading them (the simulator's counts).
  if (bare) return anchors;

  const posts = postsByIds(anchors.map((a) => a.post_id), me, center);
  const findUser = db.prepare('SELECT id, username, name FROM users WHERE id = ?');
  const passers = db.prepare(
    'SELECT u.id, u.name FROM passes s JOIN users u ON u.id = s.user_id WHERE s.post_id = ? AND s.place_id = ? ORDER BY s.created_at'
  );
  return anchors
    .map((a) => {
      const p = posts.get(a.post_id);
      if (!p || a.via == null) return p;
      if (a.via === 'town') {
        p.via = { kind: 'town', places: p.reached };
      } else if (typeof a.via === 'string') {
        // Arrived here: who in this neighbourhood passed it on.
        const who = passers.all(p.id, a.via);
        p.via = {
          kind: 'arrival',
          place_id: a.via,
          place: placeName(a.via),
          count: who.length,
          names: who.filter((w) => w.id !== me.id).slice(0, 2).map((w) => w.name.split(' ')[0]),
          me: who.some((w) => w.id === me.id),
        };
      } else {
        const v = findUser.get(a.via);
        p.via = { kind: 'pass', username: v.username, name: v.name, me: v.id === me.id };
      }
      return p;
    })
    .filter(Boolean);
}

const upcomingSince = () => new Date(Date.now() - 3 * 3600e3).toISOString();

export function upcomingEvents({ me, center, km = 12, limit = 12 }) {
  const box = boundingBox(center.lat, center.lng, km);
  return queryPosts(
    `p.type = 'event' AND p.starts_at >= :since
     AND p.lat BETWEEN :minLat AND :maxLat AND p.lng BETWEEN :minLng AND :maxLng
     AND dist_km(:lat, :lng, p.lat, p.lng) <= :km`,
    'p.starts_at ASC',
    { me: me.id, lat: center.lat, lng: center.lng, km, ...box, since: upcomingSince(), limit, offset: 0 },
    me.id
  );
}

// The Meet tab: every upcoming meetup and event in the city, soonest first.
export function meetupList({ me, center, filter = 'all', km = RINGS.at(-1) }) {
  const box = boundingBox(center.lat, center.lng, km);
  let where = `p.type = 'event' AND p.starts_at >= :since
    AND p.lat BETWEEN :minLat AND :maxLat AND p.lng BETWEEN :minLng AND :maxLng
    AND dist_km(:lat, :lng, p.lat, p.lng) <= :km`;
  if (filter === 'meet') where += ` AND json_extract(p.extra, '$.style') = 'meet'`;
  if (filter === 'event') where += ` AND COALESCE(json_extract(p.extra, '$.style'), 'event') = 'event'`;
  if (filter === 'newcomers') where += ` AND json_extract(p.extra, '$.first_timers') = 1`;
  if (filter === 'mine') {
    where += ` AND (p.user_id = :me OR EXISTS (SELECT 1 FROM rsvps r WHERE r.post_id = p.id AND r.user_id = :me AND r.status != 'no'))`;
  }
  return queryPosts(
    where,
    'p.starts_at ASC',
    { me: me.id, lat: center.lat, lng: center.lng, km, ...box, since: upcomingSince(), limit: 80, offset: 0 },
    me.id
  );
}

// Everything live within km of a point, newest first (one type, or all).
export function postsWithin({ me, center, km, type }) {
  const box = boundingBox(center.lat, center.lng, km);
  const params = { me: me.id, lat: center.lat, lng: center.lng, km, ...box, limit: 400, offset: 0, ...liveParams() };
  let where = `p.lat BETWEEN :minLat AND :maxLat AND p.lng BETWEEN :minLng AND :maxLng
    AND dist_km(:lat, :lng, p.lat, p.lng) <= :km AND ${LIVE_SQL}`;
  if (type && type !== 'all') {
    where += ' AND p.type = :type';
    params.type = type;
  }
  return queryPosts(where, 'p.created_at DESC', params, me.id);
}

export function postsByUser({ me, center, userId, limit = 60, offset = 0 }) {
  return queryPosts(
    'p.user_id = :uid',
    'p.created_at DESC',
    { me: me.id, lat: center.lat, lng: center.lng, uid: userId, limit, offset },
    me.id
  );
}

// What someone is going to or hosting next — their "up to" on the profile.
export function plansOf({ me, center, userId }) {
  return queryPosts(
    `p.type = 'event' AND p.starts_at >= :since
     AND (p.user_id = :uid OR EXISTS (SELECT 1 FROM rsvps r WHERE r.post_id = p.id AND r.user_id = :uid AND r.status = 'going'))`,
    'p.starts_at ASC',
    { me: me.id, lat: center.lat, lng: center.lng, uid: userId, since: upcomingSince(), limit: 6, offset: 0 },
    me.id
  );
}

export function postsInGroup({ me, center, groupId, limit = 30, offset = 0 }) {
  return queryPosts(
    'p.group_id = :gid',
    'p.created_at DESC',
    { me: me.id, lat: center.lat, lng: center.lng, gid: groupId, limit, offset },
    me.id
  );
}

export function groupMeetups({ me, center, groupId }) {
  return queryPosts(
    `p.group_id = :gid AND p.type = 'event' AND p.starts_at >= :since`,
    'p.starts_at ASC',
    { me: me.id, lat: center.lat, lng: center.lng, gid: groupId, since: upcomingSince(), limit: 20, offset: 0 },
    me.id
  );
}

// Search finds what's still live: no closed listings, expired offers or
// meetups that have already happened.
export function searchPosts({ me, center, q, limit = 20 }) {
  return queryPosts(
    `(p.text LIKE :q OR p.title LIKE :q) AND ${LIVE_SQL} AND (p.type != 'event' OR p.starts_at >= :since)`,
    'p.created_at DESC',
    { me: me.id, lat: center.lat, lng: center.lng, q: `%${q}%`, since: upcomingSince(), limit, offset: 0, ...liveParams() },
    me.id
  );
}

// Repeating meetups roll forward to their next date once the check-in window
// for the last one has closed. RSVPs are per occurrence, so they're cleared.
let lastRoll = 0;
export function rollRecurring(force = false) {
  if (!force && Date.now() - lastRoll < 60e3) return;
  lastRoll = Date.now();
  // Ticketed events follow their nights: starts_at is the next night that
  // hasn't finished, or the last one once it's all over.
  db.prepare(
    `UPDATE posts SET starts_at = COALESCE(
       (SELECT MIN(n.starts_at) FROM event_nights n WHERE n.post_id = posts.id AND n.ends_at > :now),
       (SELECT MAX(n.starts_at) FROM event_nights n WHERE n.post_id = posts.id))
     WHERE type = 'event' AND EXISTS (SELECT 1 FROM event_nights n WHERE n.post_id = posts.id)`
  ).run({ now: new Date().toISOString() });
  const closeBefore = Date.now() - 12 * 3600e3;
  const due = db
    .prepare(
      `SELECT id, starts_at, extra FROM posts
       WHERE type = 'event' AND starts_at < ? AND json_extract(extra, '$.repeat') IS NOT NULL`
    )
    .all(new Date(closeBefore).toISOString());
  for (const p of due) {
    const extra = JSON.parse(p.extra);
    let next = p.starts_at;
    let last = p.starts_at;
    while (next && new Date(next).getTime() < closeBefore) {
      last = next;
      next = nextOccurrence(next, extra.repeat);
    }
    if (!next) continue;
    extra.last_occurrence = last;
    tx(() => {
      db.prepare('UPDATE posts SET starts_at = ?, extra = ? WHERE id = ?').run(next, JSON.stringify(extra), p.id);
      db.prepare('DELETE FROM rsvps WHERE post_id = ?').run(p.id);
    });
  }
}
