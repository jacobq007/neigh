// Search across everything a neighbour might look for (shops, meetups,
// groups, people, neighs and Market listings), and the "around you" counts
// shown before anything is typed.
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { placeById, RINGS } from '../places.js';
import { postsWithin, publicUser, rollRecurring, searchPosts, upcomingEvents } from '../queries.js';
import { centerFrom, cleanText } from '../util.js';
import { shopsNear } from './shops.js';

const r = Router();
r.use('/search', requireAuth, requireMember);

// How far each shortcut looks: the same distances the Market and Meet open on.
const AROUND_KM = { shops: 12, meetups: 6, homes: 3, things: 6 };

r.get('/search/around', (req, res) => {
  rollRecurring();
  const me = req.user;
  const center = centerFrom(req);
  const open = shopsNear({ me, center, km: AROUND_KM.shops }).filter((s) => s.open.now);
  const weekEnd = new Date(Date.now() + 7 * 864e5).toISOString();
  const meetups = upcomingEvents({ me, center, km: AROUND_KM.meetups, limit: 60 }).filter((e) => e.starts_at <= weekEnd);
  const homes = postsWithin({ me, center, km: AROUND_KM.homes, type: 'rental' });
  const things = postsWithin({ me, center, km: AROUND_KM.things, type: 'item' });
  res.json({
    shops: { open: open.length, nearest: open[0]?.dist ?? null },
    meetups: { count: meetups.length, next: meetups[0]?.starts_at ?? null },
    homes: { count: homes.length, km: AROUND_KM.homes },
    things: { count: things.length, free: things.filter((p) => p.extra.mode === 'free').length },
  });
});

r.get('/search', (req, res) => {
  const q = cleanText(req.query.q, 60);
  if (q.length < 2) return res.json({ shops: [], users: [], groups: [], posts: [] });
  rollRecurring();
  const center = centerFrom(req);
  const like = `%${q}%`;
  const shops = shopsNear({ me: req.user, center, km: RINGS.at(-1), q }).slice(0, 12);
  // A shop's owner shows as the shop, not a second time under people.
  const owners = new Set(shops.map((s) => s.owner.id));
  const users = db
    .prepare('SELECT * FROM users WHERE username LIKE ? OR name LIKE ? OR business_name LIKE ? OR bio LIKE ? ORDER BY is_business DESC, name LIMIT 12')
    .all(like, like, like, like)
    .filter((u) => !owners.has(u.id))
    .map(publicUser);
  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.icon, g.category, g.place_id,
        (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count
       FROM community_groups g WHERE g.name LIKE ? OR g.description LIKE ? OR g.category LIKE ? LIMIT 12`
    )
    .all(like, like, like)
    .map((g) => ({ ...g, place: placeById(g.place_id)?.name }));
  res.json({ shops, users, groups, posts: searchPosts({ me: req.user, center, q, limit: 40 }) });
});

export default r;
