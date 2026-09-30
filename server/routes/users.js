import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { db, UPLOAD_DIR } from '../db.js';
import { requireAuth, requireMember } from '../auth.js';
import { jitter, nearestPlace, placeById } from '../places.js';
import { getPost, plansOf, postsByUser, privateUser, publicUser, rollRecurring, searchPosts } from '../queries.js';
import { levelFor, standingFor } from '../standing.js';
import { centerFrom, cleanPhone, cleanText, fail, upload, uploadedUrl } from '../util.js';

const r = Router();
r.use(requireAuth);
// Owners without a key can see their own page, not other people's.
r.use(['/users', '/search'], (req, res, next) => {
  if (req.user.access !== 'lister') return next();
  if (req.baseUrl.endsWith('/users') && req.path.slice(1).toLowerCase() === req.user.username.toLowerCase()) return next();
  return requireMember(req, res, next);
});

// "Lately": a person's neighbourhood life in one timeline — what they said,
// what they passed on, where they showed up, which groups they joined.
function latelyFor(user, me, center) {
  const items = [];
  const neighs = postsByUser({ me, center, userId: user.id, limit: 20 });
  for (const p of neighs) items.push({ kind: 'posted', at: p.created_at, post: p });

  const passes = db.prepare('SELECT post_id, created_at FROM passes WHERE user_id = ? ORDER BY created_at DESC LIMIT 15').all(user.id);
  for (const s of passes) {
    const post = getPost(s.post_id, me, center);
    if (post) items.push({ kind: 'passed', at: s.created_at, post });
  }

  const went = db
    .prepare(
      `SELECT k.created_at, p.id, p.title FROM checkins k JOIN posts p ON p.id = k.post_id
       WHERE k.user_id = ? ORDER BY k.created_at DESC LIMIT 15`
    )
    .all(user.id);
  for (const w of went) items.push({ kind: 'went', at: w.created_at, target: { id: w.id, title: w.title } });

  const groups = db
    .prepare(
      `SELECT m.joined_at, m.role, g.id, g.name, g.icon FROM group_members m JOIN community_groups g ON g.id = m.group_id
       WHERE m.user_id = ? ORDER BY m.joined_at DESC LIMIT 15`
    )
    .all(user.id);
  for (const g of groups) {
    items.push({ kind: g.role === 'owner' ? 'started' : 'joined', at: g.joined_at, group: { id: g.id, name: g.name, icon: g.icon } });
  }

  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
}

