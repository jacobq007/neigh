import { Router } from 'express';
import { db, notify, tx } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { RINGS, nearestPlace, placeById } from '../places.js';
import { groupMeetups, postsInGroup, publicUser } from '../queries.js';
import { centerFrom, cleanText, fail, locationFrom, toInt } from '../util.js';

export const GROUP_CATEGORIES = ['Music', 'Dance', 'Sports', 'Fitness', 'Food', 'Books', 'Art', 'Heritage', 'Nature', 'Parents', 'Pets', 'Tech', 'Hangouts'];
// Group marks are drawn glyphs from the app's own icon set (client/src/components/icons.jsx).
export const GROUP_ICONS = ['circle', 'music', 'dandiya', 'footsteps', 'book', 'cup', 'leaf', 'camera', 'dice', 'bat', 'columns', 'code', 'kite', 'palette', 'bike', 'users', 'food', 'spark'];

const r = Router();
r.use(requireAuth);
r.use('/groups', requireMember);

const GROUP_SELECT = `
SELECT g.*,
  (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count,
  EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.user_id = :me) AS is_member,
  (SELECT COUNT(*) FROM posts p WHERE p.group_id = g.id AND p.type = 'event' AND p.starts_at >= :now) AS upcoming,
  dist_km(:lat, :lng, g.lat, g.lng) AS dist
FROM community_groups g`;

function shapeGroup(g, meId) {
  return {
    id: g.id,
    name: g.name,
    description: g.description,
    icon: g.icon,
    category: g.category,
    place_id: g.place_id,
    place: placeById(g.place_id)?.name,
    lat: g.lat,
    lng: g.lng,
    dist: Math.round(g.dist * 10) / 10,
    member_count: g.member_count,
    is_member: !!g.is_member,
    is_owner: g.creator_id === meId,
    upcoming: g.upcoming,
    created_at: g.created_at,
  };
}

const params = (req, extra = {}) => {
  const c = centerFrom(req);
  return { me: req.user.id, lat: c.lat, lng: c.lng, now: new Date().toISOString(), ...extra };
};

r.get('/groups', (req, res) => {
  const scope = req.query.scope === 'mine' ? 'mine' : 'nearby';
  const where =
    scope === 'mine'
      ? 'WHERE EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.user_id = :me)'
      : 'WHERE dist_km(:lat, :lng, g.lat, g.lng) <= :km';
  const order = scope === 'mine' ? 'ORDER BY g.name' : 'ORDER BY dist ASC, member_count DESC';
  const p = params(req, scope === 'mine' ? {} : { km: RINGS.at(-1) });
  const rows = db.prepare(`${GROUP_SELECT} ${where} ${order} LIMIT 100`).all(p);
  res.json({ categories: GROUP_CATEGORIES, icons: GROUP_ICONS, groups: rows.map((g) => shapeGroup(g, req.user.id)) });
});

r.post('/groups', (req, res) => {
  const name = cleanText(req.body.name, 60);
  if (name.length < 3) fail(400, 'Give the group a name (at least 3 letters).');
  const description = cleanText(req.body.description, 500);
  const icon = GROUP_ICONS.includes(req.body.icon) ? req.body.icon : 'circle';
  const category = GROUP_CATEGORIES.includes(req.body.category) ? req.body.category : 'Hangouts';
  const loc = locationFrom(req.body, req.user);
  const place = nearestPlace(loc.lat, loc.lng);
  const id = tx(() => {
    const info = db
      .prepare(
        'INSERT INTO community_groups (name, description, icon, category, place_id, lat, lng, creator_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(name, description, icon, category, place.id, place.lat, place.lng, req.user.id);
    const gid = Number(info.lastInsertRowid);
    db.prepare("INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'owner')").run(gid, req.user.id);
    return gid;
  });
  res.status(201).json({ id });
});

function loadGroup(req) {
  const g = db.prepare(`${GROUP_SELECT} WHERE g.id = :id`).get(params(req, { id: toInt(req.params.id) }));
  if (!g) fail(404, 'This group no longer exists.');
  return g;
}

r.get('/groups/:id', (req, res) => {
  const g = loadGroup(req);
  const members = db
    .prepare(
      `SELECT u.*, m.role FROM group_members m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY m.role = 'owner' DESC, m.joined_at ASC LIMIT 24`
    )
    .all(g.id)
    .map((u) => ({ ...publicUser(u), role: u.role }));
  const center = centerFrom(req);
  const meetups = groupMeetups({ me: req.user, center, groupId: g.id });
  res.json({
    ...shapeGroup(g, req.user.id),
    members,
    meetups,
    posts: postsInGroup({ me: req.user, center, groupId: g.id }),
  });
});

r.get('/groups/:id/members', (req, res) => {
  const group = loadGroup(req);
  const viewer = req.user.id;
  const members = db.prepare(`
    SELECT u.id, u.username, u.name, u.avatar, u.business_name, m.role,
      t.id IS NOT NULL AS connected
    FROM group_members m
    JOIN users u ON u.id = m.user_id
    LEFT JOIN chat_threads t
      ON t.low = min(:viewer, u.id) AND t.high = max(:viewer, u.id)
      AND t.state = 'accepted'
    WHERE m.group_id = :groupId
    ORDER BY m.role = 'owner' DESC, m.joined_at, u.id
  `).all({ viewer, groupId: group.id });
  res.json({ members });
});

r.post('/groups/:id/join', (req, res) => {
  const g = loadGroup(req);
  if (g.is_member) {
    if (g.creator_id === req.user.id) fail(400, "You started this group, so you can't leave it.");
    db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(g.id, req.user.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)').run(g.id, req.user.id);
    notify({ userId: g.creator_id, actorId: req.user.id, kind: 'group_join', groupId: g.id, body: `joined ${g.name}` });
  }
  res.json(shapeGroup(loadGroup(req), req.user.id));
});

export default r;