r.get('/users/:username', (req, res) => {
  rollRecurring();
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.params.username).toLowerCase());
  if (!u) fail(404, 'No neighbour with that username.');
  const center = centerFrom(req);
  const inviter = u.invited_by && db.prepare('SELECT * FROM users WHERE id = ?').get(u.invited_by);
  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.icon, g.place_id, m.role,
        (SELECT COUNT(*) FROM group_members x WHERE x.group_id = g.id) AS member_count
       FROM group_members m JOIN community_groups g ON g.id = m.group_id WHERE m.user_id = ? ORDER BY m.joined_at DESC`
    )
    .all(u.id)
    .map((g) => ({ ...g, place: placeById(g.place_id)?.name }));
  res.json({
    ...publicUser(u),
    // Shown on business profiles so customers can reach them directly.
    contact: u.is_business ? u.phone : null,
    is_me: u.id === req.user.id,
    invited_by: inviter ? { ...publicUser(inviter), standing: levelFor(inviter.id) } : null,
    standing: standingFor(u),
    plans: plansOf({ me: req.user, center, userId: u.id }),
    lately: latelyFor(u, req.user, center),
    neighs: postsByUser({ me: req.user, center, userId: u.id }),
    groups,
  });
});

r.patch('/me', (req, res) => {
  const b = req.body;
  const u = req.user;
  const name = b.name === undefined ? u.name : cleanText(b.name, 40);
  if (!name) fail(400, 'Your name can’t be empty.');
  const bio = b.bio === undefined ? u.bio : cleanText(b.bio, 160);
  const phone = b.phone === undefined ? u.phone : cleanPhone(b.phone);
  const isBusiness = b.is_business === undefined ? u.is_business : b.is_business ? 1 : 0;
  const businessName = isBusiness ? cleanText(b.business_name ?? u.business_name, 60) || null : null;
  const businessCategory = isBusiness ? cleanText(b.business_category ?? u.business_category, 40) || null : null;
  if (isBusiness && !businessName) fail(400, 'Add your business name.');

  let nowText = u.now_text;
  let nowAt = u.now_at;
  if (b.now_text !== undefined) {
    const next = cleanText(b.now_text, 80) || null;
    if (next !== u.now_text) {
      nowText = next;
      nowAt = next ? new Date().toISOString() : null;
    }
  }

  let { place_id: placeId, lat, lng } = u;
  if (b.place_id && b.place_id !== u.place_id) {
    const place = placeById(b.place_id) || fail(400, 'Unknown neighbourhood.');
    ({ lat, lng } = jitter(place.lat, place.lng, 250));
    placeId = nearestPlace(lat, lng).id;
  }

  db.prepare(
    `UPDATE users SET name = ?, bio = ?, phone = ?, is_business = ?, business_name = ?, business_category = ?,
     now_text = ?, now_at = ?, place_id = ?, lat = ?, lng = ? WHERE id = ?`
  ).run(name, bio, phone, isBusiness, businessName, businessCategory, nowText, nowAt, placeId, lat, lng, u.id);
  res.json(privateUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)));
});

r.post('/me/avatar', upload.single('image'), (req, res) => {
  if (!req.file) fail(400, 'Choose a photo.');
  const old = req.user.avatar;
  db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(uploadedUrl(req.file), req.user.id);
  if (old?.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(old)), { force: true }, () => {});
  res.json(privateUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)));
});

r.get('/notifications', (req, res) => {
  const rows = db
    .prepare(
      `SELECT n.*, u.username, u.name, u.avatar, p.type AS post_type, p.title AS post_title, p.text AS post_text,
              g.name AS group_name, g.icon AS group_icon
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       LEFT JOIN posts p ON p.id = n.post_id
       LEFT JOIN community_groups g ON g.id = n.group_id
       WHERE n.user_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT 60`
    )
    .all(req.user.id);
  res.json(
    rows.map((n) => ({
      id: n.id,
      kind: n.kind,
      body: n.body,
      read: !!n.read,
      created_at: n.created_at,
      actor: n.actor_id ? { username: n.username, name: n.name, avatar: n.avatar } : null,
      post: n.post_id ? { id: n.post_id, type: n.post_type, title: n.post_title, text: n.post_text } : null,
      group: n.group_id ? { id: n.group_id, name: n.group_name, icon: n.group_icon } : null,
    }))
  );
});

r.post('/notifications/read', (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0').run(req.user.id);
  res.json({ ok: true });
});

r.get('/search', (req, res) => {
  const q = cleanText(req.query.q, 60);
  if (q.length < 2) return res.json({ users: [], groups: [], posts: [] });
  const like = `%${q}%`;
  const users = db
    .prepare(
      'SELECT * FROM users WHERE username LIKE ? OR name LIKE ? OR business_name LIKE ? OR bio LIKE ? ORDER BY is_business DESC, name LIMIT 12'
    )
    .all(like, like, like, like)
    .map(publicUser);
  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.icon, g.category, g.place_id,
        (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count
       FROM community_groups g WHERE g.name LIKE ? OR g.description LIKE ? OR g.category LIKE ? LIMIT 12`
    )
    .all(like, like, like)
    .map((g) => ({ ...g, place: placeById(g.place_id)?.name }));
  res.json({ users, groups, posts: searchPosts({ me: req.user, center: centerFrom(req), q }) });
});

export default r;
